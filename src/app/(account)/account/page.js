import { Suspense } from "react";
import { AccountOverview } from "@/components/account/account-overview";
import { Skeleton } from "@/components/ui/card";

export const metadata = { title: "Account" };

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-72 w-full rounded-lg" />
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <AccountOverview />
    </Suspense>
  );
}
