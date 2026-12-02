import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";

import { AssetCreateForm } from "@/components/admin/asset-create-form";
import { T } from "@/components/t";
import { FormSkeleton, NoticePanel } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardAdminPage } from "@/lib/page-guard";
import { db } from "@/lib/db";

export const metadata = { title: "New asset" };

async function loadCategories() {
  try {
    const rows = await db.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    });
    return { ok: true, rows };
  } catch (error) {
    return { ok: false, code: dbErrorCode(error), rows: [] };
  }
}

async function CreateFormIsland() {
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.assets.adminOnly" />}
        message={<T k="admin.assets.adminOnlyMsg" />}
      />
    );
  }

  const { ok, rows, code } = await loadCategories();
  if (!ok) {
    return (
      <NoticePanel
        title={<T k="admin.form.categoriesLoadFailed" />}
        message={dbErrorMessage(code)}
      />
    );
  }
  return <AssetCreateForm categories={rows} />;
}

export default function AdminNewAssetPage() {
  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/admin/assets"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-primary"
        >
          <ArrowLeft className="size-3.5" /> <T k="admin.assets.backToList" />
        </Link>
        <h2 className="mt-2 text-lg font-semibold tracking-tight text-primary">
          <T k="admin.assets.new" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="admin.assets.newSubtitle" />
        </p>
      </div>

      <Suspense
        fallback={
          <div className="max-w-3xl">
            <FormSkeleton />
          </div>
        }
      >
        <CreateFormIsland />
      </Suspense>
    </div>
  );
}
