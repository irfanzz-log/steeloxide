"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { T } from "./t";

const ITEM_BASE = "rounded px-2.5 py-1.5 text-sm transition-colors";

/**
 * Primary nav with active-state highlighting.
 *
 * `usePathname()` is runtime-only URL data, so under Cache Components
 * (next.config.mjs → cacheComponents: true) this component MUST be rendered
 * inside a <Suspense> boundary — see docs → blocking-prerender-client-hook.
 * <NavLinksStatic> is the fallback: identical markup, no active state, so the
 * header shell still prerenders with no layout shift.
 */
export function NavLinks({ links, className = "" }) {
  const pathname = usePathname();
  return (
    <nav className={className}>
      {links.map((link) => {
        const active =
          link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`${ITEM_BASE} ${
              active
                ? "bg-elevated font-medium text-primary"
                : "text-secondary hover:text-primary"
            }`}
          >
            <T k={link.labelKey ?? link.label} />
          </Link>
        );
      })}
    </nav>
  );
}

/** Suspense fallback for <NavLinks>: same markup, no active state. */
export function NavLinksStatic({ links, className = "" }) {
  return (
    <nav className={className}>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={`${ITEM_BASE} text-secondary hover:text-primary`}
        >
          <T k={link.labelKey ?? link.label} />
        </Link>
      ))}
    </nav>
  );
}
