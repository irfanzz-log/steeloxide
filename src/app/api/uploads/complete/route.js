import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { completeUpload } from "@/modules/uploads/upload.service";
import { ok, route, headersPrivate } from "@/lib/http";


const schema = z.object({
  sessionId: z.string().min(1),
  assetId: z.string().min(1).optional(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  parts: z
    .array(z.object({ partNumber: z.number().int().positive(), etag: z.string() }))
    .optional(),
});

/** Step 2 — verify the object and enqueue processing. Admin only. */
export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const body = schema.parse(await readJson(request));
  const result = await completeUpload(admin, body.sessionId, {
    parts: body.parts,
    checksum: body.checksum,
    assetId: body.assetId,
  });
  return ok(result, { headers: headersPrivate });
});
