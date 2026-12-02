import { z } from "zod";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { readJson } from "@/lib/validate";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { createSession, verifyPassword, setSessionCookie } from "@/lib/auth";
import { ensureCsrfToken } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { ok, route, clientIp } from "@/lib/http";

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(190),
  password: z.string().min(1).max(200),
});

export const POST = route(async (request) => {
  const limit = rateLimit(clientKey(request, "login"), { limit: 8, windowMs: 60_000 });
  if (!limit.ok) {
    throw new AppError(ErrorCodes.RATE_LIMITED, "Too many attempts. Try again shortly.", {
      status: 429,
    });
  }

  const body = schema.parse(await readJson(request));

  const user = await db.user.findUnique({
    where: { email: body.email },
    select: { id: true, passwordHash: true, isActive: true, role: true },
  });

  // Uniform failure for unknown user / wrong password (no account enumeration).
  const valid = user ? await verifyPassword(user.passwordHash, body.password) : false;
  if (!user || !valid) {
    await audit({
      actorId: user?.id,
      action: "auth.login_failed",
      targetType: "User",
      metadata: { email: body.email.slice(0, 190) },
      request,
    });
    throw new AppError(ErrorCodes.UNAUTHENTICATED, "Invalid email or password.", { status: 401 });
  }
  if (!user.isActive) {
    throw new AppError(ErrorCodes.FORBIDDEN, "This account is disabled.", { status: 403 });
  }

  const token = await createSession(user.id, {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request),
  });
  await setSessionCookie(token);
  // Bootstrap the double-submit CSRF cookie while the response is still
  // writable: PPR skips Set-Cookie from Suspense RSC, so waiting for a page
  // render can leave the browser without so_csrf and the first state-changing
  // request (role change, set-primary, delete image, ...) would 403 once.
  await ensureCsrfToken();
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ actorId: user.id, action: "auth.login", targetType: "User", targetId: user.id, request });

  return ok({ id: user.id, role: user.role });
});
