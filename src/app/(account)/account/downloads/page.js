import { Suspense } from "react";
import { DownloadsContent, DownloadsSkeleton } from "@/components/account/downloads-content";

export const metadata = { title: "Downloads" };

export default function DownloadsPage() {
  return (
    <Suspense fallback={<DownloadsSkeleton />}>
      <DownloadsContent />
    </Suspense>
  );
}
