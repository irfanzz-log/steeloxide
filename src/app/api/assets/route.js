import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { createDraftAsset } from "@/modules/assets/asset.service";
import { created, route, headersPrivate } from "@/lib/http";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  shortDescription: z.string().max(280).optional().default(""),
  description: z.string().max(8000).optional().default(""),
  price: z.coerce.number().int().min(0).default(0),
  currency: z.string().length(3).default("IDR"),
  categoryIds: z.array(z.string()).max(6).optional().default([]),
  tagNames: z.array(z.string()).max(12).optional().default([]),
  isFeatured: z.boolean().optional().default(false),
});

/** Quick-create a DRAFT asset (used by the upload wizard's first step). */
export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const input = schema.parse(await readJson(request));

  // Validate category ids exist (prevents FK errors leaking as 500s).
  if (input.categoryIds.length) {
    const found = await db.category.count({ where: { id: { in: input.categoryIds } } });
    if (found !== input.categoryIds.length) input.categoryIds = [];
  }

  const asset = await createDraftAsset(admin, input);
  return created({ id: asset.id, slug: asset.slug, name: asset.name }, { headers: headersPrivate });
});
