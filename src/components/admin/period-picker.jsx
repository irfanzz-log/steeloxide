"use client";

import { useMemo, useState } from "react";
import { CalendarRange, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useLang } from "@/components/lang-provider";
import {
  isValidDateKey,
  periodQuery,
  zonedDateKey,
} from "@/lib/report-period";

function todayKey() {
  return zonedDateKey(new Date());
}

/** Human label for the active range, e.g. "01 Nov 2026 - 29 Nov 2026". */
function formatDay(key, locale) {
  if (!isValidDateKey(key)) return key ?? "";
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

const inputCls =
  "h-8 w-full min-w-0 rounded border border-line-strong bg-surface px-2 text-xs text-primary focus-ring focus:border-accent/60 sm:w-40";

const labelCls = "block w-full space-y-1 sm:w-auto";

/**
 * Date-range filter for the admin dashboard. The only control is a pair of
 * date inputs (Start Date / End Date) plus a Clear button — no Day/Month/Year
 * mode switcher. Everything is driven through `?from=&to=` in the URL.
 */
export function PeriodPicker({ period, onChange }) {
  const { t, lang } = useLang();
  const locale = lang === "id" ? "id-ID" : "en-GB";

  const [activeFrom, activeTo] = useMemo(() => {
    // period.label for a range is "YYYY-MM-DD - YYYY-MM-DD". Guard against
    // non-range labels (legacy day/month/year modes) so formatDay never gets
    // a non-date string and crashes DateTimeFormat.
    const parts = String(period.label ?? "").split(" - ");
    const f = isValidDateKey(parts[0]) ? parts[0] : todayKey();
    const to = isValidDateKey(parts[1]) ? parts[1] : f;
    return [f, to];
  }, [period.label]);

  const [pending, setPending] = useState(null);
  const draft = pending ?? { from: activeFrom, to: activeTo };

  const invalid =
    !isValidDateKey(draft.from) ||
    !isValidDateKey(draft.to) ||
    draft.to < draft.from;

  const headline = `${formatDay(activeFrom, locale)} - ${formatDay(activeTo, locale)}`;

  function apply() {
    if (invalid) return;
    onChange({ mode: "range", from: draft.from, to: draft.to });
    setPending(null);
  }

  function clear() {
    setPending(null);
    onChange({ mode: "range", clear: true });
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-2">
      <span className="hidden items-center gap-1.5 rounded border border-line-strong bg-surface px-3 py-1.5 text-sm tabular-nums text-primary md:inline-flex">
        <CalendarRange className="size-3.5 text-muted" />
        {headline}
      </span>

      <label className={labelCls}>
        <span className="block text-[11px] uppercase tracking-wider text-muted">
          {t("admin.period.startDate")}
        </span>
        <input
          type="date"
          value={draft.from}
          max={draft.to}
          aria-label={t("admin.period.startDate")}
          onChange={(e) => {
            const from = e.target.value;
            setPending((r) => ({ from, to: (r ?? { from, to: activeTo }).to }));
          }}
          className={inputCls}
        />
      </label>

      <label className={labelCls}>
        <span className="block text-[11px] uppercase tracking-wider text-muted">
          {t("admin.period.endDate")}
        </span>
        <input
          type="date"
          value={draft.to}
          min={draft.from}
          aria-label={t("admin.period.endDate")}
          onChange={(e) => {
            const to = e.target.value;
            setPending((r) => ({ from: (r ?? { from: activeFrom, to }).from, to }));
          }}
          className={inputCls}
        />
      </label>

      <div className="flex w-full gap-2 sm:w-auto">
        <Button type="button" size="sm" onClick={apply} disabled={invalid} className="flex-1 sm:flex-none">
          {t("admin.period.apply")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={clear} className="flex-1 sm:flex-none">
          <RotateCcw className="size-3.5" />
          {t("admin.period.clear")}
        </Button>
      </div>

      {invalid ? (
        <p className="w-full text-xs text-error">{t("admin.period.invalidRange")}</p>
      ) : null}
    </div>
  );
}

export { periodQuery };
