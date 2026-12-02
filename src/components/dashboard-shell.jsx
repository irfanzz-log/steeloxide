import Link from "next/link";
import { Menu } from "lucide-react";
import { Logo } from "@/components/brand";
import { SidebarShell } from "@/components/sidebar-shell";
import { UserMenu } from "@/components/user-menu";
import { AccountMobileNav } from "@/components/account-mobile-nav";
import { ensureCsrfToken } from "@/lib/csrf";

/**
 * Dashboard shell shared by the admin and superadmin areas (the backend
 * dashboard only — the public account area keeps SiteHeader/SiteFooter).
 *
 * Layout contract:
 *  - NO footer: the backend dashboard never renders the storefront footer.
 *  - outer wrapper is a full-height flex ROW: the sidebar (aside) is sticky
 *    and exactly h-dvh tall, so it always spans the full viewport height,
 *    independent of how tall the page content is, and it never gets cut off
 *    or painted over by the content column;
 *  - the header sits inside the content column (right of the aside), is
 *    sticky at top-0 with its own background, so it is never clipped or
 *    overlapped by the sidebar and stays aligned with the main content;
 *  - desktop (>= lg): collapsible sidebar via <SidebarShell> — expanded
 *    (w-56, wordmark + icon-and-label rows) by default, icon-only
 *    (w-[72px], "SO" mark + tooltips) when collapsed; the preference
 *    persists in localStorage so admin page navigation never resets it;
 *  - mobile/tablet: no sidebar — the nav moves into the header drawer
 *    (AccountMobileNav), unchanged;
 *  - no "Back" button in the sidebar: the dashboard is a destination, not a
 *    sub-page of the store.
 *
 * Server↔Client boundary: every prop passed to <SidebarShell> must be
 * serializable. `items` is a plain array of plain objects (icon is a STRING
 * key resolved inside the client nav, labels are dictionary keys), `badge`
 * and `logo` are React elements rendered here on the server — elements are
 * fine to pass, but FUNCTIONS are not, so the nav is rendered by the client
 * shell itself from the `items` data.
 */
export async function DashboardShell({ user, title, subtitle, items, badge, children }) {
  const csrfToken = await ensureCsrfToken();

  return (
    <div className="flex min-h-dvh bg-transparent">
      <SidebarShell
        badge={badge}
        items={items}
        logo={
          <>
            <span className="sidebar-logo-word">
              <Logo size="sm" />
            </span>
            <span className="sidebar-logo-mark">
              <Logo size="sm" variant="mark" />
            </span>
          </>
        }
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-background/90 px-4 backdrop-blur-md sm:px-6 lg:px-10">
          <div className="lg:hidden">
            <Logo size="sm" />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="lg:hidden">
              <AccountMobileNav items={items}>
                <button
                  type="button"
                  aria-label="Open menu"
                  className="focus-ring grid size-9 place-items-center rounded-lg border border-line-strong bg-elevated text-secondary transition-colors hover:text-primary"
                >
                  <Menu className="size-4" />
                </button>
              </AccountMobileNav>
            </div>
            <UserMenu user={user} csrfToken={csrfToken} />
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {title ? (
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-primary">{title}</h1>
              {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
