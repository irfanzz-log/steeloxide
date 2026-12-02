import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { parse, readJson } from "@/lib/validate";
import { ok, route, headersPrivate } from "@/lib/http";
import { audit } from "@/lib/audit";
import {
  rejectManualPayment,
} from "@/modules/payments/manual-review.service";

const bodySchema = z.object({
  paymentId: z.string().min(8),
  note: z.string().max(500).optional(),
});

/**
 * POST /api/admin/orders/[id]/reject
 * Body: { paymentId, note? }
 *
 * ADMIN+ only, CSRF-protected. Marks a MANUAL payment FAILED and records the
 * reviewer. The order itself stays PENDING so the customer can retry.
 * 409 when the payment is not manual, not pending, or was already reviewed.
 */
export const POST = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;
  const body = parse(bodySchema, await readJson(request));

  const result = await rejectManualPayment(admin, body.paymentId, { note: body.note });
  if (result.orderId !== id) {
    const { AppError, ErrorCodes } = await import("@/lib/errors");
    throw new AppError(ErrorCodes.NOT_FOUND, "Payment not found for this order.", { status: 404 });
  }

  await audit({
    actorId: admin.id,
    action: "PAYMENT_MANUAL_REJECT",
    targetType: "payment",
    targetId: body.paymentId,
    metadata: { orderId: id, reference: result.reference, note: body.note ?? null },
    request,
  });

  return ok({ ok: true, ...result }, { headers: headersPrivate });
});
