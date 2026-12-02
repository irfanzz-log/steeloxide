"use client";

import { Children, cloneElement } from "react";
import { useLang } from "./lang-provider";

/**
 * Translate the HTML attributes of a single child element.
 *
 * Translation lives in a Client Component context, while most admin/store
 * screens here are Server Components — an attribute like `placeholder` cannot
 * hold a <T> element, so this wrapper clones the child with translated
 * attributes instead.
 *
 * Usage (Server or Client Component):
 *   <TAttrs keys={{ placeholder: "store.searchPlaceholder" }}>
 *     <input name="q" type="search" />
 *   </TAttrs>
 *
 * SSR renders English (the site default) and the attributes swap after mount,
 * exactly like every other translated string on the page.
 */
export function TAttrs({ keys, children }) {
  const { t } = useLang();
  const child = Children.toArray(children).find(
    (node) => node != null && typeof node !== "string" && typeof node !== "number"
  );
  if (!child) return null;
  const translated = {};
  for (const [attr, key] of Object.entries(keys)) {
    translated[attr] = t(key);
  }
  return cloneElement(child, translated);
}
