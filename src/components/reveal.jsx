"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * Scroll-reveal wrapper — one shared IntersectionObserver per mounted Reveal
 * list is overkill; instead every Reveal registers itself into a module-level
 * observer singleton (see below), so N elements cost ONE observer.
 *
 * Behaviour:
 *  - initial state: opacity 0 + translateY(24px) via the .reveal CSS class
 *    (transform/opacity only — compositor-friendly, zero layout shift)
 *  - when the element enters the viewport: .reveal-visible is added, the CSS
 *    transition plays fade-up (560ms ease-out), then the element is
 *    UNOBSERVED so it never animates again on scroll up/down
 *  - `delay` sets a light stagger (capped by callers, max ~240ms)
 *  - prefers-reduced-motion: the media query in globals.css forces the
 *    element visible immediately (no transition), and JS also skips observing
 *  - no-JS / observer failure: elements carry .reveal only when JS is active
 *    (the class is added by this client component), so SSR HTML is always
 *    fully visible — content can never be stuck hidden.
 */

const OBSERVER_KEY = "__steeloxideRevealObserver";

function getObserver() {
  if (typeof window === "undefined") return null;
  const w = window;
  if (!w[OBSERVER_KEY]) {
    if (!("IntersectionObserver" in w)) return null;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          el.classList.add("reveal-visible");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
    );
    w[OBSERVER_KEY] = io;
  }
  return w[OBSERVER_KEY];
}

export function Reveal({ as: Tag = "div", variant = "up", delay = 0, className, children, ...props }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    // Reduced motion: show immediately, never observe.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("reveal-visible");
      return undefined;
    }
    const io = getObserver();
    if (!io) {
      // No IntersectionObserver support — never leave content hidden.
      el.classList.add("reveal-visible");
      return undefined;
    }
    if (delay > 0) el.style.transitionDelay = `${Math.min(delay, 240)}ms`;
    io.observe(el);
    return () => io.unobserve(el);
  }, [delay]);

  return (
    <Tag ref={ref} className={cn("reveal", variant === "left" && "reveal-left", className)} {...props}>
      {children}
    </Tag>
  );
}
