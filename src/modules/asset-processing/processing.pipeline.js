import { writeFile, mkdir, rm, readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { getStorage, bucketFor, objectKeys } from "@/modules/storage/storage.factory";
import {
  markJobStarted,
  markJobFailed,
  markJobReady,
  updateJobProgress,
} from "./processing.queue";
import {
  detectSignature,
  selectPrimaryModel,
  validateGlb,
  CONVERSION_SUPPORT,
} from "@/modules/assets/formats";
import { extractZipSafely } from "@/modules/assets/archive";

const WORK_ROOT = path.resolve(process.env.PROCESSING_WORK_DIR ?? "./.work");
const ZIP_MAX_ENTRIES = Number(process.env.ZIP_MAX_ENTRIES ?? 5000);
const ZIP_MAX_TOTAL_BYTES = Number(process.env.ZIP_MAX_TOTAL_BYTES ?? 4 * 1024 * 1024 * 1024);
const THUMB_MAX_BYTES = 25 * 1024 * 1024;

/**
 * Inline pipeline — runs inside the Next.js server process (QUEUE_DRIVER=inline)
 * so the app works end-to-end in dev without a separate worker process.
 *
 * It performs the FULL pipeline, including real conversion, by dynamically
 * importing worker/converters.mjs (plain Node module, no Next APIs). External
 * engines (Blender/FBX2glTF/assimp) run as isolated child processes with
 * timeout + memory limits exactly like the standalone worker.
 *
 * The HTTP request is never blocked: processing.queue.js schedules this in a
 * microtask after the response is sent.
 */
export async function runInlinePipeline(jobId) {
  const converters = await import("../../../worker/converters.mjs");
  const job = await db.processingJob.findUnique({
    where: { id: jobId },
    include: { sourceFile: true },
  });
  if (!job) return;
  if (["CANCELLED", "PREVIEW_READY", "NEEDS_CHOICE"].includes(job.status)) return;

  const workerId = `inline:${process.pid}`;
  const workDir = path.join(WORK_ROOT, jobId);
  const storage = getStorage();
  const privateBucket = bucketFor("private");
  const publicBucket = bucketFor("public");
  const provider = process.env.STORAGE_DRIVER === "r2" ? "R2" : "LOCAL";

  const fail = async (code, message, status = "FAILED", previewStatus = "FAILED") => {
    await markJobFailed(jobId, { code, message, status });
    await db.asset.update({ where: { id: job.assetId }, data: { previewStatus } }).catch(() => {});
  };

  try {
    await markJobStarted(jobId, workerId);
    await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PROCESSING" } });
    await mkdir(workDir, { recursive: true });

    const file = job.sourceFile;
    await updateJobProgress(jobId, { stage: "download", progress: 10 });

    if (!(await storage.objectExists({ bucket: privateBucket, key: file.objectKey }))) {
      return fail("SOURCE_MISSING", "Original file is missing from storage.");
    }
    const buffer = await storage.downloadObject({ bucket: privateBucket, key: file.objectKey });
    if (file.checksum) {
      const digest = createHash("sha256").update(buffer).digest("hex");
      if (digest !== file.checksum) return fail("CHECKSUM_MISMATCH", "Uploaded file does not match the recorded checksum.");
    }

    // Signature cross-check
    const declaredExt = file.extension.toLowerCase();
    const signature = detectSignature(buffer);
    await db.processingArtifact.create({
      data: { jobId, kind: "SIGNATURE", metadata: { declaredExt, detected: signature, bytes: buffer.length } },
    });
    if (declaredExt === "zip" && signature !== "zip") {
      return fail("SIGNATURE_MISMATCH", "File claims .zip but its content is not a ZIP archive.", "NEEDS_MANUAL_ACTION", "PENDING");
    }
    if (signature === "zip" && declaredExt !== "zip" && declaredExt !== "usdz" && declaredExt !== "3mf") {
      return fail("SIGNATURE_MISMATCH", `File claims .${declaredExt} but its content is a ZIP archive.`, "NEEDS_MANUAL_ACTION", "PENDING");
    }
    if (["glb", "blend", "fbx", "3ds", "usdc", "abc"].includes(declaredExt) && signature && signature !== declaredExt) {
      return fail("SIGNATURE_MISMATCH", `File claims .${declaredExt} but content signature is ${signature}.`, "NEEDS_MANUAL_ACTION", "PENDING");
    }

    // Keep the author's filename so relative sidecar references (external
    // .bin buffer, .mtl, textures next to the source) resolve the way the
    // authoring tool expected.
    const safeOriginal = (file.originalFilename ?? `source.${declaredExt}`)
      .replace(/[\\/]/g, "_")
      .replace(/\.\./g, "_")
      .slice(0, 180);
    const sourcePath = path.join(
      workDir,
      safeOriginal.toLowerCase().endsWith(`.${declaredExt}`) ? safeOriginal : `source.${declaredExt}`,
    );
    await writeFile(sourcePath, buffer);
    await updateJobProgress(jobId, { stage: "inspect", progress: 20, status: "INSPECTING" });

    // Restore previously-extracted sidecar files (from an earlier job of the
    // same asset) so formats with external dependencies (.gltf + .bin +
    // textures, .obj + .mtl) can be re-converted on retry.
    const sidecars = await db.assetFile.findMany({
      where: { assetId: job.assetId, role: "EXTRACTED" },
      select: { objectKey: true },
    });
    for (const sidecar of sidecars) {
      try {
        const body = await storage.downloadObject({ bucket: privateBucket, key: sidecar.objectKey });
        const rel = sidecar.objectKey.replace(/^assets\/[^/]+\/extracted\//, "");
        const target = path.join(workDir, rel.replaceAll("/", path.sep));
        if (!target.startsWith(workDir + path.sep)) continue;
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body);
      } catch { /* sidecar optional */ }
    }

    // --- ZIP: safe extract + identify -------------------------------------------
    let modelPath = sourcePath;
    let modelExt = declaredExt;
    let modelSourceName = file.originalFilename;
    let extractedEntries = [];

    if (declaredExt === "zip") {
      await updateJobProgress(jobId, { stage: "extract", progress: 30, status: "EXTRACTING" });
      const extracted = await extractZipSafely({
        zipPath: sourcePath,
        extractRoot: path.join(workDir, "extracted"),
        maxEntries: ZIP_MAX_ENTRIES,
        maxTotalBytes: ZIP_MAX_TOTAL_BYTES,
      });
      extractedEntries = extracted.entries;
      const selection = selectPrimaryModel(extracted.entries.filter((e) => !e.skipped));
      if (!selection.primary) {
        return fail("NO_MODEL_IN_ARCHIVE", "Archive contains no supported 3D model file.", "NEEDS_MANUAL_ACTION", "PENDING");
      }
      // Admin override from a previous NEEDS_CHOICE decision.
      const overridePath = job.options?.primaryPath;
      const chosen = overridePath
        ? selection.candidates.find((c) => c.path === overridePath) ?? selection.primary
        : selection.primary;
      if (!overridePath && selection.ambiguous && selection.candidates.length > 1) {
        await db.processingJob.update({
          where: { id: jobId },
          data: { sourceKind: "ARCHIVE", detectedFormat: selection.primary.ext, detectedPath: selection.primary.path, status: "NEEDS_CHOICE", stage: "choice", progress: 40 },
        });
        await db.processingArtifact.create({
          data: {
            jobId, kind: "ARCHIVE_INDEX",
            metadata: {
              entryCount: extractedEntries.length, totalBytes: extracted.totalBytes,
              primary: selection.primary.path, ambiguous: true,
              candidates: selection.candidates.slice(0, 10).map((c) => ({ path: c.path, ext: c.ext, size: c.size, score: c.score })),
              supports: selection.supports.slice(0, 50).map((s) => s.path),
              skippedBlocked: extractedEntries.filter((e) => e.kind === "blocked").map((e) => e.path),
            },
          },
        });
        await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PENDING" } }).catch(() => {});
        return;
      }
      modelPath = chosen.absolutePath;
      modelExt = chosen.ext;
      modelSourceName = chosen.path;

      await db.processingJob.update({
        where: { id: jobId },
        data: { sourceKind: "ARCHIVE", detectedFormat: modelExt, detectedPath: chosen.path },
      });
      await db.processingArtifact.create({
        data: {
          jobId, kind: "ARCHIVE_INDEX",
          metadata: {
            entryCount: extractedEntries.length, totalBytes: extracted.totalBytes,
            primary: chosen.path,
            candidates: selection.candidates.slice(0, 10).map((c) => ({ path: c.path, ext: c.ext, size: c.size, score: c.score })),
            supports: selection.supports.slice(0, 50).map((s) => s.path),
            skippedBlocked: extractedEntries.filter((e) => e.kind === "blocked").map((e) => e.path),
          },
        },
      });

      // Persist extracted support files (textures/materials) — private, original preserved.
      await updateJobProgress(jobId, { stage: "identify", progress: 38, status: "IDENTIFYING" });
      for (const entry of extractedEntries) {
        if (entry.skipped || (entry.kind !== "support" && entry.kind !== "other")) continue;
        try {
          const body = await readFile(entry.absolutePath);
          const key = objectKeys.extracted(job.assetId, entry.path);
          await storage.uploadObject({ bucket: privateBucket, key, body, contentType: "application/octet-stream" });
          await db.assetFile.upsert({
            where: { bucket_objectKey: { bucket: privateBucket, objectKey: key } },
            update: { sizeBytes: BigInt(body.length) },
            create: {
              assetId: job.assetId, role: "EXTRACTED", provider, bucket: privateBucket, objectKey: key,
              originalFilename: path.posix.basename(entry.path), mimeType: "application/octet-stream",
              extension: entry.ext, sizeBytes: BigInt(body.length),
              checksum: createHash("sha256").update(body).digest("hex"), isDownloadable: false,
            },
          });
        } catch (error) {
          console.warn("[processing] failed to persist extracted file", entry.path, error.message);
        }
      }
    } else {
      await db.processingJob.update({
        where: { id: jobId },
        data: { sourceKind: "MODEL", detectedFormat: declaredExt, detectedPath: null },
      });
    }

    // --- Convert to GLB with the right engine -------------------------------------
    await updateJobProgress(jobId, { stage: "convert", progress: 50, status: "CONVERTING" });
    const outGlb = path.join(workDir, "preview.glb");
    const probed = await converters.probeConverters();
    const support = CONVERSION_SUPPORT[modelExt] ?? { level: "unsupported", converter: "none", note: "Unknown format." };

    let result;
    try {
      result = await converters.convertToGlb({
        sourcePath: modelPath,
        extension: modelExt,
        workDir,
        outGlb,
        converters: probed,
      });
    } catch (error) {
      const manual = ["CONVERTER_UNAVAILABLE", "UNSUPPORTED_FORMAT", "USD_CONVERTER_UNAVAILABLE"].includes(error.code);
      return fail(
        error.code ?? "CONVERSION_FAILED",
        `${error.message}${error.stderr ? `\n${error.stderr.slice(-500)}` : ""}`,
        manual ? "NEEDS_MANUAL_ACTION" : "FAILED",
        manual ? "PENDING" : "FAILED",
      );
    }
    await db.processingArtifact.create({
      data: { jobId, kind: "CONVERSION", metadata: { converter: result.converter, sourceExt: modelExt, glbBytes: result.glbBytes, stats: result.stats, support } },
    });

    // --- Deep-validate + optional safe optimization ---------------------------------
    await updateJobProgress(jobId, { stage: "validate", progress: 68, status: "VALIDATING" });
    let glbBuffer = await readFile(result.glbPath);
    const deepCheck = await converters.deepValidateGlb(glbBuffer);
    if (!deepCheck.valid) {
      return fail("INVALID_CONVERSION_OUTPUT", `Final GLB failed deep validation: ${deepCheck.reason}`);
    }
    const opt = await converters.optimizeGlb(glbBuffer);
    if (opt.optimized) {
      glbBuffer = opt.buffer;
      await db.processingArtifact.create({
        data: { jobId, kind: "OPTIMIZATION", metadata: { before: opt.before, after: opt.after } },
      });
    }
    await db.processingArtifact.create({
      data: { jobId, kind: "VALIDATION", metadata: { deep: true, ...deepCheck, glbBytes: glbBuffer.length } },
    });

    // --- Thumbnail -------------------------------------------------------------------
    await updateJobProgress(jobId, { stage: "thumbnail", progress: 76, status: "VALIDATING" });
    let thumbPath = null;
    try {
      thumbPath = await converters.renderThumbnail({
        glbPath: outGlb, workDir, outPng: path.join(workDir, "thumbnail.png"), converters: probed,
      });
    } catch { /* fall through to archive image */ }
    if (!thumbPath) {
      const imageEntry = extractedEntries.find((e) => ["png", "jpg", "jpeg", "webp"].includes(e.ext) && !e.skipped && e.size < THUMB_MAX_BYTES);
      if (imageEntry) thumbPath = imageEntry.absolutePath;
    }
    const thumbBuffer = thumbPath ? await readFile(thumbPath).catch(() => null) : null;

    // --- Upload preview + thumbnail ---------------------------------------------------
    await updateJobProgress(jobId, { stage: "upload", progress: 85 });
    const version = (await db.assetFile.count({ where: { assetId: job.assetId, role: "PREVIEW" } })) + 1;
    const previewKey = objectKeys.preview(job.assetId, version);
    await storage.uploadObject({ bucket: publicBucket, key: previewKey, body: glbBuffer, contentType: "model/gltf-binary" });

    let thumbKey = null;
    if (thumbBuffer) {
      thumbKey = objectKeys.thumbnail(job.assetId, version);
      const isPng = thumbBuffer.length > 8 && thumbBuffer[0] === 0x89 && thumbBuffer[1] === 0x50;
      const isWebp = thumbBuffer.length > 12 && thumbBuffer.subarray(0, 4).toString("latin1") === "RIFF" && thumbBuffer.subarray(8, 12).toString("latin1") === "WEBP";
      await storage.uploadObject({
        bucket: publicBucket, key: thumbKey, body: thumbBuffer,
        contentType: isPng ? "image/png" : isWebp ? "image/webp" : "image/jpeg",
      });
    }

    const ops = [
      db.assetFile.create({
        data: {
          assetId: job.assetId, role: "PREVIEW", provider, bucket: publicBucket, objectKey: previewKey,
          originalFilename: `preview-v${version}.glb`, mimeType: "model/gltf-binary", extension: "glb",
          sizeBytes: BigInt(glbBuffer.length), checksum: createHash("sha256").update(glbBuffer).digest("hex"),
          version, isDownloadable: false,
        },
      }),
      db.processingArtifact.create({
        data: { jobId, kind: "PREVIEW_GLB", objectKey: previewKey, metadata: { version, converter: result.converter, sourceFormat: modelExt, source: modelSourceName } },
      }),
    ];
    if (thumbKey) {
      ops.push(
        db.assetImage.create({
          data: {
            assetId: job.assetId, objectKey: thumbKey,
            mimeType: thumbKey.endsWith(".webp") ? "image/webp" : thumbKey.endsWith(".png") ? "image/png" : "image/jpeg",
            width: 1024, height: 768, sortOrder: version, isPrimary: version === 1,
          },
        }),
        db.processingArtifact.create({ data: { jobId, kind: "THUMBNAIL", objectKey: thumbKey, metadata: { version } } }),
      );
    }
    ops.push(db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "READY" } }));
    await db.$transaction(ops);

    if (result.log) {
      await db.processingArtifact.create({
        data: { jobId, kind: "CONVERTER_LOG", metadata: { converter: result.converter, log: result.log.slice(-4000) } },
      });
    }
    await markJobReady(jobId);
  } catch (error) {
    console.error("[processing] pipeline error", { jobId }, error);
    const manual = ["NO_MODEL_IN_ARCHIVE", "SIGNATURE_MISMATCH", "CONVERTER_UNAVAILABLE", "UNSUPPORTED_FORMAT"].includes(error.code);
    await markJobFailed(jobId, {
      code: error.code ?? "PROCESSING_ERROR",
      message: error.message ?? "Processing failed unexpectedly. Retry or upload a manual preview.",
      status: error._status ?? (manual ? "NEEDS_MANUAL_ACTION" : "FAILED"),
    });
    await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: error._previewStatus ?? (manual ? "PENDING" : "FAILED") } }).catch(() => {});
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
