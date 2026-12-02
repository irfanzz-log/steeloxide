import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { setPrimaryImage, deleteAssetImage } from "@/modules/assets/asset.images.service";
import { ok, route, headersPrivate } from "@/lib/http";

const patchSchema = z.object({
  action: z.enum(["primary"]).default("primary"),
});

/**
 * Manage one image of an asset.
 *
 * PATCH  /api/assets/[id]/images/[imageId] { action: "primary" } — promote it
 * DELETE /api/assets/[id]/images/[imageId] — delete image + storage + related rows
 */
export const PATCH = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id, imageId } = await params;
  const { action } = patchSchema.parse(await readJson(request));
  if (action === "primary") {
    const result = await setPrimaryImage(admin, id, imageId);
    return ok({ id: result.id, isPrimary: true }, { headers: headersPrivate });
  }
  return ok({}, { headers: headersPrivate });
});

export const DELETE = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id, imageId } = await params;
  await deleteAssetImage(admin, id, imageId);
  return ok({ ok: true }, { headers: headersPrivate });
});