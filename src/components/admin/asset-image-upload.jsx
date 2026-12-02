"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, ImageIcon, Loader2, Trash2, UploadCloud, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { MAX_IMAGES, MAX_IMAGE_BYTES, IMAGE_MIME_EXT } from "@/modules/assets/image-limits";

const MAX_MB = Math.round(MAX_IMAGE_BYTES / 1048576);
const ACCEPT = Object.keys(IMAGE_MIME_EXT).join(",");

let localId = 0;
const nextLocalId = () => `local-${(localId += 1)}`;

/**
 * Admin image gallery for one asset.
 *
 * Selection is staged client-side (object URLs, instant preview), then the
 * whole batch goes out in ONE multipart POST /api/assets/[id]/images — the
 * route validates and writes atomically per batch.
 *
 * This gallery manages *storage only*: upload and delete. Which image appears
 * as the storefront's main media is Preview Control's job, not this section's,
 * so there is deliberately no "Set as Primary" affordance here.
 *
 * NOTE: api.post resolves to the JSON payload itself (not an axios-style
 * { data } wrapper), so the response is read as `res.images`.
 */
export function AssetImageUpload({ assetId, images, onImagesChange }) {
  const router = useRouter();
  const { t } = useLang();
  const inputRef = useRef(null);
  const [drafts, setDrafts] = useState([]); // { localId, file, url, error }
  const [dragging, setDragging] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [uploading, setUploading] = useState(false);

  const remaining = Math.max(0, MAX_IMAGES - images.length);
  const validDrafts = useMemo(() => drafts.filter((d) => !d.error), [drafts]);

  // Object URLs are browser memory — release them on unmount.
  useEffect(() => {
    return () => setDrafts((prev) => { prev.forEach((d) => URL.revokeObjectURL(d.url)); return prev; });
  }, []);

  const addFiles = useCallback(
    (fileList) => {
      const incoming = Array.from(fileList ?? []);
      if (incoming.length === 0) return;

      setDrafts((prev) => {
        const seen = new Set(prev.map((d) => `${d.file.name}:${d.file.size}`));
        const next = [...prev];
        for (const file of incoming) {
          if (seen.has(`${file.name}:${file.size}`)) continue;
          seen.add(`${file.name}:${file.size}`);

          const extOk = /\.(png|jpe?g|webp|avif)$/i.test(file.name);
          const typeOk = Boolean(IMAGE_MIME_EXT[file.type]) || (!file.type && extOk);
          let error = null;
          if (!typeOk) error = t("admin.image.badType", { name: file.name });
          else if (file.size > MAX_IMAGE_BYTES) {
            error = t("admin.image.tooLargeSelect", { name: file.name, size: `${MAX_MB} MB` });
          } else if (next.length + 1 > remaining) {
            error = t("admin.image.tooManySelect", { max: MAX_IMAGES, have: images.length });
          }
          next.push({ localId: nextLocalId(), file, url: URL.createObjectURL(file), error });
        }
        return next;
      });
    },
    [images.length, remaining, t],
  );

  function removeDraft(localIdToRemove) {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localIdToRemove);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((d) => d.localId !== localIdToRemove);
    });
  }

  async function commit() {
    if (validDrafts.length === 0 || uploading) return;
    setUploading(true);
    const form = new FormData();
    for (const d of validDrafts) form.append("files", d.file, d.file.name);

    try {
      const res = await api.post(`/api/assets/${assetId}/images`, form);
      const fresh = res?.images ?? [];
      // Route echoes url + dimensions per image; append straight to the grid.
      onImagesChange([...images, ...fresh]);
      setDrafts((prev) => {
        prev.forEach((d) => URL.revokeObjectURL(d.url));
        return [];
      });
      toast.success(t("admin.image.uploaded", { n: fresh.length }));
      router.refresh();
    } catch (error) {
      toast.error(error?.message ?? t("admin.image.uploadFailed"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove(imageId) {
    setBusyId(imageId);
    try {
      await api.del(`/api/assets/${assetId}/images/${imageId}`);
      onImagesChange(images.filter((i) => i.id !== imageId));
      toast.success(t("admin.image.deleted"));
      router.refresh();
    } catch (error) {
      toast.error(error?.message ?? t("admin.image.deleteFailed"));
    } finally {
      setBusyId(null);
    }
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  }

  const dropDisabled = remaining === 0 || uploading;

  return (
    <div className="space-y-4">
      {/* Dropzone / picker */}
      <div
        role="button"
        tabIndex={0}
        aria-disabled={dropDisabled}
        onClick={() => !dropDisabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !dropDisabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dropDisabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
          dragging
            ? "border-accent bg-accent/10"
            : "border-line-strong bg-background/40 hover:border-accent/50 hover:bg-elevated/40"
        } ${dropDisabled ? "cursor-not-allowed opacity-60 hover:border-line-strong hover:bg-background/40" : ""}`}
      >
        <UploadCloud className={`size-5 ${dragging ? "text-accent" : "text-muted"}`} />
        <p className="text-xs text-secondary">{t("admin.image.dropHint")}</p>
        <p className="font-mono text-[10px] text-muted">
          {t("admin.image.formats", { size: `${MAX_MB} MB`, max: MAX_IMAGES })}
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          disabled={dropDisabled}
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Staged selection — nothing hits the server until Upload */}
      {drafts.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-line bg-background/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-secondary">
              {t("admin.image.selected", { n: validDrafts.length })}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[11px]"
                onClick={() => setDrafts((prev) => { prev.forEach((d) => URL.revokeObjectURL(d.url)); return []; })}
                disabled={uploading}
              >
                {t("admin.image.clearSelection")}
              </Button>
              <Button
                size="sm"
                onClick={commit}
                loading={uploading}
                disabled={uploading || validDrafts.length === 0}
              >
                <ImagePlus className="size-3.5" />
                {uploading
                  ? t("admin.image.uploadingMany", { n: validDrafts.length })
                  : t("admin.image.uploadCount", { n: validDrafts.length })}
              </Button>
            </div>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {drafts.map((d) => (
              <li key={d.localId} className="min-w-0">
                <div
                  className={`relative aspect-square overflow-hidden rounded border bg-deep ${
                    d.error ? "border-danger/60" : "border-line"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={d.url} alt={d.file.name} className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeDraft(d.localId)}
                    disabled={uploading}
                    title={t("admin.image.clearSelection")}
                    aria-label={t("admin.image.clearSelection")}
                    className="absolute right-1 top-1 grid size-5 place-items-center rounded-sm bg-background/80 text-secondary backdrop-blur-sm transition-colors hover:bg-error/20 hover:text-error"
                  >
                    <X className="size-3" />
                  </button>
                </div>
                <p
                  className={`mt-1 truncate font-mono text-[9px] ${d.error ? "text-error" : "text-muted"}`}
                  title={d.error ?? d.file.name}
                >
                  {d.error ? d.file.name : d.file.name}
                </p>
                {d.error ? <p className="text-[9px] leading-tight text-error">{d.error}</p> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Attached images */}
      {images.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 py-4 text-center">
          <ImageIcon className="size-7 text-muted" />
          <p className="text-xs text-muted">{t("admin.image.noImages")}</p>
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((img) => {
              const busy = busyId === img.id;
              return (
                <li key={img.id}>
                  <figure className="group overflow-hidden rounded-lg border border-line bg-background/40 transition-colors hover:border-line-strong">
                    {/* Uniform tiles — every cell is 4:3, object-cover crops
                        without distorting, so portrait uploads no longer blow
                        up the grid. */}
                    <div className="relative aspect-[4/3] bg-deep">
                      {img.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={img.url}
                          alt=""
                          loading="lazy"
                          className="size-full object-cover"
                          onError={(e) => { e.currentTarget.style.visibility = "hidden"; }}
                        />
                      ) : (
                        <div className="grid size-full place-items-center">
                          <span className="font-mono text-[9px] text-muted">
                            {t("admin.image.previewUnavailable")}
                          </span>
                        </div>
                      )}

                      {busy ? (
                        <span className="absolute inset-0 z-10 grid place-items-center bg-background/60 backdrop-blur-[1px]">
                          <Loader2 className="size-4 animate-spin text-accent" />
                        </span>
                      ) : null}

                      {/* Delete is the only per-image action here. Hidden
                          until hover on pointer devices, always visible on
                          touch. */}
                      <figcaption className="absolute inset-x-0 top-0 z-[1] flex items-center justify-end gap-2 bg-gradient-to-b from-background/85 to-transparent px-1.5 pb-4 pt-1.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => remove(img.id)}
                          title={t("admin.image.delete")}
                          aria-label={t("admin.image.delete")}
                          className="grid size-7 shrink-0 place-items-center rounded-md bg-background/80 text-secondary backdrop-blur-sm transition-colors hover:bg-error hover:text-white focus-ring disabled:opacity-50"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </figcaption>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                      <span className="min-w-0 truncate font-mono text-[9px] text-muted" title={img.objectKey}>
                        {img.objectKey.split("/").pop()}
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-muted">
                        {img.width && img.height ? `${img.width}×${img.height}` : img.mimeType?.replace("image/", "")}
                      </span>
                    </div>
                  </figure>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] text-muted">
              {t("admin.image.counter", { n: images.length, max: MAX_IMAGES })}
            </p>
            {remaining === 0 ? <Badge tone="warning">{t("admin.image.tooManySelect", { max: MAX_IMAGES, have: images.length })}</Badge> : null}
          </div>
        </>
      )}
    </div>
  );
}
