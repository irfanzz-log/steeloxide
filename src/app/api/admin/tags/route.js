import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { created, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";
import { slugify } from "@/lib/format";

export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const body = await readJson(request);
  const name = String(body?.name ?? "").trim().slice(0, 32);
  if (name.length < 1) throw new AppError(ErrorCodes.VALIDATION, "Tag name is required.", { status: 422 });

  const slug = slugify(name);
  const exists = await db.tag.findUnique({ where: { slug }, select: { id: true } });
  if (exists) throw new AppError(ErrorCodes.CONFLICT, "Tag already exists.", { status: 409 });

  const tag = await db.tag.create({ data: { name, slug } });
  await audit({ actorId: admin.id, action: "tag.create", targetType: "Tag", targetId: tag.id });
  return created(tag, { headers: headersPrivate });
});
