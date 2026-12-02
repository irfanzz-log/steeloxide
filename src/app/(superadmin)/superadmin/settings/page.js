import { Suspense } from "react";
import { AlertTriangle } from "lucide-react";

import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { NoticePanel, SkeletonRows } from "@/components/admin/admin-ui";
import { dbErrorCode, dbErrorMessage } from "@/components/admin/db-error";
import { guardSuperadminPage } from "@/lib/page-guard";
import { SettingsForm } from "@/components/superadmin/settings-form";
import { AdminAccessControl } from "@/components/superadmin/admin-access-control";
import { isAdminAccessEnabled } from "@/lib/admin-access";
import { T } from "@/components/t";

export const metadata = { title: "Settings" };

/** The API only persists keys in its own allowlist; read the same set back. */
const ALLOWED_KEYS = [
  "site.name",
  "site.tagline",
  "upload.maxBytes",
  "upload.allowedExtensions",
  "processing.maxAttempts",
  "processing.timeoutMs",
  "processing.blenderConcurrency",
  "storage.publicBaseUrl",
];

async function SettingsIsland() {
  const viewer = await guardSuperadminPage();
  if (!viewer) {
    return (
      <NoticePanel
        title={<T k="super.guardTitle" />}
        message={<T k="super.guardBody" />}
      />
    );
  }

  let rows;
  try {
    rows = await db.siteSetting.findMany({
      where: { key: { in: ALLOWED_KEYS } },
      select: { key: true, value: true },
    });
  } catch (error) {
    return (
      <NoticePanel
        title={<T k="super.errSettings" />}
        message={dbErrorMessage(dbErrorCode(error))}
      />
    );
  }

  const initial = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return <SettingsForm initial={initial} />;
}

export default function SuperadminSettingsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-primary">
          <T k="super.settingsTitle" />
        </h2>
        <p className="mt-1 text-sm text-secondary">
          <T k="super.settingsSub" />
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-lg border px-4 py-3 text-sm banner-warning">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <div>
          <p className="font-medium">
            <T k="super.overrideTitle" />
          </p>
          <p className="mt-0.5 text-xs opacity-80">
            <T k="super.overrideSubBefore" />{" "}
            <span className="font-mono">settings.update</span>.{" "}
            <T k="super.overrideSubAfter" />
          </p>
        </div>
      </div>

      <Card className="p-4">
        <Suspense fallback={<SkeletonRows rows={2} cols={1} />}>
          <AdminAccessControlWrapper />
        </Suspense>
      </Card>

      <Card className="p-4">
        <Suspense fallback={<SkeletonRows rows={6} cols={2} />}>
          <SettingsIsland />
        </Suspense>
      </Card>
    </div>
  );
}

async function AdminAccessControlWrapper() {
  const viewer = await guardSuperadminPage();
  if (!viewer) return null;
  const enabled = await isAdminAccessEnabled();
  return <AdminAccessControl initialEnabled={enabled} />;
}
