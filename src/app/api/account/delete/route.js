import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { revokeAllSessions, clearSessionCookie } from "@/lib/auth";
import { clearCsrfCookie } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { ok, route, headersPrivate } from "@/lib/http";

const schema = z.object({
  confirmation: z.literal("DELETE"),
});

/**
 * DELETE /api/account — permanent account deletion.
 *
 * Referential handling (see prisma/schema.prisma):
 *  - Session, Favorite, DownloadGrant, DownloadLog, AuditLog → onDelete: Cascade
 *    (personal data goes with the account)
 *  - Order / OrderItem / Payment / PaymentEvent → onDelete: Restrict on userId,
 *    so financial records are RETAINED. The user row is therefore anonymised
 *    instead of hard-deleted when orders exist — orders keep their integrity
 *    and no longer point at a live profile.
 *
 * The confirmation dialog requires typing DELETE; a single click never
 * deletes. All sessions are revoked and both cookies cleared.
 */
export const DELETE = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const body = schema.parse(await readJson(request));

  const hasOrders = await db.order.count({ where: { userId: user.id }, select: { id: true } }).then((r) => r.id != null);

  if (hasOrders) {
    // Keep financial records: anonymise instead of delete.
    await db.user.update({
      where: { id: user.id },
      data: {
        email: `deleted+${user.id}@steeloxide.local`,
        name: "Deleted account",
        passwordHash: "",
        isActive: false,
      },
    });
    await audit({ actorId: null, action: "account.delete.anonymised", targetType: "User", targetId: user.id, request });
  } else {
    await db.user.delete({ where: { id: user.id } });
    await audit({ actorId: null, action: "account.delete", targetType: "User", targetId: user.id, request });
  }

  await revokeAllSessions(user.id);
  await clearSessionCookie();
  await clearCsrfCookie();
  return ok({ ok: true }, { headers: headersPrivate });
});
