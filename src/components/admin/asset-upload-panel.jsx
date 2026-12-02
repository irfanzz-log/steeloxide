"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, FileArchive, FileBox } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";

const ACCEPTED =
  ".glb,.gltf,.blend,.fbx,.obj,.stl,.dae,.3ds,.ply,.abc,.usd,.usdc,.usda,.usdz,.3mf,.zip";

const PART_SIZE = 16 * 1024 * 1024;
const MULTIPART_THRESHOLD = 64 * 1024 * 1024;

async function sha256Hex(file) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * One-upload workflow: admin picks a single 3D file or ZIP.
 *
 *  1. POST /api/uploads            { filename, size, mimeType, assetId }
 *     → { sessionId, mode: "single" { uploadUrl, headers } | "multipart" { uploadId, parts[] } }
 *  2a. single: PUT the bytes to uploadUrl (R2 presigned) or /api/upload (local driver)
 *  2b. multipart: PUT each part, collect etags
 *  3. POST /api/uploads/complete { sessionId, assetId, checksum, parts? }
 *     → creates the ORIGINAL AssetFile + enqueues the ProcessingJob
 *
 * The pipeline then extracts (ZIP), detects the primary model, converts to GLB,
 * renders a thumbnail and updates previewStatus — all visible on this page.
 */
export function AssetUploadPanel({ assetId }) {
  const router = useRouter();
  const { t } = useLang();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");

  function pick(f) {
    setFile(f ?? null);
    setProgress(0);
    setStage("");
  }

  async function start() {
    if (!file) return;
    setBusy(true);
    try {
      setStage(t("admin.preview.uploadPreparing"));
      const init = await api.post("/api/uploads", {
        filename: file.name,
        size: file.size,
        mimeType: file.type || "",
        assetId,
      });

      const checksum = await sha256Hex(file);

      if (init.mode === "single") {
        setStage(t("admin.preview.uploadUploading"));
        const headers = { ...(init.headers ?? {}) };
        // Local driver routes through /api/upload with a signed token in the query.
        const url =
          init.uploadUrl?.startsWith("/") || init.uploadUrl?.includes("/api/upload")
            ? init.uploadUrl
            : init.uploadUrl;
        const res = await fetch(url, { method: "PUT", body: file, headers });
        if (!res.ok) throw new Error(t("admin.preview.uploadFailedStatus", { status: res.status }));
        setProgress(100);
      } else {
        // Multipart: upload parts sequentially (good enough for admin tooling).
        const etags = [];
        for (let i = 0; i < init.parts.length; i += 1) {
          const part = init.parts[i];
          const start = (part.partNumber - 1) * (init.partSize ?? PART_SIZE);
          const blob = file.slice(start, start + (init.partSize ?? PART_SIZE));
          setStage(t("admin.preview.uploadPart", { n: part.partNumber, total: init.parts.length }));
          const res = await fetch(part.url, { method: "PUT", body: blob });
          if (!res.ok)
            throw new Error(
              t("admin.preview.uploadPartFailed", { n: part.partNumber, status: res.status }),
            );
          etags.push({ partNumber: part.partNumber, etag: res.headers.get("etag")?.replaceAll('"', "") ?? "" });
          setProgress(Math.round(((i + 1) / init.parts.length) * 90));
        }
        setStage(t("admin.preview.uploadFinishing"));
        await api.post("/api/uploads/complete", {
          sessionId: init.sessionId,
          assetId,
          checksum,
          parts: etags,
        });
        setProgress(100);
      }

      if (init.mode === "single") {
        setStage(t("admin.preview.uploadVerifying"));
        await api.post("/api/uploads/complete", {
          sessionId: init.sessionId,
          assetId,
          checksum,
        });
      }

      toast.success(t("admin.preview.uploadDone"));
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.preview.uploadFailed"));
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  return (
    <Card>
      <CardHeader
        title={t("admin.preview.uploadTitle")}
        description={t("admin.preview.uploadDesc")}
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
            disabled={busy}
            className="block w-full max-w-md text-xs text-secondary file:mr-2 file:h-8 file:rounded file:border-0 file:bg-elevated file:px-3 file:text-xs file:text-primary"
          />
        </div>

        {file ? (
          <div className="flex flex-wrap items-center gap-2 rounded border border-line bg-background/40 px-3 py-2 text-xs">
            {file.name.endsWith(".zip") ? (
              <FileArchive className="size-4 text-accent" />
            ) : (
              <FileBox className="size-4 text-accent" />
            )}
            <span className="min-w-0 flex-1 truncate font-mono text-secondary">{file.name}</span>
            <span className="font-mono text-muted">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
            <Button size="sm" onClick={start} loading={busy} disabled={busy}>
              <UploadCloud className="size-4" /> {t("admin.preview.uploadAction")}
            </Button>
          </div>
        ) : null}

        {busy ? (
          <div className="space-y-1">
            <div className="h-1.5 w-full overflow-hidden rounded bg-elevated">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-[11px] text-muted">{stage || t("admin.preview.uploadWorking")} {progress}%</p>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
