"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, SectionHeading } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { T } from "@/components/t";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { CheckList, TagNameInput } from "@/components/admin/multi-select";
import { CURRENCIES, useAssetForm } from "@/components/admin/asset-form-state";
import { formatPrice } from "@/lib/format";

/**
 * Create-asset island.
 *
 * POST /api/assets  (src/app/api/assets/route.js)
 *   body: name, shortDescription, description, price (minor units),
 *         currency, categoryIds[], tagNames[], isFeatured
 *   resp: 201 { id, slug, name }
 *
 * The route always creates a DRAFT and derives the slug server-side.
 */
export function AssetCreateForm({ categories }) {
  const router = useRouter();
  const { t } = useLang();
  const { form, errors, setField, toggleCategory, slugPreview, priceMinor, validate, buildPayload } =
    useAssetForm();
  const [submitting, setSubmitting] = useState(false);

  const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name }));

  async function onSubmit(event) {
    event.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const result = await api.post("/api/assets", buildPayload());
      toast.success(t("admin.form.createdToast", { slug: result.slug }));
      router.push(`/admin/assets/${result.id}`);
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.form.createFailed"));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader
            title={<T k="admin.form.basics" />}
            description={<T k="admin.form.basicsDesc" />}
          />
          <CardBody className="space-y-4">
            <Field
              label={<T k="admin.form.name" />}
              htmlFor="name"
              error={errors.name}
              hint={<T k="admin.form.nameHint" />}
            >
              <Input
                id="name"
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder={t("admin.form.namePlaceholder")}
                autoComplete="off"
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
                  <T k="admin.form.slugHint" />{" "}
                  <span className="font-mono text-secondary">/{slugPreview || "…"}</span>
                </>
              }
            >
              <Input
                id="slug"
                value={form.slug}
                onChange={(e) => setField("slug", e.target.value)}
                placeholder="industrial-piston-assembly"
                autoComplete="off"
                maxLength={90}
                className="font-mono"
              />
            </Field>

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
                placeholder={t("admin.form.shortDescriptionPlaceholder")}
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
                rows={8}
                value={form.description}
                onChange={(e) => setField("description", e.target.value)}
                maxLength={8000}
                placeholder={t("admin.form.descriptionPlaceholder")}
              />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={<T k="admin.form.classification" />}
            description={<T k="admin.form.classificationDesc" />}
          />
          <CardBody className="space-y-4">
            <Field
              label={<T k="common.category" />}
              error={errors.categoryIds}
              hint={<T k="admin.form.categoriesChosen" vars={{ n: form.categoryIds.length }} />}
            >
              <CheckList
                name="categoryIds"
                options={categoryOptions}
                selected={form.categoryIds}
                onToggle={toggleCategory}
                emptyLabel={<T k="admin.form.noCategories" />}
              />
            </Field>

            <Field
              label={<T k="admin.form.tags" />}
              error={errors.tagNames}
              hint={<T k="admin.form.tagsHint" />}
            >
              <TagNameInput value={form.tagNames} onChange={(next) => setField("tagNames", next)} />
            </Field>
          </CardBody>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader
            title={<T k="admin.form.pricing" />}
            description={<T k="admin.form.pricingDesc" />}
          />
          <CardBody className="space-y-4">
            <Field
              label={<T k="admin.form.price" />}
              htmlFor="price"
              error={errors.price}
              hint={
                <>
                  <T k="admin.form.priceSeenAs" />{" "}
                  <span className="font-mono text-accent">
                    {formatPrice(priceMinor, form.currency.toUpperCase())}
                  </span>{" "}
                  <T k="admin.form.priceFree" />
                </>
              }
            >
              <Input
                id="price"
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.price}
                onChange={(e) => setField("price", e.target.value.replace(/[^\d]/g, ""))}
                placeholder="149000"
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
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="rounded border border-line bg-background/40 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wider text-muted">
                <T k="admin.form.displayFormat" />
              </p>
              <p className="mt-0.5 font-mono text-sm text-primary">
                {formatPrice(priceMinor, form.currency.toUpperCase())}
              </p>
            </div>

            <Checkbox
              label={<T k="admin.form.feature" />}
              checked={form.isFeatured}
              onChange={(e) => setField("isFeatured", e.target.checked)}
            />
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-3">
            <SectionHeading
              title={<T k="admin.form.saveTitle" />}
              description={<T k="admin.form.saveDesc" />}
            />
            <Button type="submit" loading={submitting} className="w-full">
              <T k="admin.form.createDraft" />
            </Button>
            <p className="text-xs text-muted">
              <T k="admin.form.createDraftNote" />
            </p>
          </CardBody>
        </Card>
      </div>
    </form>
  );
}
