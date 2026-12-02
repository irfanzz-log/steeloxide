import { AssetCard, AssetCardSkeleton } from "@/components/asset-card";
import { Reveal } from "@/components/reveal";

/** Responsive catalog grid shared by /assets, /categories/[slug] and /search. */
export function AssetGrid({ assets, favorites = new Set(), className = "" }) {
  return (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:grid-cols-5 ${className}`}>
      {assets.map((asset, i) => (
        <Reveal key={asset.id} delay={(i % 8) * 30}>
          <AssetCard
            asset={asset}
            isFavorite={favorites.has?.(asset.id) ?? false}
          />
        </Reveal>
      ))}
    </div>
  );
}

export function AssetGridSkeleton({ count = 8 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:grid-cols-5">
      {Array.from({ length: count }, (_, i) => (
        <AssetCardSkeleton key={i} />
      ))}
    </div>
  );
}
