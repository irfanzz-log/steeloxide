import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { initiateUpload } from "@/modules/uploads/upload.service";
import { uploadInitSchema } from "@/modules/uploads/upload.validation";
import { created, route, headersPrivate } from "@/lib/http";


/** Step 1 — create the upload session + presigned URL(s). Admin only. */
export const POST = route(async (request) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const input = uploadInitSchema.parse(await readJson(request));
  const result = await initiateUpload(admin, input);
  return created(result);
});
