import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { retryJob, cancelJob, getJob, choosePrimaryModel } from "@/modules/asset-processing/processing.queue";
import { assertCanManageAssets } from "@/modules/assets/asset.permission";
import { ok, route, headersPrivate } from "@/lib/http";

export const GET = route(async (request, { params }) => {
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  assertCanManageAssets(admin);
  const { id } = await params;
  const job = await getJob(id);
  return ok(
    {
      id: job.id,
      status: job.status,
      stage: job.stage,
      progress: job.progress,
      attempts: job.attempts,
      maxAttempts: job.maxAttempts,
      errorCode: job.errorCode,
      errorMessage: job.errorMessage,
      sourceKind: job.sourceKind,
      detectedFormat: job.detectedFormat,
      detectedPath: job.detectedPath,
      workerId: job.workerId,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      createdAt: job.createdAt,
      asset: job.asset,
      sourceFile: job.sourceFile
        ? {
            id: job.sourceFile.id,
            extension: job.sourceFile.extension,
            originalFilename: job.sourceFile.originalFilename,
            sizeBytes: Number(job.sourceFile.sizeBytes),
          }
        : null,
      artifacts: job.artifacts.map((a) => ({
        id: a.id,
        kind: a.kind,
        objectKey: a.objectKey,
        metadata: a.metadata,
        createdAt: a.createdAt,
      })),
    },
    { headers: headersPrivate },
  );
});

export const POST = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  assertCanManageAssets(admin);

  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  if (body?.action === "retry") {
    const result = await retryJob(admin, id);
    return ok(result, { headers: headersPrivate });
  }
  if (body?.action === "cancel") {
    const result = await cancelJob(admin, id);
    return ok({ id: result.id, status: result.status }, { headers: headersPrivate });
  }
  if (body?.action === "choose" && typeof body.path === "string") {
    const result = await choosePrimaryModel(admin, id, { path: body.path });
    return ok(result, { headers: headersPrivate });
  }
  return ok({ error: { code: "VALIDATION", message: "Unknown action." } }, { status: 422 });
});
