"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { Price } from "@/components/price";
import { T } from "@/components/t";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";
import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      [CSRF_HEADER_NAME]: readCsrfToken(),
    },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

/**
 * Checkout form: order summary + billing (auto-filled, read-only) + payment
 * method. Submitting creates the PENDING order via /api/orders and starts the
 * payment via /api/orders/[id]/pay, then routes to the status page.
 *
 * Card details are NEVER collected here: no gateway is registered, so the card
 * method is shown as unavailable and no raw card data ever reaches any server.
 * When a gateway is wired in, the provider's hosted page / secure fields take
 * over — this form must not grow local card inputs.
 */
export function CheckoutForm({ asset, billing }) {
  const { t } = useLang();
  const router = useRouter();
  const [placing, setPlacing] = useState(false);
  const [method, setMethod] = useState(null); // "card" — the only supported method
  // No payment provider is registered yet, so card payment cannot be started.
  const cardAvailable = false;

  // Generated once per submit, not during render (purity rules forbid
  // Date.now()/Math.random() in render).
  function newIdempotencyKey() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `k${"0123456789abcdef".length.toString(36)}${"x".repeat(24)}`;
  }

  async function placeOrder() {
    if (placing) return;
    if (!method) {
      toast.error(t("checkout.methodRequired"));
      return;
    }
    const idempotencyKey = newIdempotencyKey();
    setPlacing(true);
    try {
      // 1. Create (or reuse) the PENDING order — price is re-read server-side.
      const { res, data } = await postJson("/api/orders", {
        assetId: asset.id,
        idempotencyKey,
      });
      if (res.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/checkout?asset=${asset.id}`)}`);
        return;
      }
      if (!res.ok || !data?.orderId) {
        toast.error(data?.error?.message ?? t("checkout.error"));
        return;
      }

      // 2. Start the payment attempt for that order (idempotent).
      const payKey = `${idempotencyKey}-pay`;
      const pay = await postJson(`/api/orders/${data.orderId}/pay`, {
        method,
        idempotencyKey: payKey,
      });
      if (pay.res.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/checkout?asset=${asset.id}`)}`);
        return;
      }
      if (!pay.res.ok) {
        toast.error(pay.data?.error?.message ?? t("checkout.error"));
        return;
      }

      // 3. A real gateway would redirect to its hosted page here
      //    (pay.data.redirectUrl). Without one, go to the honest status page.
      if (pay.data?.redirectUrl) {
        window.location.href = pay.data.redirectUrl;
        return;
      }
      router.push(`/checkout/status?order=${data.orderId}`);
    } catch {
      toast.error(t("checkout.error"));
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      {/* Left column: billing + payment method */}
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader title={<T k="checkout.billing" />} />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label={<T k="checkout.name" />} htmlFor="billing-name">
              <Input id="billing-name" value={billing.name} readOnly disabled className="bg-elevated/50" />
            </Field>
            <Field label={<T k="checkout.email" />} htmlFor="billing-email">
              <Input id="billing-email" type="email" value={billing.email} readOnly disabled className="bg-elevated/50" />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={<T k="checkout.paymentMethod" />} />
          <CardBody className="space-y-3">
            <button
              type="button"
              onClick={() => setMethod("card")}
              aria-pressed={method === "card"}
              disabled={!cardAvailable}
              className={cn(
                "flex w-full items-start gap-3 rounded-lg border border-line-strong bg-surface p-4 text-left transition-colors focus-ring",
                method === "card" ? "border-accent/60 bg-accent/5" : "hover:border-line-strong hover:bg-elevated",
                !cardAvailable && "cursor-not-allowed opacity-60",
              )}
            >
              <CreditCard className={cn("mt-0.5 size-4 shrink-0", method === "card" ? "text-accent" : "text-muted")} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-primary"><T k="checkout.cardMethod" /></span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  {cardAvailable ? <T k="checkout.cardMethodDesc" /> : <T k="checkout.cardUnavailable" />}
                </span>
              </span>
              <span
                className={cn(
                  "mt-1 size-4 shrink-0 rounded-full border",
                  method === "card" ? "border-accent bg-accent" : "border-line-strong",
                )}
                aria-hidden
              />
            </button>

            {!cardAvailable ? (
              <p className="rounded border border-warning/30 bg-warning/5 px-3 py-2 text-[11px] leading-relaxed text-warning">
                <T k="checkout.noGateway" />
              </p>
            ) : null}
          </CardBody>
        </Card>
      </div>

      {/* Right column: order summary */}
      <Card className="lg:sticky lg:top-20">
        <CardHeader title={<T k="checkout.orderSummary" />} />
        <CardBody className="space-y-4">
          <div className="flex items-center gap-3">
            {asset.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={asset.coverUrl}
                alt=""
                className="size-14 shrink-0 rounded border border-line object-cover"
              />
            ) : (
              <span className="size-14 shrink-0 rounded border border-line bg-elevated" />
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-primary">{asset.name}</p>
              {asset.categoryName ? (
                <Badge tone="category" size="xs" className="mt-1">{asset.categoryName}</Badge>
              ) : null}
            </div>
          </div>

          <dl className="space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted"><T k="checkout.subtotal" /></dt>
              <dd className="tabular-nums text-white"><Price amount={asset.price} currency={asset.currency} /></dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted"><T k="checkout.discount" /></dt>
              <dd className="tabular-nums text-white">—</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
              <dt className="text-sm font-medium text-white"><T k="checkout.total" /></dt>
              <dd className="text-base font-semibold tabular-nums text-white">
                <Price amount={asset.price} currency={asset.currency} />
              </dd>
            </div>
          </dl>

          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={placeOrder}
            loading={placing}
            disabled={placing || !method}
          >
            <ShieldCheck />
            {placing ? t("checkout.placing") : t("checkout.placeOrder")}
          </Button>

          <p className="text-center text-[11px] leading-relaxed text-muted">
            <T k="checkout.secureNote" />
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
