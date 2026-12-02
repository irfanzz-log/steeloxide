/** Human label + tone helpers shared by the account tables. */

import { EMPTY_VALUE } from "./format";

export function roleLabel(role) {
  switch (role) {
    case "SUPERADMIN":
      return "Superadmin";
    case "ADMIN":
      return "Admin";
    default:
      return "Member";
  }
}

export function resultTone(result) {
  switch (result) {
    case "GRANTED":
    case "PURCHASED":
    case "FREE":
      return "success";
    case "NOT_FOUND":
    case "EXPIRED":
      return "neutral";
    default:
      return "error";
  }
}

export function formatDateTime(date) {
  if (!date) return EMPTY_VALUE;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

/** Short, human-readable User-Agent label for the session card. */
export function describeUserAgent(ua) {
  if (!ua) return null;
  const browser =
    /Edg\//.test(ua) ? "Edge" :
    /OPR\//.test(ua) ? "Opera" :
    /Firefox\//.test(ua) ? "Firefox" :
    /Chrome\//.test(ua) ? "Chrome" :
    /Safari\//.test(ua) ? "Safari" :
    "Browser";
  const os =
    /Windows/.test(ua) ? "Windows" :
    /Mac OS X|Macintosh/.test(ua) ? "macOS" :
    /Android/.test(ua) ? "Android" :
    /iPhone|iPad|iOS/.test(ua) ? "iOS" :
    /Linux/.test(ua) ? "Linux" :
    null;
  // Locale-free separator: "Chrome on Linux" needs an English word, "·" does not.
  return os ? `${browser} · ${os}` : browser;
}
