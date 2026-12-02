"use client";

import { useMemo, useState } from "react";
import { Box, Check, Crown, ImageIcon, Package, TriangleAlert } from "lucide-react";

import { useLang } from "@/components/lang-provider";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/badge";

/** Image extensions the storefront will render as a cover. */
const RASTER_EXT = new Set(["jpg", "jpeg", "png", "webp"]);
const RASTER_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function isRaster(image) {
  const ext = String(image.extension ?? "").toLowerCase();
  const mime = String(image.mimeType ?? "").toLowerCase();
  return RASTER_EXT.has(ext) || RASTER_MIME.has(mime);
}

/**
 * Preview Control — decides what the storefront leads an asset with.
 *
 * This section owns the only UI for that decision. It writes into the shared
 * asset draft (`type` + `imageId`), so nothing is persisted until Save Changes
 * at the bottom of the page commits the whole form.
 *
 * Two modes, both required by the storefront:
 *   MODEL → the converted GLB, rendered by the existing viewer untouched.
 *   IMAGE → one gallery image (jpeg/png/webp), cropped by the card container.
 * AUTO is kept as the "let the system decide" option so an asset whose
 * conversion has not finished yet is never stuck with an empty preview.
 *
 * Everything below is read-only preview: it never mutates files or storage.
 */
export function AssetPreviewControl({
  value, // { type: "AUTO" | "MODEL" | "IMAGE", imageId: string | null }
  onChange,
  images = [],
  hasModel = false,
  error = null,
}) {
  const { t } = useLang();
  const [hoveredId, setHoveredId] = useState(null);

  const rasterImages = useMemo(() => images.filter(isRaster), [images]);
  const selectedImage = useMemo(
    () => rasterImages.find((img) => img.id === value.imageId) ?? null,
    [rasterImages, value.imageId],
  );

  // The image shown in the preview box: the hovered thumbnail wins so the
  // admin can audition a cover before committing to it.
  const previewImage = useMemo(() => {
    if (value.type === "IMAGE") {
      return rasterImages.find((img) => img.id === (hoveredId ?? value.imageId)) ?? selectedImage;
    }
    return rasterImages.find((img) => img.id === hoveredId) ?? selectedImage ?? rasterImages[0] ?? null;
  }, [value.type, value.imageId, hoveredId, rasterImages, selectedImage]);

  const showModel = value.type !== "IMAGE" && hasModel;
  const showImage = !showModel && Boolean(previewImage);
  const missingModel = value.type === "MODEL" && !hasModel;
  const missingImage = value.type === "IMAGE" && !value.imageId;

  function pickType(type) {
    if (type === "IMAGE") {
      // Pre-fill with the current image so the choice is one click, not two.
      onChange({ type: "IMAGE", imageId: value.imageId ?? previewImage?.id ?? null });
      return;
    }
    onChange({ type, imageId: null });
  }

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-muted">{t("admin.preview.subtitle")}</p>

      {/* --- mode selector ------------------------------------------------- */}
      <div role="radiogroup" aria-label={t("admin.preview.title")} className="grid gap-2 sm:grid-cols-3">
        <ModeCard
          active={value.type === "MODEL"}
          onClick={() => pickType("MODEL")}
          icon={Box}
          title={t("admin.preview.modeModel")}
          hint={t("admin.preview.modeModelHint")}
          disabled={!hasModel}
          disabledHint={t("admin.preview.modelUnavailable")}
        />
        <ModeCard
          active={value.type === "IMAGE"}
          onClick={() => pickType("IMAGE")}
          icon={ImageIcon}
          title={t("admin.preview.modeImage")}
          hint={t("admin.preview.modeImageHint")}
          disabled={rasterImages.length === 0}
          disabledHint={t("admin.preview.noImages")}
        />
        <ModeCard
          active={value.type === "AUTO"}
          onClick={() => pickType("AUTO")}
          icon={Package}
          title={t("admin.preview.modeAuto")}
          hint={t("admin.preview.modeAutoHint")}
        />
      </div>

      {/* --- live preview of the decision --------------------------------- */}
      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-wider text-muted">{t("admin.preview.result")}</p>
        <div className="relative aspect-[4/3] w-full max-w-sm overflow-hidden rounded-lg border border-line bg-deep">
          {showModel ? (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-accent">
              <Box className="size-10" strokeWidth={1.25} />
              <span className="font-mono text-[10px] uppercase tracking-wider">
                {t("admin.preview.modelReady")}
              </span>
              <span className="max-w-[85%] text-center text-[10px] leading-tight text-muted">
                {t("admin.preview.modelReadyHint")}
              </span>
            </div>
          ) : showImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewImage.url ?? previewImage.objectKey}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 px-4 text-center">
              <TriangleAlert className="size-6 text-warning" />
              <span className="text-[11px] leading-tight text-muted">
                {t("admin.preview.emptyFallback")}
              </span>
            </div>
          )}

          <span className="pointer-events-none absolute left-2 top-2">
            <Badge tone={showModel ? "info" : showImage ? "success" : "warning"} size="xs">
              {showModel ? "3D" : showImage ? t("admin.preview.badgeImage") : t("admin.preview.badgeNone")}
            </Badge>
          </span>
        </div>
      </div>

      {/* --- image picker --------------------------------------------------- */}
      {value.type === "IMAGE" ? (
        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-wider text-muted">
            {t("admin.preview.pickImage")}
          </p>
          {rasterImages.length === 0 ? (
            <p className="rounded border px-2.5 py-2 text-[11px] leading-relaxed banner-warning">
              {t("admin.preview.noImages")}
            </p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {rasterImages.map((img) => {
                const selected = img.id === value.imageId;
                return (
                  <li key={img.id}>
                    <button
                      type="button"
                      onClick={() => onChange({ type: "IMAGE", imageId: img.id })}
                      onMouseEnter={() => setHoveredId(img.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={() => setHoveredId(img.id)}
                      onBlur={() => setHoveredId(null)}
                      aria-pressed={selected}
                      className={cn(
                        "relative block aspect-square w-full overflow-hidden rounded border transition-all focus-ring",
                        selected
                          ? "border-accent ring-2 ring-accent/40"
                          : "border-line hover:border-line-strong",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url ?? img.objectKey}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                      {selected ? (
                        <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-sm bg-accent text-background">
                          <Check className="size-3" strokeWidth={3} />
                        </span>
                      ) : null}
                      {selected ? (
                        <span className="absolute bottom-0 inset-x-0 flex items-center justify-center gap-1 bg-accent/90 py-0.5 font-mono text-[8px] uppercase tracking-wider text-background">
                          <Crown className="size-2" /> {t("admin.preview.mainBadge")}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {/* --- inline validation ---------------------------------------------- */}
      {error || missingModel || missingImage ? (
        <p className="flex items-start gap-1.5 rounded border px-2.5 py-2 text-[11px] leading-relaxed banner-warning">
          <TriangleAlert className="mt-0.5 size-3 shrink-0" />
          <span>
            {error ??
              (missingModel ? t("admin.preview.modelUnavailable") : t("admin.preview.errNoImage"))}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function ModeCard({ active, onClick, icon: Icon, title, hint, disabled, disabledHint }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onClick}
      title={disabled ? disabledHint : hint}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-ring",
        active
          ? "border-accent bg-accent/10"
          : "border-line bg-background/40 hover:border-line-strong hover:bg-elevated/40",
        disabled && "cursor-not-allowed opacity-50 hover:border-line hover:bg-background/40",
      )}
    >
      <span
        className={cn(
          "mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border",
          active ? "border-accent/40 bg-accent/15 text-accent" : "border-line bg-elevated text-muted",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0">
        <span className={cn("block text-xs font-medium", active ? "text-accent" : "text-primary")}>
          {title}
        </span>
        <span className="mt-0.5 block text-[10px] leading-tight text-muted">
          {disabled ? disabledHint : hint}
        </span>
      </span>
    </button>
  );
}
