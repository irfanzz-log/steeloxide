import Link from "next/link";
import { Package } from "lucide-react";

import { FavoriteButton } from "./favorite-button";
import { CardMedia } from "./card-media";
import { FeaturedBadge, FormatBadge, NewBadge } from "@/components/ui/badge";
import { PriceTag } from "./price";
import { cn } from "@/lib/cn";
import { T } from "./t";

/** An asset counts as "new" for two weeks after it is published. */
const NEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function isNewArrival(asset) {
  const stamp = asset.publishedAt ?? asset.createdAt;
  if (!stamp) return false;
  const t = new Date(stamp).getTime();
  return Number.isFinite(t) && Date.now() - t < NEW_WINDOW_MS;
}

/**
 * Catalog card — the one component every asset grid renders (home rails,
 * catalogue, search, favourites, category pages).
 *
 * Media comes from the server resolver (attachAssetMedia): `primaryMediaType`
 * decides model vs. image, so the admin's Preview Control choice is honoured
 * here without any per-page logic. The GLB viewer is never a hard requirement.
 */
export function AssetCard({ asset, isFavorite = false, showFavorite = true, className }) {
  const category = asset.categories?.[0]?.category;
  const formatTag = (asset.files ?? []).find((f) => f.role === "ORIGINAL")?.extension;
  const mediaType = asset.primaryMediaType ?? (asset.previewUrl ? "model" : "image");
  const previewUrl = asset.previewUrl ?? null;
  const thumb = asset.thumbnailUrl ?? asset.coverUrl ?? asset.images?.[0]?.objectKey ?? null;
  const hasMedia = mediaType !== "none" && Boolean(previewUrl || thumb);

  return (
    <div className={cn("group relative", className)}>
      <Link href={`/assets/${asset.slug}`} className="block">
        <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-deep ring-1 ring-transparent transition-all duration-200 group-hover:scale-[1.015] group-hover:ring-accent/40 group-hover:shadow-[0_0_0_1px_rgba(185,255,252,0.25)]">
          {hasMedia ? (
            <div className="size-full transition-transform duration-300 group-hover:scale-[1.02]">
              <CardMedia
                mediaType={mediaType}
                previewUrl={previewUrl}
                thumb={thumb}
                name={asset.name}
              />
            </div>
          ) : (
            <div className="flex size-full items-center justify-center">
              <Package className="size-8 text-line-strong" strokeWidth={1.25} />
            </div>
          )}

          <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            {asset.isFeatured ? <FeaturedBadge variant="overlay" size="xs" /> : null}
            {!asset.isFeatured && isNewArrival(asset) ? <NewBadge size="xs" /> : null}
          </div>

          {/* Format chip moves to the bottom edge so the top row stays for
              status flags only — same slot on every card. */}
          {formatTag ? (
            <div className="pointer-events-none absolute bottom-2 left-2.5">
              <FormatBadge>{formatTag}</FormatBadge>
            </div>
          ) : null}
        </div>
      </Link>

      {showFavorite ? (
        <div className="absolute right-2 top-2 z-10">
          <FavoriteButton assetId={asset.id} initial={isFavorite} compact />
        </div>
      ) : null}

      <div className="space-y-0.5 px-0.5 pt-2.5">
        <div className="flex items-start justify-between gap-2">
          <Link href={`/assets/${asset.slug}`} className="min-w-0">
            <h3 className="truncate text-sm font-medium text-primary group-hover:text-accent">
              {asset.name}
            </h3>
            {category ? <p className="truncate text-xs text-muted">{category.name}</p> : null}
          </Link>
          <PriceTag amount={asset.price} currency={asset.currency} />
        </div>

        {asset.tags?.length ? (
          <div className="flex flex-wrap gap-1">
            {asset.tags.slice(0, 3).map(({ tag }) => (
              <span key={tag.id} className="text-xs text-muted">
                #{tag.name}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AssetCardSkeleton() {
  return (
    <div>
      <div className="skeleton aspect-[4/3] rounded-md" />
      <div className="space-y-2 px-0.5 pt-2.5">
        <div className="skeleton h-3.5 w-3/4 rounded" />
        <div className="skeleton h-3 w-1/3 rounded" />
      </div>
    </div>
  );
}
