import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  Activity,
  Boxes,
  CircleDollarSign,
  FileEdit,
  PackageCheck,
  Users,
} from "lucide-react";

import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { hasRole, ROLES } from "@/lib/rbac";
import {
  CategoryChips,
  DateCell,
  Money,
  PreviewBadge,
  QuickLinks,
  StatSkeleton,
  TableSkeleton,
} from "@/components/admin/admin-ui";
import { T } from "@/components/t";
import { dbErrorCode } from "@/components/admin/db-error";
import RevenueDownloads from "@/components/admin/revenue-downloads";
import { guardAdminPage } from "@/lib/page-guard";
import { EMPTY_VALUE } from "@/lib/format";

export const metadata = { title: "Dashboard" };

const RECENT_ASSETS = 6;
const RECENT_ORDERS = 6;

/**
 * Catalog counters. `db` is a live query → must sit inside a Suspense boundary.
 * Falls back to nulls when the database is unreachable so the page still
 * renders its shell instead of a 500.
 */
async function loadCounters() {
  // Authorize before querying. A redirect from the route-group layout does not
  // stop this segment from streaming its RSC payload. See src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) return { ok: false, denied: true };

  try {
    const [totalAssets, published, drafts, archived, users, pendingPayments, revenueAgg] =
      await Promise.all([
        db.asset.count(),
        db.asset.count({ where: { status: "PUBLISHED" } }),
        db.asset.count({ where: { status: "DRAFT" } }),
        db.asset.count({ where: { status: "ARCHIVED" } }),
        db.user.count(),
        db.payment.count({ where: { status: "PENDING", method: "MANUAL" } }),
        db.order.aggregate({ where: { status: "PAID" }, _sum: { total: true } }),
      ]);
    return {
      ok: true,
      totalAssets,
      published,
      drafts,
      archived,
      users,
      pendingPayments,
      revenue: revenueAgg._sum.total ?? 0,
    };
  } catch (error) {
    console.error("[admin] dashboard counters failed", error);
    return { ok: false, error: dbErrorCode(error) };
  }
}

async function loadRecent() {
  // Authorize before querying — see src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) return { ok: false, denied: true, assets: [] };

  try {
    const assets = await db.asset.findMany({
      orderBy: { updatedAt: "desc" },
      take: RECENT_ASSETS,
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        price: true,
        currency: true,
        previewStatus: true,
        updatedAt: true,
        categories: { select: { category: { select: { id: true, name: true } } } },
      },
    });
    return { ok: true, assets };
  } catch (error) {
    console.error("[admin] dashboard recent rows failed", error);
    return { ok: false, error: dbErrorCode(error), assets: [] };
  }
}

async function loadRecentOrders() {
  // Authorize before querying — see src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) return { ok: false, denied: true, orders: [] };

  try {
    const orders = await db.order.findMany({
      orderBy: { createdAt: "desc" },
      take: RECENT_ORDERS,
      select: {
        id: true,
        reference: true,
        status: true,
        total: true,
        currency: true,
        createdAt: true,
        user: { select: { id: true, email: true, name: true } },
      },
    });
    return { ok: true, orders };
  } catch (error) {
    console.error("[admin] dashboard recent orders failed", error);
    return { ok: false, error: dbErrorCode(error), orders: [] };
  }
}

async function StatsGrid() {
  // Guard before querying — the layout redirect does not stop this segment
  // from streaming. See src/lib/page-guard.js.
  const viewer = await guardAdminPage();
  if (!viewer) return null;

  const counters = await loadCounters();

  if (!counters.ok) {
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          "admin.dash.statAssets",
          "admin.dash.statPublished",
          "admin.dash.statDrafts",
          "admin.dash.statUsers",
          "admin.dash.statOrders",
          "admin.dash.statRevenue",
        ].map((key) => (
          <Stat
            key={key}
            label={<T k={key} />}
            value={EMPTY_VALUE}
            hint={<T k="admin.dash.hintUnavailable" />}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Stat
        label={<T k="admin.dash.statAssets" />}
        value={counters.totalAssets}
        hint={<T k="admin.dash.hintArchived" vars={{ n: counters.archived }} />}
        icon={Boxes}
        tone="accent"
      />
      <Stat
        label={<T k="admin.dash.statPublished" />}
        value={counters.published}
        hint={<T k="admin.dash.hintVisible" />}
        icon={PackageCheck}
        tone="success"
      />
      <Stat
        label={<T k="admin.dash.statDrafts" />}
        value={counters.drafts}
        hint={<T k="admin.dash.hintNotPublished" />}
        icon={FileEdit}
      />
      <Stat
        label={<T k="admin.dash.statUsers" />}
        value={counters.users}
        hint={<T k="admin.dash.hintAllAccounts" />}
        icon={Users}
        tone="default"
      />
      <Stat
        label={<T k="admin.dash.statOrders" />}
        value={counters.pendingPayments}
        hint={<T k="admin.dash.hintAwaitingReview" />}
        icon={CircleDollarSign}
      />
      <Stat
        label={<T k="admin.dash.statRevenue" />}
        value={<Money amount={counters.revenue} currency="IDR" />}
        hint={<T k="admin.dash.hintRevenuePaid" />}
        icon={CircleDollarSign}
        tone="success"
      />
    </div>
  );
}

async function RecentAssets() {
  const { assets, ok } = await loadRecent();

  return (
    <Card>
      <CardHeader
        title={<T k="admin.dash.recentAssets" />}
        description={<T k="admin.dash.recentAssetsSub" />}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/assets">
              <T k="admin.dash.viewAll" />
            </Link>
          </Button>
        }
      />
      {!ok ? (
        <CardBody>
          <p className="text-sm text-muted">
            <T k="admin.dash.assetsUnavailable" />
          </p>
        </CardBody>
      ) : (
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
                <T k="admin.ui.colPreview" />
              </TH>
              <TH>
                <T k="admin.ui.colUpdated" />
              </TH>
            </TR>
          </THead>
          <TBody>
            {assets.map((asset) => (
              <TR key={asset.id}>
                <TD>
                  <div className="flex min-w-0 flex-col">
                    <Link
                      href={`/admin/assets/${asset.id}`}
                      className="truncate font-medium text-primary hover:text-accent"
                    >
                      {asset.name}
                    </Link>
                    <span className="mt-0.5 font-mono text-[11px] text-muted">{asset.slug}</span>
                  </div>
                </TD>
                <TD>
                  <StatusBadge status={asset.status} />
                </TD>
                <TD className="text-right">
                  <Money amount={asset.price} currency={asset.currency} />
                </TD>
                <TD>
                  <PreviewBadge status={asset.previewStatus} />
                </TD>
                <TD>
                  <DateCell value={asset.updatedAt} relative />
                </TD>
              </TR>
            ))}
            {assets.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={5} className="py-8 text-center text-sm text-muted">
                  <T k="admin.dash.noAssets" />{" "}
                  <Link href="/admin/assets/new" className="text-accent hover:text-accent-hover">
                    <T k="admin.dash.createFirst" />
                  </Link>
                  .
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

async function RecentOrders() {
  const { orders, ok } = await loadRecentOrders();

  return (
    <Card>
      <CardHeader
        title={<T k="admin.dash.recentOrders" />}
        description={<T k="admin.dash.recentOrdersSub" />}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link href="/admin/orders">
              <T k="admin.dash.viewAll" />
            </Link>
          </Button>
        }
      />
      {!ok ? (
        <CardBody>
          <p className="text-sm text-muted">
            <T k="admin.dash.ordersUnavailable" />
          </p>
        </CardBody>
      ) : (
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH>
                <T k="admin.orders.colReference" />
              </TH>
              <TH>
                <T k="admin.orders.colCustomer" />
              </TH>
              <TH>
                <T k="admin.orders.colStatus" />
              </TH>
              <TH className="text-right">
                <T k="admin.orders.colTotal" />
              </TH>
              <TH>
                <T k="admin.orders.colCreated" />
              </TH>
            </TR>
          </THead>
          <TBody>
            {orders.map((order) => (
              <TR key={order.id}>
                <TD>
                  <Link
                    href={`/admin/orders/${order.id}`}
                    className="font-mono text-[11px] text-accent hover:text-accent-hover"
                  >
                    {order.reference}
                  </Link>
                </TD>
                <TD>
                  <span className="block truncate text-primary">
                    {order.user.name ?? order.user.email}
                  </span>
                </TD>
                <TD>
                  <StatusBadge status={order.status} />
                </TD>
                <TD className="text-right">
                  <Money amount={order.total} currency={order.currency} />
                </TD>
                <TD>
                  <DateCell value={order.createdAt} relative />
                </TD>
              </TR>
            ))}
            {orders.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={5} className="py-8 text-center text-sm text-muted">
                  <T k="admin.dash.noOrders" />
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

/** Role-aware greeting chip — reads cookies, so it lives in its own island. */
async function RoleHint() {
  const user = await getSessionUser();
  if (!user) {
    const { headers } = await import("next/headers");
    const store = await headers();
    const pathname = store.get("x-pathname") ?? store.get("x-invoke-path") ?? "/admin";
    redirect(`/login?next=${encodeURIComponent(pathname)}`);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone="info">
        {user.role === "SUPERADMIN" ? <T k="account.superadmin" /> : <T k="account.admin" />}
      </Badge>
      <span className="text-xs text-muted">
        {user.name ? <T k="admin.dash.signedInAs" vars={{ name: user.name }} /> : user.email}
      </span>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      {/* Static shell */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-primary">
            <T k="admin.dash.title" />
          </h2>
          <p className="mt-1 text-sm text-secondary">
            <T k="admin.dash.subtitle" />
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/admin/assets/new">
            <Activity className="size-4" /> <T k="admin.assets.new" />
          </Link>
        </Button>
      </div>

      <Suspense fallback={<StatSkeleton />}>
        <StatsGrid />
      </Suspense>

      <Suspense
        fallback={
          <Card>
            <CardBody>
              <div className="skeleton h-5 w-48 rounded" />
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="skeleton h-24 rounded-lg" />
                <div className="skeleton h-24 rounded-lg" />
              </div>
            </CardBody>
          </Card>
        }
      >
        <RevenueDownloads />
      </Suspense>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-4">
          <Suspense fallback={<Card><TableSkeleton rows={RECENT_ASSETS} /></Card>}>
            <RecentAssets />
          </Suspense>
          <Suspense fallback={<Card><TableSkeleton rows={RECENT_ORDERS} /></Card>}>
            <RecentOrders />
          </Suspense>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title={<T k="admin.dash.quickLinks" />}
              description={<T k="admin.dash.quickLinksSub" />}
            />
            <CardBody className="p-2">
              <QuickLinks />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={<T k="admin.dash.session" />} />
            <CardBody>
              <Suspense fallback={<div className="skeleton h-5 w-40 rounded" />}>
                <RoleHint />
              </Suspense>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
