import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getStorage, bucketFor, objectKeys } from "@/modules/storage/storage.factory";

const ALLOWED_PREVIEW_IMAGE = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const ALLOWED_MANUAL_GLB = { glb: "model/gltf-binary" };

/**
 * Fallback path: admin uploads an alternative GLB preview after conversion
 * failed. The original file is untouched; only a new PREVIEW AssetFile is added.
 */
export async function attachManualPreviewFile(actor, assetId, file) {
  const asset = await db.asset.findUnique({ where: { id: assetId }, select: { id: true } });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });

  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  if (!ALLOWED_MANUAL_GLB[ext]) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "Manual 3D preview must be a .glb file.", { status: 422 });
  }
  if (file.size > 100 * 1024 * 1024) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "Preview GLB must be under 100 MB.", { status: 422 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const magic = buffer.length > 12 ? buffer.readUInt32LE(0) : 0;
  if (magic !== 0x46546c67) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "File is not a valid GLB.", { status: 422 });
  }

  const version = await nextVersion(assetId, "PREVIEW");
  const key = objectKeys.preview(assetId, version);
  const storage = getStorage();
  await storage.uploadObject({
    bucket: bucketFor("public"),
    key,
    body: buffer,
    contentType: "model/gltf-binary",
  });

  const record = await db.assetFile.create({
    data: {
      assetId,
      role: "PREVIEW",
      provider: process.env.STORAGE_DRIVER === "r2" ? "R2" : "LOCAL",
      bucket: bucketFor("public"),
      objectKey: key,
      originalFilename: file.name.slice(0, 180),
      mimeType: "model/gltf-binary",
      extension: "glb",
      sizeBytes: BigInt(buffer.length),
      version,
      isDownloadable: false,
    },
  });
  await db.asset.update({ where: { id: assetId }, data: { previewStatus: "READY" } });

  await audit({
    actorId: actor.id,
    action: "asset.preview.upload",
    targetType: "Asset",
    targetId: assetId,
    metadata: { kind: "glb", version },
  });
  return record;
}

/** Fallback path: admin uploads a manual image preview (also used as thumbnail). */
export async function attachManualPreviewImage(actor, assetId, file) {
  const asset = await db.asset.findUnique({ where: { id: assetId }, select: { id: true } });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });

  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  const mime = ALLOWED_PREVIEW_IMAGE[ext];
  if (!mime) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "Preview image must be PNG, JPG or WEBP.", { status: 422 });
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "Preview image must be under 20 MB.", { status: 422 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const version = await nextVersion(assetId, "MANUAL_PREVIEW");
  const key = objectKeys.manualPreview(assetId, version);
  const storage = getStorage();
  await storage.uploadObject({ bucket: bucketFor("public"), key, body: buffer, contentType: mime });

  const [image] = await db.$transaction([
    db.assetImage.updateMany({ where: { assetId }, data: { isPrimary: false } }),
    db.assetImage.create({
      data: { assetId, objectKey: key, mimeType: mime, sortOrder: 0, isPrimary: true },
    }),
  ]);

  await db.assetFile.create({
    data: {
      assetId,
      role: "MANUAL_PREVIEW",
      provider: process.env.STORAGE_DRIVER === "r2" ? "R2" : "LOCAL",
      bucket: bucketFor("public"),
      objectKey: key,
      originalFilename: file.name.slice(0, 180),
      mimeType: mime,
      extension: ext,
      sizeBytes: BigInt(buffer.length),
      version,
      isDownloadable: false,
    },
  });

  if ((await db.asset.findUnique({ where: { id: assetId }, select: { previewStatus: true } })).previewStatus !== "READY") {
    await db.asset.update({ where: { id: assetId }, data: { previewStatus: "MANUAL" } });
  }

  await audit({
    actorId: actor.id,
    action: "asset.preview.image",
    targetType: "Asset",
    targetId: assetId,
    metadata: { version },
  });
  return image;
}

async function nextVersion(assetId, role) {
  const last = await db.assetFile.findFirst({
    where: { assetId, role },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  return (last?.version ?? 0) + 1;
}
