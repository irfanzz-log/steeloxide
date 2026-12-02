"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/lang-provider";

/** Mirrors `slugify` in src/lib/format.js so the live preview matches the server. */
export function slugify(input) {
  return String(input ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

export const CURRENCIES = ["IDR", "USD", "EUR", "GBP", "SGD"];

export const EMPTY_ASSET_FORM = {
  name: "",
  slug: "",
  shortDescription: "",
  description: "",
  price: "", // minor units, as typed
  currency: "IDR",
  categoryIds: [],
  tagNames: [],
  isFeatured: false,
  // Preview Control — mirrored into the same draft so Save Changes persists
  // metadata and preview selection as one unit.
  primaryPreviewType: "AUTO",
  primaryPreviewImageId: null,
};

/** Hydrate the create/edit form from an existing asset (Prisma shape). */
export function assetToForm(asset) {
  if (!asset) return EMPTY_ASSET_FORM;
  return {
    name: asset.name ?? "",
    slug: asset.slug ?? "",
    shortDescription: asset.shortDescription ?? "",
    description: asset.description ?? "",
    price: String(asset.price ?? 0),
    currency: asset.currency ?? "IDR",
    categoryIds: (asset.categories ?? []).map((c) => c?.category?.id ?? c?.id).filter(Boolean),
    tagNames: (asset.tags ?? []).map((t) => t?.tag?.name ?? t?.name).filter(Boolean),
    isFeatured: Boolean(asset.isFeatured),
    primaryPreviewType: asset.primaryPreviewType ?? "AUTO",
    primaryPreviewImageId: asset.primaryPreviewImageId ?? null,
  };
}

/** Stable serialisation for dirty comparison (array order matters, ids don't). */
function snapshot(form) {
  return JSON.stringify({
    name: form.name,
    slug: form.slug,
    shortDescription: form.shortDescription,
    description: form.description,
    price: form.price,
    currency: form.currency,
    categoryIds: [...form.categoryIds].sort(),
    tagNames: [...form.tagNames].map((s) => s.trim()).filter(Boolean).sort(),
    isFeatured: Boolean(form.isFeatured),
    primaryPreviewType: form.primaryPreviewType,
    primaryPreviewImageId: form.primaryPreviewImageId ?? null,
  });
}

/**
 * Shared create/edit asset form state.
 *
 * Explicit-save contract: NOTHING here talks to the network. Every field —
 * metadata *and* preview control — writes into this one draft object. The
 * caller commits the whole thing with a single Save Changes click, so the
 * database can never drift ahead of the admin's intent.
 *
 * `isDirty` compares the live draft against the last committed snapshot, so the
 * unsaved-changes indicator, the leave warning and the disabled Save button all
 * read from the same truth.
 */
export function useAssetForm(initial = EMPTY_ASSET_FORM) {
  const { t } = useLang();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  // What the database currently holds. Re-baselined after every successful save.
  const committedRef = useRef(snapshot(initial));
  const [dirty, setDirty] = useState(false);

  const commit = useCallback((nextForm) => {
    const value = snapshot(nextForm);
    committedRef.current = value;
    setDirty(false);
  }, []);

  const setField = useCallback((field, value) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      setDirty(snapshot(next) !== committedRef.current);
      return next;
    });
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const out = { ...prev };
      delete out[field];
      return out;
    });
  }, []);

  /** Replace several fields atomically (preview control sets type + image). */
  const patchFields = useCallback((patch) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      setDirty(snapshot(next) !== committedRef.current);
      return next;
    });
  }, []);

  const toggleCategory = useCallback((id) => {
    setForm((prev) => {
      const has = prev.categoryIds.includes(id);
      if (!has && prev.categoryIds.length >= 6) return prev;
      const next = {
        ...prev,
        categoryIds: has
          ? prev.categoryIds.filter((c) => c !== id)
          : [...prev.categoryIds, id],
      };
      setDirty(snapshot(next) !== committedRef.current);
      return next;
    });
  }, []);

  const slugPreview = useMemo(
    () => (form.slug.trim() ? slugify(form.slug) : slugify(form.name)),
    [form.slug, form.name],
  );

  const priceValue = Number.parseInt(String(form.price || "0"), 10);
  const priceMinor = Number.isFinite(priceValue) ? priceValue : 0;

  const validate = useCallback(() => {
    const next = {};
    const name = form.name.trim();
    if (name.length < 2) next.name = t("admin.form.errNameMin");
    if (name.length > 120) next.name = t("admin.form.errNameMax");
    if (form.slug.trim() && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())) {
      next.slug = t("admin.form.errSlug");
    }
    if (form.shortDescription.length > 280) next.shortDescription = t("admin.form.errShortDescriptionMax");
    if (form.description.length > 8000) next.description = t("admin.form.errDescriptionMax");
    if (!/^\d+$/.test(String(form.price || "0").trim())) {
      next.price = t("admin.form.errPriceInteger");
    } else if (priceMinor > 1_000_000_000) {
      next.price = t("admin.form.errPriceMax");
    }
    if (!/^[A-Za-z]{3}$/.test(form.currency)) next.currency = t("admin.form.errCurrency");
    if (form.categoryIds.length > 6) next.categoryIds = t("admin.form.errCategoriesMax");
    if (form.tagNames.length > 12) next.tagNames = t("admin.form.errTagsMax");
    // Preview guard: IMAGE requires a chosen image before we ever hit the API.
    if (form.primaryPreviewType === "IMAGE" && !form.primaryPreviewImageId) {
      next.primaryPreviewImageId = t("admin.preview.errNoImage");
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [form, priceMinor, t]);

  const buildPayload = useCallback(() => {
    const payload = {
      name: form.name.trim(),
      shortDescription: form.shortDescription.trim(),
      description: form.description.trim(),
      price: priceMinor,
      currency: form.currency.toUpperCase(),
      categoryIds: form.categoryIds,
      tagNames: form.tagNames,
      isFeatured: Boolean(form.isFeatured),
      // Preview Control travels with metadata — one PATCH, one transaction.
      primaryPreviewType: form.primaryPreviewType,
      primaryPreviewImageId:
        form.primaryPreviewType === "IMAGE" ? form.primaryPreviewImageId : null,
    };
    // slug is optional server-side (derived from name when omitted); only send
    // it when it differs so PATCH does not re-run the uniqueness dance needlessly.
    if (form.slug.trim()) payload.slug = slugify(form.slug);
    return payload;
  }, [form, priceMinor]);

  return {
    form,
    errors,
    dirty,
    setField,
    patchFields,
    setErrors,
    toggleCategory,
    slugPreview,
    priceMinor,
    validate,
    buildPayload,
    /** Re-baseline after the server accepted the save. */
    markSaved: useCallback(() => commit(form), [commit, form]),
    /** Replace the draft wholesale (after a refresh from the API). */
    reset: useCallback(
      (next) => {
        const value = next ?? initial;
        setForm(value);
        commit(value);
      },
      [commit, initial],
    ),
  };
}
