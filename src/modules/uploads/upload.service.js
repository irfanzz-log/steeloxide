import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { getStorage, bucketFor, objectKeys } from "@/modules/storage/storage.factory";
import { validateUploadDescriptor, MULTIPART_THRESHOLD } from "./upload.validation";

const PART_SIZE = 16 * 1024 * 1024; // 16 MiB parts

/**
 * Step 1 of the smart upload: validate the descriptor, create an UploadSession,
 * and hand back either a presigned single PUT or a multipart session.
 */
export async function initiateUpload(admin, input) {
  const check = validateUploadDescriptor(input);
  if (!check.ok) {
    throw new AppError(check.code, check.message, { status: 422 });
  }

  if (input.assetId) {
    const asset = await db.asset.findUnique({ where: { id: input.assetId }, select: { id: true } });
    if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });
  }

  // Temporary upload key until the asset record exists.
  const stagingId = input.assetId ?? `staging-${randomUUID()}`;
  const key = objectKeys.original(stagingId, check.ext);
  const bucket = bucketFor("private");
  const storage = getStorage();
  const isMultipart = input.size > MULTIPART_THRESHOLD;

  const session = await db.uploadSession.create({
    data: {
      assetId: input.assetId ?? null,
      adminId: admin.id,
      originalFilename: check.safeName,
      extension: check.ext,
      mimeType: input.mimeType || "application/octet-stream",
      expectedSize: BigInt(input.size),
      storageKey: key,
      status: "INITIATED",
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 4),
    },
  });

  if (!isMultipart) {
    const url = await storage.createUploadUrl({
      bucket,
      key,
      contentType: input.mimeType || "application/octet-stream",
      expiresIn: 60 * 30,
    });
    return {
      sessionId: session.id,
      mode: "single",
      uploadUrl: url,
      key,
      bucket,
      headers: { "content-type": input.mimeType || "application/octet-stream" },
    };
  }

  const partCount = Math.ceil(input.size / PART_SIZE);
  const { uploadId } = await storage.createMultipartUpload({
    bucket,
    key,
    contentType: input.mimeType || "application/octet-stream",
  });
  const parts = await storage.createPresignedPartUrls({
    bucket,
    key,
    uploadId,
    partNumbers: Array.from({ length: partCount }, (_, i) => i + 1),
  });

  await db.uploadSession.update({ where: { id: session.id }, data: { uploadId, status: "UPLOADING" } });

  return {
    sessionId: session.id,
    mode: "multipart",
    uploadId,
    key,
    bucket,
    partSize: PART_SIZE,
    url: null,
    parts,
    uploadUrl: (partNumber) => parts.find((p) => p.partNumber === partNumber)?.url,
  };
}

/**
 * Step 2: the browser reports completion. We verify the object in storage,
 * record the AssetFile, and enqueue the ProcessingJob.
 */
export async function completeUpload(admin, sessionId, { parts, checksum, assetId } = {}) {
  const session = await db.uploadSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError(ErrorCodes.NOT_FOUND, "Upload session not found.", { status: 404 });
  if (session.adminId !== admin.id) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Upload session belongs to another user.", { status: 403 });
  }
  if (session.status === "VERIFIED") {
    throw new AppError(ErrorCodes.CONFLICT, "Upload already completed.", { status: 409 });
  }

  const storage = getStorage();
  const bucket = bucketFor("private");

  if (session.uploadId && parts?.length) {
    await storage.completeMultipartUpload({
      bucket,
      key: session.storageKey,
      uploadId: session.uploadId,
      parts,
    });
  }

  const meta = await storage.getObjectMetadata({ bucket, key: session.storageKey });
  if (!meta) {
    await db.uploadSession.update({ where: { id: sessionId }, data: { status: "FAILED" } });
    throw new AppError(ErrorCodes.UPLOAD_FAILED, "Uploaded object was not found in storage.", {
      status: 422,
    });
  }
  if (BigInt(meta.size) !== session.expectedSize) {
    await db.uploadSession.update({ where: { id: sessionId }, data: { status: "FAILED" } });
    throw new AppError(
      ErrorCodes.UPLOAD_FAILED,
      `Uploaded size (${meta.size}) does not match declared size (${session.expectedSize}).`,
      { status: 422 },
    );
  }

  // Verify the checksum against the bytes actually stored (server-side),
  // not only the client-declared value.
  let serverChecksum = null;
  if (checksum) {
    const stored = await storage.downloadObject({ bucket, key: session.storageKey });
    const { createHash } = await import("node:crypto");
    serverChecksum = createHash("sha256").update(stored).digest("hex");
    if (serverChecksum.toLowerCase() !== String(checksum).toLowerCase()) {
      await db.uploadSession.update({ where: { id: sessionId }, data: { status: "FAILED" } });
      throw new AppError(
        ErrorCodes.UPLOAD_FAILED,
        "Stored file checksum does not match the declared checksum. Upload is corrupt.",
        { status: 422 },
      );
    }
  }

  const targetAssetId = assetId ?? session.assetId;
  if (!targetAssetId) {
    throw new AppError(ErrorCodes.VALIDATION, "An assetId is required to attach the file.", {
      status: 422,
    });
  }

  const asset = await db.asset.findUnique({
    where: { id: targetAssetId },
    select: { id: true, name: true },
  });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });

  const result = await db.$transaction(async (tx) => {
    // Replace a previous ORIGINAL for the same asset (keeps the object unique).
    await tx.assetFile.updateMany({
      where: { assetId: targetAssetId, role: "ORIGINAL" },
      data: { role: "EXTRACTED", isDownloadable: false },
    });
    // The storage object key is unique per asset+ext; delete any stale row that
    // still points at the same key (e.g. from an aborted previous upload).
    await tx.assetFile.deleteMany({
      where: { bucket, objectKey: session.storageKey, role: { not: "ORIGINAL" } },
    });

    const file = await tx.assetFile.create({
      data: {
        assetId: targetAssetId,
        role: "ORIGINAL",
        provider: process.env.STORAGE_DRIVER === "r2" ? "R2" : "LOCAL",
        bucket,
        objectKey: session.storageKey,
        originalFilename: session.originalFilename,
        mimeType: session.mimeType,
        extension: session.extension,
        sizeBytes: BigInt(meta.size),
        checksum: serverChecksum ?? checksum ?? null,
        version: 1,
        isDownloadable: false, // enabled only when added to a package
      },
    });

    await tx.uploadSession.update({
      where: { id: sessionId },
      data: { status: "VERIFIED", assetId: targetAssetId },
    });

    await tx.asset.update({
      where: { id: targetAssetId },
      data: { previewStatus: "PROCESSING" },
    });

    const job = await tx.processingJob.create({
      data: { assetId: targetAssetId, sourceFileId: file.id, status: "QUEUED" },
    });

    return { file, job };
  });

  const { enqueueProcessingJob } = await import("@/modules/asset-processing/processing.queue");
  await enqueueProcessingJob(result.job.id);

  return {
    fileId: result.file.id,
    jobId: result.job.id,
    assetId: targetAssetId,
  };
}

export async function abortUpload(admin, sessionId) {
  const session = await db.uploadSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new AppError(ErrorCodes.NOT_FOUND, "Upload session not found.", { status: 404 });
  if (session.adminId !== admin.id) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Upload session belongs to another user.", { status: 403 });
  }
  if (session.uploadId) {
    const storage = getStorage();
    await storage
      .abortMultipartUpload({
        bucket: bucketFor("private"),
        key: session.storageKey,
        uploadId: session.uploadId,
      })
      .catch(() => {});
  }
  await db.uploadSession.update({ where: { id: sessionId }, data: { status: "ABORTED" } });
}
