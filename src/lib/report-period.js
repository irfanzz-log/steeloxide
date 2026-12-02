/**
 * Period resolution for admin analytics.
 *
 * Every boundary is computed in Asia/Jakarta (UTC+7, no DST) so a "day" means
 * the local calendar day an admin sees, not a rolling 24h window measured from
 * whatever instant the request landed. Jakarta has never observed DST, so a
 * fixed offset is exact and avoids pulling in a tz database.
 *
 * Ranges are half-open: [from, to). `to` is the first instant *after* the
 * period, so `gte: from, lt: to` never double-counts a row sitting exactly on a
 * boundary.
 */

export const REPORT_TZ = "Asia/Jakarta";
export const REPORT_TZ_OFFSET_MINUTES = 7 * 60;
const OFFSET_MS = REPORT_TZ_OFFSET_MINUTES * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export const PERIOD_MODES = ["day", "month", "year", "range"];

/** Shift an instant into Jakarta wall-clock, expressed as a UTC-based Date. */
function toZoned(date) {
  return new Date(date.getTime() + OFFSET_MS);
}

/** Shift Jakarta wall-clock (held in a UTC-based Date) back to a real instant. */
function fromZoned(zoned) {
  return new Date(zoned.getTime() - OFFSET_MS);
}

/** `YYYY-MM-DD` for a real instant, as seen in Jakarta. */
export function zonedDateKey(date = new Date()) {
  return toZoned(date).toISOString().slice(0, 10);
}

function parseDateKey(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  if (!m) return null;
  const [, y, mo, d] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Reject rollover dates such as 2026-02-31.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Midnight in Jakarta on the given calendar date, as a real instant. */
function zonedMidnight(year, month, day) {
  return fromZoned(new Date(Date.UTC(year, month - 1, day)));
}

export function isValidDateKey(value) {
  return parseDateKey(value) !== null;
}

function startOfZonedDay(date) {
  const z = toZoned(date);
  return fromZoned(new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth(), z.getUTCDate())));
}

/**
 * Resolve request params into a concrete range.
 *
 * mode=day    &date=YYYY-MM-DD
 * mode=month  &month=YYYY-MM
 * mode=year   &year=YYYY
 * mode=range  &from=YYYY-MM-DD&to=YYYY-MM-DD   (both inclusive to the admin)
 */
export function resolvePeriod(searchParams, now = new Date()) {
  const requested = searchParams.get("mode") ?? searchParams.get("period") ?? "range";
  // Only "range" is a first-class mode in the UI now; legacy day/month/year
  // URLs are still honoured so old bookmarks keep working.
  const mode = PERIOD_MODES.includes(requested) ? requested : "range";

  if (mode === "range" && !searchParams.get("from") && !searchParams.get("to")) {
    // Default view: the current calendar month, as a range, so the filter UI
    // and the data always agree without any mode switching.
    const nowZ = toZoned(now);
    const year = nowZ.getUTCFullYear();
    const month = nowZ.getUTCMonth() + 1;
    const fromKey = `${year}-${String(month).padStart(2, "0")}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const toKey = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    return resolvePeriod(new URLSearchParams({ mode: "range", from: fromKey, to: toKey }), now);
  }

  if (mode === "day") {
    const dateKey = searchParams.get("date") || zonedDateKey(now);
    const parsed = parseDateKey(dateKey);
    if (!parsed) return resolvePeriod(new URLSearchParams("mode=range"), now);
    const from = zonedMidnight(parsed.year, parsed.month, parsed.day);
    return {
      mode,
      from,
      to: new Date(from.getTime() + DAY_MS),
      label: dateKey,
      key: `day:${dateKey}`,
    };
  }

  if (mode === "year") {
    const raw = Number(searchParams.get("year"));
    const currentYear = toZoned(now).getUTCFullYear();
    const year = Number.isInteger(raw) && raw >= 1970 && raw <= 9999 ? raw : currentYear;
    const from = zonedMidnight(year, 1, 1);
    const to = zonedMidnight(year + 1, 1, 1);
    return { mode, from, to, label: String(year), key: `year:${year}` };
  }

  if (mode === "range") {
    const fromKey = searchParams.get("from");
    const toKey = searchParams.get("to");
    const a = parseDateKey(fromKey);
    const b = parseDateKey(toKey);
    if (!a || !b) {
      // Missing/invalid dates fall back to the current month as a range.
      return resolvePeriod(new URLSearchParams("mode=range"), now);
    }
    let start = zonedMidnight(a.year, a.month, a.day);
    let endExclusive = new Date(zonedMidnight(b.year, b.month, b.day).getTime() + DAY_MS);
    // Swap reversed input rather than erroring: the admin still gets a range.
    if (endExclusive <= start) {
      const swappedStart = new Date(endExclusive.getTime() - DAY_MS);
      endExclusive = new Date(start.getTime() + DAY_MS);
      start = swappedStart;
    }
    return {
      mode,
      from: start,
      to: endExclusive,
      label: `${fromKey} - ${toKey}`,
      key: `range:${fromKey}:${toKey}`,
    };
  }

  // month
  const rawMonth = searchParams.get("month");
  const nowZ = toZoned(now);
  let year = nowZ.getUTCFullYear();
  let month = nowZ.getUTCMonth() + 1;
  const m = /^(\d{4})-(\d{2})$/.exec(String(rawMonth ?? ""));
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (y >= 1970 && y <= 9999 && mo >= 1 && mo <= 12) {
      year = y;
      month = mo;
    }
  }
  const from = zonedMidnight(year, month, 1);
  const to = zonedMidnight(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1, 1);
  const label = `${year}-${String(month).padStart(2, "0")}`;
  return { mode: "month", from, to, label, key: `month:${label}` };
}

/** Bucketing for the activity chart, sized so a range never renders 400 bars. */
export function bucketFor(period) {
  const days = Math.max(1, Math.round((period.to - period.from) / DAY_MS));
  if (period.mode === "day") return "hour";
  if (days <= 62) return "day";
  if (days <= 730) return "month";
  return "year";
}

/**
 * Bucket boundaries for the activity series.
 *
 * Boundaries are generated from Jakarta calendar fields, not from UTC slices.
 * A year range starts at 2026-01-01 00:00 WIB = 2025-12-31T17:00Z, so slicing
 * the UTC timestamp would label the first bucket "2025-12" and drop a month.
 */
export function buildSeriesBuckets(period) {
  const bucket = bucketFor(period);
  const buckets = [];
  const start = toZoned(period.from);
  const endMs = period.to.getTime();

  if (bucket === "hour") {
    for (let h = 0; h < 24; h += 1) {
      const from = new Date(period.from.getTime() + h * HOUR_MS);
      if (from.getTime() >= endMs) break;
      buckets.push({
        key: String(h).padStart(2, "0"),
        start: from,
        end: new Date(Math.min(from.getTime() + HOUR_MS, endMs)),
      });
    }
    return { bucket, buckets };
  }

  if (bucket === "day") {
    let y = start.getUTCFullYear();
    let m = start.getUTCMonth();
    let d = start.getUTCDate();
    while (true) {
      const from = zonedMidnight(y, m + 1, d);
      if (from.getTime() >= endMs) break;
      const next = new Date(Date.UTC(y, m, d + 1));
      buckets.push({
        key: `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
        start: from,
        end: new Date(
          Math.min(
            zonedMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate()).getTime(),
            endMs,
          ),
        ),
      });
      y = next.getUTCFullYear();
      m = next.getUTCMonth();
      d = next.getUTCDate();
    }
    return { bucket, buckets };
  }

  if (bucket === "month") {
    let y = start.getUTCFullYear();
    let m = start.getUTCMonth();
    while (true) {
      const from = zonedMidnight(y, m + 1, 1);
      if (from.getTime() >= endMs) break;
      buckets.push({
        key: `${y}-${String(m + 1).padStart(2, "0")}`,
        start: from,
        end: new Date(
          Math.min(zonedMidnight(m === 11 ? y + 1 : y, m === 11 ? 1 : m + 2, 1).getTime(), endMs),
        ),
      });
      if (m === 11) {
        y += 1;
        m = 0;
      } else {
        m += 1;
      }
    }
    return { bucket, buckets };
  }

  let y = start.getUTCFullYear();
  while (true) {
    const from = zonedMidnight(y, 1, 1);
    if (from.getTime() >= endMs) break;
    buckets.push({
      key: String(y),
      start: from,
      end: new Date(Math.min(zonedMidnight(y + 1, 1, 1).getTime(), endMs)),
    });
    y += 1;
  }
  return { bucket, buckets };
}

/** Step the active period one unit forward or back, keeping the same mode. */
export function shiftPeriod(period, direction) {
  const step = direction === "next" ? 1 : -1;
  const z = toZoned(period.from);
  if (period.mode === "day") {
    return { date: zonedDateKey(new Date(period.from.getTime() + step * DAY_MS)) };
  }
  if (period.mode === "month") {
    const target = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + step, 1));
    return {
      month: `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}`,
    };
  }
  if (period.mode === "year") {
    return { year: String(z.getUTCFullYear() + step) };
  }
  return null;
}

/** Query string for a period, so links and fetches stay in sync. */
export function periodQuery(period) {
  // The dashboard only uses ranges now; always emit mode=range. `clear`
  // drops from/to so the resolver falls back to the current month.
  const params = new URLSearchParams({ mode: "range" });
  if (period.clear) return params.toString();
  const isKey = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ""));
  const rawFrom = isKey(period.from) ? period.from : undefined;
  const rawTo = isKey(period.to) ? period.to : undefined;
  const labelFrom = String(period.label ?? "").split(" - ")[0];
  const labelTo = String(period.label ?? "").split(" - ")[1];
  params.set("from", rawFrom ?? labelFrom);
  params.set("to", rawTo ?? labelTo);
  return params.toString();
}

/**
 * Same resolution the API performs, for the client island. Keeping it here
 * means the picker and the endpoint can never disagree about what "this month"
 * means — both compute from the same `?mode=` query.
 */
export function resolvePeriodFromQuery(query) {
  const params = new URLSearchParams(query);
  const period = resolvePeriod(params);
  return period;
}
