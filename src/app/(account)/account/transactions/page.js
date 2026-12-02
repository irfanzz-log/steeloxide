import { Suspense } from "react";
import { TransactionsTable } from "@/components/account/transactions-table";
import { Skeleton } from "@/components/ui/card";

export const metadata = { title: "Transaction history" };

function TransactionsSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-8 w-36 rounded" />
      </div>
      <Skeleton className="h-72 w-full rounded-lg" />
    </div>
  );
}

export default function TransactionsPage({ searchParams }) {
  return (
    <Suspense fallback={<TransactionsSkeleton />}>
      <TransactionsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TransactionsContent({ searchParams }) {
  const params = await searchParams;
  const status = typeof params?.status === "string" ? params.status.toUpperCase() : "";
  const page = Math.max(1, Number.parseInt(typeof params?.page === "string" ? params.page : "1", 10) || 1);
  const orderFocus = typeof params?.order === "string" ? params.order : "";
  return (
    <TransactionsTable status={status} page={page} orderFocus={orderFocus} />
  );
}
