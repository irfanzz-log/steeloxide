/**
 * Unit checks for periodQuery() across every mode transition.
 * Run: node scripts/check-period-query.mjs
 *
 * Mirrors what the picker emits: a patch carrying the target mode's own field,
 * merged onto a clean slate (see revenue-downloads.jsx onChange).
 */
import { periodQuery, resolvePeriod } from "../src/lib/report-period.js";

let pass = 0;
let fail = 0;

function check(name, actual, expected) {
  if (actual === expected) {
    pass += 1;
  } else {
    fail += 1;
    console.log(`FAIL ${name}\n  expected: ${expected}\n  actual:   ${actual}`);
  }
}

// Resolve a period the way the server does, then emit a patch for `to` the way
// PeriodPicker.selectMode does, and serialise it the way onChange does.
function transition(fromQuery, toMode) {
  const period = resolvePeriod(new URLSearchParams(fromQuery), new Date("2026-11-16T05:00:00Z"));
  const anchor = new Date(period.from.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let patch;
  if (toMode === "day") patch = { mode: "day", date: anchor };
  else if (toMode === "month") patch = { mode: "month", month: anchor.slice(0, 7) };
  else if (toMode === "year") patch = { mode: "year", year: anchor.slice(0, 4) };
  else patch = { mode: "range", from: anchor, to: anchor };
  const next = { mode: patch.mode, options: period.options, ...patch };
  return periodQuery(next);
}

// --- the reported bug -------------------------------------------------------
check("day -> month emits YYYY-MM", transition("mode=day&date=2026-11-16", "month"), "mode=month&month=2026-11");
check("day -> year emits YYYY", transition("mode=day&date=2026-11-16", "year"), "mode=year&year=2026");
check("day -> range emits keys", transition("mode=day&date=2026-11-16", "range"), "mode=range&from=2026-11-16&to=2026-11-16");

// --- round trips ------------------------------------------------------------
check("month -> day keeps the first of month", transition("mode=month&month=2026-11", "day"), "mode=day&date=2026-11-01");
check("month -> year", transition("mode=month&month=2026-11", "year"), "mode=year&year=2026");
check("year -> day", transition("mode=year&year=2026", "day"), "mode=day&date=2026-01-01");
check("year -> month", transition("mode=year&year=2026", "month"), "mode=month&month=2026-01");
check("range -> month", transition("mode=range&from=2026-09-05&to=2026-09-20", "month"), "mode=month&month=2026-09");
check("range -> year", transition("mode=range&from=2026-09-05&to=2026-09-20", "year"), "mode=year&year=2026");
check("range -> day", transition("mode=range&from=2026-09-05&to=2026-09-20", "day"), "mode=day&date=2026-09-05");

// --- no garbage leaks -------------------------------------------------------
for (const q of ["mode=day&date=2026-11-16", "mode=month&month=2026-11", "mode=year&2026".replace("&2026", ""), "mode=range&from=2026-09-05&to=2026-09-20"]) {
  for (const m of ["day", "month", "year", "range"]) {
    const out = transition(q || "mode=month", m);
    check(`no month from ${q} -> ${m}`, /mode=month&month=\d{4}-\d{2}&/.test(out) || !out.includes("month=") || !/month=\d{4}-\d{2}-\d{2}/.test(out), true);
  }
}

// --- resolved periods still serialise (label path) --------------------------
const resolvedDay = resolvePeriod(new URLSearchParams("mode=day&date=2026-11-16"), new Date());
check("resolved day round-trips", periodQuery(resolvedDay), "mode=day&date=2026-11-16");
const resolvedMonth = resolvePeriod(new URLSearchParams("mode=month&month=2026-11"), new Date());
check("resolved month round-trips", periodQuery(resolvedMonth), "mode=month&month=2026-11");
const resolvedYear = resolvePeriod(new URLSearchParams("mode=year&year=2026"), new Date());
check("resolved year round-trips", periodQuery(resolvedYear), "mode=year&year=2026");
const resolvedRange = resolvePeriod(new URLSearchParams("mode=range&from=2026-09-05&to=2026-09-20"), new Date());
check("resolved range round-trips (Date instants not stringified)", periodQuery(resolvedRange), "mode=range&from=2026-09-05&to=2026-09-20");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
