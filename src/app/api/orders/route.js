import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { createOrder } from "@/modules/payments/payment.service";
import { ok, route, headersPrivate } from "@/lib/http";

const schema = z.object({
  assetId: z.string().min(1),
  packageId: z.string().min(1).optional(),
  // Client-generated key so a double-clicked "Place order" reuses one order.
  idempotencyKey: z.string().min(8).max(80).optional(),
});

/**
 * Creates a PENDING order only — called from the checkout page's Place Order
 * button, never from the asset detail page. No gateway is wired yet, so no
 * payment is taken and no entitlement is granted here.
 */
export const POST = route(async (request) => {
  await assertCsrf(request);
  const user = await requireUser();
  const body = schema.parse(await readJson(request));
  const result = await createOrder(user, body);
  return ok(result, { headers: headersPrivate });
});
