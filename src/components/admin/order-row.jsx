"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { TD, TR } from "@/components/ui/table";
import { T } from "@/components/t";
import { Money, StatusCell } from "@/components/admin/admin-ui";
import { EMPTY_VALUE } from "@/lib/format";

function fmt(value) {
  if (!value) return EMPTY_VALUE;
  return new Date(value).toISOString().slice(0, 16).replace("T", " ");
}

/**
 * One clickable row in the admin orders table. The whole row navigates to the
 * order detail page; the reference cell also carries an explicit link so the
 * destination stays visible and middle-clickable.
 */
export function OrderRow({ order }) {
  const router = useRouter();
  return (
    <TR
      className="cursor-pointer"
      onClick={() => router.push(`/admin/orders/${order.id}`)}
    >
      <TD>
        <Link
          href={`/admin/orders/${order.id}`}
          className="font-mono text-[11px] text-accent hover:text-accent-hover"
          onClick={(event) => event.stopPropagation()}
        >
          {order.reference}
        </Link>
        <p className="mt-0.5 font-mono text-[10px] text-muted">{order.id.slice(-8)}</p>
      </TD>
      <TD>
        <span className="block truncate text-primary">
          {order.user.name ?? order.user.email}
        </span>
        <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
          {order.user.email}
        </p>
      </TD>
      <TD>
        <StatusCell status={order.status} />
      </TD>
      <TD className="text-right font-mono text-xs">
        {order._count.items}
        {order._count.payments > 0 ? (
          <span className="ml-1 text-[10px] text-muted">
            <T k="admin.orders.paymentsInline" vars={{ n: order._count.payments }} />
          </span>
        ) : null}
      </TD>
      <TD className="text-right">
        <Money amount={order.total} currency={order.currency} />
      </TD>
      <TD className="whitespace-nowrap font-mono text-[11px] text-muted">
        {fmt(order.createdAt)}
      </TD>
      <TD className="whitespace-nowrap font-mono text-[11px] text-muted">
        {fmt(order.paidAt)}
      </TD>
    </TR>
  );
}
