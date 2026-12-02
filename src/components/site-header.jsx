import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "./brand";
import { NavLinks, NavLinksStatic } from "./nav-links";
import { UserMenu } from "./user-menu";
import { LanguageSwitcher } from "./language-switcher";
import { MobileMenu } from "./mobile-menu";
import { HeaderSearch, HeaderSearchMobile } from "./header-search";
import { getSessionUser } from "@/lib/auth";
import { ensureCsrfToken } from "@/lib/csrf";
import { T } from "./t";

const LINKS = [
  { href: "/", labelKey: "nav.home" },
  { href: "/assets", labelKey: "nav.assets" },
  { href: "/categories", labelKey: "nav.categories" },
];

/** Session-dependent area — streams in, keeps the header shell static. */
async function SessionNav() {
  const user = await getSessionUser();
  if (!user) {
    return (
      <>
        <Link
          href="/login"
          className="rounded px-2.5 py-1.5 text-sm text-secondary hover:text-primary"
        >
          <T k="auth.signIn" />
        </Link>
        <Link
          href="/register"
          className="rounded bg-accent px-3.5 py-1.5 text-sm font-medium text-on-accent hover:bg-accent-hover"
        >
          <T k="auth.signUp" />
        </Link>
      </>
    );
  }

  const csrfToken = await ensureCsrfToken();
  return <UserMenu user={user} csrfToken={csrfToken} />;
}

/** Mobile hamburger drawer — streams in with the real session user. */
async function MobileMenuSection() {
  const user = await getSessionUser();
  return <MobileMenu user={user} />;
}

function MobileMenuSkeleton() {
  return <div className="skeleton size-9 rounded-lg md:hidden" />;
}

function SessionNavSkeleton() {
  return (
    <>
      <div className="skeleton h-8 w-16 rounded" />
      <div className="skeleton h-8 w-28 rounded" />
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-background/85 backdrop-blur-md">
      {/* Desktop/tablet row: logo left, search center, nav + account right. */}
      <div className="mx-auto flex h-14 w-full items-center gap-4 px-4 sm:px-6 lg:px-10">
        <Logo />

        {/* Center search — the single search input; submits to /search.
            Hidden on /account/* via pathname check inside HeaderSearch. */}
        <Suspense fallback={<div className="hidden min-w-0 flex-1 sm:block" />}>
          <HeaderSearch className="hidden min-w-0 flex-1 sm:block" />
        </Suspense>

        <div className="ml-auto flex items-center gap-2">
          <Suspense
            fallback={<NavLinksStatic links={LINKS} className="hidden md:flex items-center gap-0.5" />}
          >
            <NavLinks links={LINKS} className="hidden md:flex items-center gap-0.5" />
          </Suspense>
          <LanguageSwitcher />
          {/* Desktop: session links / profile dropdown. Hidden on mobile —
              the hamburger drawer takes over there. */}
          <div className="hidden md:flex items-center gap-2">
            <Suspense fallback={<SessionNavSkeleton />}>
              <SessionNav />
            </Suspense>
          </div>
          {/* Mobile: hamburger menu (md:hidden so it never duplicates on desktop). */}
          <div className="md:hidden">
            <Suspense fallback={<MobileMenuSkeleton />}>
              <MobileMenuSection />
            </Suspense>
          </div>
        </div>
      </div>

      {/* Mobile row: compact navbar keeps the search on a second line so it
          stays thumb-friendly instead of being squeezed between logo and menu.
          Also hidden on /account/*. */}
      <Suspense fallback={null}>
        <HeaderSearchMobile />
      </Suspense>
    </header>
  );
}
