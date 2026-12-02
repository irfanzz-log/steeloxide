"use client";

import { cva } from "class-variance-authority";

import { cn } from "@/lib/cn";
import { useLang } from "@/components/lang-provider";

/**
 * Steel Oxide — badge design system.
 *
 * Two axes, one component:
 *
 *   tone  → the *purpose* of the badge (semantic state vs. taxonomy).
 *   size  → `xs` inside dense tables, `sm` in headers and cards.
 *
 * Rules enforced by the token map in globals.css:
 *   · every badge is NEON: translucent tint background, hairline border in the
 *     badge's own hue and a soft outer glow (`.badge-*` classes in
 *     globals.css) — no solid fills, no gradients, glow kept subtle.
 *   · semantic state tones (success / info / warning / error / neutral)
 *     derive everything from one --status-* token each, so tint, border,
 *     text and glow can never drift apart; identical on every page.
 *   · red (--error) is destructive/error ONLY — never used for a label.
 *   · Featured / Favorite / New each own a distinct, harmonised hue so they
 *     read side by side and are never mistaken for a failure state. They are
 *     taxonomy (category) labels, not states, and share the same neon look.
 *   · the on-media "solid" variants keep a deep backing (readable over
 *     artwork) with the tone color as border + glow ring.
 *
 * Store, detail and admin pages all import from here, so a tone can never
 * drift page to page.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-sm border font-medium whitespace-nowrap leading-none",
  {
    variants: {
      tone: {
        /* --- semantic state: neon tint + border + glow --- */
        neutral: "badge-neutral-solid",
        success: "badge-success",
        info: "badge-info",
        warning: "badge-warning",
        error: "badge-error",
        accent: "badge-accent",
        outline: "border-line-strong bg-elevated text-secondary",
        /* --- taxonomy: same neon system, own hue per meaning --- */
        featured: "badge-featured",
        favorite: "badge-favorite",
        new: "badge-new",
        category: "badge-category",
        format: "badge-format",
        /* --- on-media variants: deep backing for readability over artwork --- */
        "featured-solid": "badge-featured-solid",
        "new-solid": "badge-new-solid",
      },
      size: {
        xs: "px-1.5 py-0.5 text-[10px] tracking-wide",
        sm: "px-1.5 py-0.5 text-xs leading-4",
        md: "px-2 py-1 text-xs",
      },
    },
    defaultVariants: { tone: "neutral", size: "sm" },
  },
);

export function Badge({ className, tone, size, children, ...props }) {
  return (
    <span className={cn(badgeVariants({ tone, size }), className)} {...props}>
      {children}
    </span>
  );
}

const STATUS_LABEL_KEY = {
  PUBLISHED: "status.published",
  PAID: "status.paid",
  SUCCEEDED: "status.succeeded",
  PREVIEW_READY: "status.preview_ready",
  READY: "status.ready",
  VERIFIED: "status.verified",
  ACTIVE: "status.active",
  DRAFT: "status.draft",
  PENDING: "status.pending",
  QUEUED: "status.queued",
  PROCESSING: "status.processing",
  INSPECTING: "status.inspecting",
  EXTRACTING: "status.extracting",
  IDENTIFYING: "status.identifying",
  CONVERTING: "status.converting",
  VALIDATING: "status.validating",
  UPLOADING: "status.uploading",
  ARCHIVED: "status.archived",
  CANCELLED: "status.cancelled",
  EXPIRED: "status.expired",
  FAILED: "status.failed",
  DISABLED: "status.disabled",
  MANUAL: "status.manual",
  NEEDS_MANUAL_ACTION: "status.needs_manual_action",
  NEEDS_CHOICE: "status.needs_choice",
};

/**
 * Status → tone map. Every status lands on one of the five neon tones:
 * green (success) / blue (info) / amber (warning) / red (error) / gray
 * (neutral), each with translucent tint, matching border and a soft glow via
 * the .badge-* classes. Semantics unchanged — only the styling is normalised.
 */
const STATUS_TONE = {
  PUBLISHED: "success",
  PAID: "success",
  SUCCEEDED: "success",
  GRANTED: "success",
  PREVIEW_READY: "success",
  READY: "info",
  VERIFIED: "success",
  ACTIVE: "success",
  MANUAL: "info",
  DRAFT: "warning",
  PENDING: "warning",
  QUEUED: "warning",
  PROCESSING: "warning",
  INSPECTING: "warning",
  EXTRACTING: "warning",
  IDENTIFYING: "warning",
  CONVERTING: "warning",
  VALIDATING: "warning",
  UPLOADING: "warning",
  NEEDS_MANUAL_ACTION: "warning",
  NEEDS_CHOICE: "warning",
  ARCHIVED: "neutral",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
  FAILED: "error",
  DISABLED: "error",
  REJECTED: "error",
  REFUNDED: "error",
  INACTIVE: "error",
};

export function StatusBadge({ status, size }) {
  const { t } = useLang();
  const labelKey = STATUS_LABEL_KEY[status];
  const label = labelKey
    ? t(labelKey)
    : String(status ?? "")
        .replaceAll("_", " ")
        .toLowerCase();
  return (
    <Badge tone={STATUS_TONE[status] ?? "neutral"} size={size}>
      {label || "N/A"}
    </Badge>
  );
}

/* --------------------------------------------------------------------------
   Editorial flags — ONE component per meaning, reused everywhere.

   variant="overlay" → sitting on top of artwork (cards, gallery tiles)
   variant="plain"   → headers, tables, sidebars
-------------------------------------------------------------------------- */

export function FeaturedBadge({ variant = "plain", size, className }) {
  const { t } = useLang();
  return (
    <Badge
      tone={variant === "overlay" ? "featured-solid" : "featured"}
      size={size}
      className={className}
    >
      {t("common.featured")}
    </Badge>
  );
}

export function FavoriteBadge({ size, className }) {
  const { t } = useLang();
  return (
    <Badge tone="favorite" size={size} className={className}>
      {t("common.favorite")}
    </Badge>
  );
}

export function NewBadge({ variant = "overlay", size, className }) {
  const { t } = useLang();
  return (
    <Badge
      tone={variant === "overlay" ? "new-solid" : "new"}
      size={size}
      className={className}
    >
      {t("common.new")}
    </Badge>
  );
}

export function FormatBadge({ children, size = "xs", className }) {
  return (
    <Badge tone="format" size={size} className={cn("font-mono uppercase", className)}>
      {children}
    </Badge>
  );
}
