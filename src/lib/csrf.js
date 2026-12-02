import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { AppError, ErrorCodes } from "./errors";
import { SESSION_COOKIE } from "./auth";
import { CSRF_COOKIE, CSRF_HEADER_NAME } from "./csrf-client";
const CSRF_HEADER = CSRF_HEADER_NAME;

// Double-submit cookie. The token is bound to the session cookie so a CSRF
// token from another session cannot be replayed.
function derive(sessionToken, nonce) {
  return `${nonce}.${Buffer.from(`${sessionToken}:${nonce}`).toString("base64url").slice(0, 32)}`;
}

function isValid(sessionToken, value) {
  const [nonce] = String(value ?? "").split(".");
  if (!nonce) return false;
  return value === derive(sessionToken, nonce);
}

/** Mint a fresh CSRF token bound to the given session token. */
function issueCsrfToken(sessionToken) {
  const nonce = randomBytes(16).toString("base64url");
  return derive(sessionToken, nonce);
}

/** Issue a CSRF token for the current session (call from a server component). */
export async function ensureCsrfToken() {
  const store = await cookies();
  const session = store.get(SESSION_COOKIE)?.value;
  if (!session) return null;

  const existing = store.get(CSRF_COOKIE)?.value;
  if (existing && isValid(session, existing)) return existing;

  const token = issueCsrfToken(session);
  try {
    store.set(CSRF_COOKIE, token, {
      httpOnly: false, // must be readable by the client to echo in headers
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
  } catch {
    // Called from a context where cookies are read-only; token still valid for reads.
  }
  return token;
}

/** Delete the CSRF cookie (used on logout so no stale token survives). */
export async function clearCsrfCookie() {
  const store = await cookies();
  store.set(CSRF_COOKIE, "", {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/** Enforce CSRF on state-changing requests (POST/PUT/PATCH/DELETE). */
export async function assertCsrf(request) {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  // Same-origin enforcement as a baseline.
  const origin = request.headers.get("origin");
  if (origin) {
    const host = request.headers.get("host");
    const originHost = (() => {
      try {
        return new URL(origin).host;
      } catch {
        return null;
      }
    })();
    if (!originHost || originHost !== host) {
      throw new AppError(ErrorCodes.FORBIDDEN, "Cross-origin request rejected.", {
        status: 403,
      });
    }
  }

  const store = await cookies();
  const session = store.get(SESSION_COOKIE)?.value;
  if (!session) return; // unauthenticated flows (login/register) use rate limits instead

  // Bootstrap the double-submit cookie on the first state-changing request:
  // if the browser holds no valid CSRF cookie yet, mint one bound to this
  // session and accept the request only when the header matches it. This keeps
  // login-adjacent flows working even if no page ever called ensureCsrfToken().
  let cookieToken = store.get(CSRF_COOKIE)?.value;
  if (!cookieToken || !isValid(session, cookieToken)) {
    cookieToken = issueCsrfToken(session);
    try {
      store.set(CSRF_COOKIE, cookieToken, {
        httpOnly: false, // must be readable by the client to echo in headers
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      });
    } catch {
      // read-only cookie context (shouldn't happen in a route handler)
    }
  }
  const headerToken = request.headers.get(CSRF_HEADER);
  if (!headerToken || cookieToken !== headerToken || !isValid(session, headerToken)) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Invalid CSRF token.", { status: 403 });
  }
}
