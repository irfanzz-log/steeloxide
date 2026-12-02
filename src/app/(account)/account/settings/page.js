import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { T } from "@/components/t";
import { Skeleton } from "@/components/ui/card";
import { DangerZone, PasswordForm, ProfileForm } from "@/components/account/settings-forms";
import { SettingsPromoPanel } from "@/components/account/settings-promo-panel";

export const metadata = { title: "Account Settings" };

function SettingsSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] lg:items-start">
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-56 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </div>
      <Skeleton className="hidden h-96 w-full rounded-lg lg:block" />
    </div>
  );
}

export default async function AccountSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/account/settings");

  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] lg:items-start">
        {/* Left column: the settings forms, capped at a readable width */}
        <div className="min-w-0 space-y-8">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-primary">
              <T k="settings.title" />
            </h1>
            <p className="mt-1 text-sm text-muted">
              <T k="settings.subtitle" />
            </p>
          </div>
          <div className="space-y-6">
            <ProfileForm initialName={user.name} email={user.email} />
            <PasswordForm />
            <DangerZone />
          </div>
        </div>

        {/* Right column: promotional panel (desktop only; stacks below on mobile) */}
        <div className="min-w-0">
          <Suspense fallback={<Skeleton className="h-96 w-full rounded-lg" />}>
            <SettingsPromoPanel />
          </Suspense>
        </div>
      </div>
    </Suspense>
  );
}
