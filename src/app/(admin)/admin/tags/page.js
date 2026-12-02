import { Suspense } from "react";

import { TagsManager } from "@/components/admin/tags-manager";
import { T } from "@/components/t";
import { NoticePanel, TableSkeleton } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardAdminPage } from "@/lib/page-guard";
import { db } from "@/lib/db";

export const metadata = { title: "Tags" };

async function TagsIsland() {
  const viewer = await guardAdminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="admin.tags.adminOnly" />}
        message={<T k="admin.tags.adminOnlyHint" />}
      />
    );
  }

  let rows;
  try {
    rows = await db.tag.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        _count: { select: { links: true } },
      },
    });
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="admin.tags.loadError" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  // JSX stays outside the try/catch: render errors must not be swallowed.
  return <TagsManager tags={JSON.parse(JSON.stringify(rows))} />;
}

export default function AdminTagsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="admin.tags.title" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="admin.tags.subtitle" />
        </p>
      </div>

      <Suspense
        fallback={
          <div className="space-y-3">
            <div className="flex justify-end gap-2">
              <div className="skeleton h-8 w-20 rounded" />
              <div className="skeleton h-8 w-24 rounded" />
            </div>
            <div className="rounded-lg border border-line bg-surface/70">
              <TableSkeleton rows={6} />
            </div>
          </div>
        }
      >
        <TagsIsland />
      </Suspense>
    </div>
  );
}
