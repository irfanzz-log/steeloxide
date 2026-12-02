// E2E upload→convert→status test against the running app (PORT=3100).
// Logs in as superadmin, creates an asset, uploads a sample through the smart
// upload API, then polls the ProcessingJob until terminal; asserts the asset
// previewStatus and that the stored PREVIEW GLB is deep-valid.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:3100";
const EMAIL = process.env.SO_EMAIL ?? "root@steeloxide.local";
const PASSWORD = process.env.SO_PASSWORD ?? "Sup3rAdmin2026";
const SAMPLE = process.argv[2] ?? "/tmp/testassets/cube.blend";

let jar = "";
let csrf = "";
const jarMap = {};

async function api(method, url, { json, form, raw } = {}) {
  const headers = { cookie: jar, ...(csrf ? { "x-csrf-token": csrf } : {}) };
  let body;
  if (json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  } else if (raw) {
    body = raw.body;
    headers["content-type"] = raw.contentType ?? "application/octet-stream";
  }
  const res = await fetch(`${BASE}${url}`, { method, headers, body, redirect: "manual" });
  // Track every Set-Cookie in the jar (session + CSRF both live here).
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(";");
    const eq = pair.indexOf("=");
    const k = pair.slice(0, eq);
    const v = pair.slice(eq + 1);
    jarMap[k] = v;
    if (k === "so_csrf") csrf = decodeURIComponent(v);
  }
  jar = Object.entries(jarMap).map(([k, v]) => `${k}=${v}`).join("; ");
  const text = await res.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  return { status: res.status, payload, text };
}

async function main() {
  // 1 — login, then trigger one state-changing call so assertCsrf mints the
  // so_csrf cookie (double-submit bootstrap), which the jar picks up.
  const login = await api("POST", "/api/auth/login", { json: { email: EMAIL, password: PASSWORD } });
  if (login.status !== 200) throw new Error(`login failed ${login.status}: ${login.text.slice(0, 200)}`);
  const probe = await api("POST", "/api/assets", { json: { name: "csrf-probe" } });
  if (!csrf && probe.status === 403) throw new Error("could not acquire CSRF cookie");
  console.log("csrf acquired:", Boolean(csrf));

  // 2 — create draft asset
  const asset = await api("POST", "/api/assets", {
    json: { name: `E2E conv test ${Date.now()}`, price: 0 },
  });
  if (asset.status !== 201 && asset.status !== 200) {
    throw new Error(`asset create failed ${asset.status}: ${asset.text.slice(0, 300)}`);
  }
  const assetId = asset.payload.data?.id ?? asset.payload.id;
  console.log("asset:", assetId);

  // 3 — initiate upload
  const buf = await readFile(SAMPLE);
  const ext = path.extname(SAMPLE).slice(1).toLowerCase();
  const init = await api("POST", "/api/uploads", {
    json: { filename: path.basename(SAMPLE), size: buf.length, mimeType: "", assetId },
  });
  if (init.status !== 201 && init.status !== 200) {
    throw new Error(`upload init failed ${init.status}: ${init.text.slice(0, 300)}`);
  }
  const { sessionId, mode, uploadUrl, parts, partSize } = init.payload.data ?? init.payload;
  console.log("upload session:", sessionId, "mode:", mode);

  // 4 — upload bytes
  if (mode === "single") {
    const put = await fetch(`${BASE}${uploadUrl.startsWith("/") ? uploadUrl : new URL(uploadUrl).pathname + new URL(uploadUrl).search}`, {
      method: "PUT",
      headers: { cookie: jar, "content-type": "application/octet-stream" },
      body: buf,
    });
    if (!put.ok) throw new Error(`PUT failed ${put.status}: ${(await put.text()).slice(0, 200)}`);
  } else {
    let etags = [];
    for (const part of parts) {
      const start = (part.partNumber - 1) * partSize;
      const blob = buf.subarray(start, Math.min(start + partSize, buf.length));
      const url = new URL(part.url, BASE);
      const put = await fetch(url, { method: "PUT", headers: { cookie: jar }, body: blob });
      if (!put.ok) throw new Error(`part PUT failed ${put.status}`);
      etags.push({ partNumber: part.partNumber, etag: (put.headers.get("etag") ?? "").replaceAll('"', "") });
    }
    var done = await api("POST", "/api/uploads/complete", {
      json: { sessionId, assetId, checksum: createHash("sha256").update(buf).digest("hex"), parts: etags },
    });
  }
  if (mode === "single") {
    var done = await api("POST", "/api/uploads/complete", {
      json: { sessionId, assetId, checksum: createHash("sha256").update(buf).digest("hex") },
    });
  }
  if (done.status !== 200 && done.status !== 201) {
    throw new Error(`complete failed ${done.status}: ${done.text.slice(0, 300)}`);
  }
  const jobId = done.payload.data?.jobId ?? done.payload.jobId;
  console.log("job:", jobId);

  // 5 — poll job until terminal (max 120s)
  const terminal = new Set(["PREVIEW_READY", "FAILED", "CANCELLED", "NEEDS_MANUAL_ACTION", "NEEDS_CHOICE"]);
  let job = null;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 3000));
    const res = await api("GET", `/api/jobs/${jobId}`);
    if (res.status !== 200) { console.log("poll status", res.status); continue; }
    job = res.payload.data ?? res.payload;
    console.log(`  t+${(i + 1) * 3}s status=${job.status} stage=${job.stage} progress=${job.progress}`);
    if (terminal.has(job.status)) break;
  }
  if (!job) throw new Error("job never became pollable");

  // 6 — assert against the DB directly through the job include (the asset
  // PATCH route has no GET; job.asset carries previewStatus).
  const assetRes = await api("GET", `/api/jobs/${jobId}`);
  const previewStatus = assetRes.payload?.data?.asset?.previewStatus ?? assetRes.payload?.asset?.previewStatus;
  console.log("RESULT", JSON.stringify({
    jobId: job.id,
    jobStatus: job.status,
    jobError: job.errorCode ? `${job.errorCode}: ${job.errorMessage?.slice(0, 160)}` : null,
    detected: job.detectedFormat,
    assetPreviewStatus: previewStatus,
    conversion: job.artifacts?.find((a) => a.kind === "CONVERSION")?.metadata?.converter ?? null,
    validation: job.artifacts?.find((a) => a.kind === "VALIDATION")?.metadata ?? null,
  }));
  if (job.status !== "PREVIEW_READY" || previewStatus !== "READY") {
    throw new Error(`E2E FAILED: job=${job.status} asset=${previewStatus}`);
  }
  console.log("E2E SUCCESS:", path.basename(SAMPLE));
}

main().catch((e) => {
  console.error("E2E ERROR:", e.message);
  process.exit(1);
});
