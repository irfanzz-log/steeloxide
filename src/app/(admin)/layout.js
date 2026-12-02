import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";

import { DashboardShell } from "@/components/dashboard-shell";
import { ADMIN_NAV } from "@/components/dashboard-nav";
import { hasRole, ROLES } from "@/lib/rbac";
import { getSessionUser } from "@/lib/auth";
import { isAdminAccessEnabled } from "@/lib/admin-access";
import { T } from "@/components/t";

/**
 * Admin route-group layout.
 *
 * Auth + RBAC is enforced on the server for every /admin/* page:
 *  - no session            → /login?next=<current admin path>
 *  - MEMBER                → /login (they cannot use the dashboard)
 *  - ADMIN / SUPERADMIN    → rendered
 *  - page also requires SUPERADMIN and the user is only ADMIN → /admin
 *
 * The layout itself stays synchronous so the shell can be prerendered;
 * the `cookies()`/session work happens inside the child `AdminGate`, which
 * is wrapped in <Suspense> per the cacheComponents rules.
 */

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh bg-transparent">
      <aside className="hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-surface/40 lg:flex">
        <div className="h-14 shrink-0 border-b border-line" />
        <div className="space-y-2 p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton h-4 w-32 rounded" />
          ))}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-14 shrink-0 border-b border-line" />
        <div className="flex-1 space-y-4 px-4 py-6 sm:px-6 lg:px-10">
          <div className="skeleton h-6 w-48 rounded" />
          <div className="skeleton h-4 w-72 rounded" />
          <div className="skeleton h-40 w-full rounded-lg" />
        </div>
      </div>
    </div>
  );
}

async function AdminGate({ children, requireSuperadmin, pathname }) {
  const user = await getSessionUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(pathname)}`);
  }

  // Admins and superadmins only. The URL is stable for a member, so caching a
  // redirect here leaks nothing, but we never render dashboard chrome for them.
  if (!hasRole(user, ROLES.ADMIN)) {
    // Member hitting /admin/*: remember the real admin URL they asked for so
    // that after login they land back on it (if their role allows it later),
    // not on a hardcoded /admin.
    redirect(`/login?next=${encodeURIComponent(pathname)}`);
  }

  if (requireSuperadmin && !hasRole(user, ROLES.SUPERADMIN)) {
    // SUPERADMIN-only pages (users). Send admins somewhere useful.
    redirect("/admin");
  }

  // Global Admin Access Control: when a superadmin disables admin access, every
  // ADMIN (not SUPERADMIN) sees a read-only notice above the page content.
  // Data is never hidden or deleted — only operational actions are blocked,
  // and the backend guard rejects every mutation with 403 anyway.
  const adminAccessEnabled =
    user.role === ROLES.SUPERADMIN ? true : await isAdminAccessEnabled();

  return (
    <DashboardShell
      user={user}
      title={<T k="account.admin" />}
      subtitle={<T k="shell.admin.subtitle" />}
      items={ADMIN_NAV}
      badge="shell.badge.admin"
    >
      {user.role === ROLES.ADMIN && !adminAccessEnabled ? (
        <div className="mb-4 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm banner-warning">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          <p>
            <T k="admin.accessDisabled.title" />{" "}
            <span className="opacity-80"><T k="admin.accessDisabled.body" /></span>
          </p>
        </div>
      ) : null}
      {children}
    </DashboardShell>
  );
}

export const metadata = {
  title: { default: "Admin", template: "%s · Admin · Steel Oxide" },
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AdminGateFromHeaders>{children}</AdminGateFromHeaders>
    </Suspense>
  );
}

/** Reads the request path from headers (server-side, no client hook needed). */
async function AdminGateFromHeaders({ children }) {
  const { headers } = await import("next/headers");
  const store = await headers();
  const pathname = store.get("x-pathname") ?? store.get("x-invoke-path") ?? "/admin";
  return <AdminGate pathname={pathname}>{children}</AdminGate>;
}
