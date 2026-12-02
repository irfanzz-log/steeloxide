"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { navIcon } from "@/components/nav-icons";
import { T } from "@/components/t";
import { useLang } from "@/components/lang-provider";

/**
 * Mobile navigation for the dashboard areas (< lg). The desktop sidebar stays
 * icon-only; on small screens the nav collapses into this header drawer so it
 * never eats screen width. Reuses the same `items` shape as <DashboardNav>.
 */
export function AccountMobileNav({ items, children }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { t } = useLang();
  const close = () => setOpen(false);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>{children}</DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-[2px] data-[state=open]:animate-[overlay-in_0.2s_ease-out]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed right-0 top-0 z-50 flex h-dvh w-[86%] max-w-xs flex-col border-l border-line-strong bg-background shadow-2xl outline-none data-[state=open]:animate-[drawer-in_0.28s_cubic-bezier(0.32,0.72,0,1)]"
        >
          <DialogPrimitive.Title className="sr-only">
            <T k="shell.openMenu" />
          </DialogPrimitive.Title>
          <div className="flex h-14 shrink-0 items-center justify-end border-b border-line pr-2">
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
          <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label={t("shell.openMenu")}>
            <ul className="space-y-1">
              {items.map(({ href, label, labelKey, icon, exact }) => {
                const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
                const Icon = navIcon(icon);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={close}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                        active
                          ? "bg-elevated font-medium text-primary"
                          : "text-secondary hover:bg-elevated/60 hover:text-primary",
                      )}
                    >
                      <Icon className="size-4 shrink-0" strokeWidth={active ? 2 : 1.7} />
                      <T k={labelKey ?? label} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
