import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { ok, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";
import { ADMIN_ACCESS_KEY, isAdminAccessEnabled } from "@/lib/admin-access";

const patchSchema = z.object({ enabled: z.boolean() });

/**
 * GET — current global admin access status. SUPERADMIN only.
 * Read fresh from the DB on every call (no cache) so the UI always reflects
 * the live value.
 */
export const GET = route(async () => {
  await requireUser({ role: ROLES.SUPERADMIN });
  const enabled = await isAdminAccessEnabled();
  const row = await db.siteSetting.findUnique({ where: { key: ADMIN_ACCESS_KEY } });
  return ok(
    {
      enabled,
      key: ADMIN_ACCESS_KEY,
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updatedBy ?? null,
    },
    { headers: headersPrivate },
  );
});

/**
 * PATCH — toggle global admin access. SUPERADMIN only.
 * Writes the SiteSetting row and appends an audit log entry capturing the
 * actor, the before/after values and the timestamp, so the change shows up
 * in the Superadmin history.
 */
export const PATCH = route(async (request) => {
  await assertCsrf(request);
  const actor = await requireUser({ role: ROLES.SUPERADMIN });
  const body = await readJson(request);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return ok({ error: "enabled must be a boolean" }, { status: 400, headers: headersPrivate });
  }
  const next = parsed.data.enabled;

  const before = await isAdminAccessEnabled();
  if (before === next) {
    return ok({ enabled: next, changed: false }, { headers: headersPrivate });
  }

  await db.siteSetting.upsert({
    where: { key: ADMIN_ACCESS_KEY },
    update: { value: { enabled: next }, updatedBy: actor.id },
    create: { key: ADMIN_ACCESS_KEY, value: { enabled: next }, updatedBy: actor.id },
  });

  await audit({
    actorId: actor.id,
    action: next ? "admin.access.enabled" : "admin.access.disabled",
    targetType: "SiteSetting",
    targetId: ADMIN_ACCESS_KEY,
    metadata: { before, after: next, at: new Date().toISOString() },
    request,
  });

  return ok({ enabled: next, changed: true }, { headers: headersPrivate });
});
