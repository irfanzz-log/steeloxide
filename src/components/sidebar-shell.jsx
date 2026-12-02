"use client";

import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";
import { DashboardNav } from "@/components/dashboard-nav";

/**
 * Collapsible desktop sidebar for the dashboard areas.
 *
 * Two modes, persisted in localStorage so the preference survives admin page
 * navigation and reloads:
 *  - expanded (default): w-56, wordmark + icon-and-label rows (DashboardNav
 *    renders labels when not collapsed)
 *  - collapsed: w-[72px], "SO" mark + icon-only rows with CSS tooltips
 *
 * Hydration safety: the stored preference is read in useEffect (never during
 * render), and the SSR/first-paint markup is always the expanded variant —
 * so there is no hydration mismatch and no flash of the wrong width.
 * Logo wordmark vs "SO" mark is swapped purely in CSS via [data-collapsed],
 * and the nav label/tooltip switch is driven by the `collapsed` state
 * passed to <DashboardNav> (a client component), so both stay in sync.
 *
 * Mobile (< lg) is untouched: the aside stays hidden and the header drawer
 * (AccountMobileNav) keeps handling navigation there.
 */

const STORAGE_KEY = "so-admin-sidebar";

export function SidebarShell({ logo, badge, items }) {
  const [collapsed, setCollapsed] = useState(false);
  const { t } = useLang();

  // Read persisted preference after mount only (avoids hydration mismatch).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "collapsed") {
        setCollapsed(true);
      }
    } catch {
      /* private mode etc. — stay expanded */
    }
  }, []);

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "collapsed" : "expanded");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const toggleLabel = collapsed ? t("shell.sidebarExpand") : t("shell.sidebarCollapse");

  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface/40 transition-[width] duration-250 ease-out lg:flex",
        collapsed ? "w-[72px]" : "w-56",
      )}
      aria-label={t("shell.adminNav")}
    >
      {/* Header row: logo (wordmark when expanded, hidden entirely when
          collapsed) + the toggle button. No border-b so the collapsed
          aside does not look cut off under the logo area. */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center px-2",
          collapsed ? "justify-center" : "justify-between",
        )}
      >
        {logo}
        <button
          type="button"
          onClick={toggle}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
          className="focus-ring grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-elevated hover:text-primary"
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4" strokeWidth={1.8} />
          ) : (
            <PanelLeftClose className="size-4" strokeWidth={1.8} />
          )}
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 scrollbar-thin [overflow-x:visible]">
        {badge && !collapsed ? (
          <p className="mb-2 px-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted">
            {t(badge)}
          </p>
        ) : null}
        <DashboardNav items={items} collapsed={collapsed} />
      </div>
    </aside>
  );
}
