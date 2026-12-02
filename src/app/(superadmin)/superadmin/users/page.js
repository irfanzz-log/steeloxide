import Link from "next/link";
import { Suspense } from "react";
import { Search, Users } from "lucide-react";

import { Card, EmptyState } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Pagination, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { db } from "@/lib/db";
import { DateCell, NoticePanel, TableSkeleton } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardSuperadminPage } from "@/lib/page-guard";
import { UserRowActions } from "@/components/superadmin/user-actions";
import { T } from "@/components/t";
import { TAttrs } from "@/components/t-attrs";

export const metadata = { title: "Users" };

const PER_PAGE = 25;
const ROLES = ["MEMBER", "ADMIN", "SUPERADMIN"];

const ROLE_LABEL_KEY = {
  MEMBER: "super.role.member",
  ADMIN: "super.role.admin",
  SUPERADMIN: "super.role.superadmin",
};

const ROLE_LOWER_KEY = {
  MEMBER: "super.role.memberLower",
  ADMIN: "super.role.adminLower",
  SUPERADMIN: "super.role.superadminLower",
};

function pageHref(role, q, page) {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/superadmin/users?${qs}` : "/superadmin/users";
}

async function UsersTable({ searchParams }) {
  // Guard BEFORE any query: a layout redirect does not stop this segment from
  // streaming its payload, so authorization has to happen here.
  const me = await guardSuperadminPage();
  if (!me) {
    return (
      <NoticePanel
        title={<T k="super.guardTitle" />}
        message={<T k="super.guardBody" />}
      />
    );
  }

  const params = await searchParams;
  const rawRole = typeof params?.role === "string" ? params.role.toUpperCase() : "";
  const role = ROLES.includes(rawRole) ? rawRole : "";
  const q = typeof params?.q === "string" ? params.q.trim().slice(0, 120) : "";
  const rawPage = Number.parseInt(String(params?.page ?? "1"), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const where = {
    ...(role ? { role } : {}),
    ...(q
      ? {
          OR: [
            { email: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  let data;
  try {
    const [items, total] = await Promise.all([
      db.user.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PER_PAGE,
        take: PER_PAGE,
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          _count: { select: { orders: true, downloads: true } },
        },
      }),
      db.user.count({ where }),
    ]);
    data = { items, total, totalPages: Math.max(1, Math.ceil(total / PER_PAGE)) };
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="super.errUsers" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  if (!data.items.length && !role && !q) {
    return (
      <EmptyState
        icon={Users}
        title={<T k="super.usersEmpty" />}
        description={<T k="super.usersEmptyHint" />}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          <T k="super.usersCount" vars={{ n: data.total }} />
          {role ? (
            <>
              {" · "}
              <T k={ROLE_LOWER_KEY[role]} />
            </>
          ) : null}
          {q ? ` · “${q}”` : ""}
        </p>
        <div className="flex flex-wrap items-center gap-1 rounded border border-line bg-surface p-0.5">
          {[
            { value: "", label: <T k="super.filterAll" /> },
            ...ROLES.map((r) => ({ value: r, label: <T k={ROLE_LABEL_KEY[r]} /> })),
          ].map(
            (filter) => {
              const active = filter.value === role;
              return (
                <Link
                  key={filter.value || "all"}
                  href={pageHref(filter.value, q, 1)}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "rounded bg-elevated px-2.5 py-1 text-[13px] text-primary"
                      : "rounded px-2.5 py-1 text-[13px] text-secondary hover:bg-elevated/60 hover:text-primary"
                  }
                >
                  {filter.label}
                </Link>
              );
            },
          )}
        </div>
      </div>

      <form action="/superadmin/users" className="flex max-w-sm gap-2">
        {role ? <input type="hidden" name="role" value={role} /> : null}
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
          />
          <TAttrs keys={{ placeholder: "super.searchPlaceholder", "aria-label": "super.searchPlaceholder" }}>
            <input
              name="q"
              type="search"
              defaultValue={q}
              className="search-field h-8 w-full rounded border border-line-strong bg-surface pl-8 pr-3 text-sm text-primary placeholder:text-muted"
            />
          </TAttrs>
        </div>
        <button
          type="submit"
          className="h-8 shrink-0 rounded border border-line-strong px-3 text-[13px] text-primary hover:bg-elevated"
        >
          <T k="super.searchBtn" />
        </button>
      </form>

      <Card>
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH><T k="super.thAccount" /></TH>
              <TH><T k="super.thRole" /></TH>
              <TH><T k="super.thStatus" /></TH>
              <TH className="text-right"><T k="super.thOrders" /></TH>
              <TH className="text-right"><T k="super.thDownloads" /></TH>
              <TH><T k="super.thLastLogin" /></TH>
              <TH><T k="super.thJoined" /></TH>
              <TH className="text-right"><T k="super.thAction" /></TH>
            </TR>
          </THead>
          <TBody>
            {data.items.map((user) => (
              <TR key={user.id}>
                <TD>
                  <span className="flex items-center gap-2 truncate font-medium text-primary">
                    {user.name ?? "—"}
                    {me?.id === user.id ? (
                      <Badge tone="info" className="shrink-0">
                        <T k="super.you" />
                      </Badge>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[10px] text-muted">
                    {user.email}
                  </span>
                </TD>
                <TD>
                  <Badge
                    tone={
                      user.role === "SUPERADMIN"
                        ? "warning"
                        : user.role === "ADMIN"
                          ? "info"
                          : "neutral"
                    }
                  >
                    <T k={ROLE_LOWER_KEY[user.role]} />
                  </Badge>
                </TD>
                <TD>
                  <StatusBadge status={user.isActive ? "ACTIVE" : "DISABLED"} />
                </TD>
                <TD className="text-right font-mono text-xs">{user._count.orders}</TD>
                <TD className="text-right font-mono text-xs">{user._count.downloads}</TD>
                <TD className="whitespace-nowrap">
                  <DateCell value={user.lastLoginAt} relative />
                </TD>
                <TD className="whitespace-nowrap">
                  <DateCell value={user.createdAt} />
                </TD>
                <TD className="text-right">
                  <UserRowActions user={user} isSelf={me?.id === user.id} />
                </TD>
              </TR>
            ))}
            {data.items.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={8} className="py-10 text-center text-sm text-muted">
                  <T k="super.usersNoMatch" />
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
            onChange={(next) => pageHref(role, q, next)}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function SuperadminUsersPage({ searchParams }) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="super.usersTitle" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="super.usersSub" />
        </p>
      </div>

      <Suspense
        fallback={
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        }
      >
        <UsersTable searchParams={searchParams} />
      </Suspense>

      <p className="text-[11px] text-muted">
        <T k="super.usersFootnote" />
      </p>
    </div>
  );
}
