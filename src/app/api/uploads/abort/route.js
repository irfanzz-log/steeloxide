import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { abortUpload } from "@/modules/uploads/upload.service";
import { ok, route, headersPrivate } from "@/lib/http";


const schema = z.object({ sessionId: z.string().min(1) });

export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const body = schema.parse(await readJson(request));
  await abortUpload(admin, body.sessionId);
  return ok({ ok: true }, { headers: headersPrivate });
});
