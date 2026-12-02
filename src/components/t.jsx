"use client";

import { useLang } from "./lang-provider";

/**
 * Drop-in translated text for any server or client component.
 *
 * Renders the current locale's string for `k` from the i18n dictionary.
 * SSR renders English (the site default) so hydration always matches; the
 * text swaps to the visitor's language after mount, same as every other
 * translated subtree.
 */
export function T({ k, vars, as: Tag = "span", className }) {
  const { t } = useLang();
  return <Tag className={className}>{t(k, vars)}</Tag>;
}