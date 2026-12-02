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

  const data = {};
  if (typeof body?.name === "string" && body.name.trim().length >= 2) {
    data.name = body.name.trim();
    data.slug = slugify(body.name);
  }
  if (typeof body?.description === "string") data.description = body.description.slice(0, 300) || null;
  if (Number.isInteger(body?.sortOrder)) data.sortOrder = body.sortOrder;

  const updated = await db.category.update({ where: { id }, data });
  await audit({ actorId: admin.id, action: "category.update", targetType: "Category", targetId: id });
  return ok(updated, { headers: headersPrivate });
});

export const DELETE = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;

  const inUse = await db.assetCategory.count({ where: { categoryId: id } });
  if (inUse > 0) {
    throw new AppError(
      ErrorCodes.CONFLICT,
      `Category is used by ${inUse} asset(s). Reassign them first.`,
      { status: 409 },
    );
  }
  await db.category.delete({ where: { id } });
  await audit({ actorId: admin.id, action: "category.delete", targetType: "Category", targetId: id });
  return ok({ ok: true }, { headers: headersPrivate });
});
