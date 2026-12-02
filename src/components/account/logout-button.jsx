"use client";

import { useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { postJson } from "@/lib/form-client";
import { useLang } from "@/components/lang-provider";

/**
 * Ends the session via POST /api/auth/logout (CSRF-protected, token read from
 * the `so_csrf` cookie issued by the dashboard shell), then returns to the store.
 */
export function LogoutButton({ className }) {
  const { t } = useLang();
  const [pending, setPending] = useState(false);

  async function logout() {
    if (pending) return;
    setPending(true);
    const { ok, error } = await postJson("/api/auth/logout");
    if (!ok) {
      setPending(false);
      toast.error(error.message);
      return;
    }
    toast.success(t("member.logoutSuccess"));
    // Hard navigation: drops all in-memory client state (router cache, forms)
    // so a stale session can never make the next page render as signed-in.
    window.location.href = "/";
  }

  return (
    <Button
      type="button"
      variant="secondary"
      className={className}
      onClick={logout}
      loading={pending}
      disabled={pending}
    >
      {pending ? (
        t("member.signingOut")
      ) : (
        <>
          <LogOut /> {t("auth.signOut")}
        </>
      )}
    </Button>
  );
}

/** Small inline link styled as a row action. */
export function RowLink({ href, children }) {
  return (
    <Link href={href} className="text-xs text-accent hover:text-accent-hover">
      {children}
    </Link>
  );
}
