import { EmptyState } from "@/components/ui/card";
import { AssetGrid } from "@/components/store/asset-grid";
import { Pagination } from "@/components/store/pagination";
import { favoriteIdsFor, listPublicAssets } from "@/modules/assets/asset.repository";
import { attachAssetMedia } from "@/modules/assets/asset.urls";
import { T } from "@/components/t";

const SORT_VALUES = new Set(["newest", "popular", "name", "oldest"]);
const PRICE_VALUES = new Set(["free", "premium"]);

/** Collapse Next's `string | string[] | undefined` search params into plain strings. */
function single(value) {
  if (Array.isArray(value)) return value[0] ?? "";
  return typeof value === "string" ? value.trim() : "";
}

/** Accepts anything shaped like a Prisma/JSON category row; only needs name+slug. */
export function facetsFrom(rows = []) {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? null,
    _count: { links: row._count?.links ?? 0 },
  }));
}

export function normalizeCatalogQuery(searchParams = {}, { lockCategory } = {}) {
  const pageNumber = Number.parseInt(single(searchParams.page), 10);
  const sort = single(searchParams.sort);
  const price = single(searchParams.price);
  const category = lockCategory ?? single(searchParams.category);
  return {
    q: single(searchParams.q).slice(0, 100),
    category,
    tag: single(searchParams.tag),
    sort: SORT_VALUES.has(sort) ? sort : "newest",
    price: PRICE_VALUES.has(price) ? price : "",
    page: Number.isFinite(pageNumber) && pageNumber > 0 ? pageNumber : 1,
  };
}

/** Filters with default/empty values dropped — ready to go back in a query string. */
export function compactQuery(query) {
  const out = {};
  for (const [key, value] of Object.entries(query)) {
    if (value === "" || value === undefined || value === null) continue;
    if (key === "sort" && value === "newest") continue;
    if (key === "page" && value === 1) continue;
    out[key] = value;
  }
  return out;
}

/** Swap storage keys for public URLs on every thumbnail + expose the preview GLB. */
export function attachThumbnails(assets) {
  return attachAssetMedia(assets);
}

/** Session-derived — returns an empty Set for signed-out visitors. */
export async function getFavoriteIds(assetIds) {
  if (!assetIds?.length) return new Set();
  const { getSessionUser } = await import("@/lib/auth");
  const user = await getSessionUser();
  if (!user) return new Set();
  return favoriteIdsFor(user.id, assetIds);
}

/**
 * Fetch + render one catalog page. Call inside a <Suspense> boundary on every
 * page that uses it, so nothing here runs during the static prerender.
 */
export async function AssetResults({
  query,
  basePath,
  emptyIcon: EmptyIcon,
  emptyTitle,
  emptyDescription,
}) {
  const { q, category, tag, sort, price, page } = query;
  const result = await listPublicAssets({
    page,
    perPage: 24,
    sort,
    q: q || undefined,
    category: category || undefined,
    tag: tag || undefined,
    price: price || undefined,
  });

  if (result.items.length === 0) {
    return (
      <EmptyState
        icon={EmptyIcon}
        title={emptyTitle ?? <T k="catalog.empty" />}
        description={emptyDescription ?? <T k="catalog.emptyHint" />}
      />
    );
  }

  const [items, favorites] = await Promise.all([
    Promise.resolve(attachThumbnails(result.items)),
    getFavoriteIds(result.items.map((a) => a.id)),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-muted">
          <span className="font-mono text-secondary tabular-nums">{result.total}</span>{" "}
          <T k="catalog.results" />
        </p>
        <p className="font-mono text-[11px] text-muted">
          <T k="catalog.page" vars={{ page: result.page, total: Math.max(result.totalPages, 1) }} />
        </p>
      </div>
      <AssetGrid assets={items} favorites={favorites} />
      <Pagination
        page={result.page}
        totalPages={result.totalPages}
        basePath={basePath}
        query={compactQuery(query)}
      />
    </div>
  );
}
