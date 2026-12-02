import Link from "next/link";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, EmptyState } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { Price } from "@/components/price";
import { requireAccountUser } from "@/modules/account/account.service";
import { listOrdersForUser } from "@/modules/payments/payment.repository";
import { T } from "@/components/t";

/** Order rows are read-only here; checkout lives on the asset page. */
export async function OrdersTable() {
  const user = await requireAccountUser();
  const { items, total } = await listOrdersForUser(user.id, { perPage: 50 });

  if (!items.length) {
    return (
      <EmptyState
        icon={Receipt}
        title={<T k="account.noOrders" />}
        description={<T k="member.noOrdersHint" />}
        action={
          <Button asChild variant="secondary" size="sm">
            <Link href="/assets"><T k="member.browseCatalog" /></Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH><T k="member.colReference" /></TH>
              <TH><T k="member.colItem" /></TH>
              <TH><T k="member.colDate" /></TH>
              <TH><T k="member.colStatus" /></TH>
              <TH className="text-right"><T k="member.colTotal" /></TH>
            </TR>
          </THead>
          <TBody>
            {items.map((order) => (
              <TR key={order.id}>
                <TD className="font-mono text-xs text-primary">{order.reference}</TD>
                <TD className="max-w-[22rem]">
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {order.items.slice(0, 3).map((item) => (
                      <Link
                        key={item.id}
                        href={`/assets/${item.asset.slug}`}
                        className="truncate text-xs text-secondary hover:text-accent"
                      >
                        {item.asset.name}
                      </Link>
                    ))}
                    {order.items.length > 3 ? (
                      <span className="text-xs text-muted">
                        <T k="member.moreItems" vars={{ n: order.items.length - 3 }} />
                      </span>
                    ) : null}
                  </div>
                </TD>
                <TD className="whitespace-nowrap tabular-nums">{formatDate(order.createdAt)}</TD>
                <TD>
                  <StatusBadge status={order.status} />
                </TD>
                <TD className="whitespace-nowrap text-right tabular-nums text-primary">
                  <Price amount={order.total} currency={order.currency} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>

      <p className="text-xs text-muted">
        <T k="account.showing" vars={{ shown: items.length, total }} />
      </p>
    </div>
  );
}

export function OrdersSkeleton() {
  return <div className="skeleton h-64 w-full rounded-lg" />;
}
