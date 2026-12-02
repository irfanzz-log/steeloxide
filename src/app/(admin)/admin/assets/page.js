import Link from "next/link";
import { Suspense } from "react";
import { Boxes, Plus } from "lucide-react";

import { Card, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Pagination,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import {
  CategoryChips,
  DateCell,
  Money,
  NoticePanel,
  PreviewBadge,
  StatusCell,
  TableSkeleton,
} from "@/components/admin/admin-ui";
import { T } from "@/components/t";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardAdminPage } from "@/lib/page-guard";
import { AssetStatusFilter } from "@/components/admin/asset-status-filter";
import { AssetSearchBar } from "@/components/admin/asset-search-bar";

export const metadata = { title: "Assets" };

const PER_PAGE = 25;
const STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"];
const STATUS_LABEL_KEY = {
  DRAFT: "common.draft",
  PUBLISHED: "common.published",
  ARCHIVED: "common.archived",
};
const FILTER_OPTIONS = [{ value: "", labelKey: "admin.assets.filterAll" }].concat(
  STATUSES.map((s) => ({ value: s, labelKey: STATUS_LABEL_KEY[s] })),
);

async function loadAssets(status, search, page) {
  // Authorize before querying — see src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) return { denied: true, items: [], total: 0, totalPages: 1 };

  const where = {
    ...(status ? { status } : {}),
    ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
  };
  const skip = (page - 1) * PER_PAGE;
  const [items, total] = await Promise.all([
    db.asset.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take: PER_PAGE,
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        price: true,
        currency: true,
        previewStatus: true,
        isFeatured: true,
        updatedAt: true,
        categories: { select: { category: { select: { id: true, name: true } } } },
      },
    }),
    db.asset.count({ where }),
  ]);
  return { items, total, totalPages: Math.max(1, Math.ceil(total / PER_PAGE)) };
}

function pageHref(status, search, page) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (search) params.set("search", search);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/admin/assets?${qs}` : "/admin/assets";
}

async function AssetsTable({ searchParams }) {
  const params = await searchParams;
  const rawStatus = typeof params?.status === "string" ? params.status.toUpperCase() : "";
  const status = STATUSES.includes(rawStatus) ? rawStatus : "";
  const search = typeof params?.search === "string" ? params.search : "";
  const rawPage = Number.parseInt(String(params?.page ?? "1"), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  let data;
  try {
    data = await loadAssets(status, search, page);
  } catch (error) {
    const code = dbErrorCode(error);
    return (
      <NoticePanel
        title={<T k="admin.assets.loadFailed" />}
        message={dbErrorMessage(code)}
      />
    );
  }

  if (data.denied) {
    return (
      <NoticePanel
        title={<T k="admin.assets.adminOnly" />}
        message={<T k="admin.assets.adminOnlyMsg" />}
      />
    );
  }

  if (!data.items.length && !status && !search && page === 1) {
    return (
      <EmptyState
        icon={Boxes}
        title={<T k="admin.assets.empty" />}
        description={<T k="admin.assets.emptyHint" />}
        action={
          <Button asChild size="sm">
            <Link href="/admin/assets/new">
              <Plus className="size-4" /> <T k="admin.assets.new" />
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>
                <T k="admin.ui.colName" />
              </TH>
              <TH>
                <T k="admin.ui.colStatus" />
              </TH>
              <TH className="text-right">
                <T k="admin.ui.colPrice" />
              </TH>
              <TH>
                <T k="admin.ui.colCategory" />
              </TH>
              <TH>
                <T k="admin.ui.colPreview" />
              </TH>
              <TH>
                <T k="admin.ui.colUpdated" />
              </TH>
            </TR>
          </THead>
          <TBody>
            {data.items.map((asset) => (
              <TR key={asset.id}>
                <TD>
                  <Link
                    href={`/admin/assets/${asset.id}`}
                    className="flex min-w-0 flex-col group"
                  >
                    <span className="flex items-center gap-2 truncate font-medium text-primary group-hover:text-accent">
                      {asset.name}
                      {asset.isFeatured ? (
                        <span className="rounded-sm border border-line-strong bg-elevated px-1 text-[10px] font-medium text-primary">
                          <T k="common.featured" />
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 font-mono text-[11px] text-muted">/{asset.slug}</span>
                  </Link>
                </TD>
                <TD>
                  <StatusCell status={asset.status} />
                </TD>
                <TD className="text-right">
                  <Money amount={asset.price} currency={asset.currency} />
                </TD>
                <TD>
                  <CategoryChips categories={asset.categories} />
                </TD>
                <TD>
                  <PreviewBadge status={asset.previewStatus} />
                </TD>
                <TD>
                  <DateCell value={asset.updatedAt} relative />
                </TD>
              </TR>
            ))}
            {data.items.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={6} className="py-10 text-center text-sm text-muted">
                  <T k="admin.assets.noMatch" />
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          <T k="admin.assets.count" vars={{ n: data.total }} />
          {status ? (
            <>
              {" · "}
              <T k={STATUS_LABEL_KEY[status]} />
            </>
          ) : null}
          {search ? (
            <>
              {status ? "" : ""}
            </>
          ) : null}
        </p>
        <Pagination
          page={page}
          totalPages={data.totalPages}
          onChange={(next) => pageHref(status, search, next)}
        />
      </div>
    </div>
  );
}

function FilterSkeleton() {
  return (
    <div className="flex gap-2">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="skeleton h-8 w-24 rounded" />
      ))}
    </div>
  );
}

/**
 * The status filter is driven by searchParams, which is runtime data.
 * It is rendered by a small async client island so the filter row can appear
 * while the table's own Suspense boundary streams.
 */
async function FilterRow({ searchParams }) {
  const params = await searchParams;
  const rawStatus = typeof params?.status === "string" ? params.status.toUpperCase() : "";
  const status = STATUSES.includes(rawStatus) ? rawStatus : "";
  return <AssetStatusFilter value={status} options={FILTER_OPTIONS} />;
}

async function SearchBarRow({ searchParams }) {
  const params = await searchParams;
  const currentSearch = typeof params?.search === "string" ? params.search : "";
  return <AssetSearchBar currentSearch={currentSearch} />;
}

export default function AdminAssetsPage({ searchParams }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-primary">
            <T k="admin.assets.title" />
          </h2>
          <p className="mt-1 text-sm text-secondary">
            <T k="admin.assets.subtitle" />
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
          <Suspense fallback={<FilterSkeleton />} className="w-full">
            <SearchBarRow searchParams={searchParams} />
          </Suspense>
          <Button asChild size="sm" className="w-full shrink-0 sm:w-auto">
            <Link href="/admin/assets/new">
              <Plus className="size-4" /> <T k="admin.assets.new" />
            </Link>
          </Button>
          <Suspense fallback={<FilterSkeleton />}>
            <FilterRow searchParams={searchParams} />
          </Suspense>
        </div>
      </div>

      <Suspense fallback={<Card><TableSkeleton rows={8} /></Card>}>
        <AssetsTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
