"use client";

import { useSyncExternalStore } from "react";
import { useLang } from "./lang-provider";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/** Largest sensible unit for a millisecond delta. */
function unitFor(absDiff) {
  if (absDiff >= YEAR) return [YEAR, "year"];
  if (absDiff >= MONTH) return [MONTH, "month"];
  if (absDiff >= DAY) return [DAY, "day"];
  if (absDiff >= HOUR) return [HOUR, "hour"];
  return [MINUTE, "minute"];
}

/**
 * A ticking clock, so relative timestamps re-render on their own without
 * calling Date.now() during render (impure) or setState inside an effect.
 */
const clockListeners = new Set();
let clockNow = Date.now();

function subscribeClock(onTick) {
  clockListeners.add(onTick);
  return () => clockListeners.delete(onTick);
}

function clientNow() {
  return clockNow;
}

function serverNow() {
  return Date.now();
}

if (typeof window !== "undefined") {
  // One shared ticker for every timestamp on the page; 30s is plenty for
  // "8h ago"-style copy.
  setInterval(() => {
    clockNow = Date.now();
    for (const listener of clockListeners) listener();
  }, 30_000).unref?.();
}

/**
 * Relative timestamp ("8h ago" / "8 jam lalu") for any Server or Client
 * Component.
 *
 * Reads the locale from context so the text re-formats when the visitor
 * switches language, which a plain string helper could not do — the locale
 * lives on the client. SSR renders English like the rest of the translated UI.
 */
export function TimeAgo({ date, prefixKey = null, fallback = "N/A" }) {
  const { t, lang } = useLang();
  const now = useSyncExternalStore(subscribeClock, clientNow, serverNow);
  if (!date) return fallback;

  const diff = now - new Date(date).getTime();
  const abs = Math.abs(diff);
  let text;
  if (abs < MINUTE) {
    text = t("time.justNow");
  } else {
    const [size, unit] = unitFor(abs);
    const value = -Math.round(diff / size);
    try {
      text = new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(value, unit);
    } catch {
      text = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "short" }).format(value, unit);
    }
  }

  return prefixKey ? `${t(prefixKey)} ${text}` : text;
}
