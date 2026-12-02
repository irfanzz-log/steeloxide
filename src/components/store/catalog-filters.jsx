"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";

function buildHref(basePath, baseQuery, patch) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...baseQuery, ...patch })) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Catalog filter panel — no search bar here; the navbar search is the only
 * search input (submits to /search and keeps ?q in the URL).
 * Selecting a filter navigates (no manual Apply), so the URL stays the source
 * of truth and each combination is shareable/back-button friendly.
 *
 * layout="aside" (default, used by /assets and /search): desktop sidebar with
 * all filter options as directly clickable rows; mobile collapses each group
 * into a dropdown (inline) or a slide-over drawer ("drawer" mobile mode).
 * layout="bar": no aside at all — a single horizontal row of dropdowns on
 * every breakpoint, used by the category pages so there is exactly one
 * filter system and no overlapping sidebars.
 */
export function CatalogFilters({
  basePath,
  current = {},
  categories = [],
  tags = [],
  /** Query values pinned by the route (e.g. category on /categories/[slug]). */
  fixed = {},
  /**
   * "inline" (default): the whole aside stacks on mobile.
   * "drawer": mobile shows a Filter button that opens a slide-over panel
   *           with the same controls. Desktop rendering is identical.
   */
  mobile = "inline",
  /** "aside" (default) | "bar" — "bar" renders a horizontal filter row, no sidebar. */
  layout = "aside",
  /** Hide the category dropdown even when the route doesn't pin one (e.g. /categories index). */
  hideCategory = false,
}) {
  const { t } = useLang();
  const router = useRouter();

  function patch(next) {
    const page = Object.hasOwn(next, "page") ? next.page : 1;
    router.push(buildHref(basePath, fixed, { ...current, ...next, ...fixed, page }));
  }

  // When the route pins a category (/categories/[slug] via `fixed`) or the
  // page opts out (hideCategory, used by /categories), the category dropdown
  // is redundant — hide that group.
  const hasFixedCategory =
    hideCategory || (Object.hasOwn(fixed, "category") && fixed.category);
  const filterGroups = [
    ...(hasFixedCategory
      ? []
      : [
          {
            key: "category",
            label: t("common.category"),
            value: current.category,
            options: [
              { value: "", label: t("common.all") },
              ...categories.map((c) => ({ value: c.slug, label: `${c.name} (${c._count?.links ?? 0})` })),
            ],
          },
        ]),
    {
      key: "sort",
      label: t("store.filterSort"),
      value: current.sort ?? "newest",
      options: [
        { value: "newest", label: t("store.sortNewest") },
        { value: "popular", label: t("store.sortPopular") },
        { value: "name", label: t("store.sortName") },
        { value: "oldest", label: t("store.sortOldest") },
      ],
    },
    {
      key: "price",
      label: t("store.filterPrice"),
      value: current.price,
      options: [
        { value: "", label: t("common.all") },
        { value: "free", label: t("common.free") },
        { value: "premium", label: t("store.pricePremium") },
      ],
    },
    {
      key: "tag",
      label: t("store.filterTag"),
      value: current.tag,
      options: [
        { value: "", label: t("common.all") },
        ...tags.map((t) => ({ value: t.slug, label: t.name })),
      ],
    },
  ];

  const activeCount = filterGroups.filter((g) => g.value).length;
  const drawer = mobile === "drawer";

  /** The controls themselves — rendered once, dropped into either shell. */
  const controls = (
    <>
      {/* Desktop: options shown directly as clickable rows. In drawer mode the
          panel body is already the "expanded" surface, so the rows are used on
          every breakpoint instead of collapsing into dropdowns. */}
      <div className={cn("flex-col gap-3", drawer ? "flex" : "hidden lg:flex")}>
        {filterGroups.map((group) => (
          <FilterSection
            key={group.key}
            label={group.label}
            value={group.value}
            options={group.options}
            onChange={(value) => patch({ [group.key]: value })}
          />
        ))}
      </div>

      {/* Inline mode only: mobile renders every group as one horizontally
          scrollable row of dropdowns (flex-row flex-nowrap overflow-x-auto,
          each control shrink-0) so nothing wraps to a second line. */}
      {!drawer && (
        <div className="no-scrollbar flex flex-row flex-nowrap items-center gap-2 overflow-x-auto pb-1 lg:hidden">
          {filterGroups.map((group) => (
            <div key={group.key} className="shrink-0">
              <FilterDropdown
                label={group.label}
                value={group.value}
                options={group.options}
                onChange={(value) => patch({ [group.key]: value })}
              />
            </div>
          ))}
          {(activeCount > 0 || current.q) && (
            <button
              type="button"
              onClick={() => router.push(buildHref(basePath, {}, fixed))}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-xs text-muted transition-colors hover:text-primary focus-ring"
            >
              <X className="size-3.5" />
              {t("common.clear")}
            </button>
          )}
        </div>
      )}

      {(activeCount > 0 || current.q) && (
        <button
          type="button"
          onClick={() => router.push(buildHref(basePath, {}, fixed))}
          className="h-9 rounded border border-line-strong bg-surface px-3 text-xs text-muted transition-colors hover:text-primary focus-ring"
        >
          {t("common.clear")}
        </button>
      )}
    </>
  );

  // Bar layout: one horizontal row of dropdowns, full width, no aside at all.
  // Used by the category pages — the navbar search is the single search input,
  // and there is no second sidebar overlapping the results.
  if (layout === "bar") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {filterGroups.map((group) => (
          <FilterDropdown
            key={group.key}
            label={group.label}
            value={group.value}
            options={group.options}
            onChange={(value) => patch({ [group.key]: value })}
          />
        ))}
        {(activeCount > 0 || current.q) && (
          <button
            type="button"
            onClick={() => router.push(buildHref(basePath, {}, fixed))}
            className="flex h-9 items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-xs text-muted transition-colors hover:text-primary focus-ring"
          >
            <X className="size-3.5" />
            {t("common.clear")}
          </button>
        )}
      </div>
    );
  }

  // Drawer shell: on mobile the aside collapses to a single Filter button and
  // the controls move into a slide-over. From lg up it is a normal sidebar —
  // identical to /assets.
  if (drawer) {
    return (
      <>
        <div className="lg:hidden">
          <FilterDrawer
            activeCount={activeCount + (current.q ? 1 : 0)}
            label={t("store.filterLabel")}
          >
            {controls}
          </FilterDrawer>
        </div>
        <div className="hidden lg:flex flex-col gap-4">{controls}</div>
      </>
    );
  }

  // Inline mode keeps its own <aside> — /assets renders the component bare
  // inside its layout column. Drawer mode is already nested in the page's
  // <aside>, so it emits a plain div to avoid a second landmark.
  if (drawer) return <div className="hidden lg:flex flex-col gap-4">{controls}</div>;
  return <aside className="flex flex-col gap-4">{controls}</aside>;
}

/**
 * Mobile-only slide-over that hosts the same filter controls.
 *
 * Uses <details> so it works without JS state and stays keyboard accessible;
 * the backdrop click and Escape both close it by clearing the `open` attr.
 */
function FilterDrawer({ label, activeCount, children }) {
  const ref = useRef(null);
  const { t } = useLang();

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && ref.current) ref.current.open = false;
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <details ref={ref} className="group relative">
      <summary
        className="flex h-10 cursor-pointer list-none items-center justify-between gap-2 rounded border border-line-strong bg-surface px-3 text-sm text-secondary transition-colors hover:text-primary focus-ring [&::-webkit-details-marker]:hidden"
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="size-4" />
          <span>{label}</span>
        </span>
        <span className="flex items-center gap-2">
          {activeCount > 0 ? (
            <span className="grid size-5 place-items-center rounded-full bg-accent text-[10px] font-semibold text-on-accent tabular-nums">
              {activeCount}
            </span>
          ) : null}
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </span>
      </summary>

      {/* Backdrop */}
      <label
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm"
        onClick={() => {
          if (ref.current) ref.current.open = false;
        }}
      />

      {/* Panel */}
      <div className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-xl border-t border-line-strong bg-elevated p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-primary">{label}</h2>
          <button
            type="button"
            onClick={() => {
              if (ref.current) ref.current.open = false;
            }}
            aria-label={t("common.close")}
            className="grid size-8 place-items-center rounded text-muted hover:text-primary focus-ring"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex flex-col gap-4">{children}</div>
      </div>
    </details>
  );
}

/** Desktop section — label + directly clickable option rows. */
function FilterSection({ label, value, options, onChange }) {
  const selected = options.find((option) => option.value === value);

  function select(next) {
    if (next !== value) onChange(next);
  }

  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-[10px] uppercase tracking-wider text-muted px-2">
        {label}
      </h3>
      <div role="listbox" aria-label={label} className="grid grid-cols-1 gap-1">
        {options.map((option) => (
          <FilterOption
            key={option.value}
            label={option.label}
            selected={option.value === value}
            onClick={() => select(option.value)}
          />
        ))}
      </div>
    </section>
  );
}

function FilterOption({ label, selected, onClick }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left text-xs transition-colors",
        selected
          ? "bg-accent text-on-accent font-medium"
          : "bg-surface border border-line-strong text-secondary hover:bg-surface-hover hover:text-primary",
      )}
    >
      <span className="truncate text-[12px]">{label}</span>
      {selected ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      ) : null}
    </button>
  );
}

/** Dropdown — compact, opens on tap, closes after pick. Used in the bar layout
 *  on every breakpoint and as the collapsed control in inline-aside mobile. */
function FilterDropdown({ label, value, options, onChange }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selected = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function select(next) {
    setOpen(false);
    if (next !== value) onChange(next);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-9 items-center justify-between gap-1.5 rounded border border-line-strong bg-surface px-2.5 text-xs transition-colors focus-ring",
          value
            ? "border-line-strong bg-elevated text-primary"
            : "border-line-strong text-secondary hover:border-line-strong hover:text-primary",
        )}
      >
        <span className="text-muted">{label}</span>
        <span className="truncate">{selected?.label ?? t("common.all")}</span>
        <ChevronDown
          className={cn("size-3.5 transition-transform", open && "rotate-180")}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={label}
          className="absolute right-0 z-30 mt-1 max-h-64 min-w-44 overflow-auto rounded-lg border border-line-strong bg-elevated py-1 shadow-lg"
        >
          <FilterMenuOption label={t("common.all")} selected={!value} onClick={() => select("")} />
          {options.map((option) => (
            <FilterMenuOption
              key={option.value}
              label={option.label}
              selected={option.value === value}
              onClick={() => select(option.value)}
            />
          ))}
          {options.length === 0 ? (
            <p className="px-3 py-2 text-[11px] text-muted">{t("store.noOptions")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FilterMenuOption({ label, selected, onClick }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[11px] transition-colors hover:bg-hover",
        selected ? "text-accent" : "text-secondary",
      )}
    >
      <span className="truncate">{label}</span>
      {selected ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg> : null}
    </button>
  );
}
