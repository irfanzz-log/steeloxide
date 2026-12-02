"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

// Heavier client-only WebGL bundle — split so the initial page load never pays
// for it until an actual card needs it.
const CardModelCanvas = dynamic(
  () => import("@/components/card-model-canvas").then((m) => m.CardModelCanvas),
  { ssr: false },
);

/**
 * Catalog card media.
 *
 * The *choice* already happened server-side (attachAssetMedia →
 * primaryMediaType). This component only renders the decision:
 *
 *   "model" → WebGL canvas, with the still image held underneath so the tile
 *             is never blank while the GLB streams (or if it fails).
 *   "image" → the pinned/primary still image, no canvas at all.
 *   "none"  → caller renders the placeholder tile.
 *
 * The WebGL canvas mounts only once the card scrolls near the viewport
 * (IntersectionObserver) — a grid of 24 cards never opens 24 GL contexts.
 */
export function CardMedia({ mediaType = "model", previewUrl, thumb, name }) {
  const ref = useRef(null);
  const wantModel = mediaType === "model" && Boolean(previewUrl);
  // Initial state must match on server and client (hydration): start hidden,
  // the effect below flips it once the card is near the viewport.
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wantModel) return undefined;
    // No IntersectionObserver (old browser / test env): show on next frame.
    if (typeof IntersectionObserver === "undefined") {
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [wantModel]);

  const showModel = wantModel && visible && !failed;
  // Image mode: the still IS the tile. Model mode: the still is the backdrop
  // until the canvas paints.
  const showThumb = Boolean(thumb) && !showModel;

  return (
    <div ref={ref} className="absolute inset-0">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb}
          alt={name}
          loading="lazy"
          className={`size-full object-cover transition-opacity duration-300 ${
            showThumb ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : (
        <div className={`size-full bg-deep ${showThumb ? "" : "opacity-0"}`} />
      )}
      {showModel ? (
        <CardModelCanvas url={previewUrl} onError={() => setFailed(true)} />
      ) : null}
    </div>
  );
}
