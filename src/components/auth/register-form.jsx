"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { fieldErrorsFrom, postJson, toastFromError, useAnonymousCsrf } from "@/lib/form-client";
import { useLang } from "@/components/lang-provider";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Mirrors the server schema in /api/auth/register so errors surface before the request. */
function validate(values, t) {
  const errors = {};
  if (!values.name.trim()) errors.name = t("auth.nameRequired");
  else if (values.name.trim().length < 2) errors.name = t("auth.nameMin");
  else if (values.name.trim().length > 80) errors.name = t("member.nameMax");

  if (!values.email.trim()) errors.email = t("auth.emailRequired");
  else if (!EMAIL_RE.test(values.email.trim())) errors.email = t("member.emailInvalid");

  if (!values.password) errors.password = t("auth.passwordRequired");
  else if (values.password.length < 10) errors.password = t("member.passwordMin");
  else if (!/[a-zA-Z]/.test(values.password) || !/\d/.test(values.password)) {
    errors.password = t("member.passwordLetters");
  }

  if (!values.confirm) errors.confirm = t("member.confirmRequired");
  else if (values.confirm !== values.password) errors.confirm = t("auth.passwordMismatch");
  return errors;
}

export function RegisterForm() {
  useAnonymousCsrf();
  const { t } = useLang();
  const router = useRouter();
  const [values, setValues] = useState({ name: "", email: "", password: "", confirm: "" });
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

    const local = validate(values, t);
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }

    setPending(true);
    setErrors({});
    setFormError(null);

    const { ok, error } = await postJson("/api/auth/register", {
      name: values.name.trim(),
      email: values.email.trim(),
      password: values.password,
    });

    if (!ok) {
      setPending(false);
      if (error.details?.length) setErrors(fieldErrorsFrom(error.details));
      setFormError(error.message);
      toastFromError(error);
      return;
    }

    toast.success(t("auth.registerSuccess"));
    router.push("/account");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight text-primary">{t("auth.registerTitle")}</h1>
        <p className="text-xs text-muted">{t("auth.registerSubtitle")}</p>
      </header>

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("auth.name")} htmlFor="name" error={errors.name}>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder={t("member.namePlaceholder")}
            value={values.name}
            onChange={update("name")}
            aria-invalid={Boolean(errors.name)}
            disabled={pending}
            required
          />
        </Field>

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

        <Field
          label={t("auth.password")}
          htmlFor="password"
          error={errors.password}
          hint={t("auth.passwordHint")}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••••"
            value={values.password}
            onChange={update("password")}
            aria-invalid={Boolean(errors.password)}
            disabled={pending}
            required
          />
        </Field>

        <Field label={t("auth.confirmPassword")} htmlFor="confirm" error={errors.confirm}>
          <Input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="••••••••••"
            value={values.confirm}
            onChange={update("confirm")}
            aria-invalid={Boolean(errors.confirm)}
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
          {pending ? t("auth.creating") : (
            <>
              <UserPlus /> {t("auth.registerBtn")}
            </>
          )}
        </Button>
      </form>

      <p className="border-t border-line pt-4 text-center text-xs text-muted">
        {t("member.haveAccountText")}{" "}
        <Link href="/login" className="text-accent hover:text-accent-hover">
          {t("auth.signIn")}
        </Link>
      </p>
    </div>
  );
}
