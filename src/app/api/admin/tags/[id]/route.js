import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { ok, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";
import { slugify } from "@/lib/format";

export const PATCH = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;
  const body = await readJson(request);
  const name = String(body?.name ?? "").trim().slice(0, 32);
  if (name.length < 1) throw new AppError(ErrorCodes.VALIDATION, "Tag name is required.", { status: 422 });

  const updated = await db.tag.update({ where: { id }, data: { name, slug: slugify(name) } });
  await audit({ actorId: admin.id, action: "tag.update", targetType: "Tag", targetId: id });
  return ok(updated, { headers: headersPrivate });
});

export const DELETE = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;
  const inUse = await db.assetTag.count({ where: { tagId: id } });
  if (inUse > 0) {
    throw new AppError(ErrorCodes.CONFLICT, `Tag is used by ${inUse} asset(s).`, { status: 409 });
  }
  await db.tag.delete({ where: { id } });
  await audit({ actorId: admin.id, action: "tag.delete", targetType: "Tag", targetId: id });
  return ok({ ok: true }, { headers: headersPrivate });
});
