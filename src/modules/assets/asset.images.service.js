import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getStorage, bucketFor } from "@/modules/storage/storage.factory";
import { PREVIEW_IMAGE_EXTENSIONS } from "@/modules/uploads/upload.validation";

async function findOwnedImage(assetId, imageId) {
  const image = await db.assetImage.findUnique({ where: { id: imageId } });
  if (!image || image.assetId !== assetId) {
    throw new AppError(ErrorCodes.NOT_FOUND, "Image not found on this asset.", { status: 404 });
  }
  return image;
}

/**
 * Promote one image to Primary. Runs in a transaction so the "exactly one
 * primary" invariant holds even under concurrent requests: every image of the
 * asset is demoted, then the target is promoted.
 */
export async function setPrimaryImage(actor, assetId, imageId) {
  const image = await findOwnedImage(assetId, imageId);
  if (image.isPrimary) return image;

  await db.$transaction([
    db.assetImage.updateMany({ where: { assetId }, data: { isPrimary: false } }),
    db.assetImage.update({ where: { id: imageId }, data: { isPrimary: true } }),
  ]);

  await audit({
    actorId: actor.id,
    action: "asset.image.primary",
    targetType: "Asset",
    targetId: assetId,
    metadata: { imageId, objectKey: image.objectKey },
  });
  return { ...image, isPrimary: true };
}

/**
 * Delete one image: removes the storage object, the AssetImage row, and any
 * AssetFile rows pointing at the same object (manual preview image uploads
 * create both a row and a MANUAL_PREVIEW AssetFile; pipeline thumbnails only
 * create the AssetImage row). If the deleted image was Primary, the first
 * remaining image (lowest sortOrder) is promoted so an asset with images
 * always has exactly one primary.
 *
 * Preview Control: if the admin had pinned this image, the FK is nulled by the
 * DB (onDelete: SetNull) and we explicitly re-point the asset either at the
 * next gallery image (IMAGE) or back to the derived path (AUTO) — the storefront
 * must never be left with a dangling/blank primary preview.
 */
export async function deleteAssetImage(actor, assetId, imageId) {
  const image = await findOwnedImage(assetId, imageId);

  const wasPinned = await db.asset.findFirst({
    where: { id: assetId, primaryPreviewImageId: imageId },
    select: { id: true },
  });

  const [, remainingCount] = await db.$transaction([
    db.assetImage.delete({ where: { id: imageId } }),
    db.assetFile.deleteMany({
      where: { assetId, objectKey: image.objectKey },
    }),
    db.assetImage.count({ where: { assetId } }),
  ]);

  const storage = getStorage();
  await storage.deleteObject({
    bucket: bucketFor("public"),
    key: image.objectKey,
  }).catch(() => {
    // Object may already be gone; row consistency is what matters.
  });

  // Preserve the invariant: if we removed the primary and other images remain,
  // promote the next one.
  if (image.isPrimary && remainingCount > 0) {
    const next = await db.assetImage.findFirst({
      where: { assetId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    if (next) {
      await db.$transaction([
        db.assetImage.updateMany({ where: { assetId }, data: { isPrimary: false } }),
        db.assetImage.update({ where: { id: next.id }, data: { isPrimary: true } }),
      ]);
    }
  }

  // Preview Control repair: only touch it when the deleted image was the pinned
  // one. Deleting an unrelated gallery image must not disturb the admin's choice.
  let previewFallback = null;
  if (wasPinned) {
    if (remainingCount > 0) {
      const replacement = await db.assetImage.findFirst({
        where: { assetId },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
        // No `extension` column on AssetImage — derive it from the object key.
        select: { id: true, mimeType: true, objectKey: true },
      });
      const allowed =
        replacement &&
        (PREVIEW_IMAGE_EXTENSIONS.includes(
          String(replacement.objectKey ?? "").split(".").pop()?.toLowerCase() ?? "",
        ) ||
          ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(
            String(replacement.mimeType ?? "").toLowerCase(),
          ));
      await db.asset.update({
        where: { id: assetId },
        data: allowed
          ? { primaryPreviewType: "IMAGE", primaryPreviewImageId: replacement.id }
          : { primaryPreviewType: "AUTO", primaryPreviewImageId: null },
      });
      previewFallback = allowed ? "IMAGE" : "AUTO";
    } else {
      await db.asset.update({
        where: { id: assetId },
        data: { primaryPreviewType: "AUTO", primaryPreviewImageId: null },
      });
      previewFallback = "AUTO";
    }
  }

  await audit({
    actorId: actor.id,
    action: "asset.image.delete",
    targetType: "Asset",
    targetId: assetId,
    metadata: { imageId, objectKey: image.objectKey, previewFallback },
  });
  return { deleted: imageId, previewFallback };
}