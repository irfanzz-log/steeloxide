import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";

import { ADMIN_NAV } from "@/components/nav-config";
import { navIcon } from "@/components/nav-icons";
import { T } from "@/components/t";
import { Price } from "@/components/price";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";

/* --------------------------------------------------------------------------
   Shared presentational helpers for the admin dashboard.
   Server-safe: no hooks, no browser APIs.
-------------------------------------------------------------------------- */

export function SkeletonRows({ rows = 4, cols = 4, className }) {
  return (
    <div className={cn("space-y-2 p-4", className)}>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: cols }, (_, c) => (
            <div key={c} className="skeleton h-3.5 rounded" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function StatSkeleton({ count = 6 }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-lg border border-line bg-surface/70 p-4">
          <div className="skeleton h-2.5 w-16 rounded" />
          <div className="skeleton mt-3 h-6 w-12 rounded" />
          <div className="skeleton mt-2 h-2.5 w-20 rounded" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="divide-y divide-line/70">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <div className="skeleton h-3.5 flex-1 rounded" />
          <div className="skeleton h-3.5 w-16 rounded" />
          <div className="skeleton h-3.5 w-10 rounded" />
        </div>
      ))}
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-5">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="space-y-1.5">
          <div className="skeleton h-2.5 w-20 rounded" />
          <div className="skeleton h-9 w-full rounded" />
        </div>
      ))}
      <div className="skeleton h-9 w-32 rounded" />
    </div>
  );
}

/** Inline page-level error notice (server render path). */
export function NoticePanel({ title, message, tone = "error" }) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-lg border px-4 py-3 text-sm",
        tone === "error" && "banner-error",
        tone === "warning" && "banner-warning",
        tone === "neutral" && "border-line bg-surface text-secondary",
      )}
      role={tone === "error" ? "alert" : "status"}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-medium">{title}</p>
        {message ? <p className="mt-0.5 text-xs opacity-80">{message}</p> : null}
      </div>
    </div>
  );
}

export function StatusCell({ status }) {
  if (!status) return <span className="text-muted">N/A</span>;
  return <StatusBadge status={status} />;
}

export function Money({ amount, currency = "IDR" }) {
  const isFree = Number(amount ?? 0) === 0;
  return (
    <span className={cn("font-mono tabular-nums", isFree ? "text-muted" : "text-primary")}>
      <Price amount={amount} currency={currency} />
    </span>
  );
}

/* PreviewBadge and DateCell live in ./cells.jsx so Client Components can import
   them without pulling in this server-only module. Re-exported here so existing
   imports keep working. Functions that touch the DB/filesystem stay in this file
   and must never be imported from a "use client" module. */
export { PreviewBadge, DateCell } from "./cells";

export function ByteCell({ bytes }) {
  return <span className="font-mono text-xs text-secondary">{formatBytes(bytes)}</span>;
}

export function CategoryChips({ categories, max = 3 }) {
  const list = (categories ?? []).map((c) => c?.category ?? c).filter(Boolean);
  if (!list.length) return <span className="text-xs text-muted">N/A</span>;
  const shown = list.slice(0, max);
  const rest = list.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((c) => (
        <Badge key={c.id ?? c.name} tone="outline">
          {c.name}
        </Badge>
      ))}
      {rest > 0 ? <span className="text-[11px] text-muted">+{rest}</span> : null}
    </div>
  );
}

/** Fallback label keys for ADMIN_NAV entries that carry no `labelKey` yet. */
const NAV_LABEL_KEY = {
  "/admin": "admin.ui.navDashboard",
  "/admin/assets": "admin.ui.navAssets",
  "/admin/assets/new": "admin.ui.navNewAsset",
  "/admin/categories": "admin.ui.navCategories",
  "/admin/tags": "admin.ui.navTags",
  "/admin/orders": "admin.ui.navOrders",
};

/** Overview metric definitions — shared by the dashboard stats island. */
export const OVERVIEW_LINKS = [
  { href: "/admin/assets/new", label: "New asset", labelKey: "admin.ui.navNewAsset" },
  { href: "/admin/assets", label: "All assets", labelKey: "admin.ui.navAssets" },
  { href: "/admin/categories", label: "Categories", labelKey: "admin.ui.navCategories" },
  { href: "/admin/tags", label: "Tags", labelKey: "admin.ui.navTags" },
  { href: "/admin/orders", label: "Orders", labelKey: "admin.ui.navOrders" },
];

export function QuickLinks() {
  return (
    <ul className="space-y-1">
      {ADMIN_NAV.map(({ href, label, labelKey, icon }) => {
        const Icon = navIcon(icon);
        return (
        <li key={href}>
          <Link
            href={href}
            className="group flex items-center justify-between rounded px-2.5 py-1.5 text-sm text-secondary transition-colors hover:bg-elevated hover:text-primary"
          >
            <span className="flex items-center gap-2.5">
              <Icon className="size-4 text-muted group-hover:text-accent" strokeWidth={1.8} />
              <T k={labelKey ?? NAV_LABEL_KEY[href] ?? label} />
            </span>
            <ArrowRight className="size-3.5 text-line-strong group-hover:text-accent" />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}

/** Known extra admin routes that are not part of ADMIN_NAV. */
export const ADMIN_EXTRA_LINKS = OVERVIEW_LINKS.filter(
  (link) => !ADMIN_NAV.some((item) => item.href === link.href),
);
