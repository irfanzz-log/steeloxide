import { db } from "@/lib/db";
import { randomBytes } from "node:crypto";
import { AppError, ErrorCodes } from "@/lib/errors";
import { createOrderSchema } from "./payment.validation";
import { newReference } from "./payment.repository";
import { getProvider, listProviders } from "./payment.factory";
import { verifyAmount } from "./payment.validation";
import { grantEntitlementsForOrder } from "@/modules/downloads/download.service";

/**
 * Create a PENDING order for a paid asset.
 *
 * Called ONLY from the checkout page's "Place order" action — never from the
 * asset detail button. Price, currency and availability are re-read from the
 * database here; nothing is trusted from the client. `idempotencyKey` makes a
 * double-clicked submit reuse the same order instead of creating duplicates.
 *
 * No payment gateway is registered yet, so the order stays PENDING and no
 * DownloadGrant is issued — this is intentionally not a fake checkout.
 */
export async function createOrder(user, input) {
  const data = createOrderSchema.parse(input);
  const idempotencyKey = typeof data.idempotencyKey === "string" && data.idempotencyKey.trim()
    ? data.idempotencyKey.trim().slice(0, 80)
    : null;

  // Idempotency: same user + same key + same asset → return the existing order.
  if (idempotencyKey) {
    const existingByKey = await db.order.findFirst({
      where: { userId: user.id, idempotencyKey, items: { some: { assetId: data.assetId } } },
      select: { id: true, reference: true, status: true },
    });
    if (existingByKey) {
      return { orderId: existingByKey.id, reference: existingByKey.reference, status: existingByKey.status, reused: true };
    }
  }

  const asset = await db.asset.findUnique({
    where: { id: data.assetId },
    select: {
      id: true,
      status: true,
      price: true,
      currency: true,
      packages: { select: { id: true } },
    },
  });
  if (!asset || asset.status !== "PUBLISHED") {
    throw new AppError(ErrorCodes.NOT_FOUND, "Asset not available.", { status: 404 });
  }
  if (asset.price <= 0) {
    throw new AppError(ErrorCodes.CONFLICT, "This asset is free — no order needed.", { status: 409 });
  }

  const existing = await db.order.findFirst({
    where: {
      userId: user.id,
      status: { in: ["PENDING", "PAID"] },
      items: { some: { assetId: asset.id } },
    },
    select: { id: true, reference: true, status: true },
  });
  if (existing) {
    return { orderId: existing.id, reference: existing.reference, status: existing.status, reused: true };
  }

  const packageId = data.packageId ?? asset.packages[0]?.id ?? null;

  const order = await db.order.create({
    data: {
      userId: user.id,
      reference: newReference(),
      idempotencyKey,
      currency: asset.currency,
      subtotal: asset.price,
      total: asset.price,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
      items: {
        create: [{ assetId: asset.id, packageId, unitPrice: asset.price, quantity: 1 }],
      },
    },
  });

  // Fail fast with a clear message; nothing is charged.
  try {
    getProvider();
  } catch {
    // Expected: no provider registered yet.
  }

  return { orderId: order.id, reference: order.reference, status: order.status, reused: false };
}

/**
 * Start (or reuse) the payment attempt for an order the user owns.
 *
 * Server-side re-validation: order must belong to the user, still be PENDING
 * and unexpired, and the asset price must still match the stored order total.
 * Without a registered provider this returns the order as-is (PENDING) — it
 * never fakes a charge. A registered provider would be asked to create a
 * hosted payment session here and its redirect/token URL returned.
 */
export async function startPayment(user, orderId, { method = "card", idempotencyKey } = {}) {
  if (!["card"].includes(method)) {
    throw new AppError(ErrorCodes.VALIDATION, "Unsupported payment method.", { status: 422 });
  }

  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      reference: true,
      status: true,
      total: true,
      currency: true,
      expiresAt: true,
      items: { select: { assetId: true, unitPrice: true, asset: { select: { id: true, status: true, price: true, currency: true } } } },
      payments: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, provider: true, providerRef: true } },
    },
  });

  if (!order || order.userId !== user.id) {
    throw new AppError(ErrorCodes.NOT_FOUND, "Order not found.", { status: 404 });
  }
  if (order.status === "PAID") {
    return { orderId: order.id, reference: order.reference, status: order.status, alreadyPaid: true };
  }
  if (order.status !== "PENDING") {
    throw new AppError(ErrorCodes.CONFLICT, `Order is ${order.status.toLowerCase()}.`, { status: 409 });
  }
  if (order.expiresAt && order.expiresAt.getTime() < Date.now()) {
    throw new AppError(ErrorCodes.CONFLICT, "Order expired.", { status: 409 });
  }

  // Re-validate price against the live asset — never trust a stale snapshot.
  const item = order.items[0];
  if (!item || item.asset.status !== "PUBLISHED" || item.asset.price !== order.total || item.asset.currency !== order.currency) {
    throw new AppError(ErrorCodes.CONFLICT, "Price or availability changed — order cannot be paid.", { status: 409 });
  }

  // Idempotent payment creation: reuse the latest non-final payment when the
  // same idempotency key (or an existing PENDING payment) is present.
  const key = typeof idempotencyKey === "string" && idempotencyKey.trim() ? idempotencyKey.trim().slice(0, 80) : null;
  const openPayment = order.payments.find((p) => p.status === "PENDING" || p.status === "PROCESSING");
  if (openPayment) {
    return {
      orderId: order.id,
      reference: order.reference,
      status: order.status,
      paymentId: openPayment.id,
      provider: openPayment.provider,
      providerRef: openPayment.providerRef,
      reused: true,
    };
  }

  let providerId = "none";
  try {
    providerId = getProvider().id;
  } catch {
    // No gateway registered: record the attempt as PENDING without charging.
  }

  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      provider: providerId,
      providerRef: key ? `local-${key}` : `local-${randomBytes(6).toString("hex")}`,
      status: "PENDING",
      amount: order.total,
      currency: order.currency,
    },
  });

  return {
    orderId: order.id,
    reference: order.reference,
    status: order.status,
    paymentId: payment.id,
    provider: payment.provider,
    providerRef: payment.providerRef,
    reused: false,
    // No gateway yet → no redirect URL; the status page shows PENDING honestly.
    redirectUrl: null,
  };
}

/**
 * Idempotent webhook processing. Providers must call this with a
 * signature-verified payload (see PaymentProvider.verifyWebhook).
 *
 * Rules:
 *  - duplicate (provider, eventId) → ignored
 *  - amount/currency must match the stored order, else rejected
 *  - only SUCCEEDED flips the order to PAID and grants download entitlements
 *  - FAILED/EXPIRED mark the latest payment accordingly; the order stays
 *    PENDING (retryable) or becomes EXPIRED for EXPIRED events
 *  - a redirect URL from the client is NEVER trusted
 */
export async function processPaymentEvent({ provider, eventId, eventType, paymentId, payload }) {
  const existing = await db.paymentEvent.findUnique({
    where: { provider_eventId: { provider, eventId } },
    select: { id: true, processedAt: true },
  });
  if (existing?.processedAt) return { duplicate: true };

  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      amount: true,
      currency: true,
      order: { select: { id: true, userId: true, status: true, total: true, currency: true } },
    },
  });
  if (!payment) throw new AppError(ErrorCodes.NOT_FOUND, "Payment not found.", { status: 404 });

  const check = verifyAmount(payment.order, payload);
  if (!check.ok) {
    // Record the event but never treat a mismatched payload as success.
    await db.paymentEvent.create({
      data: { paymentId: payment.id, provider, eventId, eventType: `${eventType}:REJECTED_${check.reason}`, payload },
    }).catch(() => {});
    return { duplicate: false, rejected: check.reason };
  }

  const event =
    existing ??
    (await db.paymentEvent.create({
      data: { paymentId: payment.id, provider, eventId, eventType, payload },
    }));

  const result = await db.$transaction(async (tx) => {
    await tx.paymentEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });

    const nextPaymentStatus = payload.status; // PENDING|PROCESSING|SUCCEEDED|FAILED|EXPIRED|REFUNDED
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: nextPaymentStatus, providerRef: payload.providerRef ?? undefined, rawResponse: payload },
    });

    if (nextPaymentStatus === "SUCCEEDED" && payment.order.status !== "PAID") {
      await tx.order.update({
        where: { id: payment.order.id },
        data: { status: "PAID", paidAt: new Date() },
      });
      await grantEntitlementsForOrder(payment.order.id);
      return { orderStatus: "PAID" };
    }
    if (nextPaymentStatus === "EXPIRED") {
      await tx.order.update({ where: { id: payment.order.id }, data: { status: "EXPIRED" } });
      return { orderStatus: "EXPIRED" };
    }
    return { orderStatus: payment.order.status };
  });

  return { duplicate: false, ...result };
}

/** Providers currently registered (empty until a gateway is wired in). */
export function availablePaymentMethods() {
  const providers = listProviders();
  if (!providers.length) return [];
  // Only methods the backend can actually honour are advertised.
  return [{ id: "card", labelKey: "checkout.cardMethod", providers }];
}
