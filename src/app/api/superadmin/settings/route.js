import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { db } from "@/lib/db";
import { ok, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";

const ALLOWED_KEYS = new Set([
  "site.name",
  "site.tagline",
  "upload.maxBytes",
  "upload.allowedExtensions",
  "processing.maxAttempts",
  "processing.timeoutMs",
  "processing.blenderConcurrency",
  "storage.publicBaseUrl",
]);

export const PATCH = route(async (request) => {
  await assertCsrf(request);
  const actor = await requireUser({ role: ROLES.SUPERADMIN });
  const body = await readJson(request);

  const entries = Object.entries(body ?? {}).filter(([key]) => ALLOWED_KEYS.has(key));
  if (!entries.length) return ok({ updated: 0 }, { headers: headersPrivate });

  await db.$transaction(
    entries.map(([key, value]) =>
      db.siteSetting.upsert({
        where: { key },
        update: { value, updatedBy: actor.id },
        create: { key, value, updatedBy: actor.id },
      }),
    ),
  );

  await audit({
    actorId: actor.id,
    action: "settings.update",
    targetType: "SiteSetting",
    metadata: { keys: entries.map(([k]) => k) },
    request,
  });

  return ok({ updated: entries.length }, { headers: headersPrivate });
});

export const GET = route(async () => {
  await requireUser({ role: ROLES.SUPERADMIN });
  const rows = await db.siteSetting.findMany({ orderBy: { key: "asc" } });
  return ok(rows, { headers: headersPrivate });
});
