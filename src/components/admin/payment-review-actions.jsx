"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";

/**
 * Manual payment review actions on the admin order detail page.
 *
 * POST /api/admin/orders/[orderId]/approve { paymentId, note? }
 * POST /api/admin/orders/[orderId]/reject  { paymentId, note? }
 *
 * Both endpoints are CSRF-protected (apiFetch sends x-csrf-token) and enforce
 * ADMIN+ server-side; the buttons only render when the payment is MANUAL and
 * still PENDING, and both ask for confirmation in a dialog first. After a
 * mutation the server component tree is refreshed so the list and the detail
 * page show the new status immediately.
 */
export function PaymentReviewActions({ orderId, payment }) {
  const router = useRouter();
  const { t } = useLang();
  const [busy, setBusy] = useState(null); // "approve" | "reject"
  const [confirm, setConfirm] = useState(null); // "approve" | "reject"
  const [note, setNote] = useState("");

  const reviewable = payment.method === "MANUAL" && payment.status === "PENDING";

  async function submit(action) {
    setBusy(action);
    try {
      await api.post(`/api/admin/orders/${orderId}/${action}`, {
        paymentId: payment.id,
        note: note.trim() || undefined,
      });
      toast.success(
        action === "approve" ? t("admin.order.approved") : t("admin.order.rejected"),
      );
      setConfirm(null);
      setNote("");
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.order.reviewError"));
    } finally {
      setBusy(null);
    }
  }

  if (!reviewable) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="primary"
        onClick={() => {
          setNote("");
          setConfirm("approve");
        }}
        disabled={busy !== null}
      >
        <CheckCircle2 className="size-4" />
        {t("admin.order.approvePayment")}
      </Button>
      <Button
        size="sm"
        variant="danger"
        onClick={() => {
          setNote("");
          setConfirm("reject");
        }}
        disabled={busy !== null}
      >
        <XCircle className="size-4" />
        {t("admin.order.rejectPayment")}
      </Button>

      {(["approve", "reject"]).map((action) => (
        <Dialog
          key={action}
          open={confirm === action}
          onOpenChange={(open) => {
            if (!open) setConfirm(null);
          }}
        >
          <DialogContent
            title={t(action === "approve" ? "admin.order.approveTitle" : "admin.order.rejectTitle")}
            description={t(action === "approve" ? "admin.order.approveDesc" : "admin.order.rejectDesc")}
            footer={
              <>
                <Button
                  variant="ghost"
                  onClick={() => setConfirm(null)}
                  disabled={busy !== null}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  variant={action === "approve" ? "primary" : "danger"}
                  loading={busy === action}
                  onClick={() => submit(action)}
                >
                  {t(action === "approve" ? "admin.order.approveConfirm" : "admin.order.rejectConfirm")}
                </Button>
              </>
            }
          >
            <div className="space-y-3">
              <p className="text-sm text-secondary">
                {t("admin.order.reviewDialogBody", {
                  ref: payment.providerRef ?? payment.id.slice(-8),
                })}
              </p>
              <Textarea
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t("admin.order.notePlaceholder")}
                maxLength={500}
              />
            </div>
          </DialogContent>
        </Dialog>
      ))}
    </div>
  );
}
