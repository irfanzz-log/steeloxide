import { db } from "@/lib/db";
import { randomBytes } from "node:crypto";

export async function findOrder(id) {
  return db.order.findUnique({
    where: { id },
    include: {
      items: {
        include: {
          asset: { select: { id: true, name: true, slug: true, price: true, currency: true } },
          package: { select: { id: true, name: true } },
        },
      },
      payments: { orderBy: { createdAt: "desc" } },
    },
  });
}

export async function listOrdersForUser(userId, { page = 1, perPage = 20 } = {}) {
  const take = Math.min(Number(perPage) || 20, 50);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const [items, total] = await Promise.all([
    db.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        items: {
          select: {
            id: true,
            unitPrice: true,
            asset: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    }),
    db.order.count({ where: { userId } }),
  ]);
  return { items, total, page: Number(page) || 1, totalPages: Math.ceil(total / take) };
}

/**
 * Transaction history for the member account page. Same ownership rule as
 * listOrdersForUser (userId is always the session user), but with thumbnails,
 * payment info and an optional order-status filter. Newest first.
 */
export async function listTransactionsForUser(userId, { page = 1, perPage = 10, status } = {}) {
  const take = Math.min(Number(perPage) || 10, 50);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const where = { userId };
  if (status) where.status = status;
  const [items, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        reference: true,
        status: true,
        total: true,
        currency: true,
        createdAt: true,
        items: {
          select: {
            id: true,
            asset: {
              select: {
                id: true,
                name: true,
                slug: true,
                images: {
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                  select: { id: true, objectKey: true },
                },
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, provider: true, status: true },
        },
      },
    }),
    db.order.count({ where }),
  ]);
  return { items, total, page: Number(page) || 1, totalPages: Math.ceil(total / take) };
}

export async function listAdminOrders({ page = 1, perPage = 25, status } = {}) {
  const take = Math.min(Number(perPage) || 25, 100);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const where = status ? { status } : {};
  const [items, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        user: { select: { id: true, email: true } },
        items: { select: { asset: { select: { name: true, slug: true } } } },
      },
    }),
    db.order.count({ where }),
  ]);
  return { items, total, page: Number(page) || 1, totalPages: Math.ceil(total / take) };
}

export function newReference() {
  return `SO-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex").toUpperCase()}`;
}
