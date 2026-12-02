import { z } from "zod";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { readJson } from "@/lib/validate";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { createSession, hashPassword, setSessionCookie } from "@/lib/auth";
import { ensureCsrfToken } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { ok, route, clientIp } from "@/lib/http";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(190),
  password: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(200)
    .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Include letters and numbers."),
});

const RESERVED = new Set(["admin@steeloxide.local"]);

export const POST = route(async (request) => {
  const limit = rateLimit(clientKey(request, "register"), { limit: 5, windowMs: 10 * 60_000 });
  if (!limit.ok) {
    throw new AppError(ErrorCodes.RATE_LIMITED, "Too many sign-ups. Try again later.", {
      status: 429,
    });
  }

  const body = schema.parse(await readJson(request));
  if (RESERVED.has(body.email)) {
    throw new AppError(ErrorCodes.CONFLICT, "Email unavailable.", { status: 409 });
  }

  const existing = await db.user.findUnique({
    where: { email: body.email },
    select: { id: true },
  });
  if (existing) {
    throw new AppError(ErrorCodes.CONFLICT, "An account with that email already exists.", {
      status: 409,
    });
  }

  // Registration always creates MEMBER. Roles are never accepted from input.
  const user = await db.user.create({
    data: {
      email: body.email,
      name: body.name,
      passwordHash: await hashPassword(body.password),
      role: "MEMBER",
    },
    select: { id: true, email: true, name: true, role: true },
  });

  const token = await createSession(user.id, {
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request),
  });
  await setSessionCookie(token);
  await ensureCsrfToken(); // same bootstrap as login — see login/route.js
  await audit({ actorId: user.id, action: "auth.register", targetType: "User", targetId: user.id, request });

  return ok(user, { status: 201 });
});
