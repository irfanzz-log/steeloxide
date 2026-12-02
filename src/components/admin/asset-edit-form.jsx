"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Save } from "lucide-react";

import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { T } from "@/components/t";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { CheckList, TagNameInput } from "@/components/admin/multi-select";
import { AssetImagesSection } from "@/components/admin/asset-images-section";
import { AssetPreviewControl } from "@/components/admin/asset-preview-control";
import {
  CURRENCIES,
  assetToForm,
  slugify,
  useAssetForm,
} from "@/components/admin/asset-form-state";
import { formatPrice } from "@/lib/format";

/**
 * Edit + lifecycle island for one asset.
 *
 * ONE draft, ONE save:
 *   · metadata fields          → useAssetForm draft
 *   · Preview Control choice   → same draft (primaryPreviewType/ImageId)
 *   · image gallery            → its own upload/delete endpoints (media
 *                                storage is immediate by design), but the
 *                                *choice* of which image is primary stays in
 *                                the draft until Save
 *
 * The Save Changes button exists exactly once, at the very bottom, after every
 * settings section. No section PATCHes on change, so the database cannot drift
 * ahead of the admin. `dirty` drives the unsaved indicator, the button state
 * and the navigation guard.
 *
 * PATCH /api/assets/[id]
 *   metadata + preview body: name, slug?, shortDescription, description, price,
 *                            currency, isFeatured, categoryIds, tagNames,
 *                            primaryPreviewType, primaryPreviewImageId
 *   actions:                 { action: "publish" | "unpublish" | "archive" }
 */
export function AssetEditForm({ asset, categories, images: initialImages = [], previewUrl = null }) {
  const router = useRouter();
  const { t } = useLang();

  const [images, setImages] = useState(initialImages);
  const {
    form,
    errors,
    dirty,
    setField,
    patchFields,
    toggleCategory,
    slugPreview,
    priceMinor,
    validate,
    buildPayload,
    markSaved,
  } = useAssetForm(assetToForm(asset));

  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [previewError, setPreviewError] = useState(null);

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));
  const status = asset.status;
  const canPublish = status !== "PUBLISHED";
  const hasOriginal = (asset.files ?? []).some((f) => f.role === "ORIGINAL");
  const hasModel = Boolean(previewUrl) || (asset.files ?? []).some((f) =>
    ["PREVIEW", "MANUAL_PREVIEW"].includes(f.role),
  );

  // An uploaded image must be selectable straight away, so the gallery list is
  // mirrored into a ref the Preview Control reads.
  const imageList = useMemo(
    () => images.map((img) => ({ ...img, url: img.url ?? img.objectKey })),
    [images],
  );

  // If the pinned image disappears (deleted in the gallery), fall back inside
  // the draft so Save cannot send a dangling id.
  useEffect(() => {
    if (form.primaryPreviewType !== "IMAGE") return;
    if (!form.primaryPreviewImageId) return;
    const stillThere = imageList.some((img) => img.id === form.primaryPreviewImageId);
    if (!stillThere) {
      patchFields({
        primaryPreviewType: imageList.length ? "IMAGE" : "AUTO",
        primaryPreviewImageId: imageList[0]?.id ?? null,
      });
    }
  }, [imageList, form.primaryPreviewType, form.primaryPreviewImageId, patchFields]);

  async function onSave(event) {
    event?.preventDefault();
    setPreviewError(null);
    if (!validate()) {
      toast.error(t("admin.form.validationFailed"));
      return;
    }
    setSaving(true);
    try {
      await api.patch(`/api/assets/${asset.id}`, buildPayload());
      markSaved();
      toast.success(t("admin.form.savedToast"));
      // Re-render server components so lists/detail pick up the new media.
      router.refresh();
    } catch (error) {
      const message = error?.message ?? t("admin.form.saveFailed");
      toast.error(message);
      // Surface preview-specific rejections next to the control that caused them.
      if (/preview|image|3D/i.test(message)) setPreviewError(message);
    } finally {
      setSaving(false);
    }
  }

  // Block the tab close / refresh while there is uncommitted work.
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  async function runAction(action, messageKey) {
    setBusyAction(action);
    try {
      await api.patch(`/api/assets/${asset.id}`, { action });
      toast.success(t(messageKey));
      router.refresh();
    } catch (error) {
      toast.error(error?.message ?? t("admin.form.actionFailed"));
    } finally {
      setBusyAction(null);
    }
  }

  const categoriesById = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <form onSubmit={onSave} className="min-w-0 space-y-4">
        {/* ---------------- Metadata ---------------- */}
        <Card>
          <CardHeader
            title={<T k="admin.form.metadata" />}
            description={<T k="admin.form.metadataDesc" vars={{ id: asset.id }} />}
            actions={
              <Badge tone="outline" className="font-mono">
                {asset.id}
              </Badge>
            }
          />
          <CardBody className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={<T k="admin.form.name" />} htmlFor="name" error={errors.name}>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  required
                  minLength={2}
                  maxLength={120}
                />
              </Field>
              <Field
                label={<T k="admin.form.slug" />}
                htmlFor="slug"
                error={errors.slug}
                hint={
                  <>
                    {form.slug.trim() ? (
                      <>
                        <T k="admin.form.slugSavedAs" />{" "}
                        <span className="font-mono text-secondary">/{slugify(form.slug)}</span>
                        .{" "}
                      </>
                    ) : (
                      <>
                        <T k="admin.form.slugStaysAt" />{" "}
                        <span className="font-mono text-secondary">/{asset.slug}</span>
                        .{" "}
                      </>
                    )}
                    {form.slug.trim() ? (
                      <T k="admin.form.slugBreaksLinks" />
                    ) : (
                      <T k="admin.form.slugEditPrompt" />
                    )}
                  </>
                }
              >
                <Input
                  id="slug"
                  value={form.slug}
                  onChange={(e) => setField("slug", e.target.value)}
                  placeholder={asset.slug}
                  maxLength={90}
                  className="font-mono"
                />
              </Field>
            </div>

            <Field
              label={<T k="admin.form.shortDescription" />}
              htmlFor="shortDescription"
              error={errors.shortDescription}
              hint={<T k="admin.form.shortDescriptionHint" vars={{ n: form.shortDescription.length }} />}
            >
              <Textarea
                id="shortDescription"
                rows={2}
                value={form.shortDescription}
                onChange={(e) => setField("shortDescription", e.target.value)}
                maxLength={280}
              />
            </Field>

            <Field
              label={<T k="product.description" />}
              htmlFor="description"
              error={errors.description}
              hint={<T k="admin.form.descriptionHint" vars={{ n: form.description.length }} />}
            >
              <Textarea
                id="description"
                rows={10}
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                maxLength={8000}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={<T k="admin.form.price" />}
                htmlFor="price"
                error={errors.price}
                hint={
                  <>
                    <T k="admin.form.priceShownAs" />{" "}
                    <span className="font-mono text-accent">
                      {formatPrice(priceMinor, form.currency.toUpperCase())}
                    </span>
                  </>
                }
              >
                <Input
                  id="price"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={form.price}
                  onChange={(e) => setField("price", e.target.value.replace(/[^\d]/g, ""))}
                  className="font-mono"
                />
              </Field>
              <Field
                label={<T k="admin.form.currency" />}
                htmlFor="currency"
                error={errors.currency}
              >
                <Select
                  id="currency"
                  value={form.currency}
                  onChange={(e) => setField("currency", e.target.value)}
                >
                  {CURRENCIES.includes(form.currency) ? null : (
                    <option value={form.currency}>{form.currency}</option>
                  )}
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Checkbox
              label={<T k="admin.form.feature" />}
              checked={form.isFeatured}
              onChange={(e) => setField("isFeatured", e.target.checked)}
            />

            <Field
              label={<T k="common.category" />}
              error={errors.categoryIds}
              hint={
                <>
                  <T k="admin.form.categoriesChosen" vars={{ n: form.categoryIds.length }} />
                  {form.categoryIds.length
                    ? " · " +
                      form.categoryIds
                        .map((id) => categoriesById.get(id))
                        .filter(Boolean)
                        .join(", ")
                    : ""}
                </>
              }
            >
              <CheckList
                name="categoryIds"
                options={categoryOptions}
                selected={form.categoryIds}
                onToggle={toggleCategory}
                emptyLabel={<T k="admin.form.noCategories" />}
              />
            </Field>

            <Field label={<T k="admin.form.tags" />} error={errors.tagNames}>
              <TagNameInput value={form.tagNames} onChange={(next) => setField("tagNames", next)} />
            </Field>
          </CardBody>
        </Card>

        {/* ---------------- Images (storage only) ---------------- */}
        <Card>
          <CardHeader
            title={<T k="admin.assets.images" />}
            description={
              images.length ? (
                <T k="admin.assets.imagesDesc" vars={{ n: images.length }} />
              ) : (
                <T k="admin.assets.imagesDescEmpty" />
              )
            }
          />
          <CardBody>
            <AssetImagesSection
              assetId={asset.id}
              initialImages={images}
              onImagesChange={setImages}
            />
          </CardBody>
        </Card>

        {/* ---------------- Preview Control ---------------- */}
        <Card>
          <CardHeader
            title={<T k="admin.preview.title" />}
            description={<T k="admin.preview.sectionDesc" />}
          />
          <CardBody>
            <AssetPreviewControl
              value={{
                type: form.primaryPreviewType,
                imageId: form.primaryPreviewImageId,
              }}
              onChange={({ type, imageId }) => {
                setPreviewError(null);
                patchFields({ primaryPreviewType: type, primaryPreviewImageId: imageId });
              }}
              images={imageList}
              hasModel={hasModel}
              error={previewError ?? errors.primaryPreviewImageId ?? null}
            />
          </CardBody>
        </Card>

        {/* ---------------- Single Save Changes ---------------- */}
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <div className="flex items-center gap-2 text-xs">
            {dirty ? (
              <span className="inline-flex items-center gap-1.5 text-warning">
                <AlertTriangle className="size-3.5" />
                <T k="admin.form.unsavedChanges" />
              </span>
            ) : (
              <span className="text-muted">
                <T k="admin.form.allSaved" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                if (!dirty || window.confirm(t("admin.form.discardConfirm"))) {
                  router.refresh();
                }
              }}
              disabled={saving}
            >
              <T k="common.cancel" />
            </Button>
            <Button type="submit" loading={saving} disabled={!dirty || saving}>
              {saving ? null : <Save className="size-3.5" />}
              <T k="admin.form.saveChanges" />
            </Button>
          </div>
        </div>
      </form>

      <div className="space-y-4">
        <Card>
          <CardHeader
            title={<T k="admin.form.publishing" />}
            description={<T k="admin.form.publishingDesc" />}
          />
          <CardBody className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-secondary">
                <T k="admin.ui.colStatus" />
              </span>
              <StatusBadge status={status} />
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-secondary">
                <T k="admin.form.sourceFile" />
              </span>
              <Badge tone={hasOriginal ? "success" : "warning"}>
                {hasOriginal ? <T k="admin.form.present" /> : <T k="admin.form.missing" />}
              </Badge>
            </div>

            {canPublish ? (
              <Button
                className="w-full"
                onClick={() => runAction("publish", "admin.form.publishedToast")}
                loading={busyAction === "publish"}
                disabled={!hasOriginal}
                title={hasOriginal ? undefined : t("admin.form.uploadFirst")}
              >
                <T k="admin.form.publish" />
              </Button>
            ) : (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => runAction("unpublish", "admin.form.unpublishedToast")}
                loading={busyAction === "unpublish"}
              >
                <T k="admin.form.unpublish" />
              </Button>
            )}

            {status !== "ARCHIVED" && status !== "PUBLISHED" ? (
              <Button
                variant="danger"
                className="w-full"
                onClick={() => runAction("archive", "admin.form.archivedToast")}
                loading={busyAction === "archive"}
              >
                <T k="admin.form.archive" />
              </Button>
            ) : null}

            {!hasOriginal ? (
              <p className="text-xs text-warning">
                <T k="admin.form.publishBlocked" />
              </p>
            ) : null}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={<T k="admin.form.timeline" />} />
          <CardBody className="space-y-1.5 text-xs">
            <Row label={<T k="admin.ui.colCreated" />} value={asset.createdAt} />
            <Row label={<T k="admin.ui.colUpdated" />} value={asset.updatedAt} />
            <Row label={<T k="common.published" />} value={asset.publishedAt} />
            <Row label={<T k="common.archived" />} value={asset.archivedAt} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="font-mono text-secondary">
        {value ? new Date(value).toISOString().slice(0, 16).replace("T", " ") : "N/A"}
      </span>
    </div>
  );
}
