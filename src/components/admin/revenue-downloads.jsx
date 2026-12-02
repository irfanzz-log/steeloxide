"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleDollarSign, Download, Receipt, Undo2 } from "lucide-react";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useLang } from "@/components/lang-provider";
import { PeriodPicker } from "@/components/admin/period-picker";
import { SparkChart } from "@/components/admin/spark-chart";
import {
  periodQuery,
  resolvePeriodFromQuery,
} from "@/lib/report-period";

/**
 * Revenue figures, in major units. Unlike formatPrice() this must show zeros
 * (a period with no sales is "Rp 0", not "Free"), and it always renders IDR
 * because order totals are stored in IDR minor units.
 */
function formatRevenue(amount) {
  const value = Number(amount ?? 0);
  if (!value) return "Rp 0";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(value / 100);
  } catch {
    return `IDR ${(value / 100).toLocaleString("en-US")}`;
  }
}

/**
 * Revenue and download analytics for the selected period.
 *
 * The period lives in the URL (`?mode=&date=|month=|year=|from=&to=`) so it
 * survives a refresh and can be shared. The picker writes the URL, and the
 * fetch keyed on that query hits the same resolver the API uses, which is why
 * the totals and the charts can never drift apart.
 */
export default function RevenueDownloads() {
  const { t, lang } = useLang();
  const router = useRouter();
  const searchParams = useSearchParams();

  const query = searchParams.toString();
  const period = useMemo(() => resolvePeriodFromQuery(query), [query]);

  const [stats, setStats] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Reset error inside the effect body via a microtask so we don't call
    // setState synchronously during the effect (cascading-render lint rule).
    queueMicrotask(() => {
      if (!cancelled) setError(false);
    });
    fetch(`/api/admin/stats/overview?${query}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("failed"))))
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const onChange = useCallback(
    (patch) => {
      // Only range mode exists in the UI now; keep the option metadata so the
      // resolver and the picker stay in sync, then apply the patch.
      const next = { mode: "range", options: period.options, ...patch };
      router.push(`/admin?${periodQuery(next)}`);
    },
    [period, router],
  );

  const loading = !stats || stats.period !== period.label || stats.mode !== period.mode;

  if (error) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-muted">{t("admin.rev.unavailable")}</p>
        </CardBody>
      </Card>
    );
  }

  const dateFmt = new Intl.DateTimeFormat(lang === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });

  const rangeLabel = stats ? `${dateFmt.format(new Date(stats.from))} - ${dateFmt.format(new Date(new Date(stats.to).getTime() - 1))}` : "";

  const metrics = [
    {
      key: "revenue",
      label: t("admin.rev.revenue"),
      value: stats ? formatRevenue(stats.revenue) : "",
      hint: stats ? t("admin.rev.paidCount", { n: stats.paidCount }) : "",
      icon: CircleDollarSign,
      tone: "text-accent",
    },
    {
      key: "downloads",
      label: t("admin.rev.downloads"),
      value: stats ? stats.downloadCount : "",
      hint: t("admin.rev.downloadNote"),
      icon: Download,
      tone: "text-success",
    },
    {
      key: "average",
      label: t("admin.rev.averageOrder"),
      value: stats ? formatRevenue(stats.averageOrder) : "",
      hint: t("admin.rev.averageOrderHint"),
      icon: Receipt,
      tone: "text-secondary",
    },
    {
      key: "refunds",
      label: t("admin.rev.refunds"),
      value: stats ? formatRevenue(stats.refundedAmount) : "",
      hint: stats ? t("admin.rev.refundCount", { n: stats.refundedCount }) : "",
      icon: Undo2,
      tone: "text-warning",
    },
  ];

  return (
    <Card>
      <CardHeader
        title={t("admin.rev.title")}
        description={loading ? t("admin.rev.loading") : `${rangeLabel} · ${t("admin.rev.timezone")}`}
        actions={<PeriodPicker period={{ ...period, options: stats?.options }} onChange={onChange} />}
      />
      <CardBody>
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {metrics.map((m) => (
              <div key={m.key} className="skeleton h-24 rounded-lg" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {metrics.map((m) => {
                const Icon = m.icon;
                return (
                  <div
                    key={m.key}
                    className="flex items-start justify-between rounded-lg border border-line bg-surface/40 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">{m.label}</p>
                      <p className="mt-1 truncate text-xl font-semibold tabular-nums text-primary">{m.value}</p>
                      <p className="mt-1 truncate text-xs text-muted">{m.hint}</p>
                    </div>
                    <Icon className={`size-4 shrink-0 ${m.tone}`} />
                  </div>
                );
              })}
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted">
                  {t("admin.rev.revenueChart")}
                </p>
                <SparkChart
                  data={stats.series?.revenue}
                  tone="accent"
                  label={t("admin.rev.noRevenue")}
                />
              </div>
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted">
                  {t("admin.rev.downloadChart")}
                </p>
                <SparkChart
                  data={stats.series?.downloads}
                  tone="success"
                  label={t("admin.rev.noDownloads")}
                />
              </div>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
