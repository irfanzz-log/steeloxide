import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ExternalLink, ShoppingBag } from "lucide-react";

import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { T } from "@/components/t";
import { db } from "@/lib/db";
import { guardAdminPage } from "@/lib/page-guard";
import { getOrderWithPayments } from "@/modules/payments/manual-review.service";
import {
  DateCell,
  Money,
  NoticePanel,
  TableSkeleton,
} from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { PaymentReviewActions } from "@/components/admin/payment-review-actions";
import { EMPTY_VALUE } from "@/lib/format";

export const metadata = { title: "Order detail" };

function fmt(value) {
  if (!value) return EMPTY_VALUE;
  return new Date(value).toISOString().slice(0, 16).replace("T", " ");
}

function DetailRow({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-start sm:gap-4">
      <dt className="w-44 shrink-0 text-xs font-medium uppercase tracking-wider text-muted sm:pt-0.5 sm:w-40 lg:w-44">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-sm text-primary">{children}</dd>
    </div>
  );
}

async function OrderDetail({ orderId }) {
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.orders.adminOnly" />}
        message={<T k="admin.orders.adminOnlyHint" />}
      />
    );
  }

  let order;
  try {
    order = await getOrderWithPayments(orderId);
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="admin.order.loadError" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }
  if (!order) notFound();

  const latestPayment = order.payments[0] ?? null;

  return (
    <div className="space-y-4">
      <Link
        href="/admin/orders"
        className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary"
      >
        <ArrowLeft className="size-3.5" />
        <T k="admin.order.backToOrders" />
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold tracking-tight text-primary">
            <span className="font-mono text-base">{order.reference}</span>
            <StatusBadge status={order.status} />
          </h2>
          <p className="mt-1 break-all font-mono text-[11px] text-muted">{order.id}</p>
        </div>
        {latestPayment ? (
          <PaymentReviewActions orderId={order.id} payment={latestPayment} />
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Customer / account */}
        <Card>
          <CardHeader
            title={<T k="admin.order.customer" />}
            description={<T k="admin.order.customerSub" />}
          />
          <CardBody>
            <dl className="divide-y divide-line/70">
              <DetailRow label={<T k="admin.order.fieldName" />}>
                {order.user.name ?? EMPTY_VALUE}
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldEmail" />}>
                <span className="font-mono text-xs">{order.user.email}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldRole" />}>
                <Badge tone="outline">{order.user.role}</Badge>
                {order.user.isActive ? null : (
                  <Badge tone="error" className="ml-1">
                    <T k="admin.order.inactive" />
                  </Badge>
                )}
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldUserId" />}>
                <span className="break-all font-mono text-xs text-muted">{order.user.id}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldJoined" />}>
                <DateCell value={order.user.createdAt} />
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldLastLogin" />}>
                <DateCell value={order.user.lastLoginAt} />
              </DetailRow>
            </dl>
          </CardBody>
        </Card>

        {/* Transaction meta */}
        <Card>
          <CardHeader
            title={<T k="admin.order.transaction" />}
            description={<T k="admin.order.transactionSub" />}
          />
          <CardBody>
            <dl className="divide-y divide-line/70">
              <DetailRow label={<T k="admin.order.fieldReference" />}>
                <span className="font-mono text-xs">{order.reference}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldOrderId" />}>
                <span className="font-mono text-xs text-muted">{order.id}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldStatus" />}>
                <StatusBadge status={order.status} />
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldCreated" />}>
                <span className="font-mono text-xs">{fmt(order.createdAt)}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldPaidAt" />}>
                <span className="font-mono text-xs">{fmt(order.paidAt)}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldExpiresAt" />}>
                <span className="font-mono text-xs">{fmt(order.expiresAt)}</span>
              </DetailRow>
              <DetailRow label={<T k="admin.order.fieldTotal" />}>
                <Money amount={order.total} currency={order.currency} />
              </DetailRow>
            </dl>
          </CardBody>
        </Card>
      </div>

      {/* Items */}
      <Card>
        <CardHeader
          title={<T k="admin.order.items" />}
          description={<T k="admin.order.itemsSub" vars={{ n: order.items.length }} />}
        />
        <Table>
          <THead>
            <TR className="hover:bg-transparent">
              <TH><T k="admin.order.colProduct" /></TH>
              <TH><T k="admin.order.colPackage" /></TH>
              <TH className="text-right"><T k="admin.order.colQty" /></TH>
              <TH className="text-right"><T k="admin.order.colUnitPrice" /></TH>
              <TH className="text-right"><T k="admin.order.colSubtotal" /></TH>
            </TR>
          </THead>
          <TBody>
            {order.items.map((item) => (
              <TR key={item.id}>
                <TD>
                  <Link
                    href={`/admin/assets/${item.asset.id}`}
                    className="font-medium text-primary hover:text-accent"
                  >
                    {item.asset.name}
                  </Link>
                  <p className="mt-0.5 font-mono text-[10px] text-muted">/{item.asset.slug}</p>
                </TD>
                <TD>
                  {item.package ? (
                    <Badge tone="outline">{item.package.name}</Badge>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </TD>
                <TD className="text-right font-mono text-xs">{item.quantity}</TD>
                <TD className="text-right">
                  <Money amount={item.unitPrice} currency={order.currency} />
                </TD>
                <TD className="text-right">
                  <Money amount={item.unitPrice * item.quantity} currency={order.currency} />
                </TD>
              </TR>
            ))}
            <TR className="hover:bg-transparent">
              <TD colSpan={4} className="text-right text-xs font-medium uppercase tracking-wider text-muted">
                <T k="admin.order.colTotal" />
              </TD>
              <TD className="text-right">
                <Money amount={order.total} currency={order.currency} />
              </TD>
            </TR>
          </TBody>
        </Table>
      </Card>

      {/* Payments */}
      <Card>
        <CardHeader
          title={<T k="admin.order.payments" />}
          description={<T k="admin.order.paymentsSub" vars={{ n: order.payments.length }} />}
        />
        {order.payments.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={ShoppingBag}
              title={<T k="admin.order.noPayments" />}
              description={<T k="admin.order.noPaymentsHint" />}
            />
          </CardBody>
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH><T k="admin.order.colPaymentId" /></TH>
                <TH><T k="admin.order.colMethod" /></TH>
                <TH><T k="admin.order.colProvider" /></TH>
                <TH><T k="admin.order.colStatus" /></TH>
                <TH className="text-right"><T k="admin.order.colAmount" /></TH>
                <TH><T k="admin.order.colProof" /></TH>
                <TH><T k="admin.order.colReviewedBy" /></TH>
                <TH><T k="admin.order.colCreated" /></TH>
              </TR>
            </THead>
            <TBody>
              {order.payments.map((payment) => (
                <TR key={payment.id}>
                  <TD>
                    <span className="font-mono text-[11px] text-secondary">
                      {payment.providerRef ?? payment.id.slice(-8)}
                    </span>
                  </TD>
                  <TD>
                    <Badge tone={payment.method === "MANUAL" ? "warning" : "outline"}>
                      {payment.method === "MANUAL" ? (
                        <T k="admin.order.methodManual" />
                      ) : (
                        <T k="admin.order.methodGateway" />
                      )}
                    </Badge>
                  </TD>
                  <TD>
                    <span className="font-mono text-[11px] text-muted">{payment.provider}</span>
                  </TD>
                  <TD>
                    <StatusBadge status={payment.status} />
                  </TD>
                  <TD className="text-right">
                    <Money amount={payment.amount} currency={payment.currency} />
                  </TD>
                  <TD>
                    {payment.proofUrl ? (
                      <a
                        href={payment.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-accent hover:text-accent-hover"
                      >
                        <ExternalLink className="size-3" />
                        <T k="admin.order.viewProof" />
                      </a>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </TD>
                  <TD>
                    {payment.reviewer ? (
                      <div>
                        <span className="block text-xs text-primary">
                          {payment.reviewer.name ?? payment.reviewer.email}
                        </span>
                        <span className="block font-mono text-[10px] text-muted">
                          {fmt(payment.reviewedAt)}
                        </span>
                        {payment.reviewNote ? (
                          <span className="mt-0.5 block max-w-48 truncate text-[11px] text-muted" title={payment.reviewNote}>
                            {payment.reviewNote}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap font-mono text-[11px] text-muted">
                    {fmt(payment.createdAt)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <p className="text-[11px] text-muted">
        <T k="admin.order.note" />
      </p>
    </div>
  );
}

export default async function AdminOrderDetailPage({ params }) {
  const { id } = await params;
  return (
    <Suspense
      fallback={
        <Card>
          <TableSkeleton rows={6} />
        </Card>
      }
    >
      <OrderDetail orderId={id} />
    </Suspense>
  );
}
