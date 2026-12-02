"use client";

import { useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api } from "@/components/admin/api";
import { useLang } from "@/components/lang-provider";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * Admin Access Control — global kill-switch for all ADMIN operational access.
 *
 * PATCH /api/superadmin/admin-access { enabled: boolean }
 * The backend guard (lib/admin-access.js) rejects every ADMIN mutation with
 * 403 while disabled, so this toggle is enforced server-side, not just here.
 * A confirmation dialog explains the impact and the change is audit-logged
 * (actor, before/after, timestamp) and visible in the Superadmin history.
 */
export function AdminAccessControl({ initialEnabled = true }) {
  const { t } = useLang();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(null);

  // Sync when the server re-renders with a new initial value (e.g. after the
  // toggle round-trip). Derived-state pattern avoids setState-in-effect.
  const [lastInitial, setLastInitial] = useState(initialEnabled);
  if (lastInitial !== initialEnabled) {
    setLastInitial(initialEnabled);
    setEnabled(initialEnabled);
  }

  function requestToggle(next) {
    setPending(next);
    setConfirmOpen(true);
  }

  async function confirmToggle() {
    if (pending === null) return;
    setBusy(true);
    try {
      const res = await api.patch("/api/superadmin/admin-access", { enabled: pending });
      if (!res.ok) throw new Error("failed");
      const data = await res.json();
      setEnabled(data.enabled);
      toast.success(
        data.enabled ? t("super.access.turnedOn") : t("super.access.turnedOff"),
      );
      setConfirmOpen(false);
      setPending(null);
    } catch {
      toast.error(t("super.access.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold text-primary">
          {t("super.access.title")}
        </h3>
        <Badge tone={enabled ? "success" : "error"}>
          {enabled ? t("super.access.enabled") : t("super.access.disabled")}
        </Badge>
      </div>

      <p className="text-xs text-muted">{t("super.access.description")}</p>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={enabled ? "outline" : "default"}
          disabled={busy || enabled}
          onClick={() => requestToggle(true)}
        >
          <ShieldCheck className="size-3.5" />
          {t("super.access.enable")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="danger"
          disabled={busy || !enabled}
          onClick={() => requestToggle(false)}
        >
          <ShieldAlert className="size-3.5" />
          {t("super.access.disable")}
        </Button>
      </div>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent
          title={t("super.access.confirmTitle")}
          description={
            pending
              ? t(pending ? "super.access.confirmEnableBody" : "super.access.confirmDisableBody")
              : ""
          }
          footer={
            <>
              <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                variant={pending ? "default" : "danger"}
                onClick={confirmToggle}
                disabled={busy}
              >
                {t("super.access.confirm")}
              </Button>
            </>
          }
        >
          <p className={cn("text-sm", pending === false ? "text-error" : "text-secondary")}>
            {pending
              ? t(pending ? "super.access.confirmEnableImpact" : "super.access.confirmDisableImpact")
              : ""}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
