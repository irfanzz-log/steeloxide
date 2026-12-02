import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { assertCsrf } from "@/lib/csrf";
import { readJson } from "@/lib/validate";
import { startPayment } from "@/modules/payments/payment.service";
import { ok, route, headersPrivate } from "@/lib/http";

const schema = z.object({
  method: z.enum(["card"]).default("card"),
  idempotencyKey: z.string().min(8).max(80).optional(),
});

/**
 * POST /api/orders/[id]/pay — start (or reuse) a payment attempt for an order
 * the caller owns. Server re-validates ownership, status, expiry and price.
 * With no gateway registered the payment stays PENDING and no redirect URL is
 * returned — nothing is faked as paid.
 */
export const POST = route(async (request, { params }) => {
  await assertCsrf(request);
  const user = await requireUser();
  const { id } = await params;
  const body = schema.parse(await readJson(request));
  const result = await startPayment(user, id, body);
  return ok(result, { headers: headersPrivate });
});
