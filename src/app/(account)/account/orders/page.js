import { Suspense } from "react";
import { OrdersSkeleton, OrdersTable } from "@/components/account/orders-table";

export const metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <Suspense fallback={<OrdersSkeleton />}>
      <OrdersTable />
    </Suspense>
  );
}
