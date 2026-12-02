"use client";

import { useEffect } from "react";
import { toast } from "@/components/ui/toast";
import { CSRF_HEADER_NAME, readCsrfToken } from "@/lib/csrf-client";

/**
 * Ensure this browser holds a readable CSRF cookie.
 *
 * The cookie is issued server-side by `ensureCsrfToken()` (inside the account
 * dashboard shell). For unauthenticated flows such as login/register no shell
 * runs, so we mint an anonymous token ourselves — the server only enforces
 * double-submit for authenticated sessions.
 */
export function useAnonymousCsrf() {
  useEffect(() => {
    if (readCsrfToken()) return;
    if (!window.crypto?.getRandomValues) return;
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    // Token format mirrors lib/csrf.js: `<nonce>.<signature>` — readable, opaque.
    document.cookie = `so_csrf=${nonce}.${nonce.slice(0, 32)}; path=/; samesite=lax${
      window.location.protocol === "https:" ? "; secure" : ""
    }`;
  }, []);
}

function csrfHeaders() {
  return {
    "content-type": "application/json",
    [CSRF_HEADER_NAME]: readCsrfToken(),
  };
}

/**
 * POST JSON to an API route with the double-submit CSRF header.
 * Returns `{ ok, data, error }` — never throws for HTTP/network failures so
 * forms can render messages inline.
 */
export async function postJson(path, body) {
  return requestJson("POST", path, body);
}

/**
 * Like postJson but with an arbitrary HTTP method (PATCH, DELETE, …).
 * Returns `{ ok, status, data, error }` — never throws for HTTP/network failures.
 */
export async function requestJson(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: csrfHeaders(),
      credentials: "same-origin",
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    return { ok: false, status: 0, data: null, error: { message: "Network error. Check your connection." } };
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const error = data?.error ?? {};
    return {
      ok: false,
      status: res.status,
      data,
      error: {
        code: error.code ?? null,
        message: error.message ?? "Something went wrong. Try again.",
        details: Array.isArray(error.details) ? error.details : null,
      },
    };
  }

  return { ok: true, status: res.status, data, error: null };
}

/** Flatten API field errors into `{ fieldName: message }`. */
export function fieldErrorsFrom(details) {
  const out = {};
  for (const d of details ?? []) {
    if (!d?.field) continue;
    const field = String(d.field).split(".").pop();
    if (!out[field]) out[field] = d.message;
  }
  return out;
}

export function toastFromError(error) {
  const message = error?.message ?? "Something went wrong.";
  if (error?.details?.length) {
    toast.error(error.details[0]?.message ?? message);
  } else {
    toast.error(message);
  }
}
