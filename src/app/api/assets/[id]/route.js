import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { updateAssetMetadata, publishAsset } from "@/modules/assets/asset.service";
import { ok, route, headersPrivate } from "@/lib/http";

const patchSchema = z.object({
  // `slug` was silently stripped here before, which is why renames never stuck.
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and dashes only")
    .max(90)
    .optional(),
  name: z.string().trim().min(2).max(120).optional(),
  shortDescription: z.string().max(280).optional(),
  description: z.string().max(8000).optional(),
  price: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  currency: z.string().length(3).optional(),
  isFeatured: z.boolean().optional(),
  categoryIds: z.array(z.string()).max(6).optional(),
  tagNames: z.array(z.string()).max(12).optional(),
  // Preview Control — travels with metadata so one Save Changes commits both.
  primaryPreviewType: z.enum(["AUTO", "MODEL", "IMAGE"]).optional(),
  primaryPreviewImageId: z.string().min(1).nullable().optional(),
  action: z.enum(["publish", "unpublish", "archive"]).optional(),
});

export const PATCH = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;
  const body = patchSchema.parse(await readJson(request));

  if (body.action === "publish") {
    const result = await publishAsset(admin, id);
    return ok(result, { headers: headersPrivate });
  }
  if (body.action === "unpublish" || body.action === "archive") {
    const { unpublishAsset } = await import("@/modules/assets/asset.service");
    const result = await unpublishAsset(admin, id, { archive: body.action === "archive" });
    return ok(result, { headers: headersPrivate });
  }

  const { action, ...metadata } = body;
  const result = await updateAssetMetadata(admin, id, metadata);
  return ok(result, { headers: headersPrivate });
});

export const DELETE = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireUser({ role: ROLES.SUPERADMIN });
  const { id } = await params;
  const { deleteAsset } = await import("@/modules/assets/asset.service");
  await deleteAsset(admin, id);
  return ok({ ok: true }, { headers: headersPrivate });
});
