import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Package } from "lucide-react";

import { Badge, FeaturedBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AssetEditForm } from "@/components/admin/asset-edit-form";
import { AssetUploadPanel } from "@/components/admin/asset-upload-panel";
import { PreviewPanel as AssetPreviewPanel } from "@/components/admin/asset-preview-panel";
import AssetViewer from "@/components/asset-viewer-lazy";
import { T } from "@/components/t";
import { DateCell, NoticePanel } from "@/components/admin/admin-ui";
import { guardAdminPage } from "@/lib/page-guard";
import { getStorage, bucketFor } from "@/modules/storage/storage.factory";
import { formatBytes, EMPTY_VALUE } from "@/lib/format";
import { db } from "@/lib/db";

export const metadata = { title: "Asset" };

const FILE_ROLE_TONE = {
  ORIGINAL: "info",
  EXTRACTED: "neutral",
  PREVIEW: "success",
  THUMBNAIL: "neutral",
  MANUAL_PREVIEW: "success",
};

function imageUrl(objectKey) {
  try {
    return getStorage().publicUrl({ key: objectKey, bucket: bucketFor("public") }) ?? null;
  } catch {
    return null;
  }
}

function serialize(value) {
  return JSON.parse(
    JSON.stringify(value, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
}

export default async function AdminAssetDetailPage({ params }) {
  // Server-side page: this IS the top of the data path, so the guard runs
  // before any query. See src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.assets.adminOnly" />}
        message={<T k="admin.assets.adminOnlyMsg" />}
      />
    );
  }

  const { id } = await params;

  const [asset, categories] = await Promise.all([
    db.asset.findUnique({
      where: { id },
      include: {
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        files: { orderBy: { createdAt: "asc" } },
        categories: { select: { category: { select: { id: true, name: true } } } },
        tags: { select: { tag: { select: { id: true, name: true } } } },
        jobs: { orderBy: { createdAt: "desc" }, take: 5, include: { artifacts: { orderBy: { createdAt: "asc" } }, sourceFile: true } },
        packages: { include: { items: true } },
        _count: { select: { favorites: true, downloads: true, orderItems: true } },
      },
    }),
    db.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  if (!asset) notFound();

  const images = asset.images.map((img) => ({ ...img, url: imageUrl(img.objectKey) }));
  const downloadEligible = asset.files.filter((f) => f.isDownloadable).length;
  const packedFileIds = new Set(
    asset.packages.flatMap((pkg) => pkg.items.map((item) => item.fileId)),
  );

  // Newest PREVIEW GLB wins; MANUAL_PREVIEW is the fallback (same contract as
  // the store detail page). This is what the admin 3D viewer renders.
  const previewFile =
    asset.files
      .filter((f) => f.role === "PREVIEW")
      .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0] ??
    asset.files.find((f) => f.role === "MANUAL_PREVIEW") ??
    null;
  const previewUrl = previewFile ? imageUrl(previewFile.objectKey) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/assets"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary"
        >
          <ArrowLeft className="size-3.5" /> <T k="admin.assets.backToList" />
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold tracking-tight text-primary">{asset.name}</h2>
          <StatusBadge status={asset.status} />
          {asset.isFeatured ? <FeaturedBadge /> : null}
        </div>
        <p className="mt-1 font-mono text-xs text-muted">
          /{asset.slug} · <T k="admin.assets.updated" /> <DateCell value={asset.updatedAt} relative />
        </p>
      </div>

      {/* One form island: metadata + images state + Preview Control all live
          inside AssetEditForm so a single Save Changes at the bottom of the
          page commits every editable setting in one request. */}
      <AssetEditForm
        asset={serialize(asset)}
        categories={categories}
        images={images}
        previewUrl={previewUrl}
      />

      <Card>
        <CardHeader
          title={<T k="admin.assets.previewTitle" />}
          description={
            previewUrl ? (
              <T k="admin.assets.previewDescReady" />
            ) : (
              <T k="admin.assets.previewDescPending" />
            )
          }
          actions={<StatusBadge status={asset.previewStatus} />}
        />
        {previewUrl ? (
          <CardBody className="p-0">
            <div className="relative aspect-[4/3] overflow-hidden rounded-b-lg bg-deep">
              <AssetViewer url={previewUrl} />
              <span className="pointer-events-none absolute left-3 top-3 rounded-sm border border-accent/30 bg-background/70 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-accent backdrop-blur-sm">
                <T k="product.live" />
              </span>
            </div>
          </CardBody>
        ) : (
          <CardBody>
            <EmptyState
              icon={Package}
              title={<T k="admin.assets.noPreview" />}
              description={<T k="admin.assets.noPreviewHint" />}
            />
          </CardBody>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AssetUploadPanel assetId={asset.id} />
        <AssetPreviewPanel
          asset={{ id: asset.id, previewStatus: asset.previewStatus }}
          jobs={serialize(
              asset.jobs.map((job) => ({
                id: job.id,
                status: job.status,
                stage: job.stage,
                progress: job.progress,
                attempts: job.attempts,
                maxAttempts: job.maxAttempts,
                errorCode: job.errorCode,
                errorMessage: job.errorMessage,
                sourceKind: job.sourceKind,
                detectedFormat: job.detectedFormat,
                detectedPath: job.detectedPath,
                createdAt: job.createdAt,
                finishedAt: job.finishedAt,
                sourceFile: job.sourceFile
                  ? {
                      id: job.sourceFile.id,
                      extension: job.sourceFile.extension,
                      originalFilename: job.sourceFile.originalFilename,
                      sizeBytes: String(job.sourceFile.sizeBytes),
                    }
                  : null,
                artifacts: (job.artifacts ?? []).map((a) => ({
                  id: a.id,
                  kind: a.kind,
                  objectKey: a.objectKey,
                  metadata: a.metadata,
                  createdAt: a.createdAt,
                })),
              })),
          )}
          imageCount={images.length}
          downloadEligibleCount={downloadEligible}
        />

      </div>

      <Card>
        <CardHeader
          title={<T k="admin.assets.files" />}
          description={
            <T
              k="admin.assets.filesDesc"
              vars={{ files: asset.files.length, downloadable: downloadEligible }}
            />
          }
        />
        {asset.files.length ? (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH>
                  <T k="admin.ui.colFile" />
                </TH>
                <TH>
                  <T k="admin.ui.colRole" />
                </TH>
                <TH>
                  <T k="admin.ui.colType" />
                </TH>
                <TH className="text-right">
                  <T k="admin.ui.colSize" />
                </TH>
                <TH>
                  <T k="admin.ui.colDownload" />
                </TH>
                <TH>
                  <T k="admin.ui.colPackage" />
                </TH>
                <TH>
                  <T k="admin.ui.colAdded" />
                </TH>
              </TR>
            </THead>
            <TBody>
              {asset.files.map((file) => (
                <TR key={file.id}>
                  <TD className="max-w-[22rem]">
                    <span className="block truncate font-mono text-xs text-primary">
                      {file.originalFilename}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] text-muted">
                      {file.bucket}/{file.objectKey}
                    </span>
                  </TD>
                  <TD>
                    <Badge tone={FILE_ROLE_TONE[file.role] ?? "neutral"}>
                      {file.role.toLowerCase().replaceAll("_", " ")}
                    </Badge>
                  </TD>
                  <TD className="uppercase font-mono text-xs">{file.extension}</TD>
                  <TD className="text-right">
                    <span className="font-mono text-xs text-secondary">
                      {formatBytes(file.sizeBytes)}
                    </span>
                  </TD>
                  <TD>
                    <Badge tone={file.isDownloadable ? "success" : "outline"}>
                      {file.isDownloadable ? <T k="admin.ui.yes" /> : <T k="admin.ui.no" />}
                    </Badge>
                  </TD>
                  <TD>
                    <Badge tone={packedFileIds.has(file.id) ? "info" : "outline"}>
                      {packedFileIds.has(file.id) ? <T k="admin.ui.packed" /> : EMPTY_VALUE}
                    </Badge>
                  </TD>
                  <TD>
                    <DateCell value={file.createdAt} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : (
          <CardBody>
            <EmptyState
              icon={Package}
              title={<T k="admin.assets.noFiles" />}
              description={<T k="admin.assets.noFilesHint" />}
              action={
                <Link href="/admin/assets/new" className="text-xs text-accent hover:text-accent-hover">
                  <T k="admin.assets.uploadAnother" />
                </Link>
              }
            />
          </CardBody>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <MiniStat label={<T k="admin.assets.favorites" />} value={asset._count.favorites} />
        <MiniStat label={<T k="admin.assets.downloads" />} value={asset._count.downloads} />
        <MiniStat label={<T k="admin.assets.orderItems" />} value={asset._count.orderItems} />
      </div>
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <Card className="px-4 py-3">
      <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-1 font-mono text-lg text-primary">{value}</p>
    </Card>
  );
}
