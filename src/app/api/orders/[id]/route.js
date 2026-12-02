import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { route, ok, headersPrivate } from "@/lib/http";

/**
 * GET /api/orders/[id] — order status for the status page.
 * Ownership is enforced: a user can only read their own orders.
 */
export const GET = route(async (_request, { params }) => {
  const user = await requireUser();
  const { id } = await params;

  const order = await db.order.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      reference: true,
      status: true,
      total: true,
      currency: true,
      paidAt: true,
      expiresAt: true,
      createdAt: true,
      items: {
        select: {
          assetId: true,
          unitPrice: true,
          asset: { select: { id: true, name: true, slug: true } },
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, status: true, provider: true, providerRef: true },
      },
    },
  });

  if (!order || order.userId !== user.id) {
    throw new AppError(ErrorCodes.NOT_FOUND, "Order not found.", { status: 404 });
  }

  const { userId, ...rest } = order;
  return ok({ order: rest }, { headers: headersPrivate });
});
