import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";

const QUEUE_NAME = "asset-processing";

/** Terminal-ish statuses that must never be re-queued by recovery. */
const TERMINAL_STATUSES = ["PREVIEW_READY", "FAILED", "CANCELLED", "NEEDS_MANUAL_ACTION", "NEEDS_CHOICE"];

/**
 * Enqueue a ProcessingJob.
 * - QUEUE_DRIVER=inline  → runs the full pipeline in-process (background
 *   microtask; includes real conversion when converter binaries exist)
 * - QUEUE_DRIVER=bullmq  → pushes to Redis for the standalone worker
 *   (npm run worker)
 */
export async function enqueueProcessingJob(jobId) {
  const driver = (process.env.QUEUE_DRIVER ?? "inline").toLowerCase();

  if (driver === "bullmq") {
    const { Queue } = await import("bullmq");
    const connection = { url: process.env.REDIS_URL ?? "redis://127.0.0.1:6379" };
    const queue = new Queue(QUEUE_NAME, { connection });
    await queue.add(
      "process-asset",
      { jobId },
      {
        jobId, // BullMQ dedupe key
        attempts: 1, // retries are orchestrated from ProcessingJob.attempts
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );
    await queue.close();
    return { queued: true, driver };
  }

  // Inline driver: run the full pipeline in a background microtask
  // without blocking the HTTP response.
  queueMicrotask(async () => {
    try {
      const { runInlinePipeline } = await import("./processing.pipeline");
      await runInlinePipeline(jobId);
    } catch (error) {
      console.error("[processing] inline pipeline failed", { jobId }, error);
      await markJobFailed(jobId, {
        code: "INLINE_PIPELINE_ERROR",
        message: error.message ?? "Inline processing crashed.",
        status: "FAILED",
      }).catch(() => {});
    }
  });
  return { queued: true, driver: "inline" };
}

export async function createProcessingJob({ assetId, sourceFileId, options }) {
  return db.processingJob.create({
    data: { assetId, sourceFileId, options: options ?? undefined, status: "QUEUED" },
  });
}

export async function getJob(jobId) {
  const job = await db.processingJob.findUnique({
    where: { id: jobId },
    include: {
      asset: { select: { id: true, name: true, slug: true, previewStatus: true } },
      sourceFile: { select: { id: true, extension: true, sizeBytes: true, originalFilename: true } },
      artifacts: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!job) throw new AppError(ErrorCodes.NOT_FOUND, "Processing job not found.", { status: 404 });
  return job;
}

export async function listJobs({ page = 1, perPage = 25, status } = {}) {
  const take = Math.min(Number(perPage) || 25, 100);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * take;
  const where = status ? { status } : {};
  const [items, total] = await Promise.all([
    db.processingJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        status: true,
        stage: true,
        progress: true,
        attempts: true,
        maxAttempts: true,
        errorCode: true,
        errorMessage: true,
        sourceKind: true,
        detectedFormat: true,
        detectedPath: true,
        createdAt: true,
        finishedAt: true,
        asset: { select: { id: true, name: true, slug: true } },
        sourceFile: { select: { extension: true, sizeBytes: true, originalFilename: true } },
      },
    }),
    db.processingJob.count({ where }),
  ]);
  return { items, total, page: Number(page) || 1, totalPages: Math.ceil(total / take) };
}

export async function updateJobProgress(jobId, { status, stage, progress, workerId }) {
  const data = {};
  if (status) data.status = status;
  if (stage !== undefined) data.stage = stage;
  if (progress !== undefined) data.progress = Math.max(0, Math.min(100, Math.round(progress)));
  if (workerId) data.workerId = workerId;
  await db.processingJob.update({ where: { id: jobId }, data });
}

export async function markJobStarted(jobId, workerId) {
  await db.processingJob.update({
    where: { id: jobId },
    data: {
      status: "INSPECTING",
      startedAt: new Date(),
      workerId,
      attempts: { increment: 1 },
      errorCode: null,
      errorMessage: null,
      progress: 5,
    },
  });
}

export async function markJobFailed(jobId, { code, message, status = "FAILED" }) {
  await db.processingJob.update({
    where: { id: jobId },
    data: {
      status,
      finishedAt: new Date(),
      errorCode: code?.slice(0, 80) ?? "PROCESSING_FAILED",
      errorMessage: message?.slice(0, 2000) ?? "Processing failed.",
    },
  });
}

export async function markJobReady(jobId) {
  await db.processingJob.update({
    where: { id: jobId },
    data: { status: "PREVIEW_READY", progress: 100, finishedAt: new Date(), errorCode: null, errorMessage: null },
  });
}

export async function cancelJob(actor, jobId) {
  const job = await db.processingJob.findUnique({ where: { id: jobId }, select: { status: true } });
  if (!job) throw new AppError(ErrorCodes.NOT_FOUND, "Job not found.", { status: 404 });
  const terminal = ["PREVIEW_READY", "FAILED", "CANCELLED"];
  if (terminal.includes(job.status)) {
    throw new AppError(ErrorCodes.CONFLICT, "Job already finished.", { status: 409 });
  }
  return db.processingJob.update({ where: { id: jobId }, data: { status: "CANCELLED", finishedAt: new Date() } });
}

export async function retryJob(actor, jobId) {
  const job = await db.processingJob.findUnique({ where: { id: jobId } });
  if (!job) throw new AppError(ErrorCodes.NOT_FOUND, "Job not found.", { status: 404 });
  if (!TERMINAL_STATUSES.includes(job.status) && job.status !== "QUEUED") {
    throw new AppError(ErrorCodes.CONFLICT, "Job is still running. Cancel it first.", { status: 409 });
  }
  if (job.attempts >= job.maxAttempts) {
    throw new AppError(
      ErrorCodes.CONFLICT,
      `Maximum retry count (${job.maxAttempts}) reached. Upload a manual preview instead.`,
      { status: 409 },
    );
  }
  await db.processingJob.update({
    where: { id: jobId },
    data: { status: "QUEUED", progress: 0, finishedAt: null, errorCode: null, errorMessage: null, stage: null },
  });
  await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PROCESSING" } });
  await enqueueProcessingJob(jobId);
  return { ok: true };
}

/**
 * Admin picks which archive member is the primary model when several
 * candidates were detected (status NEEDS_CHOICE). Re-queues the job with the
 * chosen path in options.primaryPath.
 */
export async function choosePrimaryModel(actor, jobId, { path: chosenPath }) {
  const job = await db.processingJob.findUnique({ where: { id: jobId } });
  if (!job) throw new AppError(ErrorCodes.NOT_FOUND, "Job not found.", { status: 404 });
  if (job.status !== "NEEDS_CHOICE") {
    throw new AppError(ErrorCodes.CONFLICT, "Job is not waiting for a model choice.", { status: 409 });
  }
  if (job.attempts >= job.maxAttempts) {
    throw new AppError(ErrorCodes.CONFLICT, "Maximum retry count reached.", { status: 409 });
  }
  const index = await db.processingArtifact.findFirst({
    where: { jobId, kind: "ARCHIVE_INDEX" },
    orderBy: { createdAt: "desc" },
  });
  const candidates = index?.metadata?.candidates ?? [];
  if (!candidates.some((c) => c.path === chosenPath)) {
    throw new AppError(ErrorCodes.VALIDATION, "Chosen path is not one of the detected candidates.", { status: 422 });
  }
  await db.processingJob.update({
    where: { id: jobId },
    data: {
      status: "QUEUED",
      progress: 0,
      stage: null,
      finishedAt: null,
      errorCode: null,
      errorMessage: null,
      options: { ...(job.options ?? {}), primaryPath: chosenPath },
    },
  });
  await db.asset.update({ where: { id: job.assetId }, data: { previewStatus: "PROCESSING" } });
  await enqueueProcessingJob(jobId);
  return { ok: true, primaryPath: chosenPath };
}

export { QUEUE_NAME, TERMINAL_STATUSES };
