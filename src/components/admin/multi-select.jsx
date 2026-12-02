"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";

/** Checkbox list — used for categories and existing tags. */
export function CheckList({ name, options, selected, onToggle, emptyLabel }) {
  const { t } = useLang();
  if (!options.length) {
    return (
      <p className="rounded border border-dashed border-line-strong px-3 py-2 text-xs text-muted">
        {emptyLabel ?? t("admin.form.nothingAvailable")}
      </p>
    );
  }
  return (
    <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded border border-line bg-background/40 p-2 scrollbar-thin sm:grid-cols-3">
      {options.map((option) => {
        const checked = selected.includes(option.value);
        return (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[13px] transition-colors",
              checked ? "bg-elevated font-medium text-primary" : "text-secondary hover:bg-elevated",
            )}
          >
            <input
              type="checkbox"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onToggle(option.value)}
              className="size-3.5 rounded-sm border border-line-strong bg-surface accent-accent"
            />
            <span className="truncate">{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * Free-text chip input for tags. The API accepts tag *names* and upserts
 * Tag rows server-side (assetDraftSchema.tagNames).
 */
export function TagNameInput({ value, onChange, max = 12 }) {
  const { t } = useLang();
  const [draft, setDraft] = useState("");

  function commit() {
    const next = draft.trim().slice(0, 32);
    setDraft("");
    if (!next) return;
    if (value.length >= max) return;
    const exists = value.some((tag) => tag.toLowerCase() === next.toLowerCase());
    if (exists) return;
    onChange([...value, next]);
  }

  function remove(name) {
    onChange(value.filter((tag) => tag !== name));
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5 rounded border border-line-strong bg-surface p-1.5 min-h-9">
        {value.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-sm border border-line-strong bg-elevated px-1.5 py-0.5 text-[12px] text-secondary"
          >
            {tag}
            <button
              type="button"
              onClick={() => remove(tag)}
              className="text-muted hover:text-error"
              aria-label={t("admin.form.removeTag", { tag })}
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              commit();
            }
            if (event.key === "Backspace" && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={commit}
          placeholder={value.length ? "" : t("admin.form.tagPlaceholder")}
          maxLength={32}
          className="min-w-32 flex-1 bg-transparent px-1 text-sm text-primary placeholder:text-muted outline-none"
        />
      </div>
      <p className="text-xs text-muted">
        {t("admin.form.tagsCounter", { n: value.length, max })}
      </p>
    </div>
  );
}
