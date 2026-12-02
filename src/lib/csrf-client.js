/**
 * CSRF constants shared by client and server code.
 * Kept in a separate module so client components never pull in lib/csrf.js
 * (which imports next/headers and would drag server-only code into the bundle).
 */
export const CSRF_COOKIE = "so_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

/** Read the double-submit token from document.cookie (browser only). */
export function readCsrfToken() {
  if (typeof document === "undefined") return "";
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${CSRF_COOKIE}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : "";
}
