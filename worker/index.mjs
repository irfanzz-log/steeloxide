// Steel Oxide processing worker — BullMQ consumer + universal 3D conversion.
//
//   npm run worker            (node --import ./worker/register.mjs worker/index.mjs)
//
// Pipeline per job (all progress persisted to Postgres, so admin sees it after
// refresh/restart — Redis is only the transport):
//   download original → checksum → signature check
//   → (ZIP? safe-extract : direct)
//   → identify primary model (ambiguous multi-model archives → NEEDS_CHOICE)
//   → upload extracted support files (private bucket)
//   → convert to GLB with the right engine (FBX2glTF/Blender/assimp/USD)
//   → deep-validate GLB (gltf-transform parse, non-empty mesh) → optional optimize
//   → render thumbnail (Blender) or archive-image fallback
//   → upload preview GLB + thumbnail (public bucket)
//   → record AssetFile/ProcessingArtifact rows. Originals never modified.
//
// On startup, jobs left IN_* by a crashed worker are re-queued (stale-job
// recovery). Work dirs are per-job and removed in `finally`.

import "./env.mjs";
import { mkdir, rm, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const WORK_ROOT = path.resolve(process.env.PROCESSING_WORK_DIR ?? "./.work");
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 2);
const ZIP_MAX_ENTRIES = Number(process.env.ZIP_MAX_ENTRIES ?? 5000);
const ZIP_MAX_TOTAL_BYTES = Number(process.env.ZIP_MAX_TOTAL_BYTES ?? 4 * 1024 * 1024 * 1024);
const HEARTBEAT_MS = 15_000;
const THUMB_MAX_BYTES = 25 * 1024 * 1024;
const STALE_JOB_MS = Number(process.env.STALE_JOB_MS ?? 20 * 60 * 1000);

const workerId = `worker:${process.pid}`;
let shuttingDown = false;

function log(level, message, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, scope: "worker", message, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
}

async function loadModules() {
  const [
    { db },
    { getStorage, bucketFor, objectKeys },
    queue,
    converters,
    formats,
    archive,
  ] = await Promise.all([
    import("../src/lib/db.js"),
    import("../src/modules/storage/storage.factory.js"),
    import("../src/modules/asset-processing/processing.queue.js"),
    import("./converters.mjs"),
    import("../src/modules/assets/formats.js"),
    import("../src/modules/assets/archive.js"),
  ]);
  return { db, getStorage, bucketFor, objectKeys, queue, converters, formats, archive };
}

async function processJob(jobId, deps) {
  const { db, getStorage, bucketFor, objectKeys, queue, converters, formats, archive } = deps;
  const storage = getStorage();
  const workDir = path.join(WORK_ROOT, jobId);
  const privateBucket = bucketFor("private");
  const publicBucket = bucketFor("public");
  const provider = process.env.STORAGE_DRIVER === "r2" ? "R2" : "LOCAL";

  const job = await db.processingJob.findUnique({ where: { id: jobId }, include: { sourceFile: true } });
  if (!job) return log("warn", "job not found, skipping", { jobId });
  if (["CANCELLED", "PREVIEW_READY", "NEEDS_CHOICE"].includes(job.status)) {
    return log("info", "job terminal, skipping", { jobId, status: job.status });
  }

  let heartbeat = null;
  try {
    await queue.markJobStarted(jobId, workerId);
    await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PROCESSING" } });
    await mkdir(workDir, { recursive: true });
    heartbeat = setInterval(() => queue.updateJobProgress(jobId, { stage: "alive" }).catch(() => {}), HEARTBEAT_MS);

    const fail = async (code, message, { status = "FAILED", previewStatus = "FAILED" } = {}) => {
      throw Object.assign(new Error(message), { code, _status: status, _previewStatus: previewStatus });
    };

    // 1 — download + verify ------------------------------------------------------
    await queue.updateJobProgress(jobId, { stage: "download", progress: 10 });
    const file = job.sourceFile;
    if (!(await storage.objectExists({ bucket: privateBucket, key: file.objectKey }))) {
      await fail("SOURCE_MISSING", "Original file is missing from storage.");
    }
    const buffer = await storage.downloadObject({ bucket: privateBucket, key: file.objectKey });
    if (file.checksum) {
      const digest = createHash("sha256").update(buffer).digest("hex");
      if (digest !== file.checksum) {
        await fail("CHECKSUM_MISMATCH", "Uploaded file does not match the recorded checksum.");
      }
    }

    // 2 — signature cross-check (anti-spoofing) ----------------------------------
    await queue.updateJobProgress(jobId, { stage: "inspect", progress: 20, status: "INSPECTING" });
    const declaredExt = file.extension.toLowerCase();
    const signature = formats.detectSignature(buffer);
    await db.processingArtifact.create({
      data: { jobId, kind: "SIGNATURE", metadata: { declaredExt, detected: signature, bytes: buffer.length } },
    });
    if (signature === "zip" && declaredExt !== "zip" && declaredExt !== "usdz" && declaredExt !== "3mf") {
      await fail("SIGNATURE_MISMATCH", `File claims .${declaredExt} but its content is a ZIP archive.`, { status: "NEEDS_MANUAL_ACTION", previewStatus: "PENDING" });
    }
    if (declaredExt === "zip" && signature !== "zip") {
      await fail("SIGNATURE_MISMATCH", "File claims .zip but its content is not a ZIP archive.", { status: "NEEDS_MANUAL_ACTION", previewStatus: "PENDING" });
    }
    // Hard binary-format mismatches (glb/blend/fbx/3ds/usdc/abc have magic bytes).
    if (["glb", "blend", "fbx", "3ds", "usdc", "abc"].includes(declaredExt) && signature && signature !== declaredExt) {
      await fail("SIGNATURE_MISMATCH", `File claims .${declaredExt} but content signature is ${signature}.`, { status: "NEEDS_MANUAL_ACTION", previewStatus: "PENDING" });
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

    // 3 — extract (ZIP) or use directly ------------------------------------------
    let sourceKind = "MODEL";
    let modelPath = sourcePath;
    let modelExt = declaredExt;
    let modelSourceName = file.originalFilename;
    let extractedEntries = [];
    let archiveIndex = null;

    if (declaredExt === "zip") {
      sourceKind = "ARCHIVE";
      await queue.updateJobProgress(jobId, { stage: "extract", progress: 30, status: "EXTRACTING" });
      const extracted = await archive.extractZipSafely({
        zipPath: sourcePath,
        extractRoot: path.join(workDir, "extracted"),
        maxEntries: ZIP_MAX_ENTRIES,
        maxTotalBytes: ZIP_MAX_TOTAL_BYTES,
      });
      extractedEntries = extracted.entries;

      const selection = formats.selectPrimaryModel(extracted.entries.filter((e) => !e.skipped));
      if (!selection.primary) {
        await fail("NO_MODEL_IN_ARCHIVE", "Archive contains no supported 3D model file.", { status: "NEEDS_MANUAL_ACTION", previewStatus: "PENDING" });
      }
      const overridePath = job.options?.primaryPath;
      const chosen = overridePath
        ? selection.candidates.find((c) => c.path === overridePath) ?? selection.primary
        : selection.primary;
      if (!overridePath && selection.ambiguous && selection.candidates.length > 1) {
        // Multiple plausible primary models: park the job and let the admin pick.
        await db.processingJob.update({
          where: { id: jobId },
          data: {
            sourceKind, detectedFormat: selection.primary.ext, detectedPath: selection.primary.path,
            status: "NEEDS_CHOICE",
            stage: "choice",
            progress: 40,
          },
        });
        await db.processingArtifact.create({
          data: {
            jobId,
            kind: "ARCHIVE_INDEX",
            metadata: {
              entryCount: extractedEntries.length,
              totalBytes: extracted.totalBytes,
              primary: selection.primary.path,
              ambiguous: true,
              candidates: selection.candidates.slice(0, 10).map((c) => ({ path: c.path, ext: c.ext, size: c.size, score: c.score })),
              supports: selection.supports.slice(0, 50).map((s) => s.path),
              skippedBlocked: extractedEntries.filter((e) => e.kind === "blocked").map((e) => e.path),
            },
          },
        });
        await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PENDING" } }).catch(() => {});
        log("info", "job needs model choice", { jobId, candidates: selection.candidates.length });
        return;
      }
      modelPath = chosen.absolutePath;
      modelExt = chosen.ext;
      modelSourceName = chosen.path;

      await db.processingJob.update({
        where: { id: jobId },
        data: { sourceKind, detectedFormat: modelExt, detectedPath: chosen.path },
      });
      archiveIndex = {
        entryCount: extractedEntries.length,
        totalBytes: extracted.totalBytes,
        primary: chosen.path,
        candidates: selection.candidates.slice(0, 10).map((c) => ({ path: c.path, ext: c.ext, size: c.size, score: c.score })),
        supports: selection.supports.slice(0, 50).map((s) => s.path),
        skippedBlocked: extractedEntries.filter((e) => e.kind === "blocked").map((e) => e.path),
      };
      await db.processingArtifact.create({
        data: { jobId, kind: "ARCHIVE_INDEX", metadata: archiveIndex },
      });

      // 3b — persist extracted support files (textures/materials) to private storage
      await queue.updateJobProgress(jobId, { stage: "identify", progress: 38, status: "IDENTIFYING" });
      for (const entry of extractedEntries) {
        if (entry.skipped) continue;
        if (entry.kind !== "support" && entry.kind !== "other") continue;
        const key = objectKeys.extracted(job.assetId, entry.path);
        try {
          const body = await readFile(entry.absolutePath);
          await storage.uploadObject({ bucket: privateBucket, key, body, contentType: "application/octet-stream" });
          await db.assetFile.upsert({
            where: { bucket_objectKey: { bucket: privateBucket, objectKey: key } },
            update: { sizeBytes: BigInt(body.length) },
            create: {
              assetId: job.assetId,
              role: "EXTRACTED",
              provider,
              bucket: privateBucket,
              objectKey: key,
              originalFilename: path.posix.basename(entry.path),
              mimeType: "application/octet-stream",
              extension: entry.ext,
              sizeBytes: BigInt(body.length),
              checksum: createHash("sha256").update(body).digest("hex"),
              isDownloadable: false,
            },
          });
        } catch (error) {
          log("warn", "failed to persist extracted file", { jobId, path: entry.path, detail: error.message });
        }
      }
    } else {
      await db.processingJob.update({
        where: { id: jobId },
        data: { sourceKind, detectedFormat: declaredExt, detectedPath: null },
      });
    }

    // 4 — convert to GLB ----------------------------------------------------------
    await queue.updateJobProgress(jobId, { stage: "convert", progress: 50, status: "CONVERTING" });
    const outGlb = path.join(workDir, "preview.glb");
    const probed = await converters.probeConverters();
    log("info", "converters probed", { jobId, ...probed });

    const result = await converters.convertToGlb({
      sourcePath: modelPath,
      extension: modelExt,
      workDir,
      outGlb,
      converters: probed,
    });
    await db.processingArtifact.create({
      data: {
        jobId,
        kind: "CONVERSION",
        metadata: { converter: result.converter, sourceExt: modelExt, glbBytes: result.glbBytes, stats: result.stats },
      },
    });

    // 5 — deep-validate + optional safe optimization -------------------------------
    await queue.updateJobProgress(jobId, { stage: "validate", progress: 68, status: "VALIDATING" });
    let glbBuffer = await readFile(result.glbPath);
    const deepCheck = await converters.deepValidateGlb(glbBuffer);
    if (!deepCheck.valid) {
      await fail("INVALID_CONVERSION_OUTPUT", `Final GLB failed deep validation: ${deepCheck.reason}`);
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

    // 6 — thumbnail ----------------------------------------------------------------
    await queue.updateJobProgress(jobId, { stage: "thumbnail", progress: 76, status: "VALIDATING" });
    let thumbPath = null;
    try {
      thumbPath = await converters.renderThumbnail({
        glbPath: outGlb,
        workDir,
        outPng: path.join(workDir, "thumbnail.png"),
        converters: probed,
      });
    } catch (error) {
      log("warn", "thumbnail render failed, trying archive image fallback", { jobId, detail: error.message });
    }
    if (!thumbPath) {
      const imageEntry = extractedEntries.find(
        (e) => ["png", "jpg", "jpeg", "webp"].includes(e.ext) && !e.skipped && e.size < THUMB_MAX_BYTES,
      );
      if (imageEntry) thumbPath = imageEntry.absolutePath;
    }
    const thumbBuffer = thumbPath ? await readFile(thumbPath).catch(() => null) : null;

    // 7 — upload artifacts ----------------------------------------------------------
    await queue.updateJobProgress(jobId, { stage: "upload", progress: 85 });
    const version = (await db.assetFile.count({ where: { assetId: job.assetId, role: "PREVIEW" } })) + 1;
    const previewKey = objectKeys.preview(job.assetId, version);
    await storage.uploadObject({ bucket: publicBucket, key: previewKey, body: glbBuffer, contentType: "model/gltf-binary" });

    let thumbKey = null;
    if (thumbBuffer) {
      thumbKey = objectKeys.thumbnail(job.assetId, version);
      const isPng = thumbBuffer.length > 8 && thumbBuffer[0] === 0x89 && thumbBuffer[1] === 0x50;
      const isWebp = thumbBuffer.length > 12 && ascii4(thumbBuffer, 0) === "RIFF" && ascii4(thumbBuffer, 8) === "WEBP";
      await storage.uploadObject({
        bucket: publicBucket,
        key: thumbKey,
        body: thumbBuffer,
        contentType: isPng ? "image/png" : isWebp ? "image/webp" : "image/jpeg",
      });
    }

    // 8 — DB records ------------------------------------------------------------------
    const ops = [
      db.assetFile.create({
        data: {
          assetId: job.assetId,
          role: "PREVIEW",
          provider,
          bucket: publicBucket,
          objectKey: previewKey,
          originalFilename: `preview-v${version}.glb`,
          mimeType: "model/gltf-binary",
          extension: "glb",
          sizeBytes: BigInt(glbBuffer.length),
          checksum: createHash("sha256").update(glbBuffer).digest("hex"),
          version,
          isDownloadable: false,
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
            assetId: job.assetId,
            objectKey: thumbKey,
            mimeType: thumbKey.endsWith(".webp") ? "image/webp" : thumbKey.endsWith(".png") ? "image/png" : "image/jpeg",
            width: 1024,
            height: 768,
            sortOrder: version,
            isPrimary: version === 1,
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

    await queue.markJobReady(jobId);
    log("info", "job ready", {
      jobId, assetId: job.assetId, version,
      converter: result.converter, sourceFormat: modelExt, glbBytes: glbBuffer.length, stats: result.stats,
    });
  } catch (error) {
    const code = error.code ?? "PROCESSING_ERROR";
    const manual = [
      "CONVERTER_UNAVAILABLE", "UNSUPPORTED_FORMAT", "NO_MODEL_IN_ARCHIVE",
      "USD_CONVERTER_UNAVAILABLE", "SIGNATURE_MISMATCH",
    ].includes(code);
    const status = error._status ?? (manual ? "NEEDS_MANUAL_ACTION" : "FAILED");
    log("error", "job failed", { jobId, code, detail: error.message });
    await queue.markJobFailed(jobId, { code, message: error.message, status });
    await db.asset
      .update({ where: { id: job.assetId }, data: { previewStatus: error._previewStatus ?? (manual ? "PENDING" : "FAILED") } })
      .catch(() => {});
    throw error;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

function ascii4(buf, start) {
  return buf.subarray(start, start + 4).toString("latin1");
}

/** Re-queue jobs a previous worker left running when it died. */
async function recoverStaleJobs(deps) {
  const { db, queue } = deps;
  const cutoff = new Date(Date.now() - STALE_JOB_MS);
  const stale = await db.processingJob.findMany({
    where: {
      status: { in: ["QUEUED", "INSPECTING", "EXTRACTING", "IDENTIFYING", "CONVERTING", "VALIDATING"] },
      OR: [{ startedAt: null }, { startedAt: { lt: cutoff } }],
    },
    select: { id: true, status: true, startedAt: true },
  });
  for (const job of stale) {
    log("warn", "recovering stale job", { jobId: job.id, status: job.status });
    await db.processingJob.update({
      where: { id: job.id },
      data: { status: "QUEUED", progress: 0, stage: null, workerId: null },
    });
    await queue.enqueueProcessingJob(job.id);
  }
  return stale.length;
}

async function main() {
  const deps = await loadModules();
  const { queue, converters } = deps;
  await mkdir(WORK_ROOT, { recursive: true });

  const redisUrl = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
  const probed = await converters.probeConverters();
  log("info", "starting", {
    workerId,
    concurrency: CONCURRENCY,
    redisUrl: redisUrl.replace(/\/\/[^@]*@/, "//***@"),
    converters: probed,
  });
  if (!probed.blender && !probed.assimp && !probed.fbx2gltf) {
    log("warn", "No converter binary found — conversion jobs will end NEEDS_MANUAL_ACTION", {});
  }

  const recovered = await recoverStaleJobs(deps);
  if (recovered) log("info", "stale jobs re-queued", { count: recovered });

  const { Worker } = await import("bullmq");
  const worker = new Worker(
    queue.QUEUE_NAME,
    async (bullJob) => processJob(bullJob.data.jobId, deps),
    {
      connection: { url: redisUrl, maxRetriesPerRequest: null },
      concurrency: CONCURRENCY,
      lockDuration: 120_000,
    },
  );

  worker.on("completed", (bullJob) => log("info", "queue job completed", { bullJobId: bullJob.id }));
  worker.on("failed", (bullJob, error) => log("error", "queue job failed", { bullJobId: bullJob?.id, detail: error?.message }));
  worker.on("error", (error) => log("error", "worker error", { detail: error.message }));

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    log("info", "shutting down", { signal });
    await worker.close();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  log("info", "worker ready", { queue: queue.QUEUE_NAME });
}

main().catch((error) => {
  log("error", "fatal", { detail: error?.stack ?? String(error) });
  process.exit(1);
});
