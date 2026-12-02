"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Clock, Download, Loader2, XCircle } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Price } from "@/components/price";
import { T } from "@/components/t";
import { toast } from "@/components/ui/toast";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";
import { useLang } from "@/components/lang-provider";

/**
 * Order status panel. Polls GET /api/orders/[id] (ownership enforced
 * server-side) and renders success / pending / failed states.
 *
 * Download is only offered when the order is PAID — the signed URL itself is
 * still authorized server-side by /api/downloads, so this button is a
 * convenience, not the security boundary.
 */
export function OrderStatusPanel({ orderId, initialOrder, assetSlug, fileId }) {
  const { t } = useLang();
  const router = useRouter();
  const [order, setOrder] = useState(initialOrder);
  const [paying, setPaying] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/orders/${orderId}`, { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        if (data?.order) setOrder(data.order);
      }
    } catch {
      // network blip — next poll retries
    }
  }, [orderId]);

  // Poll while the order is not in a final state.
  useEffect(() => {
    if (order.status === "PAID" || order.status === "EXPIRED" || order.status === "CANCELLED") return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [order.status, refresh]);

  async function retryPayment() {
    if (paying) return;
    setPaying(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/pay`, {
        method: "POST",
        headers: { "content-type": "application/json", [CSRF_HEADER_NAME]: readCsrfToken() },
        credentials: "same-origin",
        body: JSON.stringify({ method: "card", idempotencyKey: `${orderId}-retry-${Date.now()}` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error?.message ?? t("checkout.error"));
        return;
      }
      if (data?.redirectUrl) {
        window.location.href = data.redirectUrl;
        return;
      }
      await refresh();
    } catch {
      toast.error(t("checkout.error"));
    } finally {
      setPaying(false);
    }
  }

  async function downloadAsset() {
    if (!fileId || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch("/api/downloads", {
        method: "POST",
        headers: { "content-type": "application/json", [CSRF_HEADER_NAME]: readCsrfToken() },
        credentials: "same-origin",
        body: JSON.stringify({ fileId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        toast.error(data?.error?.message ?? t("member.downloadError"));
        return;
      }
      const anchor = document.createElement("a");
      anchor.href = data.url;
      anchor.download = data.filename ?? "";
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast.success(t("member.downloadStarted"));
    } catch {
      toast.error(t("member.downloadError"));
    } finally {
      setDownloading(false);
    }
  }

  const latestPayment = order.payments?.[0] ?? null;
  const paid = order.status === "PAID";
  const failed = latestPayment?.status === "FAILED" && !paid;
  const Icon = paid ? CheckCircle2 : failed ? XCircle : Clock;
  const tone = paid ? "text-success" : failed ? "text-error" : "text-warning";

  return (
    <Card className="mx-auto max-w-lg">
      <CardBody className="space-y-5 py-8 text-center">
        <div className={`mx-auto grid size-12 place-items-center rounded-full border border-line bg-elevated ${tone}`}>
          <Icon className="size-6" strokeWidth={1.5} />
        </div>

        <div>
          <h1 className="text-lg font-semibold tracking-tight text-primary">
            {paid ? <T k="checkout.successTitle" /> : failed ? <T k="checkout.failedTitle" /> : <T k="checkout.pendingTitle" />}
          </h1>
          <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
            {paid ? <T k="checkout.successSub" /> : failed ? <T k="checkout.failedSub" /> : <T k="checkout.pendingSub" />}
          </p>
        </div>

        <dl className="space-y-2 rounded-lg border border-line bg-surface/60 px-4 py-3 text-left text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted"><T k="member.colReference" /></dt>
            <dd className="font-mono text-xs text-primary">{order.reference}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted"><T k="member.colStatus" /></dt>
            <dd><StatusBadge status={order.status} /></dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted"><T k="member.colTotal" /></dt>
            <dd className="tabular-nums text-primary"><Price amount={order.total} currency={order.currency} /></dd>
          </div>
          {order.items?.[0]?.asset ? (
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted"><T k="common.asset" /></dt>
              <dd className="min-w-0 truncate text-secondary">
                <Link href={`/assets/${order.items[0].asset.slug}`} className="hover:text-accent">
                  {order.items[0].asset.name}
                </Link>
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          {paid ? (
            <>
              {fileId ? (
                <Button size="md" onClick={downloadAsset} loading={downloading} disabled={downloading}>
                  <Download />
                  <T k="checkout.downloadAsset" />
                </Button>
              ) : null}
              <Button asChild variant="secondary" size="md">
                <Link href="/account/orders"><T k="checkout.viewOrders" /></Link>
              </Button>
            </>
          ) : failed ? (
            <Button size="md" onClick={retryPayment} loading={paying} disabled={paying}>
              {paying ? null : <Loader2 className="hidden" />}
              <T k="checkout.retry" />
            </Button>
          ) : (
            <Button variant="secondary" size="md" onClick={refresh}>
              <T k="checkout.refresh" />
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
