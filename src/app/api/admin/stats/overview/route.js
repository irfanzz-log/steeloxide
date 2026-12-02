import { connection } from "next/server";
import { requireUser, ROLES } from "@/lib/rbac";
import { db } from "@/lib/db";
import { route } from "@/lib/http";
import {
  REPORT_TZ,
  buildSeriesBuckets,
  resolvePeriod,
} from "@/lib/report-period";

// Reads the request query string, so there is nothing to prerender: every
// response depends on which period was asked for. `connection()` opts out of
// prerendering under cacheComponents without touching route segment config.
const DAY_MS = 24 * 60 * 60 * 1000;

/** Fold flat rows into the bucket they belong to. */
function bucketize(rows, buckets, valueOf) {
  const totals = new Map(buckets.map((b) => [b.key, 0]));
  for (const row of rows) {
    const at = new Date(row.at).getTime();
    const hit = buckets.find((b) => at >= b.start.getTime() && at < b.end.getTime());
    if (hit) totals.set(hit.key, totals.get(hit.key) + valueOf(row));
  }
  return buckets.map((b) => ({ key: b.key, value: totals.get(b.key) ?? 0 }));
}

/**
 * Years that actually have activity, newest first, plus every month of those
 * years so the picker can offer real options instead of a window around today.
 */
async function availablePeriods() {
  const [firstOrder, firstDownload] = await Promise.all([
    db.order.findFirst({
      where: { status: "PAID", paidAt: { not: null } },
      orderBy: { paidAt: "asc" },
      select: { paidAt: true },
    }),
    db.downloadLog.findFirst({
      where: { result: "GRANTED" },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    }),
  ]);

  const candidates = [firstOrder?.paidAt, firstDownload?.createdAt]
    .filter(Boolean)
    .map((d) => new Date(d).getTime());
  if (!candidates.length) return { years: [], from: null, to: null };

  const earliest = new Date(Math.min(...candidates));
  const startYear = earliest.getUTCFullYear();
  const currentYear = new Date().getUTCFullYear();
  const years = [];
  for (let y = currentYear + 1; y >= startYear; y -= 1) years.push(String(y));

  return { years, startYear, from: earliest.toISOString(), to: new Date().toISOString() };
}

export const GET = async (request) => {
  // Request-bound guard runs BEFORE the try/catch wrapper: route() would
  // otherwise swallow the prerender-time rejection from connection() and turn
  // it into a 500 body, which is what confused the build. Awaiting here keeps
  // the route out of the static pass and leaves real errors to route().
  await connection();
  return handle(request);
};

const handle = route(async (request) => {
  await requireUser({ role: ROLES.ADMIN });
  const url = new URL(request.url);
  const period = resolvePeriod(url.searchParams);
  const { bucket, buckets } = buildSeriesBuckets(period);

  const where = { gte: period.from, lt: period.to };

  const [revenueAgg, downloadCount, paidCount, refundAgg, orderRows, downloadRows, options] =
    await Promise.all([
      db.order.aggregate({
        where: { status: "PAID", paidAt: where },
        _sum: { total: true },
      }),
      db.downloadLog.count({ where: { result: "GRANTED", createdAt: where } }),
      db.order.count({ where: { status: "PAID", paidAt: where } }),
      db.order.aggregate({
        where: { status: "REFUNDED", paidAt: where },
        _sum: { total: true },
        _count: true,
      }),
      db.order.findMany({
        where: { status: "PAID", paidAt: where },
        select: { paidAt: true, total: true },
      }),
      db.downloadLog.findMany({
        where: { result: "GRANTED", createdAt: where },
        select: { createdAt: true },
      }),
      availablePeriods(),
    ]);

  const revenueSeries = bucketize(
    orderRows.map((r) => ({ at: r.paidAt, value: Number(r.total ?? 0) })),
    buckets,
    (r) => r.value,
  );
  const downloadSeries = bucketize(
    downloadRows.map((r) => ({ at: r.createdAt, value: 1 })),
    buckets,
    (r) => r.value,
  );

  const revenue = revenueAgg._sum.total ?? 0;

  return Response.json({
    ok: true,
    mode: period.mode,
    period: period.label,
    bucket,
    timezone: REPORT_TZ,
    from: period.from.toISOString(),
    to: period.to.toISOString(),
    revenue,
    downloadCount,
    paidCount,
    averageOrder: paidCount > 0 ? Math.round(revenue / paidCount) : 0,
    refundedAmount: refundAgg._sum.total ?? 0,
    refundedCount: refundAgg._count ?? 0,
    series: {
      revenue: revenueSeries,
      downloads: downloadSeries,
    },
    options,
  });
});
