"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Search } from "lucide-react";
import { TAttrs } from "./t-attrs";

/**
 * The single storefront search input (submits to /search).
 *
 * Hidden on every /account/* route — the account area has its own navigation
 * (profile dropdown) and never needs catalog search in the header. Detection
 * is pathname-based inside this one component, so there is no duplicated
 * navbar: the same <SiteHeader> renders everywhere, just without the field on
 * account pages. Under Cache Components the hook must sit inside Suspense —
 * <SiteHeader> already wraps this in <Suspense fallback={null}>.
 */
export function HeaderSearch({ className = "" }) {
  const pathname = usePathname();
  if (pathname.startsWith("/account")) return null;

  return (
    <form action="/search" className={className}>
      <label className="relative mx-auto block w-full max-w-xl">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
        <TAttrs keys={{ placeholder: "search.placeholder", "aria-label": "nav.searchLabel" }}>
          <input
            name="q"
            type="search"
            placeholder="Search assets…"
            className="search-field h-8 w-full rounded border border-line-strong bg-surface pl-8 pr-3 text-sm text-primary placeholder:text-muted"
          />
        </TAttrs>
      </label>
    </form>
  );
}

/** Mobile variant — second row under the main bar, same hiding rule. */
export function HeaderSearchMobile() {
  const pathname = usePathname();
  if (pathname.startsWith("/account")) return null;

  return (
    <form action="/search" className="border-t border-line px-4 py-2 sm:hidden">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
        <TAttrs keys={{ placeholder: "search.placeholder", "aria-label": "nav.searchLabel" }}>
          <input
            name="q"
            type="search"
            placeholder="Search assets…"
            className="search-field h-8 w-full rounded border border-line-strong bg-surface pl-8 pr-3 text-sm text-primary placeholder:text-muted"
          />
        </TAttrs>
      </label>
    </form>
  );
}
