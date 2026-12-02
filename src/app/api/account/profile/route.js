import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { ok, route, headersPrivate } from "@/lib/http";

const profileSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters.").max(80),
});

/** PATCH /api/account/profile — update the display name (email is read-only). */
export const PATCH = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const body = profileSchema.parse(await readJson(request));

  await db.user.update({ where: { id: user.id }, data: { name: body.name } });
  await audit({ actorId: user.id, action: "account.profile.update", targetType: "User", targetId: user.id, request });
  return ok({ ok: true, name: body.name }, { headers: headersPrivate });
});
