import { z } from "zod";
import { requireUser, ROLES, assertCanManageRole } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { ok, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";
import { revokeAllSessions } from "@/lib/auth";

const schema = z.object({
  role: z.enum(["MEMBER", "ADMIN"]).optional(),
  isActive: z.boolean().optional(),
});

/** Superadmin-only user administration. Admins can never reach this route. */
export const PATCH = route(async (request, { params }) => {
  await assertCsrf(request);
  const actor = await requireUser({ role: ROLES.SUPERADMIN });
  const { id } = await params;
  const body = schema.parse(await readJson(request));

  const target = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true },
  });
  if (!target) throw new AppError(ErrorCodes.NOT_FOUND, "User not found.", { status: 404 });
  if (target.role === "SUPERADMIN") {
    throw new AppError(ErrorCodes.FORBIDDEN, "Superadmin accounts cannot be modified here.", {
      status: 403,
    });
  }
  if (body.role) assertCanManageRole(actor, target, body.role);

  const updated = await db.user.update({
    where: { id },
    data: {
      ...(body.role ? { role: body.role } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
    },
    select: { id: true, email: true, role: true, isActive: true },
  });

  if (body.isActive === false || body.role) {
    await revokeAllSessions(id);
  }

  await audit({
    actorId: actor.id,
    action: body.role ? "user.role_changed" : "user.status_changed",
    targetType: "User",
    targetId: id,
    metadata: { role: body.role, isActive: body.isActive },
    request,
  });

  return ok(updated, { headers: headersPrivate });
});
