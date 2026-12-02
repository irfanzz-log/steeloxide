import { Suspense } from "react";
import { Box } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/card";
import { AssetGridSkeleton } from "@/components/store/asset-grid";
import { Reveal } from "@/components/reveal";
import { CatalogFilters } from "@/components/store/catalog-filters";
import { AssetResults, normalizeCatalogQuery } from "@/components/store/asset-results";
import { categoryFacets } from "@/modules/assets/asset.repository";
import { db } from "@/lib/db";
import { T } from "@/components/t";

export const metadata = {
  title: "Asset catalogue",
  description: "Browse ready-to-use 3D models, props, and environment kits with a live WebGL preview.",
};

/**
 * Filter data (categories, tag vocabulary) — runtime DB reads, so it streams
 * behind its own boundary while the page shell stays static.
 */
async function CatalogToolbar({ searchParams }) {
  const query = normalizeCatalogQuery(await searchParams);

  const [categories, tags] = await Promise.all([
    categoryFacets(),
    db.tag.findMany({
      // Tag → AssetTag[] is `links` in the Prisma schema, not `assets`.
      where: { links: { some: { asset: { status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      take: 40,
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <CatalogFilters basePath="/assets" current={query} categories={categories} tags={tags} />
  );
}

async function CatalogResults({ searchParams }) {
  const query = normalizeCatalogQuery(await searchParams);
  return (
    <AssetResults
      query={query}
      basePath="/assets"
      emptyIcon={Box}
      emptyTitle={<T k="catalog.empty" />}
      emptyDescription={<T k="catalog.emptyHint" />}
    />
  );
}

function ToolbarSkeleton() {
  return (
    <div className="no-scrollbar flex flex-row flex-nowrap gap-2 overflow-x-auto pb-1 lg:hidden">
      <div className="skeleton h-9 w-28 shrink-0 rounded" />
      <div className="skeleton h-9 w-24 shrink-0 rounded" />
      <div className="skeleton h-9 w-20 shrink-0 rounded" />
      <div className="skeleton h-9 w-24 shrink-0 rounded" />
    </div>
  );
}

export default function AssetsPage({ searchParams }) {
  return (
    <main className="mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-10 lg:py-16">
      <Reveal className="mb-6 space-y-3">
        <Badge tone="accent"><T k="common.catalogue" /></Badge>
        <SectionHeading
          title={<T k="catalog.title" />}
          description={<T k="catalog.subtitle" />}
        />
      </Reveal>

      <div className="flex flex-col lg:flex-row gap-8 lg:gap-10">
        {/* Left: filter sidebar — narrower (w-56) so the results grid gets the space */}
        <aside className="lg:w-56 flex-shrink-0 order-first lg:order-none">
          <Suspense fallback={<ToolbarSkeleton />}>
            <CatalogToolbar searchParams={searchParams} />
          </Suspense>
        </aside>

        {/* Right: results */}
        <div className="flex-1 min-w-0">
          <Suspense fallback={<AssetGridSkeleton count={8} />}>
            <CatalogResults searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
