"use client";

import { useMemo, useState } from "react";
import { Box } from "lucide-react";
import { cn } from "@/lib/cn";
import AssetViewer from "@/components/asset-viewer-lazy";
import { useLang } from "@/components/lang-provider";

function PreviewFallback({ title, description }) {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="grid size-11 place-items-center rounded-full border border-line bg-elevated text-muted">
        <Box className="size-5" strokeWidth={1.5} />
      </div>
      <div>
        <p className="text-sm font-medium text-secondary">{title}</p>
        <p className="mt-1 max-w-xs text-xs text-muted">{description}</p>
      </div>
    </div>
  );
}

/**
 * Asset detail media panel.
 *
 * Two things are decided here, and only here:
 *   1. Which slide leads (`primaryMediaType` from the server resolver — the
 *      same value the cards received, so detail and catalogue never disagree).
 *   2. The order of the remaining slides.
 *
 * The 3D viewer stays available as its own slide even when the admin chose
 * Image Preview — choosing a cover image must not remove the interactive
 * model from the product page.
 */
export function AssetGallery({
  images = [],
  previewUrl = null,
  name,
  primaryMediaType = "model",
  primaryImageId = null,
}) {
  const { t } = useLang();

  // Pinned image first, then the legacy isPrimary flag, then sort order.
  const ordered = useMemo(() => {
    const arr = [...images];
    arr.sort((a, b) => {
      if (primaryImageId) {
        const pa = a.id === primaryImageId ? 1 : 0;
        const pb = b.id === primaryImageId ? 1 : 0;
        if (pa !== pb) return pb - pa;
      }
      const flag = Number(b.isPrimary ?? false) - Number(a.isPrimary ?? false);
      if (flag) return flag;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    });
    return arr;
  }, [images, primaryImageId]);

  const slides = useMemo(
    () => [
      ...(previewUrl ? [{ type: "preview", key: "preview" }] : []),
      ...ordered.map((img, i) => ({ type: "image", key: img.id ?? `image-${i}`, img, index: i })),
    ],
    [previewUrl, ordered],
  );

  const initialActive = useMemo(() => {
    if (primaryMediaType === "model" && previewUrl) return "preview";
    if (primaryMediaType === "image" && ordered.length) return 0;
    return previewUrl ? "preview" : 0;
  }, [primaryMediaType, previewUrl, ordered.length]);

  const [active, setActive] = useState(initialActive);
  const activeImage = typeof active === "number" ? ordered[active] : null;

  return (
    <div className="w-full space-y-3">
      {/* Fill the media column width, but keep a moderate ratio so the preview
          doesn't balloon past its frame on tall viewports. */}
      <div className="relative aspect-[4/3] max-h-[60vh] w-full overflow-hidden rounded-lg border border-line bg-deep sm:aspect-[3/2] lg:aspect-[16/10] lg:max-h-[70vh]">
        {active === "preview" && previewUrl ? (
          <>
            <AssetViewer url={previewUrl} />
            <span className="pointer-events-none absolute left-3 top-3 rounded-sm border border-accent/30 bg-background/70 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-accent backdrop-blur-sm">
              {t("product.live")}
            </span>
          </>
        ) : activeImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={activeImage.objectKey}
            alt={t("store.renderAlt", { name, n: (typeof active === "number" ? active : 0) + 1 })}
            className="size-full object-contain"
          />
        ) : previewUrl ? (
          <PreviewFallback
            title={t("store.previewProcessing")}
            description={t("store.previewProcessingSub")}
          />
        ) : (
          <PreviewFallback
            title={t("store.noMedia")}
            description={t("store.noMediaHint")}
          />
        )}
      </div>

      {slides.length > 1 ? (
        <div
          className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin"
          role="tablist"
          aria-label={t("store.galleryLabel")}
        >
          {slides.map((slide) => {
            const isPreview = slide.type === "preview";
            const selected = active === (isPreview ? "preview" : slide.index);
            return (
              <button
                key={slide.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(isPreview ? "preview" : slide.index)}
                className={cn(
                  "relative size-16 shrink-0 overflow-hidden rounded border transition-colors focus-ring",
                  selected
                    ? "border-accent/60 ring-1 ring-accent/30"
                    : "border-line hover:border-line-strong",
                )}
              >
                {isPreview ? (
                  <span className="flex size-full flex-col items-center justify-center gap-1 bg-elevated text-accent">
                    <Box className="size-4" />
                    <span className="font-mono text-[9px] uppercase tracking-wider">3D</span>
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={slide.img.objectKey} alt="" className="size-full object-cover" />
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
