"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Upload, FileBox, Archive } from "lucide-react";

import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { useLang } from "@/components/lang-provider";
import { api } from "@/components/admin/api";
import { DateCell, PreviewBadge } from "@/components/admin/cells";
import { formatBytes } from "@/lib/format";

const ACTIVE_JOB_STATUSES = [
  "QUEUED",
  "INSPECTING",
  "EXTRACTING",
  "IDENTIFYING",
  "CONVERTING",
  "VALIDATING",
];

const STAGE_KEYS = {
  download: "admin.preview.stage.download",
  inspect: "admin.preview.stage.inspect",
  extract: "admin.preview.stage.extract",
  identify: "admin.preview.stage.identify",
  convert: "admin.preview.stage.convert",
  validate: "admin.preview.stage.validate",
  thumbnail: "admin.preview.stage.thumbnail",
  upload: "admin.preview.stage.upload",
  choice: "admin.preview.stage.choice",
  alive: "admin.preview.stage.alive",
};

const POLL_MS = 3000;

/**
 * Preview state + processing detail + reprocess controls for one asset.
 *
 * Polls GET /api/jobs/[id] while the latest job is active so progress/stage
 * update live without a manual refresh; falls back to router.refresh() on
 * terminal states.
 *
 * Reprocess → POST /api/jobs/[id]  { action: "retry" }
 * Choose model (multi-model ZIP) → POST /api/jobs/[id] { action: "choose", path }
 * Manual fallback → POST /api/assets/[id]/preview (multipart, kind=glb|image)
 */
export function PreviewPanel({ asset, jobs, imageCount, downloadEligibleCount }) {
  const router = useRouter();
  const { t } = useLang();
  const fileInput = useRef(null);
  const [busy, setBusy] = useState(false);
  const [uploadKind, setUploadKind] = useState("glb");
  const [liveJob, setLiveJob] = useState(jobs[0] ?? null);

  const latestJob = liveJob ?? jobs[0] ?? null;
  const jobActive = latestJob && ACTIVE_JOB_STATUSES.includes(latestJob.status);
  const retryExhausted = latestJob ? latestJob.attempts >= latestJob.maxAttempts : false;
  const canRetry = Boolean(latestJob) && !jobActive && latestJob.status !== "NEEDS_CHOICE" && !retryExhausted;

  // Live polling while a job is active.
  useEffect(() => {
    if (!latestJob || !ACTIVE_JOB_STATUSES.includes(latestJob.status)) return undefined;
    let cancelled = false;
    const tick = async () => {
      try {
        const fresh = await api.get(`/api/jobs/${latestJob.id}`);
        if (cancelled) return;
        setLiveJob((prev) => ({ ...(prev ?? latestJob), ...fresh }));
        if (!ACTIVE_JOB_STATUSES.includes(fresh.status)) {
          router.refresh();
        }
      } catch {
        /* transient — next tick retries */
      }
    };
    const timer = setInterval(tick, POLL_MS);
    tick();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestJob?.id, latestJob?.status]);

  async function reprocess() {
    if (!latestJob) return;
    setBusy(true);
    try {
      await api.post(`/api/jobs/${latestJob.id}`, { action: "retry" });
      toast.success(t("admin.preview.requeued"));
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.preview.requeueError"));
    } finally {
      setBusy(false);
    }
  }

  async function chooseCandidate(path) {
    if (!latestJob) return;
    setBusy(true);
    try {
      await api.post(`/api/jobs/${latestJob.id}`, { action: "choose", path });
      toast.success(t("admin.preview.modelChosen"));
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.preview.chooseError"));
    } finally {
      setBusy(false);
    }
  }

  async function uploadManual(kind, file) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      await api.post(`/api/assets/${asset.id}/preview`, form);
      toast.success(
        kind === "glb"
          ? t("admin.preview.manualGlbAttached")
          : t("admin.preview.manualImageAttached"),
      );
      router.refresh();
    } catch (error) {
      toast.error(error.message ?? t("admin.preview.uploadFailed"));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  // Derived detail rows from the latest job (passed from the server page,
  // refreshed by polling).
  const sourceFile = latestJob?.sourceFile ?? null;
  const archiveIndex = latestJob?.artifacts?.find((a) => a.kind === "ARCHIVE_INDEX")?.metadata ?? null;
  const conversion =
    latestJob?.artifacts?.find((a) => a.kind === "CONVERSION")?.metadata ?? null;
  const validation = latestJob?.artifacts?.find((a) => a.kind === "VALIDATION")?.metadata ?? null;
  const converterLog = latestJob?.artifacts?.find((a) => a.kind === "CONVERTER_LOG")?.metadata ?? null;
  const candidates = archiveIndex?.ambiguous ? archiveIndex.candidates ?? [] : [];

  return (
    <Card>
      <CardHeader
        title={t("admin.preview.title")}
        description={t("admin.preview.subtitle")}
        actions={<PreviewBadge status={asset.previewStatus} />}
      />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-3 gap-3 text-xs">
          <Metric label={t("admin.preview.metricImages")} value={imageCount} />
          <Metric label={t("admin.preview.metricDownloads")} value={downloadEligibleCount} />
          <Metric label={t("admin.preview.metricJobs")} value={jobs.length} />
        </div>

        {latestJob ? (
          <div className="rounded border border-line bg-background/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <StatusBadge status={latestJob.status} />
                <span className="font-mono text-[11px] text-muted">{latestJob.id}</span>
              </div>
              <span className="font-mono text-[11px] text-muted">
                {t("admin.preview.attempts", {
                  n: latestJob.attempts,
                  total: latestJob.maxAttempts,
                })}
              </span>
            </div>

            {/* Source + detection summary */}
            {sourceFile ? (
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[11px]">
                <dt className="text-muted">{t("admin.preview.sourceFile")}</dt>
                <dd className="min-w-0 truncate font-mono text-secondary" title={sourceFile.originalFilename}>
                  {sourceFile.originalFilename} <span className="text-muted">(.{sourceFile.extension}, {formatBytes(Number(sourceFile.sizeBytes))})</span>
                </dd>
                {latestJob.sourceKind ? (
                  <>
                    <dt className="text-muted">
                      {latestJob.sourceKind === "ARCHIVE"
                        ? t("admin.preview.archive")
                        : t("admin.preview.type")}
                    </dt>
                    <dd className="flex items-center gap-1 text-secondary">
                      {latestJob.sourceKind === "ARCHIVE" ? <Archive className="size-3" /> : <FileBox className="size-3" />}
                      {latestJob.sourceKind === "ARCHIVE"
                        ? t("admin.preview.archiveZip")
                        : t("admin.preview.directModel")}
                    </dd>
                  </>
                ) : null}
                {latestJob.detectedFormat ? (
                  <>
                    <dt className="text-muted">{t("admin.preview.primaryModel")}</dt>
                    <dd className="min-w-0 truncate font-mono text-secondary" title={latestJob.detectedPath ?? undefined}>
                      .{latestJob.detectedFormat}
                      {latestJob.detectedPath ? ` — ${latestJob.detectedPath}` : ""}
                    </dd>
                  </>
                ) : null}
                {conversion ? (
                  <>
                    <dt className="text-muted">{t("admin.preview.converterEngine")}</dt>
                    <dd className="text-secondary">
                      <span className="uppercase">{conversion.converter}</span>
                      {conversion.stats ? (
                        <span className="text-muted">
                          {" "}·{" "}
                          {t("admin.preview.converterStats", {
                            vertices: conversion.stats.vertices,
                            materials: conversion.stats.materials,
                            images: conversion.stats.images,
                          })}
                          {conversion.stats.animations
                            ? ` · ${t("admin.preview.animations", { n: conversion.stats.animations })}`
                            : ""}
                        </span>
                      ) : null}
                    </dd>
                  </>
                ) : null}
                {validation?.stats ? (
                  <>
                    <dt className="text-muted">{t("admin.preview.validation")}</dt>
                    <dd className="text-success">{t("admin.preview.validationFull")}</dd>
                  </>
                ) : null}
                {archiveIndex ? (
                  <>
                    <dt className="text-muted">{t("admin.preview.archive")}</dt>
                    <dd className="text-secondary">
                      {t("admin.preview.archiveFiles", {
                        n: archiveIndex.entryCount,
                        size: formatBytes(archiveIndex.totalBytes),
                      })}
                      {archiveIndex.skippedBlocked?.length ? (
                        <span className="text-warning">
                          {" "}
                          · {t("admin.preview.skipped", { n: archiveIndex.skippedBlocked.length })}
                        </span>
                      ) : null}
                    </dd>
                  </>
                ) : null}
                {archiveIndex?.supports?.length ? (
                  <>
                    <dt className="text-muted">{t("admin.preview.supportFiles")}</dt>
                    <dd className="truncate font-mono text-muted" title={archiveIndex.supports.join(", ")}>
                      {archiveIndex.supports.slice(0, 6).join(", ")}
                      {archiveIndex.supports.length > 6
                        ? ` ${t("admin.preview.more", { n: archiveIndex.supports.length - 6 })}`
                        : ""}
                    </dd>
                  </>
                ) : null}
              </dl>
            ) : null}

            {/* Multi-model archive: let the admin choose the primary model */}
            {latestJob.status === "NEEDS_CHOICE" && candidates.length > 0 ? (
              <div className="mt-3 space-y-2 rounded border p-2 banner-warning">
                <p className="text-[11px] font-medium">
                  {t("admin.preview.chooseHint")}
                </p>
                <ul className="space-y-1">
                  {candidates.map((c) => (
                    <li key={c.path} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-mono text-[11px] text-secondary" title={c.path}>
                        .{c.ext} — {c.path} <span className="text-muted">({formatBytes(c.size)})</span>
                      </span>
                      <Button size="sm" variant="secondary" disabled={busy} onClick={() => chooseCandidate(c.path)}>
                        {t("admin.preview.useThis")}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {(jobActive || latestJob.status === "FAILED" || latestJob.status === "NEEDS_MANUAL_ACTION" || latestJob.status === "NEEDS_CHOICE") && (
              <div className="mt-2 space-y-1">
                <ProgressBar
                  value={latestJob.progress}
                  tone={
                    latestJob.status === "FAILED" || latestJob.status === "NEEDS_MANUAL_ACTION" || latestJob.status === "NEEDS_CHOICE"
                      ? "error"
                      : "accent"
                  }
                />
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    {STAGE_KEYS[latestJob.stage]
                      ? t(STAGE_KEYS[latestJob.stage])
                      : latestJob.stage ?? latestJob.status.toLowerCase()}
                  </span>
                  <span className="font-mono">{latestJob.progress}%</span>
                </div>
              </div>
            )}

            {latestJob.errorMessage ? (
              <p className="mt-2 rounded border px-2 py-1 text-[11px] banner-error">
                <span className="font-mono">{latestJob.errorCode ?? "ERROR"}</span> ·{" "}
                {latestJob.errorMessage}
              </p>
            ) : null}

            {converterLog?.log ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] text-muted">
                  {t("admin.preview.converterLog", { converter: converterLog.converter })}
                </summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-background/60 p-2 font-mono text-[10px] text-secondary">
                  {converterLog.log}
                </pre>
              </details>
            ) : null}

            <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
              <span>
                {t("admin.preview.createdAt")} <DateCell value={latestJob.createdAt} relative />
              </span>
              <span>
                {latestJob.finishedAt
                  ? t("admin.preview.finished")
                  : t("admin.preview.running")}
              </span>
            </div>
          </div>
        ) : (
          <p className="rounded border border-dashed border-line-strong px-3 py-3 text-xs text-muted">
            {t("admin.preview.noJob")}{" "}
            <span className="font-mono">
              (.glb/.gltf/.blend/.fbx/.obj/.stl/.dae/.3ds/.ply/.abc/.usd/.usdz/.3mf/.zip)
            </span>{" "}
            {t("admin.preview.noJobAfter")}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={reprocess}
            loading={busy}
            disabled={!canRetry}
            title={
              !latestJob
                ? t("admin.preview.reprocessTitleNoJob")
                : retryExhausted
                  ? t("admin.preview.reprocessTitleExhausted")
                  : jobActive
                    ? t("admin.preview.reprocessTitleActive")
                    : t("admin.preview.reprocessTitle")
            }
          >
            <RefreshCw className="size-4" /> {t("admin.preview.reprocess")}
          </Button>
          {retryExhausted ? (
            <Badge tone="warning">{t("admin.preview.attemptsExhausted")}</Badge>
          ) : null}
        </div>

      </CardBody>
    </Card>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded border border-line bg-background/40 px-2.5 py-2">
      <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
      <p className="mt-0.5 font-mono text-sm text-primary">{value}</p>
    </div>
  );
}
