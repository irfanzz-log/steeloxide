import { Suspense } from "react";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { getSessionUser } from "@/lib/auth";

export const metadata = { title: "Create account" };

function FormSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-5 w-36 rounded" />
        <div className="skeleton h-3 w-56 rounded" />
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-1.5">
          <div className="skeleton h-3 w-20 rounded" />
          <div className="skeleton h-9 w-full rounded" />
        </div>
      ))}
      <div className="skeleton h-9 w-full rounded" />
    </div>
  );
}

/** Session lookup reads cookies — must stay inside Suspense. */
async function RegisterScreen() {
  const user = await getSessionUser();
  if (user) redirect("/account");
  return <RegisterForm />;
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<FormSkeleton />}>
      <RegisterScreen />
    </Suspense>
  );
}
