"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { LANG_COOKIE, isSupportedLang, tr } from "@/lib/i18n";

export function readLangCookie() {
  if (typeof document === "undefined") return "en";
  const match = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${LANG_COOKIE}=`));
  const value = match ? decodeURIComponent(match.slice(LANG_COOKIE.length + 1)) : "";
  return isSupportedLang(value) ? value : "en";
}

/**
 * The language choice lives in a cookie, which React cannot observe. This tiny
 * external store makes it subscribable, so <LangProvider> never needs to call
 * setState inside an effect (which triggers cascading renders) while hydration
 * stays safe: the server snapshot is always "en", and the cookie value is
 * picked up immediately after hydration.
 */
const listeners = new Set();

function subscribe(onStoreChange) {
  listeners.add(onStoreChange);
  return () => listeners.delete(onStoreChange);
}

function getSnapshot() {
  return readLangCookie();
}

function getServerSnapshot() {
  return "en";
}

function emit() {
  for (const listener of listeners) listener();
}

/**
 * Hydration-safe language context.
 *
 * SSR always renders English (the site default), so the first client render
 * matches and there is never a hydration mismatch. After hydration the store
 * reports the cookie preference; switching language writes the cookie, updates
 * the document <html lang> and notifies every subscribed component.
 */
const LangContext = createContext({ lang: "en", t: (k) => k, setLang: () => {} });

export function LangProvider({ children }) {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next) => {
    const code = isSupportedLang(next) ? next : "en";
    document.cookie = `${LANG_COOKIE}=${encodeURIComponent(code)}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = code;
    emit();
  }, []);

  const value = useMemo(
    () => ({ lang, t: (key, vars) => tr(lang, key, vars), setLang }),
    [lang, setLang],
  );

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}
