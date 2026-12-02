import { NextResponse } from "next/server";
import { LANG_COOKIE, detectLangFromCountry, countryFromRequest, isSupportedLang } from "@/lib/i18n";

/** Cookie remembering the last public page visited, used as login fallback. */
export const LAST_PATH_COOKIE = "so_last_path";

/** Pages we never want to send the user back to after login. */
const EXCLUDED_PREFIXES = ["/login", "/register", "/api", "/_next"];

function isTrackablePath(pathname) {
  if (!pathname || !pathname.startsWith("/") || pathname.startsWith("//")) return false;
  for (const prefix of EXCLUDED_PREFIXES) {
    if (prefix === "/api" || prefix === "/_next") {
      if (pathname.startsWith(prefix)) return false;
    } else if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return false;
    }
  }
  return true;
}

/**
 * Edge proxy (file convention: src/proxy.js).
 *
 * 1. First-visit language detection (no GPS, no precise location): when no
 *    language cookie exists yet, read the hosting layer's country header and
 *    store the mapped default as a cookie. Never overwrites a manual choice,
 *    never blocks rendering (no redirect/rewrite — Set-Cookie only).
 * 2. Remember the last visited page in a lightweight cookie so the login page
 *    can return the user to where they were (checkout guard, favorites, admin
 *    links all pass ?next= explicitly and still win over this fallback).
 */
export default function proxy(request) {
  const { pathname } = request.nextUrl;

  // --- last-visited page tracking (page navigations only, skip assets/api) ---
  const response = NextResponse.next();
  // Expose the request path to server components/layouts so auth guards can
  // build an accurate ?next=<current path> redirect.
  response.headers.set("x-pathname", pathname);
  if (isTrackablePath(pathname)) {
    response.cookies.set(LAST_PATH_COOKIE, pathname, {
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days — "halaman terakhir dibuka" yang wajar
      sameSite: "lax",
    });
  }

  // --- language auto-detect (unchanged behaviour) ---
  const existing = request.cookies.get(LANG_COOKIE)?.value;
  if (!(existing && isSupportedLang(existing))) {
    const country = countryFromRequest(request);
    const lang = detectLangFromCountry(country);
    if (lang !== "en") {
      response.cookies.set(LANG_COOKIE, lang, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }
  }

  return response;
}

export const config = {
  matcher: [
    // Track every navigable page; skip static assets, api routes and auth pages
    // are still matched but filtered in code (cheaper than a giant negative regex).
    "/((?!_next/static|_next/image|api|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|glb|gltf|wasm|js|css|map)).*)",
  ],
};
