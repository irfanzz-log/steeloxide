import Link from "next/link";
import { Download, FileArchive, History, Lock } from "lucide-react";
import { db } from "@/lib/db";
import { formatBytes } from "@/lib/format";
import { TimeAgo } from "@/components/time-ago";
import { formatDateTime, resultTone } from "@/lib/account-format";
import { requireAccountUser } from "@/modules/account/account.service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DownloadButton } from "@/components/account/download-button";
import { T } from "@/components/t";

/**
 * Available files: anything the user holds a live grant for, plus the files of
 * free, published assets (mirrors the entitlement rules in
 * modules/downloads/download.service). POST /api/downloads re-authorizes
 * every request, so this list is informational — not a security boundary.
 */
async function listAvailableFiles(user) {
  const isAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";

  const [grants, freeFiles] = await Promise.all([
    db.downloadGrant.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        expiresAt: true,
        reason: true,
        file: {
          select: {
            id: true,
            originalFilename: true,
            extension: true,
            sizeBytes: true,
            isDownloadable: true,
            role: true,
            asset: { select: { name: true, slug: true, status: true } },
          },
        },
      },
    }),
    isAdmin
      ? []
      : db.assetFile.findMany({
          where: {
            isDownloadable: true,
            role: { notIn: ["PREVIEW", "THUMBNAIL", "MANUAL_PREVIEW"] },
            asset: { status: "PUBLISHED", price: 0 },
            packageItems: { some: {} },
          },
          orderBy: { createdAt: "desc" },
          take: 60,
          select: {
            id: true,
            originalFilename: true,
            extension: true,
            sizeBytes: true,
            isDownloadable: true,
            role: true,
            asset: { select: { name: true, slug: true, status: true } },
          },
        }),
  ]);

  const seen = new Set();
  const rows = [];

  for (const grant of grants) {
    const file = grant.file;
    if (!file?.isDownloadable || seen.has(file.id)) continue;
    if (file.asset.status !== "PUBLISHED") continue;
    seen.add(file.id);
    rows.push({
      id: grant.id,
      file,
      reason: grant.reason,
      expiresAt: grant.expiresAt,
    });
  }

  if (isAdmin) {
    const adminFiles = await db.assetFile.findMany({
      where: {
        isDownloadable: true,
        role: { notIn: ["PREVIEW", "THUMBNAIL", "MANUAL_PREVIEW"] },
        asset: { status: "PUBLISHED" },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        originalFilename: true,
        extension: true,
        sizeBytes: true,
        isDownloadable: true,
        role: true,
        asset: { select: { name: true, slug: true, status: true } },
      },
    });
    for (const file of adminFiles) {
      if (seen.has(file.id)) continue;
      seen.add(file.id);
      rows.push({ id: `admin-${file.id}`, file, reason: "ADMIN", expiresAt: null });
    }
  }

  for (const file of freeFiles) {
    if (seen.has(file.id)) continue;
    seen.add(file.id);
    rows.push({ id: `free-${file.id}`, file, reason: "FREE", expiresAt: null });
  }

  return rows;
}

async function listDownloadHistory(userId) {
  return db.downloadLog.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      result: true,
      createdAt: true,
      asset: { select: { name: true, slug: true } },
      file: { select: { id: true, originalFilename: true, extension: true, sizeBytes: true } },
    },
  });
}

/** DownloadLog.result enum → dictionary key (unknown results fall back to raw text). */
const RESULT_KEYS = {
  GRANTED: "member.resultGranted",
  NOT_FOUND: "member.resultNotFound",
  NOT_DOWNLOADABLE: "member.resultNotDownloadable",
  PREVIEW_ONLY: "member.resultPreviewOnly",
  ASSET_UNAVAILABLE: "member.resultAssetUnavailable",
  NOT_IN_PACKAGE: "member.resultNotInPackage",
  NOT_ENTITLED: "member.resultNotEntitled",
  FORBIDDEN: "member.resultForbidden",
};

function FileCell({ file }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm text-primary">{file.originalFilename}</p>
      <p className="mt-0.5 text-xs text-muted">
        <span className="uppercase">{file.extension}</span> · {formatBytes(file.sizeBytes)}
      </p>
    </div>
  );
}

export async function DownloadsContent() {
  const user = await requireAccountUser();
  const [available, history] = await Promise.all([
    listAvailableFiles(user),
    listDownloadHistory(user.id),
  ]);

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader
          title={<T k="member.availableFiles" />}
          description={<T k="member.availableFilesSub" />}
        />
        {available.length ? (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH><T k="member.colFile" /></TH>
                <TH><T k="member.colAsset" /></TH>
                <TH><T k="member.colAccess" /></TH>
                <TH className="text-right"><T k="member.colActions" /></TH>
              </TR>
            </THead>
            <TBody>
              {available.map(({ id, file, reason, expiresAt }) => (
                <TR key={id}>
                  <TD className="max-w-[20rem]">
                    <FileCell file={file} />
                  </TD>
                  <TD className="max-w-[16rem]">
                    <Link
                      href={`/assets/${file.asset.slug}`}
                      className="truncate text-xs text-secondary hover:text-accent"
                    >
                      {file.asset.name}
                    </Link>
                  </TD>
                  <TD>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={reason === "PURCHASE" ? "success" : reason === "ADMIN" ? "info" : "neutral"}>
                        {reason === "PURCHASE" ? (
                          <T k="member.reasonPurchase" />
                        ) : reason === "ADMIN" ? (
                          <T k="member.reasonAdmin" />
                        ) : (
                          <T k="common.free" />
                        )}
                      </Badge>
                      {expiresAt ? (
                        <span className="text-[11px] text-muted">
                          <TimeAgo date={expiresAt} prefixKey="time.untilPrefix" />
                        </span>
                      ) : null}
                    </div>
                  </TD>
                  <TD className="text-right">
                    <DownloadButton fileId={file.id} filename={file.originalFilename} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState
              icon={FileArchive}
              title={<T k="member.noFiles" />}
              description={<T k="member.noFilesHint" />}
              action={
                <Button asChild variant="secondary" size="sm">
                  <Link href="/assets"><T k="member.browseCatalog" /></Link>
                </Button>
              }
            />
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title={<T k="member.history" />} description={<T k="member.historySub" />} />
        {history.length ? (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH><T k="member.colFile" /></TH>
                <TH><T k="member.colAsset" /></TH>
                <TH><T k="member.colResult" /></TH>
                <TH><T k="member.colTime" /></TH>
              </TR>
            </THead>
            <TBody>
              {history.map((row) => (
                <TR key={row.id}>
                  <TD className="max-w-[18rem]">
                    <p className="truncate text-sm text-secondary">{row.file.originalFilename}</p>
                  </TD>
                  <TD className="max-w-[14rem]">
                    <Link
                      href={`/assets/${row.asset.slug}`}
                      className="truncate text-xs text-secondary hover:text-accent"
                    >
                      {row.asset.name}
                    </Link>
                  </TD>
                  <TD>
                    <Badge tone={resultTone(row.result)}>
                      {RESULT_KEYS[row.result] ? (
                        <T k={RESULT_KEYS[row.result]} />
                      ) : (
                        String(row.result).replaceAll("_", " ").toLowerCase()
                      )}
                    </Badge>
                  </TD>
                  <TD className="whitespace-nowrap tabular-nums">{formatDateTime(row.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState
              icon={History}
              title={<T k="member.historyEmpty" />}
              description={<T k="member.historyEmptyHint" />}
            />
          </div>
        )}
      </Card>

      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Lock className="size-3.5" />
        <T k="member.downloadNote" />
        <Link href="/account/orders" className="ml-1 text-accent hover:text-accent-hover">
          <T k="member.needAccess" /> <Download className="inline size-3" />
        </Link>
      </p>
    </div>
  );
}

export function DownloadsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="skeleton h-64 w-full rounded-lg" />
      <div className="skeleton h-56 w-full rounded-lg" />
    </div>
  );
}
