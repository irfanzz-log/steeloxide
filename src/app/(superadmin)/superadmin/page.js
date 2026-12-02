import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Activity, ShieldAlert, Users } from "lucide-react";

import { Card, CardBody, CardHeader, Stat } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { db } from "@/lib/db";
import { DateCell, NoticePanel, StatSkeleton, TableSkeleton } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardSuperadminPage } from "@/lib/page-guard";
import { T } from "@/components/t";

export const metadata = { title: "Overview" };

async function StatsIsland() {
  // Authorize before querying: see src/lib/page-guard.js for why a layout
  // redirect is not enough.
  const viewer = await guardSuperadminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="super.guardTitle" />}
        message={<T k="super.guardBody" />}
      />
    );
  }

  // Date.now() is an unstable value; await the request first so these counters
  // are computed at request time instead of during prerendering.
  await connection();

  let counts;
  try {
    const [members, admins, superadmins, disabled, recent] = await Promise.all([
      db.user.count({ where: { role: "MEMBER" } }),
      db.user.count({ where: { role: "ADMIN" } }),
      db.user.count({ where: { role: "SUPERADMIN" } }),
      db.user.count({ where: { isActive: false } }),
      // The 7-day window is evaluated in Postgres so no impure JS clock call
      // happens during render (react-hooks/purity).
      db.$queryRaw`SELECT count(*)::int AS n FROM "AuditLog" WHERE "createdAt" > now() - interval '7 days'`,
    ]);
    counts = {
      members,
      admins,
      superadmins,
      disabled,
      audit7d: recent?.[0]?.n ?? 0,
    };
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="super.errCounts" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <Stat
        label={<T k="super.role.member" />}
        value={counts.members}
        icon={Users}
        tone="accent"
      />
      <Stat
        label={<T k="super.role.admin" />}
        value={counts.admins}
        icon={ShieldAlert}
        tone="accent"
      />
      <Stat
        label={<T k="super.role.superadmin" />}
        value={counts.superadmins}
        icon={ShieldAlert}
        tone="warning"
      />
      <Stat
        label={<T k="super.statDisabled" />}
        value={counts.disabled}
        icon={Users}
        tone={counts.disabled > 0 ? "error" : "default"}
        hint={<T k="super.statDisabledHint" />}
      />
      <Stat
        label={<T k="super.statAudit" />}
        value={counts.audit7d}
        icon={Activity}
        tone="default"
        hint={<T k="super.statAuditHint" />}
      />
    </div>
  );
}

const SENSITIVE_PREFIXES = [
  "auth.",
  "user.",
  "settings.",
  "asset.",
  "download.",
  "upload.",
  "job.",
  "admin.",
];

async function RecentAuditIsland() {
  const viewer = await guardSuperadminPage();
  if (!viewer) return null;

  let rows;
  try {
    rows = await db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        createdAt: true,
        actor: { select: { email: true } },
      },
    });
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="super.errAuditLogs" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  if (!rows.length) {
    return (
      <p className="px-4 py-8 text-center text-sm text-muted">
        <T k="super.overviewAuditEmpty" />
      </p>
    );
  }

  return (
    <Table>
      <THead>
        <TR className="hover:bg-transparent">
          <TH><T k="super.thAction" /></TH>
          <TH><T k="super.thActor" /></TH>
          <TH><T k="super.thTarget" /></TH>
          <TH><T k="super.thTime" /></TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((row) => (
          <TR key={row.id}>
            <TD className="max-w-32 truncate font-mono text-[11px] text-primary" title={row.action}>{row.action}</TD>
            <TD className="max-w-40 truncate font-mono text-[11px] text-secondary">
              {row.actor?.email ?? <T k="super.actorSystem" />}
            </TD>
            <TD className="max-w-36 truncate font-mono text-[10px] text-muted">
              {row.targetType ? `${row.targetType}:${row.targetId?.slice(-8) ?? ""}` : "—"}
            </TD>
            <TD className="whitespace-nowrap">
              <DateCell value={row.createdAt} relative />
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export default function SuperadminOverviewPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="super.overviewTitle" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="super.overviewSub" />
        </p>
      </div>

      <Suspense fallback={<StatSkeleton count={5} />}>
        <StatsIsland />
      </Suspense>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="min-w-0">
          <CardHeader
            title={<T k="super.recentActivity" />}
            description={<T k="super.recentActivitySub" />}
            actions={
              <Link href="/superadmin/audit-logs" className="text-xs text-accent hover:underline">
                <T k="super.fullLog" />
              </Link>
            }
          />
          <Suspense fallback={<TableSkeleton rows={6} />}>
            <RecentAuditIsland />
          </Suspense>
        </Card>

        <Card>
          <CardHeader
            title={<T k="super.manageTitle" />}
            description={<T k="super.manageSub" />}
          />
          <CardBody className="space-y-2">
            {[
              {
                href: "/superadmin/users",
                label: <T k="super.linkUsers" />,
                hint: <T k="super.linkUsersHint" />,
              },
              {
                href: "/superadmin/audit-logs",
                label: <T k="super.linkAudit" />,
                hint: <T k="super.linkAuditHint" />,
              },
              {
                href: "/superadmin/settings",
                label: <T k="super.linkSettings" />,
                hint: <T k="super.linkSettingsHint" />,
              },
              {
                href: "/admin",
                label: <T k="super.linkAdmin" />,
                hint: <T k="super.linkAdminHint" />,
              },
            ].map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="block rounded border border-line bg-elevated/40 px-3 py-2 transition-colors hover:border-line-strong hover:bg-elevated"
              >
                <span className="text-sm text-primary">{link.label}</span>
                <span className="mt-0.5 block text-[11px] text-muted">{link.hint}</span>
              </Link>
            ))}
          </CardBody>
        </Card>
      </div>

      <p className="text-[11px] text-muted">
        <T
          k="super.loggedActions"
          vars={{ list: SENSITIVE_PREFIXES.map((p) => p.replace(".", "")).join(", ") }}
        />
      </p>
    </div>
  );
}
