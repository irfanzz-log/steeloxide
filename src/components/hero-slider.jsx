"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Hero background slideshow — pure background layer, never affects layout.
 *
 *  - `slides` are already-resolved public URLs (server side, from the asset
 *    gallery), so no storage keys reach the client.
 *  - Auto-advance every 4.5s with a 1200ms opacity crossfade plus a very
 *    subtle scale (1.04 → 1) so the change feels alive, not abrupt.
 *  - All slides are stacked absolutely and crossfaded via opacity — zero
 *    layout shift; the active slide is preloaded by the browser because
 *    every slide is mounted (opacity 0) from the start.
 *  - Dots at the bottom centre jump to a slide on click; active dot uses the
 *    UI primary, inactive ones are muted.
 *  - `prefers-reduced-motion` disables auto-advance and the scale effect.
 */
const AUTO_MS = 4500;
const FADE_MS = 1200;

export function HeroSlider({ slides, className }) {
  const [index, setIndex] = useState(0);
  const timer = useRef(null);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return undefined;
    setReduced(mq.matches);
    const onChange = (e) => setReduced(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (!slides.length || reduced) return undefined;
    timer.current = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, AUTO_MS);
    return () => clearInterval(timer.current);
  }, [slides.length, reduced]);

  if (!slides.length) return null;

  return (
    <>
      {/* Slides — absolute, opacity crossfade, right-to-left mask applied by
          the wrapper (.hero-slider-mask). aria-hidden: decorative only. */}
      <div
        className={cn("hero-slider-mask absolute inset-y-0 right-0 w-full opacity-25 sm:w-[72%] sm:opacity-100 lg:w-[62%]", className)}
        aria-hidden="true"
      >
        {slides.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt=""
            loading={i === 0 ? "eager" : "lazy"}
            fetchpriority={i === 0 ? "high" : "auto"}
            className={cn(
              "absolute inset-0 size-full object-cover transition-opacity ease-out",
              i === index ? "opacity-100" : "opacity-0",
              !reduced && "hero-slider-img",
            )}
            style={{
              transitionDuration: `${FADE_MS}ms`,
              transform: i === index && !reduced ? "scale(1)" : "scale(1.04)",
            }}
          />
        ))}
        {/* Extra vertical fade so the slides melt into the hero top/bottom
            edges and never look pasted on. */}
        <div className="absolute inset-0 bg-gradient-to-b from-background-deep/70 via-transparent to-background-deep/70" />
      </div>

      {/* Navigation dots — bottom centre of the hero, clickable. */}
      {slides.length > 1 ? (
        <div className="absolute inset-x-0 bottom-4 z-10 flex items-center justify-center gap-2 sm:bottom-6">
          {slides.map((src, i) => (
            <button
              key={src}
              type="button"
              aria-label={`Slide ${i + 1}`}
              aria-current={i === index}
              onClick={() => setIndex(i)}
              className={cn(
                "h-1.5 rounded-full transition-all duration-300",
                i === index
                  ? "w-6 bg-primary shadow-[0_0_8px_rgba(117,121,231,0.6)]"
                  : "w-1.5 bg-muted/40 hover:bg-muted/70",
              )}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
