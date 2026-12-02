import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { hashPassword, verifyPassword, revokeAllSessions, clearSessionCookie } from "@/lib/auth";
import { clearCsrfCookie } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { ok, route, headersPrivate } from "@/lib/http";

const passwordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(10, "Use at least 10 characters.")
    .max(200)
    .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Include letters and numbers."),
});

/** POST /api/account/password — verify current password, store the new hash. */
export const POST = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const body = passwordSchema.parse(await readJson(request));

  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!row || !(await verifyPassword(row.passwordHash, body.currentPassword))) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Current password is incorrect.", { status: 403 });
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(body.newPassword) },
  });
  // Revoke every session (including the current one) — the client hard-navigates
  // to /login afterwards, so a fresh sign-in is required.
  await revokeAllSessions(user.id);
  await audit({ actorId: user.id, action: "account.password.change", targetType: "User", targetId: user.id, request });
  return ok({ ok: true }, { headers: headersPrivate });
});
