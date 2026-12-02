import { Suspense } from "react";

import { CategoriesManager } from "@/components/admin/categories-manager";
import { T } from "@/components/t";
import { NoticePanel, TableSkeleton } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardAdminPage } from "@/lib/page-guard";
import { db } from "@/lib/db";

export const metadata = { title: "Categories" };

async function CategoriesIsland() {
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.cat.adminOnly" />}
        message={<T k="admin.cat.adminOnlyHint" />}
      />
    );
  }

  let rows;
  try {
    rows = await db.category.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        sortOrder: true,
        updatedAt: true,
        _count: { select: { links: true } },
      },
    });
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="admin.cat.loadError" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  // JSX stays outside the try/catch: render errors must not be swallowed.
  return <CategoriesManager categories={JSON.parse(JSON.stringify(rows))} />;
}

export default function AdminCategoriesPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="admin.cat.title" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="admin.cat.subtitlePrefix" />
          <span className="font-mono text-xs text-muted">/categories/&lt;slug&gt;</span>.
        </p>
      </div>

      <Suspense
        fallback={
          <div className="space-y-3">
            <div className="flex justify-end gap-2">
              <div className="skeleton h-8 w-20 rounded" />
              <div className="skeleton h-8 w-32 rounded" />
            </div>
            <div className="rounded-lg border border-line bg-surface/70">
              <TableSkeleton rows={6} />
            </div>
          </div>
        }
      >
        <CategoriesIsland />
      </Suspense>
    </div>
  );
}
