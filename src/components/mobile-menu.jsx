"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Boxes,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Receipt,
  Settings,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { T } from "./t";
import { useLang } from "./lang-provider";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";

const PRIMARY_LINKS = [
  { href: "/", labelKey: "nav.home", icon: Home, exact: true },
  { href: "/assets", labelKey: "nav.assets", icon: Boxes },
  { href: "/categories", labelKey: "nav.categories", icon: LayoutGrid },
];

function MenuLink({ href, labelKey, icon: Icon, active, onNavigate }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
        active
          ? "bg-elevated font-medium text-primary"
          : "text-secondary hover:bg-elevated/60 hover:text-primary",
      )}
    >
      <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.7} />
      <T k={labelKey} />
    </Link>
  );
}

/**
 * Mobile hamburger drawer (slides in from the right). Replaces the old bottom
 * navigation and the profile icon on small screens; the desktop header is
 * untouched (`md:hidden` wrappers live in site-header).
 *
 * `user` is passed from the server (getSessionUser) via the async
 * <MobileMenuSection> in site-header, so the account block and role-based
 * items (Admin / Superadmin) come from the real session — route protection
 * itself still runs server-side in the route guards, this is only UI.
 *
 * Radix Dialog provides Escape-to-close, overlay-click close, focus trap and
 * body scroll lock while open. Picking any link closes the drawer.
 */
export function MobileMenu({ user }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useLang();
  const close = () => setOpen(false);

  async function logout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { [CSRF_HEADER_NAME]: readCsrfToken() },
      credentials: "same-origin",
    });
    // Hard navigation clears the client router cache so no stale session
    // state can keep the UI signed in after the cookie is gone.
    window.location.href = "/";
  }

  const isAdmin = user?.role === "ADMIN" || user?.role === "SUPERADMIN";
  const isSuperadmin = user?.role === "SUPERADMIN";
  const initials = user ? (user.name || user.email).slice(0, 2).toUpperCase() : "";

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={t("shell.openMenu")}
          className="focus-ring grid size-9 place-items-center rounded-lg border border-line-strong bg-elevated text-secondary transition-colors hover:text-primary"
        >
          <Menu className="size-4" />
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-[2px] data-[state=open]:animate-[overlay-in_0.2s_ease-out]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed right-0 top-0 z-50 flex h-dvh w-[86%] max-w-xs flex-col border-l border-line-strong bg-background shadow-2xl outline-none data-[state=open]:animate-[drawer-in_0.28s_cubic-bezier(0.32,0.72,0,1)]"
        >
          <DialogPrimitive.Title className="sr-only">
            <T k="shell.openMenu" />
          </DialogPrimitive.Title>

          <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-4 pr-2">
            <span className="text-[13px] font-semibold uppercase tracking-[0.18em] text-primary">
              Steel<span className="text-muted">oxide</span>
            </span>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label={t("shell.closeMenu")}
                className="focus-ring grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-elevated hover:text-primary"
              >
                <X className="size-5" />
              </button>
            </DialogPrimitive.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-3">
            <nav aria-label={t("shell.openMenu")}>
              <ul className="space-y-1">
                {PRIMARY_LINKS.map((link) => {
                  const active = link.exact
                    ? pathname === link.href
                    : pathname.startsWith(link.href);
                  return (
                    <li key={link.href}>
                      <MenuLink {...link} active={active} onNavigate={close} />
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="my-3 h-px bg-line" role="separator" />

            {user ? (
              <>
                <div className="flex items-center gap-3 px-3 py-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong bg-elevated text-[11px] font-semibold text-secondary">
                    {initials}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-primary">
                      {user.name || user.email}
                    </span>
                    <span className="block truncate text-xs text-muted">{user.email}</span>
                  </span>
                </div>
                <ul className="mt-1 space-y-1">
                  <li>
                    <MenuLink
                      href="/account"
                      labelKey="menu.accountOverview"
                      icon={User}
                      active={pathname === "/account"}
                      onNavigate={close}
                    />
                  </li>
                  <li>
                    <MenuLink
                      href="/account/settings"
                      labelKey="menu.profileSecurity"
                      icon={Settings}
                      active={pathname.startsWith("/account/settings")}
                      onNavigate={close}
                    />
                  </li>
                  <li>
                    <MenuLink
                      href="/account/transactions"
                      labelKey="menu.transactionHistory"
                      icon={Receipt}
                      active={pathname.startsWith("/account/transactions")}
                      onNavigate={close}
                    />
                  </li>
                  {isAdmin ? (
                    <li>
                      <MenuLink
                        href="/admin"
                        labelKey="account.admin"
                        icon={LayoutDashboard}
                        active={pathname.startsWith("/admin")}
                        onNavigate={close}
                      />
                    </li>
                  ) : null}
                  {isSuperadmin ? (
                    <li>
                      <MenuLink
                        href="/superadmin"
                        labelKey="account.superadmin"
                        icon={ShieldCheck}
                        active={pathname.startsWith("/superadmin")}
                        onNavigate={close}
                      />
                    </li>
                  ) : null}
                </ul>
                <div className="my-3 h-px bg-line" role="separator" />
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-error transition-colors hover:bg-error/10"
                >
                  <LogOut className="size-4 shrink-0" strokeWidth={1.7} />
                  <T k="auth.signOut" />
                </button>
              </>
            ) : (
              <div className="grid gap-2">
                <Link
                  href="/login"
                  onClick={close}
                  className="flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong text-sm font-medium text-primary transition-colors hover:bg-elevated"
                >
                  <LogIn className="size-4" strokeWidth={1.7} />
                  <T k="auth.signIn" />
                </Link>
                <Link
                  href="/register"
                  onClick={close}
                  className="flex h-10 items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover"
                >
                  <UserPlus className="size-4" strokeWidth={1.7} />
                  <T k="auth.signUp" />
                </Link>
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
