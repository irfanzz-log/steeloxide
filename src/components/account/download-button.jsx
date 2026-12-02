"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { postJson } from "@/lib/form-client";
import { useLang } from "@/components/lang-provider";

/**
 * Requests a signed, short-lived download URL from POST /api/downloads
 * (the only endpoint that issues URLs) and hands it to the browser.
 */
export function DownloadButton({ fileId, filename, disabled }) {
  const { t } = useLang();
  const [pending, setPending] = useState(false);

  async function download() {
    if (pending) return;
    setPending(true);

    const { ok, data, error } = await postJson("/api/downloads", { fileId });
    setPending(false);

    if (!ok || !data?.url) {
      toast.error(error?.message ?? t("member.downloadError"));
      return;
    }

    toast.success(t("member.downloading", { name: data.filename ?? filename }));

    // Trigger the browser download without leaving the page.
    const link = document.createElement("a");
    link.href = data.url;
    link.download = data.filename ?? filename ?? "";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      onClick={download}
      loading={pending}
      disabled={pending || disabled}
    >
      {pending ? (
        t("member.preparing")
      ) : (
        <>
          <Download /> {t("product.download")}
        </>
      )}
    </Button>
  );
}
