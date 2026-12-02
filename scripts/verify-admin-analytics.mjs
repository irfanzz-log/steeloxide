/**
 * Acceptance checks for the admin analytics/period work.
 * Run with: node scripts/verify-admin-analytics.mjs
 *
 * Seeds nothing and mutates nothing: it reads the live API with a session
 * cookie passed in SO_SESSION and asserts the contract the UI depends on.
 */
const BASE = process.env.BASE ?? "http://localhost:3000";
const COOKIE = process.env.SO_SESSION;

if (!COOKIE) {
  console.error("SO_SESSION env var required (session cookie value)");
  process.exit(1);
}

let pass = 0;
let fail = 0;

function check(name, cond, extra = "") {
  if (cond) {
    pass += 1;
    console.log(`  PASS  ${name}${extra ? "  " + extra : ""}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${name}${extra ? "  " + extra : ""}`);
  }
}

async function stats(query) {
  const res = await fetch(`${BASE}/api/admin/stats/overview?${query}`, {
    headers: { cookie: `so_session=${COOKIE}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${query} -> ${res.status}`);
  return res.json();
}

// Jakarta is UTC+7, so a period boundary must sit on a 17:00:00Z instant.
const isJakartaMidnight = (iso) => iso.endsWith("T17:00:00.000Z");

console.log("\n== period resolution ==");

const day = await stats("mode=day&date=2026-11-16");
check("day label is the chosen date", day.period === "2026-11-16", day.period);
check("day starts at Jakarta midnight", isJakartaMidnight(day.from), day.from);
check("day ends at Jakarta midnight", isJakartaMidnight(day.to), day.to);
check("day buckets into 24 hours", day.series.revenue.length === 24);

const month = await stats("mode=month&month=2026-11");
check("month label is month+year", month.period === "2026-11", month.period);
check("month starts at Jakarta midnight", isJakartaMidnight(month.from), month.from);
check("November has 30 day buckets", month.series.revenue.length === 30);

const year = await stats("mode=year&year=2026");
check("year label is the chosen year", year.period === "2026", year.period);
check("year starts at Jakarta midnight", isJakartaMidnight(year.from), year.from);
check("year buckets into 12 months", year.series.revenue.length === 12);
check(
  "year buckets are all 2026",
  year.series.revenue.every((b) => b.key.startsWith("2026-")),
  year.series.revenue.map((b) => b.key).join(","),
);

const range = await stats("mode=range&from=2026-11-01&to=2026-11-16");
check("range label is start - end", range.period === "2026-11-01 - 2026-11-16", range.period);
check("range covers 16 days", range.series.revenue.length === 16);
check("range starts at Jakarta midnight", isJakartaMidnight(range.from), range.from);

console.log("\n== timezone boundaries (Asia/Jakarta) ==");

// Seeded fixtures: 10:00 WIB 16th, 23:30 WIB 16th, 00:30 WIB 17th, 10:00 WIB Sep 10.
const d16 = await stats("mode=day&date=2026-11-16");
const d17 = await stats("mode=day&date=2026-11-17");
check("16th counts both of its own events", d16.downloadCount === 2, `got ${d16.downloadCount}`);
check("17th excludes the 23:30 from the 16th", d17.downloadCount === 1, `got ${d17.downloadCount}`);
check(
  "23:30 WIB lands in the 16th's hour bucket",
  d16.series.downloads.find((b) => b.key === "23")?.value === 1,
);
check(
  "00:30 WIB lands in the 17th's hour bucket",
  d17.series.downloads.find((b) => b.key === "00")?.value === 1,
);

console.log("\n== filters actually move the data ==");

const sep = await stats("mode=month&month=2026-09");
check("September sees its own event", sep.downloadCount === 1, `got ${sep.downloadCount}`);
// November holds the seed row from the 12th plus the three probe rows.
check("November sees all four", month.downloadCount === 4, `got ${month.downloadCount}`);
check("year total is the sum", year.downloadCount === 5, `got ${year.downloadCount}`);
check(
  "range sum matches its days",
  range.downloadCount === 3,
  `got ${range.downloadCount}`,
);

console.log("\n== empty periods still render ==");

const empty = await stats("mode=year&year=2027");
check("year with no data returns zeros", empty.revenue === 0 && empty.downloadCount === 0);
check("year with no data still has 12 buckets", empty.series.revenue.length === 12);
check("every empty bucket is zero", empty.series.revenue.every((b) => b.value === 0));

console.log("\n== picker options come from real data ==");

check("options expose available years", Array.isArray(empty.options?.years) && empty.options.years.length > 0, JSON.stringify(empty.options?.years));
check("earliest year is offered", empty.options.years.includes("2026"));
check("next year is offered too", empty.options.years.includes("2027"));

console.log("\n== retired route ==");

const dl = await fetch(`${BASE}/admin/downloads`, {
  headers: { cookie: `so_session=${COOKIE}` },
  redirect: "manual",
});
const location = dl.headers.get("location") ?? "";
check(
  "/admin/downloads redirects or serves the overview",
  dl.status === 307 || dl.status === 308 || dl.status === 200,
  `status ${dl.status} -> ${location || "(no redirect)"}`,
);

console.log(`\n${fail === 0 ? "ALL PASS" : "FAILURES"}: ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
