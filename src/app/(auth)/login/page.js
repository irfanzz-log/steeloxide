import { Suspense } from "react";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { LoginForm } from "@/components/auth/login-form";
import { getSessionUser } from "@/lib/auth";
import { LAST_PATH_COOKIE } from "@/proxy";

export const metadata = { title: "Sign in" };

/** Last visited page from the edge proxy cookie; null when absent/invalid. */
async function lastVisitedPath() {
  const store = await cookies();
  const value = store.get(LAST_PATH_COOKIE)?.value;
  if (value && value.startsWith("/") && !value.startsWith("//")) return value;
  return null;
}

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-5 w-24 rounded" />
        <div className="skeleton h-3 w-52 rounded" />
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="space-y-1.5">
          <div className="skeleton h-3 w-16 rounded" />
          <div className="skeleton h-9 w-full rounded" />
        </div>
      ))}
      <div className="skeleton h-9 w-full rounded" />
    </div>
  );
}

/**
 * Both `searchParams` and the session cookie are runtime data, so they are
 * awaited *inside* this component — which sits in the <Suspense> boundary —
 * keeping the page shell prerenderable under Cache Components.
 *
 * Redirect target priority:
 *   1. explicit ?next= (checkout/favorite/admin guards) — always wins
 *   2. so_last_path cookie (last page the visitor opened, set by the edge
 *      proxy) — so logging in from a plain /login visit returns them to
 *      where they were instead of forcing /account
 *   3. /account as the final fallback
 */
async function LoginScreen({ searchParams }) {
  const params = await searchParams;
  const raw = typeof params?.next === "string" ? params.next : null;
  // Same-origin absolute paths only: reject protocol-relative "//host" and schemes.
  const next =
    raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : null;

  const user = await getSessionUser();
  if (user) redirect(next ?? (await lastVisitedPath()) ?? "/account");
  return <LoginForm next={next} />;
}

export default function LoginPage({ searchParams }) {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <LoginScreen searchParams={searchParams} />
    </Suspense>
  );
}
