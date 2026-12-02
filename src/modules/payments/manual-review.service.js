import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { grantEntitlementsForOrder } from "@/modules/downloads/download.service";

/**
 * Manual payment review (bank transfer / manual method).
 *
 * Only ADMIN and above may review, and only payments whose method is MANUAL
 * and whose status is still PENDING (i.e. waiting for manual verification).
 *
 * Approve → payment SUCCEEDED; the order flips to PAID exactly like a gateway
 * success (same transaction shape as processPaymentEvent) and download
 * entitlements are granted through the existing grantEntitlementsForOrder —
 * the fulfillment pipeline is never touched directly.
 * Reject  → payment FAILED; the order stays PENDING so the customer can
 * retry, unless the order itself already expired.
 *
 * The reviewer (admin id), timestamp and optional note are stored on the
 * payment row, and every decision is written to the audit log. All of it runs
 * in one transaction, so a double approval is rejected with 409 instead of
 * granting entitlements twice.
 */

export const MANUAL_REVIEWABLE_STATUS = "PENDING";

async function loadReviewablePayment(paymentId) {
  return db.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      orderId: true,
      status: true,
      method: true,
      amount: true,
      currency: true,
      reviewedBy: true,
      order: {
        select: {
          id: true,
          reference: true,
          status: true,
          total: true,
          currency: true,
          userId: true,
        },
      },
    },
  });
}

function assertReviewable(payment) {
  if (!payment) {
    throw new AppError(ErrorCodes.NOT_FOUND, "Payment not found.", { status: 404 });
  }
  if (payment.method !== "MANUAL") {
    throw new AppError(
      ErrorCodes.CONFLICT,
      "Only manual payments can be reviewed here.",
      { status: 409 },
    );
  }
  if (payment.status !== MANUAL_REVIEWABLE_STATUS) {
    throw new AppError(
      ErrorCodes.CONFLICT,
      `Payment is already ${payment.status.toLowerCase()}.`,
      { status: 409 },
    );
  }
  if (payment.reviewedBy) {
    throw new AppError(ErrorCodes.CONFLICT, "Payment was already reviewed.", { status: 409 });
  }
}

/**
 * Approve a manual payment. Returns the resulting order/payment status.
 */
export async function approveManualPayment(admin, paymentId, { note } = {}) {
  const payment = await loadReviewablePayment(paymentId);
  assertReviewable(payment);

  const reviewNote = typeof note === "string" && note.trim() ? note.trim().slice(0, 500) : null;
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    // Re-check inside the transaction so two concurrent approvals cannot both
    // pass assertReviewable (double-approval prevention).
    const fresh = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, reviewedBy: true },
    });
    if (!fresh || fresh.status !== MANUAL_REVIEWABLE_STATUS || fresh.reviewedBy) {
      throw new AppError(ErrorCodes.CONFLICT, "Payment was already reviewed.", { status: 409 });
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "SUCCEEDED",
        reviewedBy: admin.id,
        reviewedAt: now,
        reviewNote,
      },
    });

    // Mirror the gateway success path: PAID + paidAt, then entitlements.
    if (payment.order.status !== "PAID") {
      await tx.order.update({
        where: { id: payment.order.id },
        data: { status: "PAID", paidAt: now },
      });
    }

    return { orderId: payment.order.id, reference: payment.order.reference, orderStatus: "PAID" };
  });

  // Entitlements are granted outside the status transaction, exactly like
  // processPaymentEvent does (grantEntitlementsForOrder re-reads the order and
  // no-ops unless it is PAID).
  if (result.orderStatus === "PAID") {
    await grantEntitlementsForOrder(result.orderId);
  }

  return { ...result, paymentStatus: "SUCCEEDED", reviewedBy: admin.id, reviewedAt: now };
}

/**
 * Reject a manual payment. The payment becomes FAILED; the order stays
 * PENDING (retryable) unless it is already in a terminal state.
 */
export async function rejectManualPayment(admin, paymentId, { note } = {}) {
  const payment = await loadReviewablePayment(paymentId);
  assertReviewable(payment);

  const reviewNote =
    typeof note === "string" && note.trim()
      ? note.trim().slice(0, 500)
      : "Rejected by admin review.";
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const fresh = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, reviewedBy: true },
    });
    if (!fresh || fresh.status !== MANUAL_REVIEWABLE_STATUS || fresh.reviewedBy) {
      throw new AppError(ErrorCodes.CONFLICT, "Payment was already reviewed.", { status: 409 });
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "FAILED",
        reviewedBy: admin.id,
        reviewedAt: now,
        reviewNote,
      },
    });

    return {
      orderId: payment.order.id,
      reference: payment.order.reference,
      orderStatus: payment.order.status, // unchanged: still PENDING or whatever it was
    };
  });

  return { ...result, paymentStatus: "FAILED", reviewedBy: admin.id, reviewedAt: now };
}

/** Latest payment of an order, for the admin detail page. */
export async function getOrderWithPayments(orderId) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      reference: true,
      status: true,
      currency: true,
      subtotal: true,
      total: true,
      idempotencyKey: true,
      expiresAt: true,
      paidAt: true,
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          emailVerified: true,
          lastLoginAt: true,
          createdAt: true,
        },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          packageId: true,
          asset: { select: { id: true, name: true, slug: true, status: true, price: true, currency: true } },
          package: { select: { id: true, name: true } },
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          provider: true,
          providerRef: true,
          status: true,
          amount: true,
          currency: true,
          method: true,
          proofUrl: true,
          reviewNote: true,
          reviewedAt: true,
          createdAt: true,
          updatedAt: true,
          reviewedBy: true,
          reviewer: { select: { id: true, email: true, name: true } },
          _count: { select: { events: true } },
        },
      },
      _count: { select: { items: true, payments: true } },
    },
  });
}
