"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserCheck, UserX } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { api } from "@/components/admin/api";
import { useLang } from "@/components/lang-provider";

const ROLE_LOWER_KEY = {
  MEMBER: "super.role.memberLower",
  ADMIN: "super.role.adminLower",
  SUPERADMIN: "super.role.superadminLower",
};

/**
 * Superadmin user administration.
 *
 * PATCH /api/superadmin/users/[id]   { role?: "MEMBER"|"ADMIN", isActive?: boolean }
 *
 * Server-side constraints this UI mirrors (never replaces):
 *  - The route requires SUPERADMIN (admins get 403).
 *  - SUPERADMIN targets are refused.
 *  - Nobody may change their own role; SUPERADMIN is never assignable here.
 *  - A role change or deactivation revokes all of the target's sessions.
 */
export function UserRowActions({ user, isSelf }) {
  const router = useRouter();
  const { t } = useLang();
  const [busy, setBusy] = useState(null); // "role" | "active"
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const isSuperadmin = user.role === "SUPERADMIN";
  const locked = isSuperadmin || isSelf;

  async function patch(payload, kind) {
    setBusy(kind);
    try {
      await api.patch(`/api/superadmin/users/${user.id}`, payload);
      toast.success(
        payload.role
          ? t("super.toastRoleUpdated")
          : payload.isActive
            ? t("super.toastActivated")
            : t("super.toastDeactivated"),
      );
      setConfirmDeactivate(false);
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("super.toastError"));
    } finally {
      setBusy(null);
    }
  }

  const nextRole = user.role === "ADMIN" ? "MEMBER" : "ADMIN";

  return (
    <div className="flex items-center justify-end gap-1.5">
      {locked ? (
        <span className="text-[11px] text-muted">
          {isSuperadmin ? t("super.lockedProtected") : t("super.lockedSelf")}
        </span>
      ) : (
        <>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy !== null}
            loading={busy === "role"}
            onClick={() => patch({ role: nextRole }, "role")}
            title={t("super.changeRoleTitle", { role: t(ROLE_LOWER_KEY[nextRole]) })}
          >
            {busy === "role" ? null : t("super.makeRole", { role: t(ROLE_LOWER_KEY[nextRole]) })}
          </Button>

          {user.isActive ? (
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-muted hover:text-error"
              aria-label={t("super.ariaDeactivate")}
              disabled={busy !== null}
              onClick={() => setConfirmDeactivate(true)}
            >
              <UserX className="size-3.5" />
            </Button>
          ) : (
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-success hover:text-success"
              aria-label={t("super.ariaActivate")}
              loading={busy === "active"}
              disabled={busy !== null}
              onClick={() => patch({ isActive: true }, "active")}
            >
              {busy === "active" ? null : <UserCheck className="size-3.5" />}
            </Button>
          )}
        </>
      )}

      <Dialog
        open={confirmDeactivate}
        onOpenChange={(open) => !open && setConfirmDeactivate(false)}
      >
        <DialogContent
          title={t("super.deactivateTitle", { email: user.email })}
          description={t("super.deactivateSub")}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => setConfirmDeactivate(false)}
                disabled={busy !== null}
              >
                {t("super.cancelBtn")}
              </Button>
              <Button
                variant="danger"
                loading={busy === "active"}
                onClick={() => patch({ isActive: false }, "active")}
              >
                {t("super.deactivateBtn")}
              </Button>
            </>
          }
        >
          <p className="text-sm text-secondary">
            {t("super.deactivateBody")}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
