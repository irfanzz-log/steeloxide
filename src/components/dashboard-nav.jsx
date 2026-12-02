"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { navIcon } from "@/components/nav-icons";
import { useLang } from "@/components/lang-provider";

export { ADMIN_NAV, SUPERADMIN_NAV } from "@/components/nav-config";

/**
 * Sidebar navigation — supports two display modes driven by `collapsed`:
 *  - expanded: icon + label rows, left aligned
 *  - collapsed: icon-only rows, centered, with a CSS tooltip on hover/focus
 *    (tooltip escapes the sidebar because the scroll container has
 *    overflow-x-hidden but the tooltip is positioned to the RIGHT of the
 *    icon, inside the nav area's own stacking context — see .nav-tooltip
 *    in globals.css; the aside itself never clips it horizontally because
 *    the tooltip opens rightward into the content column... to be safe the
 *    aside keeps overflow visible on Y only via the inner scroller, and the
 *    tooltip uses position:fixed-free absolute anchoring that stays within
 *    the visible aside width + extends over the content, which is allowed
 *    since the aside has no overflow:hidden on X at the aside level).
 *
 * `items` comes from a Server Component layout, so `icon` is a STRING key
 * resolved here via navIcon(). Labels arrive as a `labelKey` dictionary key,
 * translated here, with `label` as the fallback.
 */
export function DashboardNav({ items, collapsed = false, className }) {
  const pathname = usePathname();
  const { t } = useLang();
  return (
    <nav className={cn("space-y-0.5", className)} aria-label={t("shell.adminNav")}>
      {items.map(({ href, label, labelKey, icon, exact }) => {
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        const Icon = navIcon(icon);
        const text = t(labelKey ?? label);
        return (
          <Link
            key={href}
            href={href}
            title={collapsed ? text : undefined}
            aria-label={text}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group/nav relative flex items-center rounded text-sm transition-colors",
              collapsed
                ? "justify-center px-0 py-2.5"
                : "gap-2.5 px-2.5 py-2",
              active
                ? "bg-elevated font-medium text-primary"
                : "text-secondary hover:bg-elevated hover:text-primary",
            )}
          >
            <Icon
              className={cn("size-4 shrink-0", active && "text-accent")}
              strokeWidth={1.8}
            />
            {collapsed ? (
              <span className="nav-tooltip pointer-events-none">{text}</span>
            ) : (
              <span className="truncate">{text}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
