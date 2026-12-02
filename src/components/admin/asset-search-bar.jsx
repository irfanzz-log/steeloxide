"use client";

import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLang } from "@/components/lang-provider";

/**
 * Search input for admin list pages.
 *
 * The icon is positioned inside a `relative` wrapper rather than with an
 * absolute offset against the page, and the placeholder comes from `t()` so
 * it is a plain string — passing a <T> element to `placeholder` serialises
 * to "[object Object]" because React stringifies unknown attribute values.
 */
export function AssetSearchBar({
  currentSearch,
  placeholderKey = "admin.assets.searchPlaceholder",
  paramName = "search",
}) {
  const { t } = useLang();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState(currentSearch ?? "");

  function push(value) {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(paramName, value);
    else params.delete(paramName);
    params.delete("page");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  function handleSubmit(e) {
    e.preventDefault();
    push(query.trim());
  }

  function handleClear() {
    setQuery("");
    push("");
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full min-w-0 items-center gap-2">
      <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          name={paramName}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(placeholderKey)}
          aria-label={t(placeholderKey)}
          className="search-field h-8 w-full rounded border border-line-strong bg-surface pl-8 pr-8 text-sm text-primary placeholder:text-muted disabled:opacity-50"
        />
        {query ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label={t("admin.assets.clear")}
            className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-muted transition-colors hover:bg-elevated hover:text-primary focus-ring"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
      <Button type="submit" size="sm" variant="outline" className="shrink-0 max-sm:h-8 max-sm:px-2 max-sm:text-xs">
        {t("admin.assets.search")}
      </Button>
    </form>
  );
}
