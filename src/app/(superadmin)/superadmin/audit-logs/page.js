import Link from "next/link";
import { Suspense } from "react";
import { Activity } from "lucide-react";

import { Card, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Pagination, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { db } from "@/lib/db";
import { DateCell, NoticePanel, TableSkeleton } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardSuperadminPage } from "@/lib/page-guard";
import { T } from "@/components/t";

export const metadata = { title: "Audit log" };

const PER_PAGE = 50;

const ROLE_LOWER_KEY = {
  MEMBER: "super.role.memberLower",
  ADMIN: "super.role.adminLower",
  SUPERADMIN: "super.role.superadminLower",
};

function pageHref(action, page) {
  const params = new URLSearchParams();
  if (action) params.set("action", action);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/superadmin/audit-logs?${qs}` : "/superadmin/audit-logs";
}

const ACTION_TONE = (action) => {
  if (action.includes("failed") || action.includes("forbidden")) return "error";
  if (action.startsWith("auth.")) return "info";
  if (action.startsWith("user.") || action.startsWith("settings.")) return "warning";
  return "neutral";
};

async function AuditTable({ searchParams }) {
  const viewer = await guardSuperadminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="super.guardTitle" />}
        message={<T k="super.guardBody" />}
      />
    );
  }

  const params = await searchParams;
  const action = typeof params?.action === "string" ? params.action.slice(0, 80) : "";
  const rawPage = Number.parseInt(String(params?.page ?? "1"), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  // Prefix match so "auth." lists every auth event; exact match also works.
  const where = action ? { action: { startsWith: action } } : {};

  let data;
  let counts;
  try {
    const [items, total, byAction] = await Promise.all([
      db.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PER_PAGE,
        take: PER_PAGE,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          metadata: true,
          createdAt: true,
          actor: { select: { email: true, role: true } },
        },
      }),
      db.auditLog.count({ where }),
      db.auditLog.groupBy({
        by: ["action"],
        _count: { _all: true },
        orderBy: { _count: { action: "desc" } },
        take: 12,
      }),
    ]);
    data = { items, total, totalPages: Math.max(1, Math.ceil(total / PER_PAGE)) };
    counts = byAction;
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="super.errAuditLogs" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  if (!data.items.length && !action) {
    return (
      <EmptyState
        icon={Activity}
        title={<T k="super.auditEmpty" />}
        description={<T k="super.auditEmptyHint" />}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          <T
            k={data.total === 1 ? "super.auditCountOne" : "super.auditCountMany"}
            vars={{ n: data.total }}
          />
          {action ? (
            <>
              {" · "}
              <span className="font-mono">{action}*</span>{" "}
              <Link href="/superadmin/audit-logs" className="text-accent hover:underline">
                <T k="super.clearFilter" />
              </Link>
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          {counts.slice(0, 8).map((row) => (
            <Link
              key={row.action}
              href={pageHref(row.action, 1)}
              className={
                row.action === action
                  ? "rounded border border-line-strong bg-elevated px-2 py-0.5 font-mono text-[11px] text-primary"
                  : "rounded border border-line px-2 py-0.5 font-mono text-[11px] text-secondary hover:border-line-strong hover:text-primary"
              }
            >
              {row.action} <span className="text-muted">{row._count._all}</span>
            </Link>
          ))}
        </div>
      </div>

      <Card>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH><T k="super.thTime" /></TH>
              <TH><T k="super.thAction" /></TH>
              <TH><T k="super.thActor" /></TH>
              <TH><T k="super.thTarget" /></TH>
              <TH><T k="super.thDetail" /></TH>
            </TR>
          </THead>
          <TBody>
            {data.items.map((row) => {
              const meta =
                row.metadata && typeof row.metadata === "object"
                  ? Object.entries(row.metadata)
                      .filter(([, v]) => v !== null && v !== undefined)
                      .slice(0, 3)
                      .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                      .join(" ")
                  : "";
              return (
                <TR key={row.id}>
                  <TD className="whitespace-nowrap">
                    <DateCell value={row.createdAt} relative />
                  </TD>
                  <TD>
                    <Badge tone={ACTION_TONE(row.action)}>
                      <span className="font-mono">{row.action}</span>
                    </Badge>
                  </TD>
                  <TD className="max-w-52">
                    <span className="block truncate font-mono text-[11px] text-secondary">
                      {row.actor?.email ?? <T k="super.actorSystem" />}
                    </span>
                    {row.actor?.role ? (
                      <span className="text-[10px] uppercase tracking-wide text-muted">
                        <T k={ROLE_LOWER_KEY[row.actor.role]} />
                      </span>
                    ) : null}
                  </TD>
                  <TD className="max-w-40 truncate font-mono text-[10px] text-muted">
                    {row.targetType ? `${row.targetType}:${row.targetId?.slice(-8) ?? ""}` : "—"}
                  </TD>
                  <TD
                    className="max-w-64 truncate font-mono text-[10px] text-muted"
                    title={meta}
                  >
                    {meta || "—"}
                  </TD>
                </TR>
              );
            })}
            {data.items.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={5} className="py-10 text-center text-sm text-muted">
                  <T k="super.auditNoMatch" />
                </TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      </Card>

      {data.totalPages > 1 ? (
        <div className="flex justify-end">
          <Pagination
            page={page}
            totalPages={data.totalPages}
            onChange={(next) => pageHref(action, next)}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function SuperadminAuditLogsPage({ searchParams }) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="super.auditTitle" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="super.auditSub" />
        </p>
      </div>

      <Suspense
        fallback={
          <Card>
            <TableSkeleton rows={10} />
          </Card>
        }
      >
        <AuditTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
