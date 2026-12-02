import { getProvider } from "@/modules/payments/payment.factory";
import { processPaymentEvent } from "@/modules/payments/payment.service";
import { webhookPayloadSchema } from "@/modules/payments/payment.validation";
import { AppError, ErrorCodes } from "@/lib/errors";
import { route } from "@/lib/http";
import { headers } from "next/headers";

/**
 * POST /api/webhooks/payments — provider webhook receiver.
 *
 * Security model:
 *  - The provider must be registered (getProvider) and must verify the
 *    request signature itself (provider.verifyWebhook) before this handler
 *    trusts anything. With no gateway integrated, every call is rejected.
 *  - processPaymentEvent is idempotent on (provider, eventId) and verifies
 *    amount/currency against the stored order; only a verified SUCCEEDED
 *    event marks the order PAID and grants download entitlements.
 *  - A client-side redirect URL is never consulted here.
 */
export const POST = route(async (request) => {
  let provider;
  try {
    provider = getProvider();
  } catch {
    throw new AppError(ErrorCodes.CONFLICT, "No payment provider is configured.", { status: 409 });
  }

  const verified = await provider.verifyWebhook(request);
  if (!verified?.ok) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Invalid webhook signature.", { status: 403 });
  }

  const body = webhookPayloadSchema.parse(await request.json().catch(() => ({})));
  const result = await processPaymentEvent({
    provider: provider.id,
    eventId: body.eventId,
    eventType: body.eventType,
    paymentId: verified.paymentId,
    payload: body,
  });

  return Response.json({ received: true, ...result });
});
