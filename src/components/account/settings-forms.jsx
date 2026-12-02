"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { fieldErrorsFrom, postJson, requestJson, toastFromError } from "@/lib/form-client";
import { T } from "@/components/t";
import { useLang } from "@/components/lang-provider";

/**
 * Account settings forms: profile (name), security (password), danger zone
 * (delete with a typed-DELETE confirmation dialog). All mutations go through
 * CSRF-protected API routes; nothing is stored client-side.
 */
export function ProfileForm({ initialName, email }) {
  const { t } = useLang();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError(t("auth.nameMin"));
      return;
    }
    if (trimmed.length > 80) {
      setError(t("member.nameMax"));
      return;
    }
    setPending(true);
    setError(null);
    const { ok, error: apiError } = await requestJson("PATCH", "/api/account/profile", { name: trimmed });
    setPending(false);
    if (!ok) {
      const details = Array.isArray(apiError?.details) ? apiError.details : null;
      setError(details?.[0]?.message ?? apiError?.message ?? t("member.genericError"));
      return;
    }
    toast.success(t("settings.saved"));
  }

  return (
    <Card>
      <CardHeader title={<T k="settings.profile" />} description={<T k="settings.profileSub" />} />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label={<T k="auth.name" />} htmlFor="profile-name" error={error ?? undefined}>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t("member.namePlaceholder")}
              disabled={pending}
            />
          </Field>
          <Field label={<T k="auth.email" />} htmlFor="profile-email" hint={<T k="settings.emailNote" />}>
            <Input id="profile-email" type="email" value={email} readOnly disabled className="bg-elevated/50" />
          </Field>
          <div>
            <Button type="submit" size="md" loading={pending} disabled={pending}>
              {pending ? t("settings.saving") : t("settings.save")}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function PasswordForm() {
  const { t } = useLang();
  const router = useRouter();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);

  function update(field) {
    return (event) => {
      setValues((prev) => ({ ...prev, [field]: event.target.value }));
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    };
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    const local = {};
    if (!values.currentPassword) local.currentPassword = t("auth.passwordRequired");
    if (values.newPassword.length < 10) local.newPassword = t("member.passwordMin");
    else if (!/[a-zA-Z]/.test(values.newPassword) || !/\d/.test(values.newPassword)) {
      local.newPassword = t("member.passwordLetters");
    }
    if (!values.confirm) local.confirm = t("member.confirmRequired");
    else if (values.confirm !== values.newPassword) local.confirm = t("auth.passwordMismatch");
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    setPending(true);
    setErrors({});
    const { ok, error } = await postJson("/api/account/password", {
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    setPending(false);
    if (!ok) {
      if (error?.code === "FORBIDDEN") {
        setErrors({ currentPassword: t("settings.wrongCurrent") });
      } else {
        toastFromError(error);
      }
      return;
    }
    toast.success(t("settings.passwordChanged"));
    setValues({ currentPassword: "", newPassword: "", confirm: "" });
    router.refresh();
  }

  return (
    <Card>
      <CardHeader title={<T k="settings.security" />} description={<T k="settings.securitySub" />} />
      <CardBody>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label={<T k="settings.currentPassword" />} htmlFor="current-password" error={errors.currentPassword}>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={values.currentPassword}
              onChange={update("currentPassword")}
              disabled={pending}
            />
          </Field>
          <Field label={<T k="settings.newPassword" />} htmlFor="new-password" error={errors.newPassword} hint={t("auth.passwordHint")}>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={values.newPassword}
              onChange={update("newPassword")}
              disabled={pending}
            />
          </Field>
          <Field label={<T k="settings.confirmNewPassword" />} htmlFor="confirm-password" error={errors.confirm}>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={values.confirm}
              onChange={update("confirm")}
              disabled={pending}
            />
          </Field>
          <div>
            <Button type="submit" size="md" loading={pending} disabled={pending}>
              <KeyRound />
              {pending ? t("settings.changingPassword") : t("settings.changePassword")}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}

export function DangerZone() {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);

  async function onDelete() {
    if (pending || confirmation !== "DELETE") return;
    setPending(true);
    const { ok, error: apiError } = await requestJson("DELETE", "/api/account/delete", { confirmation });
    if (!ok) {
      setPending(false);
      toastFromError(apiError);
      return;
    }
    toast.success(t("settings.deleted"));
    // Hard navigation: session + CSRF cookies were cleared server-side.
    window.location.href = "/";
  }

  return (
    <Card className="border-danger/40">
      <CardHeader title={<T k="settings.danger" />} description={<T k="settings.dangerSub" />} />
      <CardBody>
        <Button variant="danger" size="md" onClick={() => setOpen(true)}>
          <Trash2 /> <T k="settings.deleteAccount" />
        </Button>

        <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setConfirmation(""); }}>
          <DialogContent
            title={<T k="settings.deleteConfirmTitle" />}
            description={<T k="settings.deleteConfirmSub" />}
            footer={
              <>
                <Button variant="secondary" size="sm" onClick={() => setOpen(false)} disabled={pending}>
                  <T k="common.cancel" />
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={onDelete}
                  loading={pending}
                  disabled={pending || confirmation !== "DELETE"}
                >
                  {pending ? t("settings.deleting") : t("settings.deleteAccount")}
                </Button>
              </>
            }
          >
            <Field label={<T k="settings.deleteConfirmSub" />} htmlFor="delete-confirmation">
              <Input
                id="delete-confirmation"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={t("settings.deletePlaceholder")}
                autoComplete="off"
                disabled={pending}
              />
            </Field>
          </DialogContent>
        </Dialog>
      </CardBody>
    </Card>
  );
}
