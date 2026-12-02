import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { T } from "@/components/t";
import { Price } from "@/components/price";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getStorage } from "@/modules/storage/storage.factory";
import { CheckoutForm } from "@/components/store/checkout-form";

export const metadata = { title: "Checkout" };

function CheckoutSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <div className="skeleton h-40 w-full rounded-lg" />
        <div className="skeleton h-32 w-full rounded-lg" />
      </div>
      <div className="skeleton h-72 w-full rounded-lg" />
    </div>
  );
}

async function CheckoutContent({ assetId }) {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/checkout?asset=${assetId}`)}`);
  }

  // All order data comes from the database — never from client input.
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      currency: true,
      status: true,
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { id: true, objectKey: true, isPrimary: true } },
      categories: { select: { category: { select: { id: true, name: true, slug: true } } } },
      packages: { select: { id: true, name: true } },
    },
  });

  if (!asset || asset.status !== "PUBLISHED") {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <p className="text-sm text-secondary"><T k="checkout.missingAsset" /></p>
        <Link href="/assets" className="mt-4 inline-flex items-center gap-1 text-xs text-muted hover:text-primary">
          <ChevronLeft className="size-3.5" /> <T k="product.backToCatalog" />
        </Link>
      </div>
    );
  }

  if (asset.price <= 0) {
    redirect(`/assets/${asset.slug}`);
  }

  // Already owns it? Skip checkout entirely.
  const owned = await db.orderItem.findFirst({
    where: { assetId: asset.id, order: { userId: user.id, status: "PAID" } },
    select: { orderId: true },
  });
  if (owned) {
    redirect(`/account/orders`);
  }

  const storage = getStorage();
  const cover = asset.images[0] ?? null;
  const coverUrl = cover ? storage.publicUrl({ key: cover.objectKey }) : null;
  const category = asset.categories[0]?.category ?? null;

  // Full account row for billing auto-fill (name + email).
  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { name: true, email: true },
  });

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-10">
      <Link
        href={`/assets/${asset.slug}`}
        className="mb-6 inline-flex items-center gap-1 text-xs text-muted transition-colors hover:text-primary"
      >
        <ChevronLeft className="size-3.5" /> <T k="checkout.backToAsset" />
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-primary"><T k="checkout.title" /></h1>
        <p className="mt-1 text-sm text-muted"><T k="checkout.subtitle" /></p>
      </div>

      <CheckoutForm
        asset={{
          id: asset.id,
          name: asset.name,
          slug: asset.slug,
          price: asset.price,
          currency: asset.currency,
          coverUrl,
          categoryName: category?.name ?? null,
        }}
        billing={{ name: account?.name ?? "", email: account?.email ?? "" }}
      />
    </main>
  );
}

export default function CheckoutPage({ searchParams }) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-10"><CheckoutSkeleton /></main>}>
      <CheckoutPageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CheckoutPageContent({ searchParams }) {
  const params = await searchParams;
  const assetId = typeof params?.asset === "string" ? params.asset : "";
  if (!assetId) redirect("/assets");
  return <CheckoutContent assetId={assetId} />;
}
