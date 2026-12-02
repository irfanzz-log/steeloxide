import { formatBytes, formatPrice } from "@/lib/format";

/** Strip internal storage details before sending asset data to the browser. */
export function toPublicAsset(asset, { isFavorite = false, storage } = {}) {
  const previews = asset.files?.filter((f) => f.role === "PREVIEW") ?? [];
  const previewGlb = previews.sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];
  const original = asset.files?.find((f) => f.role === "ORIGINAL");
  const thumb =
    asset.images?.find((i) => i.isPrimary)?.objectKey ?? asset.images?.[0]?.objectKey ?? null;

  return {
    id: asset.id,
    name: asset.name,
    slug: asset.slug,
    shortDescription: asset.shortDescription,
    description: asset.description,
    price: asset.price,
    currency: asset.currency,
    isFree: asset.price === 0,
    isFeatured: asset.isFeatured,
    previewStatus: asset.previewStatus,
    // Public preview GLB only — never the premium original.
    previewUrl: previewGlb && storage ? storage.publicUrl({ key: previewGlb.objectKey }) : null,
    thumbnailUrl: thumb && storage ? storage.publicUrl({ key: thumb }) : thumb,
    format: original?.extension ?? null,
    sizeLabel: original?.sizeBytes ? formatBytes(original.sizeBytes) : null,
    categories: (asset.categories ?? []).map((c) => c.category ?? c),
    tags: (asset.tags ?? []).map((t) => t.tag ?? t),
    stats: {
      favorites: asset._count?.favorites ?? 0,
      downloads: asset._count?.downloads ?? 0,
    },
    isFavorite,
    publishedAt: asset.publishedAt,
  };
}

export function toAdminAssetRow(asset) {
  return {
    id: asset.id,
    name: asset.name,
    slug: asset.slug,
    status: asset.status,
    isFeatured: asset.isFeatured,
    price: asset.price,
    priceLabel: formatPrice(asset.price, asset.currency),
    previewStatus: asset.previewStatus,
    updatedAt: asset.updatedAt,
  };
}
