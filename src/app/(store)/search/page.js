import { Suspense } from "react";
import { SearchX } from "lucide-react";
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
  title: "Search",
  description: "Search production-ready 3D assets in the Steel Oxide catalogue.",
};

async function SearchToolbar({ searchParams }) {
  const query = normalizeCatalogQuery(await searchParams);

  const [categories, tags] = await Promise.all([
    categoryFacets(),
    db.tag.findMany({
      // Tag → AssetTag[] is `links` in the Prisma schema, not `assets`.
      where: {
        links: { some: { asset: { status: "PUBLISHED" } } },
      },
      orderBy: { name: "asc" },
      take: 40,
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <CatalogFilters
      basePath="/search"
      current={query}
      categories={categories}
      tags={tags}
      mobile="drawer"
    />
  );
}

async function SearchResults({ searchParams }) {
  const query = normalizeCatalogQuery(await searchParams);
  const term = query.q;

  if (!term) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-surface/40 px-6 py-16 text-center">
        <SearchX className="mx-auto size-6 text-line-strong" />
        <p className="mt-3 text-sm text-secondary"><T k="search.hintEmpty" /></p>
        <p className="mt-1 text-xs text-muted">
          <T k="search.hintSub" />
        </p>
      </div>
    );
  }

  return (
    <>
      <p className="mb-6 text-sm text-secondary">
        Hasil untuk <span className="font-medium text-primary">“{term}”</span>
      </p>
      <AssetResults
        query={query}
        basePath="/search"
        emptyIcon={SearchX}
        emptyTitle={<T k="search.empty" vars={{ q: term }} />}
        emptyDescription={<T k="search.emptyHint" />}
      />
    </>
  );
}

async function SearchTitle({ searchParams }) {
  const { q } = normalizeCatalogQuery(await searchParams);
  return (
    <SectionHeading
      title={q ? `Search: ${q}` : <T k="search.title" />}
      description={<T k="catalog.subtitle" />}
    />
  );
}

function TitleSkeleton() {
  return <div className="skeleton h-6 w-56 rounded" />;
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

export default function SearchPage({ searchParams }) {
  return (
    <main className="mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-10 lg:py-16">
      <Reveal className="mb-6 space-y-3">
        <Badge tone="accent"><T k="search.title" /></Badge>
        <Suspense fallback={<TitleSkeleton />}>
          <SearchTitle searchParams={searchParams} />
        </Suspense>
      </Reveal>

      {/* Same two-column shell as /assets: filters live in a left aside on
          desktop (narrower w-56), and on mobile collapse to a single
          horizontal scrollable filter bar so the grid keeps full width. */}
      <div className="flex flex-col lg:flex-row gap-8 lg:gap-10">
        <aside className="lg:w-56 flex-shrink-0 order-first lg:order-none">
          <Suspense fallback={<ToolbarSkeleton />}>
            <SearchToolbar searchParams={searchParams} />
          </Suspense>
        </aside>

        <div className="flex-1 min-w-0">
          <Suspense fallback={<AssetGridSkeleton count={8} />}>
            <SearchResults searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

