import { getStorage } from "@/modules/storage/storage.factory";

/**
 * Primary preview resolution — THE single source of truth.
 *
 * Every surface that renders an asset's "main media" (homepage rails, catalog
 * cards, search results, favourites, detail cover) calls this. The admin
 * Preview Control writes `primaryPreviewType` + `primaryPreviewImageId`; this
 * function is the only place that interprets them, so a page can never invent
 * its own rule.
 *
 *   AUTO   derived  → converted GLB when the pipeline produced one,
 *                     otherwise the primary/first gallery image.
 *   MODEL  pinned   → the converted GLB; if it is missing (pipeline failed,
 *                     job deleted) we degrade to the gallery image so a card
 *                     is never empty because of a stale admin choice.
 *   IMAGE  pinned   → the chosen AssetImage; if it was deleted the FK is
 *                     nulled by the DB and we degrade to the derived path.
 *
 * Output shape (consumed by CardMedia / AssetGallery):
 *   primaryMediaType : "model" | "image" | "none"
 *   primaryMediaUrl  : resolved URL for the chosen media (or null)
 *   primaryImageUrl  : the best still image (cover fallback, never null-safe)
 *   previewUrl       : GLB URL regardless of the choice — the detail page
 *                      always offers the 3D slide even in IMAGE mode.
 *   thumbnailUrl     : still image used behind/under the model canvas.
 */

/** Newest converted GLB, else a manual GLB preview. Returns the file row. */
export function pickPreviewFile(files = []) {
  return (
    files
      .filter((f) => f.role === "PREVIEW")
      .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0] ??
    files.find((f) => f.role === "MANUAL_PREVIEW") ??
    null
  );
}

/**
 * Pick the still image a card should show. Preference order:
 *   1. the admin-pinned preview image (when it still exists on this asset)
 *   2. the gallery image flagged isPrimary
 *   3. the first image in sort order
 */
export function pickCoverImage(asset = {}) {
  const images = asset.images ?? [];
  if (!images.length) return null;

  const pinnedId = asset.primaryPreviewImageId ?? null;
  if (pinnedId) {
    const pinned = images.find((img) => img.id === pinnedId);
    if (pinned) return pinned;
  }
  return images.find((img) => img.isPrimary) ?? images[0];
}

/**
 * Resolve the media decision for one asset. Pure — no storage access — so it
 * can run on raw Prisma rows as well as on already-mapped payloads.
 */
export function resolvePrimaryMedia(asset = {}) {
  const preview = pickPreviewFile(asset.files ?? []);
  const cover = pickCoverImage(asset);
  const declared = asset.primaryPreviewType ?? "AUTO";

  let mediaType;
  if (declared === "MODEL") mediaType = preview ? "model" : cover ? "image" : "none";
  else if (declared === "IMAGE") mediaType = cover ? "image" : preview ? "model" : "none";
  else mediaType = preview ? "model" : cover ? "image" : "none";

  return {
    declared,
    previewFile: preview,
    coverImage: cover,
    mediaType,
  };
}

/**
 * Rewrite storage keys → public URLs and attach the resolved primary media.
 *
 * Applies to server components only (storage keys never reach the client).
 */
export function attachAssetMedia(assets = []) {
  const storage = getStorage();
  const url = (key) => (key ? (storage.publicUrl({ key }) ?? key) : null);

  return assets.map((asset) => {
    const images = (asset.images ?? []).map((img) => ({
      ...img,
      objectKey: url(img.objectKey) ?? img.objectKey,
    }));
    const { previewFile, coverImage, mediaType, declared } = resolvePrimaryMedia(asset);

    const previewUrl = previewFile ? url(previewFile.objectKey) : null;
    const coverUrl = coverImage ? url(coverImage.objectKey) : null;
    const primaryMediaUrl = mediaType === "model" ? previewUrl : mediaType === "image" ? coverUrl : null;

    return {
      ...asset,
      images,
      previewUrl,
      coverUrl,
      thumbnailUrl: coverUrl,
      primaryPreviewType: declared,
      primaryMediaType: mediaType,
      primaryMediaUrl,
    };
  });
}
