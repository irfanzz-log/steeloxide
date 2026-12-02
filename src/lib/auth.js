import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { db } from "./db";
import { sha256 } from "./utils";

export const SESSION_COOKIE = "so_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
const SESSION_ROTATE_AFTER_MS = 1000 * 60 * 60 * 24; // refresh token daily

// OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1).
const ARGON_OPTIONS = {
  algorithm: 2, // Argon2id
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
};

export async function hashPassword(plain) {
  return argonHash(plain, ARGON_OPTIONS);
}

export async function verifyPassword(hashed, plain) {
  try {
    return await argonVerify(hashed, plain);
  } catch {
    return false;
  }
}

/** Constant-time compare helper for opaque tokens. */
export function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function sessionCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export async function createSession(userId, { userAgent, ip } = {}) {
  const token = randomBytes(32).toString("base64url");
  await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      userAgent: userAgent?.slice(0, 255) ?? null,
      ipHash: ip ? sha256(ip).slice(0, 32) : null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return token;
}

export async function setSessionCookie(token) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions());
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
}

/**
 * Resolve the current user from the session cookie.
 * Apps should call this instead of reading cookies ad-hoc.
 *
 * `await connection()` marks this function request-bound BEFORE the first
 * impure clock call (`Date.now()` on the expiresAt check below). Without it,
 * Next 16's prerenderer sees `Date.now()` during PPR and raises the
 * "unstable value Date.now() while prerendering" blocking-route error. All
 * session validation (revokedAt, expiresAt, isActive) still runs per request.
 */
export async function getSessionUser() {
  // Wait for an actual request before touching the clock/cookies. During
  // prerendering this never resolves, so the guard is excluded from the
  // static shell and always evaluated at request time.
  await connection();
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
    return null;
  }
  if (!session.user.isActive) return null;

  return { ...session.user, sessionId: session.id };
}

export async function revokeSession(sessionId) {
  await db.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllSessions(userId) {
  await db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Rolling refresh: re-issue the token once a day to limit replay windows. */
export async function rotateSessionIfStale(user, token) {
  const session = await db.session.findUnique({
    where: { id: user.sessionId },
    select: { createdAt: true },
  });
  if (!session) return;
  if (Date.now() - session.createdAt.getTime() < SESSION_ROTATE_AFTER_MS) return;

  const next = await createSession(user.id, {});
  await revokeSession(user.sessionId);
  await setSessionCookie(next);
}
