import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { ok, route, headersPrivate } from "@/lib/http";

const schema = z.object({ assetId: z.string().min(1) });

export const POST = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const { assetId } = schema.parse(await readJson(request));

  const asset = await db.asset.findUnique({
    where: { id: assetId },
    select: { id: true, status: true },
  });
  if (!asset || asset.status !== "PUBLISHED") {
    return ok({ error: { code: "NOT_FOUND", message: "Asset not available." } }, { status: 404 });
  }

  await db.favorite.upsert({
    where: { userId_assetId: { userId: user.id, assetId } },
    update: {},
    create: { userId: user.id, assetId },
  });
  return ok({ saved: true }, { headers: headersPrivate });
});

export const DELETE = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const { assetId } = schema.parse(await readJson(request));
  await db.favorite.deleteMany({ where: { userId: user.id, assetId } });
  return ok({ saved: false }, { headers: headersPrivate });
});
