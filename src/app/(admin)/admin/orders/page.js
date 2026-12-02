import Link from "next/link";
import { Suspense } from "react";
import { ShoppingBag } from "lucide-react";

import { Card, EmptyState } from "@/components/ui/card";
import { T } from "@/components/t";
import {
  Pagination,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { DateCell, Money, NoticePanel, StatusCell, TableSkeleton } from "@/components/admin/admin-ui";
import { OrderRow } from "@/components/admin/order-row";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardAdminPage } from "@/lib/page-guard";
import { EMPTY_VALUE } from "@/lib/format";

export const metadata = { title: "Orders" };

const PER_PAGE = 25;
const STATUSES = ["PENDING", "PAID", "CANCELLED", "EXPIRED", "REFUNDED"];
const FILTERS = [{ value: "", labelKey: "common.all" }].concat(
  STATUSES.map((s) => ({ value: s, labelKey: `admin.orders.st.${s.toLowerCase()}` })),
);

function fmt(value) {
  if (!value) return EMPTY_VALUE;
  return new Date(value).toISOString().slice(0, 16).replace("T", " ");
}

function pageHref(status, page) {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/admin/orders?${qs}` : "/admin/orders";
}

async function OrdersTable({ searchParams }) {
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.orders.adminOnly" />}
        message={<T k="admin.orders.adminOnlyHint" />}
      />
    );
  }

  const params = await searchParams;
  const rawStatus = typeof params?.status === "string" ? params.status.toUpperCase() : "";
  const status = STATUSES.includes(rawStatus) ? rawStatus : "";
  const rawPage = Number.parseInt(String(params?.page ?? "1"), 10);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;

  const where = status ? { status } : {};

  let data;
  try {
    const [items, total] = await Promise.all([
      db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PER_PAGE,
        take: PER_PAGE,
        select: {
          id: true,
          reference: true,
          status: true,
          currency: true,
          total: true,
          paidAt: true,
          expiresAt: true,
          createdAt: true,
          user: { select: { id: true, email: true, name: true } },
          _count: { select: { items: true, payments: true } },
        },
      }),
      db.order.count({ where }),
    ]);
    data = { items, total, totalPages: Math.max(1, Math.ceil(total / PER_PAGE)) };
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="admin.orders.loadError" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  if (!data.items.length && !status) {
    return (
      <EmptyState
        icon={ShoppingBag}
        title={<T k="admin.orders.empty" />}
        description={<T k="admin.orders.emptyHint" />}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {data.total === 1 ? (
            <T k="admin.orders.countOne" />
          ) : (
            <T k="admin.orders.countMany" vars={{ n: data.total }} />
          )}
          {status ? (
            <>
              {" · "}
              <T k={`admin.orders.st.${status.toLowerCase()}`} />
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-1 rounded border border-line bg-surface p-0.5">
          {FILTERS.map((filter) => {
            const active = filter.value === status;
            return (
              <Link
                key={filter.value || "all"}
                href={pageHref(filter.value, 1)}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "rounded bg-elevated px-2.5 py-1 text-[13px] text-primary"
                    : "rounded px-2.5 py-1 text-[13px] text-secondary hover:bg-elevated/60 hover:text-primary"
                }
              >
                <T k={filter.labelKey} />
              </Link>
            );
          })}
        </div>
      </div>

      <Card>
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
                <T k="admin.orders.colItems" />
              </TH>
              <TH className="text-right">
                <T k="admin.orders.colTotal" />
              </TH>
              <TH>
                <T k="admin.orders.colCreated" />
              </TH>
              <TH>
                <T k="admin.orders.colPaid" />
              </TH>
            </TR>
          </THead>
          <TBody>
            {data.items.map((order) => (
              <OrderRow key={order.id} order={order} />
            ))}
            {data.items.length === 0 ? (
              <TR className="hover:bg-transparent">
                <TD colSpan={7} className="py-10 text-center text-sm text-muted">
                  <T k="admin.orders.emptyFiltered" />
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
            onChange={(next) => pageHref(status, next)}
          />
        </div>
      ) : null}
    </div>
  );
}

export default function AdminOrdersPage({ searchParams }) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="admin.orders.title" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="admin.orders.subtitle" />
        </p>
      </div>

      <Suspense
        fallback={
          <Card>
            <TableSkeleton rows={8} />
          </Card>
        }
      >
        <OrdersTable searchParams={searchParams} />
      </Suspense>

      <p className="text-[11px] text-muted">
        <T k="admin.orders.clickHint" /> <T k="admin.orders.note" />
      </p>
    </div>
  );
}
