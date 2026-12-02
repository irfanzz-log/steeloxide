import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { TAttrs } from "@/components/t-attrs";

function pageWindow(page, totalPages) {
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

/** Server-rendered pagination — plain links, so pages stay crawlable and prefetchable. */
export function Pagination({ page, totalPages, basePath, query = {} }) {
  if (!totalPages || totalPages <= 1) return null;

  const hrefFor = (target) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...query, page: target })) {
      if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
    }
    return `${basePath}?${params.toString()}`;
  };

  const itemClass =
    "grid h-8 min-w-8 place-items-center rounded border px-2 text-xs tabular-nums transition-colors focus-ring";

  return (
    <TAttrs keys={{ "aria-label": "store.pagination" }}>
    <nav className="flex items-center justify-center gap-1.5">
      {page > 1 ? (
        <TAttrs keys={{ "aria-label": "store.prevPage" }}>
          <Link
            href={hrefFor(page - 1)}
            className={cn(itemClass, "border-line-strong text-secondary hover:border-accent/40 hover:text-primary")}
          >
            <ChevronLeft className="size-4" />
          </Link>
        </TAttrs>
      ) : (
        <span className={cn(itemClass, "border-line text-muted opacity-40")} aria-hidden>
          <ChevronLeft className="size-4" />
        </span>
      )}

      {pageWindow(page, totalPages).map((entry, index) =>
        entry === "gap" ? (
          <span key={`gap-${index}`} className="px-1 text-xs text-muted">
            …
          </span>
        ) : entry === page ? (
          <span
            key={entry}
            aria-current="page"
            className={cn(itemClass, "border-line-strong bg-elevated font-medium text-primary")}
          >
            {entry}
          </span>
        ) : (
          <Link
            key={entry}
            href={hrefFor(entry)}
            className={cn(itemClass, "border-line-strong text-secondary hover:border-accent/40 hover:text-primary")}
          >
            {entry}
          </Link>
        ),
      )}

      {page < totalPages ? (
        <TAttrs keys={{ "aria-label": "store.nextPage" }}>
          <Link
            href={hrefFor(page + 1)}
            className={cn(itemClass, "border-line-strong text-secondary hover:border-accent/40 hover:text-primary")}
          >
            <ChevronRight className="size-4" />
          </Link>
        </TAttrs>
      ) : (
        <span className={cn(itemClass, "border-line text-muted opacity-40")} aria-hidden>
          <ChevronRight className="size-4" />
        </span>
      )}
    </nav>
    </TAttrs>
  );
}
