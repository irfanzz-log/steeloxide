"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/components/admin/api";
import { useLang } from "@/components/lang-provider";

/**
 * Superadmin system settings.
 *
 * PATCH /api/superadmin/settings  { "key": value, ... }
 * The route only persists keys on its own allowlist (ALLOWED_KEYS); anything
 * else in the payload is dropped server-side. Values are stored as JSON in
 * SiteSetting.value.
 *
 * Fields are grouped the same way the API groups them so it is obvious which
 * switch affects which subsystem.
 */
const GROUPS = [
  {
    title: "super.group.site",
    description: "super.groupSiteSub",
    fields: [
      { key: "site.name", label: "super.field.siteName", kind: "text", placeholder: "Steel Oxide" },
      {
        key: "site.tagline",
        label: "super.field.tagline",
        kind: "text",
        placeholderKey: "super.ph.tagline",
      },
    ],
  },
  {
    title: "super.group.upload",
    description: "super.groupUploadSub",
    fields: [
      { key: "upload.maxBytes", label: "super.field.maxBytes", kind: "number", placeholder: "2147483648" },
      {
        key: "upload.allowedExtensions",
        label: "super.field.extensions",
        kind: "list",
        placeholder: "blend, fbx, obj, glb, gltf, zip",
        hint: "super.extensionsHint",
      },
    ],
  },
  {
    title: "super.group.processing",
    description: "super.groupProcessingSub",
    fields: [
      { key: "processing.maxAttempts", label: "super.field.maxAttempts", kind: "number", placeholder: "3" },
      { key: "processing.timeoutMs", label: "super.field.timeout", kind: "number", placeholder: "600000" },
      {
        key: "processing.blenderConcurrency",
        label: "super.field.concurrency",
        kind: "number",
        placeholder: "1",
        hint: "super.concurrencyHint",
      },
    ],
  },
  {
    title: "super.group.storage",
    description: "super.groupStorageSub",
    fields: [
      {
        key: "storage.publicBaseUrl",
        label: "super.field.baseUrl",
        kind: "text",
        placeholder: "https://cdn.example.com",
        hint: "super.baseUrlHint",
      },
    ],
  },
];

function toInputValue(value, kind) {
  if (value === null || value === undefined) return "";
  if (kind === "list") return Array.isArray(value) ? value.join(", ") : String(value);
  return String(value);
}

export function SettingsForm({ initial }) {
  const router = useRouter();
  const { t } = useLang();
  const [values, setValues] = useState(() => {
    const state = {};
    for (const group of GROUPS) {
      for (const field of group.fields) {
        state[field.key] = toInputValue(initial?.[field.key], field.kind);
      }
    }
    return state;
  });
  const [busy, setBusy] = useState(false);

  const dirty = useMemo(
    () =>
      GROUPS.some((group) =>
        group.fields.some(
          (field) => values[field.key] !== toInputValue(initial?.[field.key], field.kind),
        ),
      ),
    [values, initial],
  );

  function set(key, value) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    const payload = {};

    for (const group of GROUPS) {
      for (const field of group.fields) {
        const raw = values[field.key];
        const current = toInputValue(initial?.[field.key], field.kind);
        if (raw === current) continue; // only send what changed

        if (field.kind === "number") {
          const n = Number(raw);
          if (raw !== "" && (!Number.isFinite(n) || n < 0)) {
            toast.error(t("super.errNumber", { field: t(field.label) }));
            return;
          }
          if (raw !== "") payload[field.key] = Math.floor(n);
        } else if (field.kind === "list") {
          const items = raw
            .split(",")
            .map((v) => v.trim().replace(/^\./, "").toLowerCase())
            .filter(Boolean);
          payload[field.key] = items;
        } else {
          payload[field.key] = raw.trim() === "" ? null : raw.trim();
        }
      }
    }

    if (!Object.keys(payload).length) {
      toast.info(t("super.nothingChanged"));
      return;
    }

    setBusy(true);
    try {
      const result = await api.patch("/api/superadmin/settings", payload);
      const updated = result?.updated ?? 0;
      toast.success(
        t(updated === 1 ? "super.savedOne" : "super.savedMany", { n: updated }),
      );
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("super.saveError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {GROUPS.map((group) => (
        <section key={group.title} className="rounded-lg border border-line bg-surface/70">
          <div className="border-b border-line px-4 py-3">
            <h3 className="text-sm font-semibold text-primary">{t(group.title)}</h3>
            <p className="mt-0.5 text-xs text-muted">{t(group.description)}</p>
          </div>
          <div className="space-y-4 p-4">
            {group.fields.map((field) => (
              <Field
                key={field.key}
                label={t(field.label)}
                htmlFor={field.key}
                hint={
                  field.hint ? (
                    t(field.hint)
                  ) : (
                    <span className="font-mono text-[10px]">{field.key}</span>
                  )
                }
              >
                {field.kind === "list" ? (
                  <Textarea
                    id={field.key}
                    rows={2}
                    value={values[field.key]}
                    onChange={(e) => set(field.key, e.target.value)}
                    placeholder={field.placeholderKey ? t(field.placeholderKey) : field.placeholder}
                    className="font-mono text-xs"
                  />
                ) : (
                  <Input
                    id={field.key}
                    inputMode={field.kind === "number" ? "numeric" : undefined}
                    value={values[field.key]}
                    onChange={(e) => set(field.key, e.target.value)}
                    placeholder={field.placeholderKey ? t(field.placeholderKey) : field.placeholder}
                    className={field.kind === "number" ? "font-mono" : undefined}
                  />
                )}
              </Field>
            ))}
          </div>
        </section>
      ))}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy || !dirty} onClick={() => router.refresh()}>
          {t("super.discard")}
        </Button>
        <Button type="submit" loading={busy} disabled={!dirty}>
          {t("super.saveSettings")}
        </Button>
      </div>
    </form>
  );
}
