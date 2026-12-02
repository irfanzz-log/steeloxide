import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Skeleton } from "@/components/ui/card";

/**
 * Account area chrome — no sidebar. Account pages use the SAME public header
 * and footer as the storefront, so navigation lives in the navbar profile
 * dropdown and the content uses the full main container width.
 *
 * All chrome that reads cookies (session + CSRF) lives in ONE async component
 * so the layout's default export stays synchronous. The root body is a
 * min-h-full flex column, and <main> here is flex-1, so the footer sits right
 * after the content on long pages and at the bottom of the viewport on short
 * ones — no oversized bottom margin needed.
 */
function ShellSkeleton() {
  return (
    <>
      <header className="h-14 border-b border-line" />
      <main className="mx-auto w-full flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="mt-2 h-4 w-64" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-24 rounded-lg" />
          <Skeleton className="h-24 rounded-lg" />
        </div>
        <Skeleton className="mt-6 h-72 w-full rounded-lg" />
      </main>
    </>
  );
}

async function AccountChrome({ children }) {
  const user = await getSessionUser();
  if (!user) {
    const { headers } = await import("next/headers");
    const store = await headers();
    const pathname = store.get("x-pathname") ?? store.get("x-invoke-path") ?? "/account";
    redirect(`/login?next=${encodeURIComponent(pathname)}`);
  }

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}

export default function AccountLayout({ children }) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AccountChrome>{children}</AccountChrome>
    </Suspense>
  );
}
