import { z } from "zod";

export const createOrderSchema = z.object({
  assetId: z.string().min(1),
  packageId: z.string().min(1).optional(),
  idempotencyKey: z.string().min(8).max(80).optional(),
});

export const webhookPayloadSchema = z.object({
  eventId: z.string().min(1),
  eventType: z.string().min(1),
  providerRef: z.string().min(1),
  amount: z.coerce.number().int().nonnegative(),
  currency: z.string().length(3),
  status: z.enum(["PENDING", "PROCESSING", "SUCCEEDED", "FAILED", "EXPIRED", "REFUNDED"]),
});

/**
 * Verify a webhook carries an amount/currency that matches the stored order.
 * A mismatch must never be treated as a successful payment.
 */
export function verifyAmount(order, payload) {
  if (order.currency !== payload.currency) {
    return { ok: false, reason: "CURRENCY_MISMATCH" };
  }
  if (order.total !== payload.amount) {
    return { ok: false, reason: "AMOUNT_MISMATCH" };
  }
  return { ok: true };
}
