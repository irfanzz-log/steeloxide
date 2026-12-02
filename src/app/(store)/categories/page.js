import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState, SectionHeading } from "@/components/ui/card";
import { CatalogFilters } from "@/components/store/catalog-filters";
import { Reveal } from "@/components/reveal";
import { normalizeCatalogQuery } from "@/components/store/asset-results";
import { listCategoryFacets } from "@/modules/assets/asset.repository";
import { db } from "@/lib/db";
import { T } from "@/components/t";

export const metadata = {
  title: "Categories",
  description: "Explore 3D assets by field: props, environments, characters, and more.",
};

/**
 * Filter source data — same shape the /assets sidebar consumes, so the exact
 * same component renders here with no divergence.
 */
async function CategoryToolbar({ searchParams }) {
  const query = normalizeCatalogQuery(await searchParams);

  const [categories, tags] = await Promise.all([
    listCategoryFacets(),
    db.tag.findMany({
      where: { links: { some: { asset: { status: "PUBLISHED" } } } },
      orderBy: { name: "asc" },
      take: 40,
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <CatalogFilters
      basePath="/categories"
      current={query}
      categories={categories}
      tags={tags}
      layout="bar"
      hideCategory
    />
  );
}

/**
 * The category list itself, filtered by the sidebar.
 *
 * Filters describe *assets*, so a category survives a filter when it still
 * contains at least one published asset matching it. The count badge is
 * rendered from the same filtered count so the number always agrees with
 * what the card links to.
 */
async function CategoryList({ searchParams }) {
  const raw = await searchParams;
  const query = normalizeCatalogQuery(raw);
  const categories = await listCategoryFacets(query);

  if (categories.length === 0) {
    return (
      <EmptyState
        icon={Layers}
        title={<T k="category.empty" />}
        description={<T k="catalog.emptyHint" />}
      />
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 xl:grid-cols-4">
      {categories.map((category, i) => {
        const count = category._count?.links ?? 0;
        return (
          <Reveal key={category.id} delay={(i % 8) * 30}>
          <Link
            href={`/categories/${category.slug}`}
            className="group relative flex h-full flex-col justify-between gap-6 rounded-lg border border-line bg-surface p-5 transition-colors hover:border-accent/40 hover:bg-elevated focus-ring"
          >
            <div>
              <div className="flex items-center justify-between">
                <Layers className="size-4 text-muted transition-colors group-hover:text-accent" />
                <span className="font-mono text-[11px] tabular-nums text-muted">
                  {/* The dictionary string already contains the number placeholder:
                      «{n} assets». Interpolating the count here (instead of
                      prefixing it by hand) is what keeps the word order correct
                      in every locale. */}
                  <T k="category.nAssets" vars={{ n: count }} />
                </span>
              </div>
              <h2 className="mt-4 text-sm font-semibold text-primary group-hover:text-accent">
                {category.name}
              </h2>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                {category.description || <T k="catalog.noCategory" />}
              </p>
            </div>
            <span className="flex items-center gap-1 text-[11px] text-secondary group-hover:text-accent">
              <T k="category.browse" /> <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
            </span>
          </Link>
          </Reveal>
        );
      })}
    </div>
  );
}

function CategoryListSkeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-4 rounded-lg border border-line bg-surface p-5">
          <div className="skeleton size-4 rounded" />
          <div className="skeleton h-4 w-32 rounded" />
          <div className="skeleton h-3 w-full rounded" />
        </div>
      ))}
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

export default function CategoriesPage({ searchParams }) {
  return (
    <main className="mx-auto w-full px-4 py-10 sm:px-6 sm:py-14 lg:px-10 lg:py-16">
      <Reveal className="mb-6 space-y-3">
        <Badge tone="accent"><T k="category.browse" /></Badge>
        <SectionHeading
          title={<T k="category.title" />}
          description={<T k="category.subtitle" />}
        />
      </Reveal>

      {/* No aside on the category index: one horizontal filter bar above the
          grid, identical in behaviour to the other catalog pages. The navbar
          search is the only search input. */}
      <div className="mb-8">
        <Suspense fallback={<ToolbarSkeleton />}>
          <CategoryToolbar searchParams={searchParams} />
        </Suspense>
      </div>

      <Suspense fallback={<CategoryListSkeleton />}>
        <CategoryList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
