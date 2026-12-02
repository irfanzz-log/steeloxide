import { AssetCardSkeleton } from "@/components/asset-card";
import { T } from "@/components/t";

/** Route-level streaming skeleton for the store — mirrors the catalog layout. */
export default function StoreLoading() {
  return (
    <main className="mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-10 lg:py-16" aria-busy="true">
      <span className="sr-only"><T k="common.loading" /></span>

      <div className="mb-6 space-y-3">
        <div className="skeleton h-4 w-20 rounded" />
        <div className="skeleton h-6 w-52 rounded" />
        <div className="skeleton h-4 w-72 max-w-full rounded" />
      </div>

      <div className="mb-8 flex flex-wrap gap-2">
        <div className="skeleton h-9 w-full rounded sm:w-72" />
        <div className="skeleton h-9 w-28 rounded" />
        <div className="skeleton h-9 w-24 rounded" />
        <div className="skeleton h-9 w-24 rounded" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:grid-cols-5">
        {Array.from({ length: 8 }, (_, i) => (
          <AssetCardSkeleton key={i} />
        ))}
      </div>
    </main>
  );
}
