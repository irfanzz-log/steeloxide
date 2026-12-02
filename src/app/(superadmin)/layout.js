import { Suspense } from "react";
import { redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard-shell";
import { SUPERADMIN_NAV } from "@/components/nav-config";
import { hasRole, ROLES } from "@/lib/rbac";
import { getSessionUser } from "@/lib/auth";
import { T } from "@/components/t";

/**
 * Superadmin route-group layout — deliberately separate from /admin.
 *
 * A plain ADMIN hitting any /superadmin/* URL is redirected to /admin, and the
 * API routes under /api/superadmin enforce the same rule server-side
 * (requireUser({ role: ROLES.SUPERADMIN })). Frontend gating alone is never
 * treated as authorization.
 *
 * The layout stays synchronous so the shell prerenders under Cache Components;
 * cookies()/session work happens inside <SuperadminGate>, in Suspense.
 */

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh bg-transparent">
      <aside className="hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-surface/40 lg:flex">
        <div className="h-14 shrink-0 border-b border-line" />
        <div className="space-y-2 p-4">
          {Array.from({ length: 6 }, (_, i) => (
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

async function SuperadminGate({ children }) {
  const user = await getSessionUser();
  const { headers } = await import("next/headers");
  const store = await headers();
  const pathname = store.get("x-pathname") ?? store.get("x-invoke-path") ?? "/superadmin";

  if (!user) redirect(`/login?next=${encodeURIComponent(pathname)}`);

  // Admins are sent to their own dashboard instead of a login loop: they are
  // authenticated but this surface is out of their role.
  if (!hasRole(user, ROLES.SUPERADMIN)) {
    if (hasRole(user, ROLES.ADMIN)) redirect("/admin");
    redirect(`/login?next=${encodeURIComponent(pathname)}`);
  }

  return (
    <DashboardShell
      user={user}
      title={<T k="account.superadmin" />}
      subtitle={<T k="shell.super.subtitle" />}
      items={SUPERADMIN_NAV}
      badge="shell.badge.system"
    >
      {children}
    </DashboardShell>
  );
}

export const metadata = {
  title: { default: "Superadmin", template: "%s · Superadmin · Steel Oxide" },
  robots: { index: false, follow: false },
};

export default function SuperadminLayout({ children }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <SuperadminGate>{children}</SuperadminGate>
    </Suspense>
  );
}
