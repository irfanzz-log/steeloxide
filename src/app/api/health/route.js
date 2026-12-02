import { db } from "@/lib/db";
import { ok, route } from "@/lib/http";

/**
 * Worker → app health/identification endpoint.
 * Uses a shared secret header; never exposes job payloads or file keys.
 */
export async function GET(request) {
  const supplied = request.headers.get("x-worker-token");
  const expected = process.env.WORKER_HEALTH_TOKEN;

  const dbOk = await db.$queryRaw`SELECT 1 AS ok`.then(() => true).catch(() => false);
  const payload = {
    app: "steeloxide",
    status: dbOk ? "ok" : "degraded",
    db: dbOk ? "up" : "down",
    time: new Date().toISOString(),
  };

  if (!expected || supplied !== expected) {
    return ok({ app: payload.app, status: payload.status });
  }

  const [queued, failed] = await Promise.all([
    db.processingJob.count({ where: { status: "QUEUED" } }),
    db.processingJob.count({ where: { status: "FAILED" } }),
  ]);

  return ok({ ...payload, queue: { queued, failed } });
}
