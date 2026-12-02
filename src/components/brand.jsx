import Link from "next/link";
import { TAttrs } from "./t-attrs";

const SIZES = {
  sm: "text-[11px]",
  md: "text-[13px]",
  lg: "text-[15px]",
  mark: "text-[13px]",
};

/**
 * Wordmark — uppercase, wide tracking, monochrome. Text only: the mark square
 * ("SO" stamp) was removed so the brand reads as pure type.
 *
 * `variant="mark"` renders just the "SO" monogram used in the collapsed
 * sidebar header.
 *
 * Server Component: the aria-label is a plain HTML attribute, so it is
 * translated through <TAttrs> (attributes cannot hold a <T> element).
 */
export function Logo({ className = "", size = "md", variant = "word" }) {
  const s = SIZES[size] ?? SIZES.md;

  if (variant === "mark") {
    return (
      <TAttrs keys={{ "aria-label": "shell.homeAria" }}>
        <Link
          href="/"
          aria-label="Steel Oxide home"
          className={`group inline-flex items-center justify-center ${className}`}
        >
          <span
            className={`${s} grid size-8 place-items-center rounded-md border border-line-strong bg-elevated font-semibold uppercase tracking-[0.08em] text-primary`}
          >
            SO
          </span>
        </Link>
      </TAttrs>
    );
  }

  return (
    <TAttrs keys={{ "aria-label": "shell.homeAria" }}>
      <Link
        href="/"
        className={`group inline-flex items-center ${className}`}
        aria-label="Steel Oxide home"
      >
        <span
          className={`${s} font-semibold uppercase tracking-[0.18em] text-primary`}
        >
          Steel<span className="text-muted">oxide</span>
        </span>
      </Link>
    </TAttrs>
  );
}
