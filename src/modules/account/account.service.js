import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

/**
 * Fetch everything the account overview shows in a single pass.
 * Returns null when the session vanished between layout and page render.
 *
 * The overview is deliberately free of technical metadata: no session rows,
 * no role, no auth details — just the profile (name/email) plus the counts
 * and the latest orders for the transactions list.
 */
export async function loadAccountOverview({ recentOrders = 5 } = {}) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return null;

  const [user, counts, recent] = await Promise.all([
    db.user.findUnique({
      where: { id: sessionUser.id },
      select: { id: true, email: true, name: true, createdAt: true },
    }),
    Promise.all([
      db.favorite.count({ where: { userId: sessionUser.id } }),
      db.order.count({ where: { userId: sessionUser.id } }),
    ]),
    db.order.findMany({
      where: { userId: sessionUser.id },
      orderBy: { createdAt: "desc" },
      take: recentOrders,
      select: {
        id: true,
        reference: true,
        status: true,
        total: true,
        currency: true,
        createdAt: true,
        items: {
          select: {
            asset: {
              select: {
                id: true,
                name: true,
                slug: true,
                images: {
                  orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                  take: 1,
                  select: { id: true, objectKey: true, isPrimary: true },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  if (!user) return null;

  const [favorites, orders] = counts;

  return {
    user,
    stats: { favorites, orders },
    recentOrders: recent,
  };
}

export async function requireAccountUser() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/account");
  return user;
}
