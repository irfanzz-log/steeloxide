import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Box, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/card";
import { AssetGridSkeleton } from "@/components/store/asset-grid";
import { Reveal } from "@/components/reveal";
import { CatalogFilters } from "@/components/store/catalog-filters";
import { AssetResults, normalizeCatalogQuery } from "@/components/store/asset-results";
import { categoryFacets } from "@/modules/assets/asset.repository";
import { db } from "@/lib/db";
import { T } from "@/components/t";

async function findCategory(slug) {
  return db.category.findUnique({
    where: { slug },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: { select: { links: { where: { asset: { status: "PUBLISHED" } } } } },
    },
  });
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) return { title: "Category not found" };
  return {
    title: category.name,
    description: category.description || `${category.name} assets on the Steel Oxide catalogue.`,
  };
}

/** Header data — the only place params are awaited, behind Suspense. */
async function CategoryHeader({ params }) {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) notFound();

  return (
    <Reveal className="mb-8 space-y-3">
      <Link
        href="/categories"
        className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-primary"
      >
        <ChevronLeft className="size-3.5" /> <T k="category.allAssets" />
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent"><T k="category.nAssets" vars={{ n: category._count.links }} /></Badge>
        <Badge tone="outline">/categories/{category.slug}</Badge>
      </div>
      <SectionHeading
        title={category.name}
        description={category.description || <T k="category.emptyHint" />}
      />
    </Reveal>
  );
}

async function CategoryFilters({ params, searchParams }) {
  const [{ slug }, rawSearchParams] = await Promise.all([params, searchParams]);
  const query = normalizeCatalogQuery(rawSearchParams, { lockCategory: slug });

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

  const visibleCategories = categories.filter((c) => c.slug !== slug);

  return (
    <CatalogFilters
      basePath={`/categories/${slug}`}
      current={{ ...query, category: "" }}
      categories={visibleCategories}
      tags={tags}
      fixed={{ category: slug }}
      layout="bar"
    />
  );
}

async function CategoryResults({ params, searchParams }) {
  const [{ slug }, rawSearchParams] = await Promise.all([params, searchParams]);
  const query = normalizeCatalogQuery(rawSearchParams, { lockCategory: slug });

  return (
    <AssetResults
      query={query}
      basePath={`/categories/${slug}`}
      emptyIcon={Box}
      emptyTitle={<T k="category.empty" />}
      emptyDescription={<T k="category.emptyHint" />}
    />
  );
}

function HeaderSkeleton() {
  return (
    <div className="mb-8 space-y-3">
      <div className="skeleton h-3 w-24 rounded" />
      <div className="skeleton h-3.5 w-20 rounded" />
      <div className="skeleton h-6 w-56 rounded" />
      <div className="skeleton h-4 w-80 max-w-full rounded" />
    </div>
  );
}

function ToolbarSkeleton() {
  return (
    <div className="flex flex-wrap gap-2">
      <div className="skeleton h-9 w-36 rounded" />
      <div className="skeleton h-9 w-32 rounded" />
      <div className="skeleton h-9 w-32 rounded" />
      <div className="skeleton h-9 w-32 rounded" />
    </div>
  );
}

export default function CategoryPage({ params, searchParams }) {
  return (
    <main className="mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-10 lg:py-16">
      <Suspense fallback={<HeaderSkeleton />}>
        <CategoryHeader params={params} />
      </Suspense>

      {/* No aside on category pages: a single horizontal filter bar above the
          grid — the same CatalogFilters component in "bar" mode, so there is
          no overlapping sidebar and the navbar search stays the only search. */}
      <div className="mb-8">
        <Suspense fallback={<ToolbarSkeleton />}>
          <CategoryFilters params={params} searchParams={searchParams} />
        </Suspense>
      </div>

      <Suspense fallback={<AssetGridSkeleton count={8} />}>
        <CategoryResults params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
