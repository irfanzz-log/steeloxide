import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Box, ChevronLeft, Clock, Download, Heart, Package } from "lucide-react";
import { Badge, FeaturedBadge, NewBadge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { FavoriteButton } from "@/components/favorite-button";
import { AssetGallery } from "@/components/store/asset-gallery";
import { resolvePrimaryMedia, pickPreviewFile } from "@/modules/assets/asset.urls";
import { AssetActions } from "@/components/store/asset-actions";
import { getAssetBySlug, favoriteIdsFor, listRelatedAssets } from "@/modules/assets/asset.repository";
import { attachAssetMedia } from "@/modules/assets/asset.urls";
import { AssetGrid, AssetGridSkeleton } from "@/components/store/asset-grid";
import { Reveal } from "@/components/reveal";
import { getStorage } from "@/modules/storage/storage.factory";
import { getSessionUser } from "@/lib/auth";
import { formatBytes, formatDate } from "@/lib/format";
import { Price } from "@/components/price";
import { TimeAgo } from "@/components/time-ago";
import { cn } from "@/lib/cn";
import { T } from "@/components/t";
import { TAttrs } from "@/components/t-attrs";

const PREVIEW_ROLES = new Set(["PREVIEW", "MANUAL_PREVIEW"]);
const HIDDEN_FILE_ROLES = new Set(["PREVIEW", "THUMBNAIL", "MANUAL_PREVIEW"]);

/** True when the asset was published within the last 14 days.
 *  The Date.now() read happens after connection(), so it is request-bound
 *  and excluded from the static prerender shell (no impure render read). */
async function isNewArrival(publishedAt) {
  if (!publishedAt) return false;
  await connection();
  return Date.now() - new Date(publishedAt).getTime() < 14 * 24 * 60 * 60 * 1000;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const asset = await getAssetBySlug(slug);
  if (!asset) return { title: "Asset not found" };

  const title = asset.name;
  const description =
    asset.shortDescription ||
    asset.description?.slice(0, 160) ||
    `${asset.name}. Production-ready 3D asset.`;
  const image = asset.images?.find((img) => img.isPrimary) ?? asset.images?.[0];

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: image ? [{ url: getStorage().publicUrl({ key: image.objectKey }) }] : undefined,
    },
  };
}

function DetailSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="space-y-3">
        <div className="skeleton aspect-[4/3] w-full rounded-lg" />
        <div className="flex gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="skeleton size-16 rounded" />
          ))}
        </div>
      </div>
      <div className="space-y-4">
        <div className="skeleton h-3 w-24 rounded" />
        <div className="skeleton h-7 w-3/4 rounded" />
        <div className="skeleton h-4 w-full rounded" />
        <div className="skeleton h-4 w-5/6 rounded" />
        <div className="skeleton h-10 w-full rounded" />
      </div>
    </div>
  );
}

async function AssetDetail({ params }) {
  const { slug } = await params;
  // Mark request-bound before any impure clock read (Date.now below) so the
  // prerenderer excludes this component from the static shell under PPR.
  await connection();
  const asset = await getAssetBySlug(slug);
  if (!asset) notFound();

  const storage = getStorage();
  const user = await getSessionUser();
  const favorites = await favoriteIdsFor(user?.id, [asset.id]);
  const isFavorite = favorites.has(asset.id);

  // Media
  const images = (asset.images ?? []).map((img) => ({
    ...img,
    objectKey: storage.publicUrl({ key: img.objectKey }) ?? img.objectKey,
  }));

  // Same resolver the cards use — one rule for "what is this asset's media".
  const previewFile = pickPreviewFile(asset.files ?? []);
  const previewUrl = previewFile ? storage.publicUrl({ key: previewFile.objectKey }) : null;
  const { mediaType: primaryMediaType, coverImage } = resolvePrimaryMedia(asset);
  const primaryImageId = coverImage?.id ?? null;

  // Files the customer can actually see/download
  const files = (asset.files ?? []).filter((file) => !HIDDEN_FILE_ROLES.has(file.role));
  const downloadables = files.filter((file) => file.isDownloadable);
  const primaryFile = downloadables.find((file) => file.role === "ORIGINAL") ?? downloadables[0] ?? null;

  const categories = (asset.categories ?? []).map((link) => link.category);
  const tags = (asset.tags ?? []).map((link) => link.tag);
  const formats = [...new Set(downloadables.map((file) => file.extension?.toUpperCase()).filter(Boolean))];
  const category = categories[0];
  // "New arrival" badge: published within the last 14 days. The clock read is
  // request-bound by connection() above, so it is excluded from the static shell.
  const newArrival = await isNewArrival(asset.publishedAt ?? asset.createdAt);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
      {/* Media column */}
      <div className="min-w-0 space-y-6">
        <AssetGallery
          images={images}
          previewUrl={previewUrl}
          name={asset.name}
          primaryMediaType={primaryMediaType}
          primaryImageId={primaryImageId}
        />

        {asset.description ? (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-primary"><T k="product.aboutCard" /></h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-secondary">
              {asset.description}
            </p>
          </section>
        ) : null}

        {files.length > 0 ? (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-primary"><T k="product.filesIncluded" /></h2>
            <Card>
              <ul className="divide-y divide-line">
                {files.map((file) => (
                  <li key={file.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Package className="size-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-xs text-secondary">
                      {file.originalFilename}
                    </span>
                    {file.role !== "ORIGINAL" ? (
                      <Badge tone="outline">{String(file.role).replaceAll("_", " ").toLowerCase()}</Badge>
                    ) : null}
                    <Badge tone="format" className="uppercase">
                      {file.extension}
                    </Badge>
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-muted">
                      {formatBytes(file.sizeBytes)}
                    </span>
                    {file.isDownloadable ? (
                      <TAttrs keys={{ "aria-label": "product.downloadable" }}>
                        <Download className="size-3.5 shrink-0 text-success" />
                      </TAttrs>
                    ) : (
                      <span className="size-3.5 shrink-0" aria-hidden />
                    )}
                  </li>
                ))}
              </ul>
            </Card>
            {formats.length > 0 ? (
              <p className="text-[11px] text-muted">
                <T k="product.formatsAvailable" vars={{ list: formats.join(" · ") }} />
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      {/* Purchase column */}
      <aside className="space-y-4 lg:sticky lg:top-20">
        <div className="space-y-3">
          <nav className="flex flex-wrap items-center gap-1 text-[11px] text-muted">
            <Link href="/assets" className="hover:text-primary">
              <T k="common.asset" />
            </Link>
            {category ? (
              <>
                <span aria-hidden>/</span>
                <Link href={`/categories/${category.slug}`} className="hover:text-primary">
                  {category.name}
                </Link>
              </>
            ) : null}
          </nav>

          <div className="flex items-start justify-between gap-3">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-primary">
              {asset.name}
            </h1>
            <FavoriteButton assetId={asset.id} initial={isFavorite} />
          </div>

          {asset.shortDescription ? (
            <p className="text-sm leading-relaxed text-secondary">{asset.shortDescription}</p>
          ) : null}

          <div className="flex flex-wrap gap-1.5">
            {asset.isFeatured ? <FeaturedBadge /> : null}
            {!asset.isFeatured && newArrival ? <NewBadge variant="plain" /> : null}
            {formats.map((format) => (
              <Badge key={format} tone="outline">
                {format}
              </Badge>
            ))}
          </div>
        </div>

        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-muted"><T k="product.price" /></p>
                <p className="mt-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center rounded-[4px] px-2.5 py-1 text-xl font-semibold tabular-nums leading-none text-white",
                    )}
                  >
                    <Price amount={asset.price} currency={asset.currency} />
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted">
                <span className="flex items-center gap-1">
                  <Heart className="size-3" /> {asset._count?.favorites ?? 0}
                </span>
                <span className="flex items-center gap-1">
                  <Download className="size-3" /> {asset._count?.downloads ?? 0}
                </span>
              </div>
            </div>

            <AssetActions
              assetId={asset.id}
              price={asset.price}
              currency={asset.currency}
              fileId={primaryFile?.id ?? null}
              signedIn={Boolean(user)}
              returnPath={`/assets/${asset.slug}`}
            />

            <div className="space-y-1.5 border-t border-line pt-3 text-[11px] text-muted">
              <p className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Clock className="size-3" /> <T k="product.publishedLabel" />
                </span>
                <span className="font-mono text-secondary">
                  {asset.publishedAt ? formatDate(asset.publishedAt) : <TimeAgo date={asset.createdAt} />}
                </span>
              </p>
              {downloadables.length > 0 ? (
                <p className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <Package className="size-3" /> <T k="product.fileLabel" />
                  </span>
                  <span className="font-mono text-secondary">
                    {downloadables.length} · {formatBytes(downloadables.reduce((sum, f) => sum + Number(f.sizeBytes ?? 0), 0))}
                  </span>
                </p>
              ) : null}
              {!previewUrl ? (
                <p className="rounded border border-line bg-elevated/60 px-2.5 py-2 leading-relaxed">
                  <T k="product.previewPendingHint" />
                </p>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {categories.length > 0 || tags.length > 0 ? (
          <Card>
            <CardBody className="space-y-3">
              {categories.length > 0 ? (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted"><T k="product.category" /></p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {categories.map((cat) => (
                      <Link key={cat.id} href={`/categories/${cat.slug}`}>
                        <Badge tone="category">{cat.name}</Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
              {tags.length > 0 ? (
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-muted"><T k="product.tag" /></p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <Link key={tag.id} href={`/assets?tag=${encodeURIComponent(tag.slug)}`}>
                        <Badge tone="outline">#{tag.name}</Badge>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardBody>
          </Card>
        ) : null}

        <Link
          href="/assets"
          className="inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-primary"
        >
          <ChevronLeft className="size-3.5" /> <T k="product.backToCatalog" />
        </Link>
      </aside>
    </div>
  );
}

async function DetailShellHeader({ params }) {
  const { slug } = await params;
  const asset = await getAssetBySlug(slug);
  if (!asset) notFound();

  return (
    <div className="mb-6 flex items-center gap-2 text-xs text-muted">
      <Box className="size-3.5" />
      <span className="font-mono uppercase tracking-wider"><T k="common.asset" /></span>
      <span aria-hidden>/</span>
      <span className="truncate text-secondary">{asset.name}</span>
    </div>
  );
}

async function RelatedAssets({ asset, userId }) {
  const related = await listRelatedAssets(asset, { take: 12 });
  if (!related.length) return null;

  const withMedia = attachAssetMedia(related);
  const favIds = await favoriteIdsFor(userId, withMedia.map((a) => a.id));

  return (
    <Reveal as="section" className="mt-14 border-t border-line pt-8" aria-labelledby="related-assets">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 id="related-assets" className="text-lg font-semibold tracking-tight text-primary">
            <T k="product.similar" />
          </h2>
          <p className="mt-1 text-sm text-muted">
            <T k="product.similarSub" />
          </p>
        </div>
        <Link
          href="/assets"
          className="shrink-0 text-xs text-muted transition-colors hover:text-primary"
        >
          <T k="home.viewAll" />
        </Link>
      </div>
      <AssetGrid assets={withMedia} favorites={favIds} />
    </Reveal>
  );
}

function RelatedAssetsSkeleton() {
  return (
    <section className="mt-14 border-t border-line pt-8">
      <div className="mb-5 space-y-2">
        <div className="skeleton h-5 w-40 rounded" />
        <div className="skeleton h-4 w-64 rounded" />
      </div>
      <AssetGridSkeleton count={8} />
    </section>
  );
}

export default function AssetPage({ params }) {
  return (
    <main className="mx-auto w-full px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
      <Suspense fallback={<div className="mb-6 skeleton h-3 w-40 rounded" />}>
        <DetailShellHeader params={params} />
      </Suspense>
      <Suspense fallback={<DetailSkeleton />}>
        <AssetDetail params={params} />
      </Suspense>
      <Suspense fallback={<RelatedAssetsSkeleton />}>
        <RelatedAssetsSection params={params} />
      </Suspense>
    </main>
  );
}

/** Streams the related grid separately so the detail payload is not blocked. */
async function RelatedAssetsSection({ params }) {
  const { slug } = await params;
  const asset = await getAssetBySlug(slug);
  if (!asset) return null;
  const user = await getSessionUser();
  return <RelatedAssets asset={asset} userId={user?.id} />;
}
