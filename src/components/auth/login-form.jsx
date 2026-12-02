"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { postJson, toastFromError, useAnonymousCsrf } from "@/lib/form-client";
import { useLang } from "@/components/lang-provider";

/** Only follow same-origin, path-absolute `next` targets. */
function safeNext(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

/** Read the last-visited-page cookie written by the edge proxy (client side). */
function readLastPath() {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith("so_last_path="));
  if (!match) return null;
  const value = decodeURIComponent(match.slice("so_last_path=".length));
  return value.startsWith("/") && !value.startsWith("//") ? value : null;
}

export function LoginForm({ next }) {
  useAnonymousCsrf();
  const { t } = useLang();
  const router = useRouter();
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [pending, setPending] = useState(false);

  function update(field) {
    return (event) => {
      setValues((prev) => ({ ...prev, [field]: event.target.value }));
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
      if (formError) setFormError(null);
    };
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const local = {};
    if (!values.email.trim()) local.email = t("auth.emailRequired");
    if (!values.password) local.password = t("auth.passwordRequired");
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    setPending(true);
    setErrors({});
    setFormError(null);

    const { ok, data, error } = await postJson("/api/auth/login", {
      email: values.email.trim(),
      password: values.password,
    });

    if (!ok) {
      setPending(false);
      if (error.code === "VALIDATION") {
        setErrors({ email: t("member.emailCheck") });
      }
      setFormError(error.message);
      toastFromError(error);
      return;
    }

    toast.success(t("auth.loginSuccess"));
    // Priority: explicit ?next= (checkout / favorites / admin guards) → last
    // visited page (so_last_path cookie set by the edge proxy) → /account.
    const fallback = readLastPath() ?? "/account";
    router.push(safeNext(next) ?? fallback);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-primary">{t("auth.loginTitle")}</h1>
        <p className="text-xs text-muted">{t("auth.loginSubtitle")}</p>
      </header>

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("auth.email")} htmlFor="email" error={errors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder={t("member.emailPlaceholder")}
            value={values.email}
            onChange={update("email")}
            aria-invalid={Boolean(errors.email)}
            disabled={pending}
            required
          />
        </Field>

        <Field label={t("auth.password")} htmlFor="password" error={errors.password}>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••••"
            value={values.password}
            onChange={update("password")}
            aria-invalid={Boolean(errors.password)}
            disabled={pending}
            required
          />
        </Field>

        {formError ? (
          <p
            role="alert"
            className="rounded border border-error/30 bg-error/10 px-3 py-2 text-xs text-error"
          >
            {formError}
          </p>
        ) : null}

        <Button type="submit" className="w-full" loading={pending} disabled={pending}>
          {pending ? t("auth.signingIn") : (
            <>
              <LogIn /> {t("auth.signIn")}
            </>
          )}
        </Button>
      </form>

      <p className="border-t border-line pt-4 text-center text-xs text-muted">
        {t("member.noAccountText")}{" "}
        <Link href="/register" className="text-accent hover:text-accent-hover">
          {t("auth.registerBtn")}
        </Link>
      </p>
    </div>
  );
}
