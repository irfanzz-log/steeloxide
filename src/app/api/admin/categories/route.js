import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { created, route, headersPrivate } from "@/lib/http";
import { AppError, ErrorCodes } from "@/lib/errors";
import { slugify } from "@/lib/format";
import { audit } from "@/lib/audit";

export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const body = await readJson(request);
  const name = String(body?.name ?? "").trim();
  if (name.length < 2) throw new AppError(ErrorCodes.VALIDATION, "Name is too short.", { status: 422 });

  const slug = slugify(name);
  const exists = await db.category.findUnique({ where: { slug }, select: { id: true } });
  if (exists) throw new AppError(ErrorCodes.CONFLICT, "Category already exists.", { status: 409 });

  const category = await db.category.create({
    data: { name, slug, description: body?.description?.slice(0, 300) ?? null },
  });
  await audit({ actorId: admin.id, action: "category.create", targetType: "Category", targetId: category.id });
  return created(category, { headers: headersPrivate });
});
