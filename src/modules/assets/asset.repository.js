import { db } from "@/lib/db";
import { randomUUID } from "node:crypto";

const ASSET_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortDescription: true,
  price: true,
  currency: true,
  status: true,
  isFeatured: true,
  previewStatus: true,
  // Primary preview control — read by attachAssetMedia on every list surface.
  primaryPreviewType: true,
  primaryPreviewImageId: true,
  createdAt: true,
  publishedAt: true,
};

const CARD_INCLUDE = {
  // Same source of truth as the detail gallery: primary first, graceful
  // fallback to the oldest upload when no primary has been chosen yet.
  // The pinned preview image may not be the first row, so the card carries a
  // couple of candidates and pickCoverImage() decides (same rule everywhere).
  images: {
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
    take: 3,
    select: { id: true, objectKey: true, isPrimary: true },
  },
  files: {
    where: { role: { in: ["ORIGINAL", "PREVIEW"] } },
    orderBy: { version: "desc" },
    select: { extension: true, role: true, version: true, objectKey: true, sizeBytes: true },
  },
  categories: { take: 1, select: { category: { select: { name: true, slug: true } } } },
  tags: { take: 4, select: { tag: { select: { id: true, name: true, slug: true } } } },
};

function buildWhere({ q, category, tag, free, price, status = "PUBLISHED" }) {
  const where = { status };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { shortDescription: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { tags: { some: { tag: { name: { contains: q, mode: "insensitive" } } } } },
    ];
  }
  if (category) where.categories = { some: { category: { slug: category } } };
  if (tag) where.tags = { some: { tag: { slug: tag } } };
  if (free === true) where.price = 0;
  if (free === false) where.price = { gt: 0 };
  if (price === "free") where.price = 0;
  if (price === "premium") where.price = { gt: 0 };
  return where;
}

function orderFor(sort) {
  switch (sort) {
    case "popular":
      return [{ favorites: { _count: "desc" } }, { downloads: { _count: "desc" } }, { createdAt: "desc" }];
    case "name":
      return [{ name: "asc" }];
    case "oldest":
      return [{ createdAt: "asc" }];
    case "newest":
    default:
      return [{ publishedAt: "desc" }, { createdAt: "desc" }];
  }
}

export async function listPublicAssets(params = {}) {
  const {
    page = 1,
    perPage = 24,
    sort = "newest",
    ...filters
  } = params;
  const take = Math.min(Math.max(Number(perPage) || 24, 1), 60);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const where = buildWhere(filters);

  const [items, total] = await Promise.all([
    db.asset.findMany({
      where,
      orderBy: orderFor(sort),
      skip,
      take,
      select: { ...ASSET_SELECT, ...CARD_INCLUDE },
    }),
    db.asset.count({ where }),
  ]);

  return { items, total, page: Number(page) || 1, perPage: take, totalPages: Math.ceil(total / take) };
}

export async function listFeaturedAssets(take = 6) {
  return db.asset.findMany({
    where: { status: "PUBLISHED", isFeatured: true },
    orderBy: { publishedAt: "desc" },
    take,
    select: { ...ASSET_SELECT, ...CARD_INCLUDE },
  });
}

/**
 * Hero showcase slides — primary gallery image of each published featured
 * asset (max 7). Used by the homepage hero background slider; returns raw
 * rows, the caller resolves URLs via attachAssetMedia.
 */
export async function listHeroShowcaseAssets(take = 7) {
  return db.asset.findMany({
    where: { status: "PUBLISHED", isFeatured: true, images: { some: {} } },
    orderBy: { publishedAt: "desc" },
    take,
    select: { ...ASSET_SELECT, ...CARD_INCLUDE },
  });
}

export async function listLatestAssets(take = 8) {
  return db.asset.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take,
    select: { ...ASSET_SELECT, ...CARD_INCLUDE },
  });
}

export async function listPopularAssets(take = 8) {
  return db.asset.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ favorites: { _count: "desc" } }, { downloads: { _count: "desc" } }],
    take,
    select: { ...ASSET_SELECT, ...CARD_INCLUDE },
  });
}

export async function getAssetBySlug(slug, { includeDraft = false } = {}) {
  const asset = await db.asset.findUnique({
    where: { slug },
    include: {
      images: {
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        select: { id: true, objectKey: true, isPrimary: true, width: true, height: true },
      },
      files: {
        orderBy: { version: "desc" },
        select: {
          id: true,
          role: true,
          version: true,
          extension: true,
          sizeBytes: true,
          mimeType: true,
          originalFilename: true,
          isDownloadable: true,
          objectKey: true,
        },
      },
      categories: { select: { category: { select: { id: true, name: true, slug: true } } } },
      tags: { select: { tag: { select: { id: true, name: true, slug: true } } } },
      packages: {
        select: {
          id: true,
          name: true,
          items: { select: { file: { select: { id: true, originalFilename: true, sizeBytes: true } } } },
        },
      },
      _count: { select: { favorites: true, downloads: true } },
    },
  });
  if (!asset) return null;
  if (!includeDraft && asset.status !== "PUBLISHED") return null;
  return asset;
}

export async function getAssetById(id) {
  return db.asset.findUnique({
    where: { id },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      files: { orderBy: { createdAt: "asc" } },
      categories: { select: { category: true } },
      tags: { select: { tag: true } },
      packages: { include: { items: { include: { file: true } } } },
      jobs: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
}

export async function categoryFacets() {
  return db.category.findMany({
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      _count: { select: { links: { where: { asset: { status: "PUBLISHED" } } } } },
    },
  });
}

/**
 * Category listing with the catalogue's filter semantics applied.
 *
 * A category has no price or tag of its own, so the filters are expressed as
 * *exists a published asset in this category matching X* — which is exactly
 * what the count badge already means. `q` matches the category's own name,
 * slug or description, since searching "props" should surface the category,
 * not vanish because an asset happens to lack the word.
 *
 * Returns the same shape as categoryFacets() so the card renderer is shared.
 */
export async function listCategoryFacets({
  q = "",
  tag = "",
  price = "",
  sort = "newest",
} = {}) {
  const term = String(q ?? "").trim();
  const tagSlug = String(tag ?? "").trim();

  // Assets inside a category that satisfy the active filters.
  const assetFilter = { status: "PUBLISHED" };
  if (price === "free") assetFilter.price = 0;
  if (price === "premium") assetFilter.price = { gt: 0 };
  if (tagSlug) assetFilter.tags = { some: { tag: { slug: tagSlug } } };

  const where = {
    links: { some: { asset: assetFilter } },
  };

  // Search narrows on the category's own text as well as its matching assets,
  // so a term matches either the taxonomy or the contents of the category.
  if (term) {
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { slug: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
    ];
  }

  const orderBy =
    sort === "name"
      ? { name: "asc" }
      : sort === "popular"
        ? { links: { _count: "desc" } }
        : sort === "oldest"
          ? { createdAt: "asc" }
          : { createdAt: "desc" };

  // Newest/oldest/name are all meaningful for a taxonomy row; `popular` ranks
  // by the number of live assets, which is the only "traffic" a category has.
  const rows = await db.category.findMany({
    where,
    orderBy: sort === "popular" ? [{ links: { _count: "desc" } }, { name: "asc" }] : [orderBy],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      createdAt: true,
      _count: { select: { links: { where: { asset: assetFilter } } } },
    },
  });

  // `popular` needs the filtered count to sort by; the DB can't order by a
  // filtered relation count, so rank in memory using the count we already have.
  if (sort === "popular") {
    rows.sort((a, b) => (b._count?.links ?? 0) - (a._count?.links ?? 0) || a.name.localeCompare(b.name));
  }

  return rows;
}

/** Normalize a raw string into comparable lowercase word tokens (>= 3 chars). */
function keywordsOf(...texts) {
  const words = new Set();
  for (const text of texts) {
    for (const w of String(text ?? "").toLowerCase().split(/[^a-z0-9]+/i)) {
      if (w.length >= 3) words.add(w);
    }
  }
  return words;
}

/**
 * Relevance-based related assets for the detail page (`/assets/[slug]`).
 *
 * Ranking (all filtering done in SQL, scoring in memory over a small pool):
 *   1. shared categories        +3 each
 *   2. shared tags              +2 each
 *   3. shared format extensions +1 each
 *   4. keyword overlap (name / shortDescription / description) +1 each
 * Popularity (favorites + downloads) breaks ties so the grid never looks random.
 *
 * Strategy: one query pulls a bounded candidate pool of published assets that
 * share at least one category, tag, format or keyword with the current asset
 * (OR of the signals), plus a same-category fallback pool if the pool is thin.
 * Current asset is always excluded, results capped at `take` (default 12).
 * Only card fields are selected — no N+1, no full-table scan.
 */
export async function listRelatedAssets(asset, { take = 12 } = {}) {
  if (!asset?.id) return [];
  const limit = Math.min(Math.max(Number(take) || 12, 1), 12);

  const categoryIds = (asset.categories ?? []).map((l) => l.category?.id ?? l.categoryId).filter(Boolean);
  const tagIds = (asset.tags ?? []).map((l) => l.tag?.id ?? l.tagId).filter(Boolean);
  const extensions = [
    ...new Set(
      (asset.files ?? [])
        .filter((f) => f.role === "ORIGINAL" || f.role === "PREVIEW")
        .map((f) => String(f.extension ?? "").toLowerCase())
        .filter(Boolean),
    ),
  ];
  const keywords = keywordsOf(asset.name, asset.shortDescription, asset.description);

  const base = { status: "PUBLISHED", id: { not: asset.id } };
  const signals = [];
  if (categoryIds.length) signals.push({ categories: { some: { categoryId: { in: categoryIds } } } });
  if (tagIds.length) signals.push({ tags: { some: { tagId: { in: tagIds } } } });
  if (extensions.length) {
    signals.push({ files: { some: { role: { in: ["ORIGINAL", "PREVIEW"] }, extension: { in: extensions, mode: "insensitive" } } } });
  }
  for (const kw of keywords) {
    signals.push({
      OR: [
        { name: { contains: kw, mode: "insensitive" } },
        { shortDescription: { contains: kw, mode: "insensitive" } },
        { description: { contains: kw, mode: "insensitive" } },
      ],
    });
  }

  const poolWhere = signals.length
    ? { ...base, OR: signals }
    : { ...base, categories: { some: { categoryId: { in: categoryIds.length ? categoryIds : ["__none__"] } } } };

  const candidates = await db.asset.findMany({
    where: poolWhere,
    orderBy: [
      { favorites: { _count: "desc" } },
      { downloads: { _count: "desc" } },
      { publishedAt: "desc" },
    ],
    take: 120, // bounded scoring pool — never the whole table
    select: {
      ...ASSET_SELECT,
      ...CARD_INCLUDE,
      categories: { select: { categoryId: true, category: { select: { id: true, name: true, slug: true } } } },
      tags: { select: { tagId: true, tag: { select: { id: true, name: true, slug: true } } } },
      _count: { select: { favorites: true, downloads: true } },
    },
  });

  const scored = candidates.map((c) => {
    let score = 0;
    const cCats = new Set((c.categories ?? []).map((l) => l.categoryId));
    const cTags = new Set((c.tags ?? []).map((l) => l.tagId));
    const cExts = new Set(
      (c.files ?? [])
        .filter((f) => f.role === "ORIGINAL" || f.role === "PREVIEW")
        .map((f) => String(f.extension ?? "").toLowerCase()),
    );
    const cKw = keywordsOf(c.name, c.shortDescription, c.description);

    for (const id of categoryIds) if (cCats.has(id)) score += 3;
    for (const id of tagIds) if (cTags.has(id)) score += 2;
    for (const ext of extensions) if (cExts.has(ext)) score += 1;
    for (const kw of keywords) if (cKw.has(kw)) score += 1;

    const popularity = (c._count?.favorites ?? 0) + (c._count?.downloads ?? 0);
    return { asset: c, score, popularity };
  });

  scored.sort((a, b) => b.score - a.score || b.popularity - a.popularity);

  let related = scored.filter((s) => s.score > 0).map((s) => s.asset).slice(0, limit);

  // Fallback: same-category published assets when keyword/tag signals are thin.
  if (related.length < Math.min(limit, 8) && categoryIds.length) {
    const seen = new Set(related.map((a) => a.id));
    seen.add(asset.id);
    const fallback = await db.asset.findMany({
      where: { ...base, categories: { some: { categoryId: { in: categoryIds } } } },
      orderBy: [
        { favorites: { _count: "desc" } },
        { downloads: { _count: "desc" } },
        { publishedAt: "desc" },
      ],
      take: limit * 2,
      select: { ...ASSET_SELECT, ...CARD_INCLUDE, _count: { select: { favorites: true, downloads: true } } },
    });
    for (const f of fallback) {
      if (related.length >= limit) break;
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      related.push(f);
    }
  }

  return related;
}

export async function favoriteIdsFor(userId, assetIds) {
  if (!userId || !assetIds?.length) return new Set();
  const rows = await db.favorite.findMany({
    where: { userId, assetId: { in: assetIds } },
    select: { assetId: true },
  });
  return new Set(rows.map((r) => r.assetId));
}

export async function listFavorites(userId) {
  const rows = await db.favorite.findMany({
    where: { userId, asset: { status: "PUBLISHED" } },
    orderBy: { createdAt: "desc" },
    select: { asset: { select: { ...ASSET_SELECT, ...CARD_INCLUDE } } },
  });
  return rows.map((r) => r.asset);
}

export function newAssetId() {
  return randomUUID().replaceAll("-", "").slice(0, 24);
}
