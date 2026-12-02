"use client";

import { readCsrfToken } from "@/lib/csrf-client";

/**
 * Thin fetch wrapper for admin mutations.
 * Every state-changing request gets the double-submit CSRF header the API
 * routes enforce (see src/lib/csrf.js → assertCsrf).
 */
export async function apiFetch(url, { method = "GET", body, headers, ...rest } = {}) {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const init = {
    method,
    credentials: "same-origin",
    ...rest,
    headers: {
      "x-csrf-token": readCsrfToken(),
      ...(isFormData || body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
  };
  if (body !== undefined) {
    init.body = isFormData ? body : JSON.stringify(body);
  }

  const res = await fetch(url, init);

  let payload = null;
  const text = await res.text();
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!res.ok) {
    const message =
      payload?.error?.message ??
      (res.status === 401
        ? "Your session expired. Sign in again."
        : res.status === 403
          ? "You do not have permission to do that."
          : `Request failed (${res.status}).`);
    const error = new Error(message);
    error.status = res.status;
    error.code = payload?.error?.code ?? null;
    error.details = payload?.error?.details ?? null;
    throw error;
  }

  return payload;
}

export const api = {
  get: (url) => apiFetch(url),
  post: (url, body) => apiFetch(url, { method: "POST", body }),
  patch: (url, body) => apiFetch(url, { method: "PATCH", body }),
  del: (url) => apiFetch(url, { method: "DELETE" }),
};
