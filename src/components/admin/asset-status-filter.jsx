"use client";

import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";

/**
 * Status filter pills for the assets table.
 * Pure navigation — each pill is a Link-styled anchor that rewrites the
 * `status` search param, so the table island re-renders on the server.
 *
 * Options carry a `labelKey` into the i18n dictionary; `label` stays as the
 * fallback for callers that pass pre-rendered text.
 */
export function AssetStatusFilter({ value = "", options = [] }) {
  const { t } = useLang();
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-1 rounded border border-line bg-surface p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        const href = option.value ? `/admin/assets?status=${option.value}` : "/admin/assets";
        return (
          <a
            key={option.value || "all"}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded px-2.5 py-1 text-[13px] transition-colors",
              active
                ? "bg-elevated text-primary"
                : "text-secondary hover:bg-elevated/60 hover:text-primary",
            )}
          >
            {option.labelKey ? t(option.labelKey) : option.label}
          </a>
        );
      })}
    </div>
  );
}
