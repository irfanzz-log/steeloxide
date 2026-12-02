import Link from "next/link";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, EmptyState } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Pagination } from "@/components/store/pagination";
import { formatDate } from "@/lib/format";
import { Price } from "@/components/price";
import { requireAccountUser } from "@/modules/account/account.service";
import { listTransactionsForUser } from "@/modules/payments/payment.repository";
import { getStorage } from "@/modules/storage/storage.factory";
import { T } from "@/components/t";

const STATUS_FILTERS = ["", "PENDING", "PAID", "CANCELLED", "EXPIRED", "REFUNDED"];
const PER_PAGE = 10;

/**
 * Full transaction history for the signed-in member.
 * Ownership is enforced server-side by listTransactionsForUser(userId).
 * Status filter + pagination via query string; clicking a row goes to the
 * checkout status page for that order (which also enforces ownership).
 */
export async function TransactionsTable({ status = "", page = 1, orderFocus = "" }) {
  const user = await requireAccountUser();
  const statusFilter = STATUS_FILTERS.includes(status) ? status : "";
  const { items, total, totalPages } = await listTransactionsForUser(user.id, {
    perPage: PER_PAGE,
    page,
    status: statusFilter,
  });
  const storage = getStorage();

  const filterHref = (nextStatus) => {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    const qs = params.toString();
    return `/account/transactions${qs ? `?${qs}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-primary">
            <T k="account.transactionsTitle" />
          </h1>
          <p className="mt-1 text-sm text-muted">
            <T k="account.transactionsSub" />
          </p>
        </div>
        {/* Status filter — pill buttons, no dropdown */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((s) => {
            const active = s === statusFilter;
            return (
              <Link
                key={s || "all"}
                href={filterHref(s)}
                aria-pressed={active}
                className={
                  active
                    ? "rounded-full border border-accent/50 bg-accent/10 px-3 py-1 text-xs font-medium text-accent"
                    : "rounded-full border border-line px-3 py-1 text-xs text-muted transition-colors hover:border-line-strong hover:text-primary"
                }
              >
                <T k={s ? `transactions.filter.${s.toLowerCase()}` : "transactions.filter.all"} />
              </Link>
            );
          })}
        </div>
      </div>

      {!items.length ? (
        <EmptyState
          icon={Receipt}
          title={<T k="account.noTransactions" />}
          description={<T k="account.noTransactionsHint" />}
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href="/assets"><T k="member.browseCatalog" /></Link>
            </Button>
          }
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH><T k="member.colReference" /></TH>
                  <TH><T k="member.colItem" /></TH>
                  <TH><T k="member.colDate" /></TH>
                  <TH><T k="transactions.colPayment" /></TH>
                  <TH><T k="member.colStatus" /></TH>
                  <TH className="text-right"><T k="member.colTotal" /></TH>
                </TR>
              </THead>
              <TBody>
                {items.map((order) => {
                  const item = order.items[0];
                  const asset = item?.asset;
                  const cover = asset?.images?.[0];
                  const thumb = cover ? storage.publicUrl({ key: cover.objectKey }) : null;
                  const payment = order.payments?.[0] ?? null;
                  const focused = orderFocus && order.id === orderFocus;
                  return (
                    <TR key={order.id} className={focused ? "bg-accent/5" : undefined}>
                      <TD>
                        <Link
                          href={`/checkout/status?order=${order.id}`}
                          className="font-mono text-xs text-primary hover:text-accent"
                        >
                          {order.reference}
                        </Link>
                      </TD>
                      <TD className="max-w-[20rem]">
                        <Link
                          href={asset?.slug ? `/assets/${asset.slug}` : "/account/transactions"}
                          className="flex items-center gap-2.5 text-xs text-secondary hover:text-accent"
                        >
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt=""
                              className="size-8 shrink-0 rounded border border-line object-cover"
                            />
                          ) : (
                            <span className="size-8 shrink-0 rounded border border-line bg-elevated" aria-hidden />
                          )}
                          <span className="truncate">{asset?.name ?? "—"}</span>
                        </Link>
                      </TD>
                      <TD className="whitespace-nowrap tabular-nums">{formatDate(order.createdAt)}</TD>
                      <TD className="whitespace-nowrap text-xs text-muted">
                        {payment?.provider && payment.provider !== "none"
                          ? `${payment.provider}${payment.status ? ` · ${payment.status.toLowerCase()}` : ""}`
                          : "—"}
                      </TD>
                      <TD>
                        <StatusBadge status={order.status} />
                      </TD>
                      <TD className="whitespace-nowrap text-right tabular-nums text-primary">
                        <Price amount={order.total} currency={order.currency} />
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </Card>

          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <p className="text-xs text-muted">
              <T k="account.showing" vars={{ shown: items.length, total }} />
            </p>
            <Pagination
              page={page}
              totalPages={totalPages}
              basePath="/account/transactions"
              query={statusFilter ? { status: statusFilter } : {}}
            />
          </div>
        </>
      )}
    </div>
  );
}
