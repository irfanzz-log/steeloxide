"use client";

import Link from "next/link";
import {
  LogOut,
  LayoutDashboard,
  ShieldCheck,
  LayoutGrid,
  Receipt,
  Settings,
} from "lucide-react";
import {
  Dropdown,
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
  DropdownTrigger,
} from "./ui/dropdown";
import { T } from "./t";
import { useLang } from "./lang-provider";

export function UserMenu({ user, csrfToken }) {
  const { t } = useLang();
  async function logout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "x-csrf-token": csrfToken ?? "" },
      credentials: "same-origin",
    });
    // Hard navigation clears the client router cache so no stale session
    // state can keep the UI signed in after the cookie is gone.
    window.location.href = "/";
  }

  const initials = (user.name || user.email).slice(0, 2).toUpperCase();
  const displayName = user.name?.trim();

  return (
    <Dropdown>
      <DropdownTrigger
        className="focus-ring grid size-8 place-items-center rounded-full border border-line-strong bg-elevated text-[11px] font-semibold text-secondary hover:text-primary"
        aria-label={t("shell.accountMenu")}
      >
        {initials}
      </DropdownTrigger>
      <DropdownContent className="min-w-52 max-w-[calc(100vw-2rem)]">
        {/* Identity block: name + email */}
        <DropdownLabel>
          <span className="flex flex-col gap-0.5 normal-case tracking-normal">
            {displayName ? (
              <span className="text-xs font-semibold text-primary">{displayName}</span>
            ) : null}
            <span className="truncate text-[11px] font-normal text-muted">{user.email}</span>
          </span>
        </DropdownLabel>
        <DropdownSeparator />
        {/* Account navigation (sidebar removed — all account links live here) */}
        <DropdownItem asChild>
          <Link href="/account">
            <LayoutGrid className="size-4" /> <T k="menu.accountOverview" />
          </Link>
        </DropdownItem>
        <DropdownItem asChild>
          <Link href="/account/settings">
            <Settings className="size-4" /> <T k="menu.profileSecurity" />
          </Link>
        </DropdownItem>
        <DropdownItem asChild>
          <Link href="/account/transactions">
            <Receipt className="size-4" /> <T k="menu.transactionHistory" />
          </Link>
        </DropdownItem>
        {(user.role === "ADMIN" || user.role === "SUPERADMIN") && (
          <>
            <DropdownSeparator />
            <DropdownItem asChild>
              <Link href="/admin">
                <LayoutDashboard className="size-4" /> <T k="account.admin" />
              </Link>
            </DropdownItem>
          </>
        )}
        {user.role === "SUPERADMIN" && (
          <DropdownItem asChild>
            <Link href="/superadmin">
              <ShieldCheck className="size-4" /> <T k="account.superadmin" />
            </Link>
          </DropdownItem>
        )}
        <DropdownSeparator />
        <DropdownItem onSelect={logout}>
          <LogOut className="size-4" /> <T k="auth.signOut" />
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}
