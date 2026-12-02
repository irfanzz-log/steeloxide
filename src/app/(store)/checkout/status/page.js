import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { T } from "@/components/t";
import { OrderStatusPanel } from "@/components/store/order-status-panel";

export const metadata = { title: "Order status" };

async function StatusContent({ orderId }) {
  await connection();
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/checkout/status?order=${orderId}`)}`);

  // Ownership enforced here: a user can only open their own order status.
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      reference: true,
      status: true,
      total: true,
      currency: true,
      paidAt: true,
      expiresAt: true,
      items: {
        select: {
          assetId: true,
          asset: {
            select: {
              slug: true,
              name: true,
              files: {
                where: { isDownloadable: true, role: "ORIGINAL" },
                orderBy: { version: "desc" },
                take: 1,
                select: { id: true },
              },
            },
          },
        },
      },
      payments: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, provider: true } },
    },
  });

  if (!order || order.userId !== user.id) redirect("/account/orders");

  const item = order.items[0] ?? null;
  const fileId = item?.asset?.files?.[0]?.id ?? null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-primary">
          <T k="checkout.status.title" vars={{ ref: order.reference }} />
        </h1>
      </div>
      <OrderStatusPanel
        orderId={order.id}
        initialOrder={JSON.parse(JSON.stringify({ ...order, userId: undefined }))}
        assetSlug={item?.asset?.slug ?? null}
        fileId={fileId}
      />
      <p className="mt-6 text-center">
        <Link href="/assets" className="text-xs text-muted hover:text-primary"><T k="product.backToCatalog" /></Link>
      </p>
    </main>
  );
}

function StatusSkeleton() {
  return <div className="mx-auto max-w-lg"><div className="skeleton h-80 w-full rounded-lg" /></div>;
}

export default function CheckoutStatusPage({ searchParams }) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:px-10"><StatusSkeleton /></main>}>
      <StatusPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function StatusPageContent({ searchParams }) {
  const params = await searchParams;
  const orderId = typeof params?.order === "string" ? params.order : "";
  if (!orderId) redirect("/account/orders");
  return <StatusContent orderId={orderId} />;
}
