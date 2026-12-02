"use client";

import { formatPrice } from "@/lib/format";
import { useLang } from "./lang-provider";
import { cn } from "@/lib/cn";

/**
 * Price text for Server and Client Components: formatted currency for a paid
 * asset, translated "Free" for a zero price. Renders text only, so callers keep
 * their own wrapper element.
 */
export function Price({ amount, currency = "IDR" }) {
  const { t } = useLang();
  if (!Number(amount ?? 0)) return t("common.free");
  return formatPrice(amount, currency);
}

/**
 * Steam-style price tag for catalog cards: a small neon pill with an angled
 * left notch (the classic Steam discount-tag silhouette) so the price pops
 * against the dark card. Paid assets get the primary-neon pill, free assets a
 * success-neon one. Neon (tint + border + glow) is present at rest, not only
 * on hover — see .price-tag / .price-tag-free in globals.css. Text-only
 * inside — size is controlled by `className`.
 */
export function PriceTag({ amount, currency = "IDR", className }) {
  const { t } = useLang();
  const free = !Number(amount ?? 0);
  return (
    <span
      className={cn(
        "price-tag relative inline-flex shrink-0 items-center rounded-[4px] border py-1 pl-3 pr-2 text-xs font-semibold tabular-nums leading-none",
        "[clip-path:polygon(6px_0,100%_0,100%_100%,6px_100%,0_50%)]",
        free ? "price-tag-free" : "price-tag",
        className,
      )}
    >
      {free ? t("common.free") : formatPrice(amount, currency)}
    </span>
  );
}
