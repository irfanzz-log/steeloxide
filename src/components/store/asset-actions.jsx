"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";
import { formatPrice } from "@/lib/format";
import { useLang } from "@/components/lang-provider";

/**
 * Primary purchase / download action for the detail page.
 *
 * Free assets (and entitled buyers) POST /api/downloads { fileId } and receive a
 * short-lived signed URL. Paid assets never create an order here — the button
 * routes to /checkout?asset=<id> (or /login?next=… when signed out) so the
 * buyer reviews the order and picks a payment method first.
 */
export function AssetActions({
  assetId,
  price,
  currency,
  fileId,
  signedIn,
  returnPath,
}) {
  const { t } = useLang();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const free = !price || Number(price) <= 0;

  function requireSignIn() {
    if (signedIn) return true;
    toast.error(t("member.signInToContinue"));
    router.push(`/login?next=${encodeURIComponent(returnPath)}`);
    return false;
  }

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

  function errorMessage(status, data) {
    if (status === 401) return t("member.signInToContinue");
    return data?.error?.message ?? t("member.genericError");
  }

  async function download() {
    if (!requireSignIn()) return;
    if (!fileId) {
      toast.error(t("store.noFileToDownload"));
      return;
    }
    setPending(true);
    try {
      const { res, data } = await postJson("/api/downloads", { fileId });
      if (res.status === 401) {
        requireSignIn();
        return;
      }
      if (!res.ok || !data?.url) {
        toast.error(errorMessage(res.status, data));
        return;
      }
      // Signed URL is short-lived (5 min); let the browser handle the download.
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
      setPending(false);
    }
  }

  /** Paid asset: go to checkout — never create an order from this button. */
  function goToCheckout() {
    if (!requireSignIn()) return;
    const target = `/checkout?asset=${encodeURIComponent(assetId)}`;
    router.push(signedIn ? target : `/login?next=${encodeURIComponent(target)}`);
  }

  return (
    <div className="space-y-2.5">
      {free ? (
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={download}
          loading={pending}
          disabled={pending}
        >
          {pending ? null : <Download />}
          {t("store.downloadFree")}
        </Button>
      ) : (
        <Button
          type="button"
          size="lg"
          className="w-full"
          onClick={goToCheckout}
        >
          <ShoppingCart />
          {t("store.checkoutNow", { price: formatPrice(price, currency) })}
        </Button>
      )}

      {free ? (
        <p className="text-center text-[11px] text-muted">
          {t("store.freeDownloadNote", {
            state: signedIn ? t("store.signedIn") : t("store.signInRequired"),
          })}
        </p>
      ) : (
        <p className="text-center text-[11px] text-muted">{t("store.checkoutNote")}</p>
      )}

      {pending ? (
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted">
          <Loader2 className="size-3 animate-spin" />
          {t("member.preparingDownload")}
        </p>
      ) : null}
    </div>
  );
}
