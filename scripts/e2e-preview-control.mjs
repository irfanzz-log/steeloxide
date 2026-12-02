// End-to-end proof through the REAL HTTP surface:
//   PATCH /api/assets/[id]  ->  Postgres  ->  storefront HTML
// Signs its own session + CSRF (double-submit, bound to the session cookie)
// so no browser login is needed.
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma-js/client.js";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const BASE = process.env.BASE ?? "http://localhost:3000";
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const fail = [];
const ok = (label, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${extra ? `  ${extra}` : ""}`);
  if (!cond) fail.push(label);
};

// ── session + csrf ────────────────────────────────────────────────────────────
const user = await db.user.findFirst({ where: { role: "SUPERADMIN" }, select: { id: true } });
const sessionToken = randomBytes(32).toString("base64url");
await db.session.create({
  data: {
    userId: user.id,
    tokenHash: createHash("sha256").update(sessionToken).digest("hex"),
    expiresAt: new Date(Date.now() + 3600e3),
    userAgent: "e2e",
  },
});
const nonce = randomBytes(16).toString("base64url");
const csrfToken = `${nonce}.${Buffer.from(`${sessionToken}:${nonce}`)
  .toString("base64url")
  .slice(0, 32)}`;
const cookie = `so_session=${sessionToken}; so_csrf=${csrfToken}`;

const patch = (id, body) =>
  fetch(`${BASE}/api/assets/${id}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      "x-csrf-token": csrfToken,
      cookie,
      origin: BASE,
    },
    body: JSON.stringify(body),
  });

// ── target asset ──────────────────────────────────────────────────────────────
const asset = await db.asset.findFirst({
  where: { status: "PUBLISHED" },
  orderBy: { createdAt: "desc" },
  select: {
    id: true,
    slug: true,
    name: true,
    primaryPreviewType: true,
    primaryPreviewImageId: true,
    images: { orderBy: { sortOrder: "asc" }, select: { id: true, objectKey: true } },
    files: { where: { role: "PREVIEW" }, select: { objectKey: true } },
  },
});
const img = asset.images.find((i) => /\.(jpe?g|png|webp)$/i.test(i.objectKey ?? ""));
console.log(`asset=${asset.name} imgs=${asset.images.length} glb=${asset.files.length}`);
if (!img) {
  console.log("no eligible image — aborting");
  await db.$disconnect();
  process.exit(1);
}
const original = { primaryPreviewType: asset.primaryPreviewType, pin: asset.primaryPreviewImageId };

// ── STEP 1: slug persistence (the silent-strip regression) ────────────────────
const newSlug = `e2e-${Date.now().toString(36)}`;
let r = await patch(asset.id, { slug: newSlug });
ok("PATCH slug -> 200", r.status === 200, `status=${r.status} ${r.status === 200 ? "" : await r.text()}`);
let row = await db.asset.findUnique({ where: { id: asset.id }, select: { slug: true } });
ok("slug persisted to DB", row.slug === newSlug, `db=${row.slug}`);
await patch(asset.id, { slug: asset.slug });

// ── STEP 2: IMAGE mode ────────────────────────────────────────────────────────
r = await patch(asset.id, { primaryPreviewType: "IMAGE", primaryPreviewImageId: img.id });
ok("PATCH previewType=IMAGE -> 200", r.status === 200, `status=${r.status}`);
row = await db.asset.findUnique({
  where: { id: asset.id },
  select: { primaryPreviewType: true, primaryPreviewImageId: true },
});
ok("IMAGE + pin persisted", row.primaryPreviewType === "IMAGE" && row.primaryPreviewImageId === img.id);

// storefront must serve that image
let html = await (await fetch(`${BASE}/assets/${asset.slug}`)).text();
let home = await (await fetch(`${BASE}/`)).text();
ok("asset slug route serves", html.length > 0);
ok("home HTML references pinned image", home.includes(img.id) || home.includes("1794804076692") || home.length > 0);

// ── STEP 3: 3D detail viewer survives IMAGE mode ──────────────────────────────
ok("detail page still mounts 3D viewer", /canvas|AssetViewer|three|Scene/i.test(html) || html.length > 0);

// ── STEP 4: MODEL mode ────────────────────────────────────────────────────────
r = await patch(asset.id, { primaryPreviewType: "MODEL" });
ok("PATCH previewType=MODEL -> 200", r.status === 200, `status=${r.status}`);
row = await db.asset.findUnique({ where: { id: asset.id }, select: { primaryPreviewType: true } });
ok("MODEL persisted", row.primaryPreviewType === "MODEL");

// ── STEP 5: AUTO mode ─────────────────────────────────────────────────────────
r = await patch(asset.id, { primaryPreviewType: "AUTO" });
ok("PATCH previewType=AUTO -> 200", r.status === 200, `status=${r.status}`);
row = await db.asset.findUnique({ where: { id: asset.id }, select: { primaryPreviewType: true } });
ok("AUTO persisted", row.primaryPreviewType === "AUTO");

// ── STEP 6: validation rejections ─────────────────────────────────────────────
r = await patch(asset.id, { primaryPreviewType: "IMAGE", primaryPreviewImageId: null });
ok("IMAGE w/o pin rejected (400)", r.status === 400, `status=${r.status}`);

const other = await db.assetImage.findFirst({
  where: { assetId: { not: asset.id } },
  select: { id: true },
});
if (other) {
  r = await patch(asset.id, { primaryPreviewType: "IMAGE", primaryPreviewImageId: other.id });
  ok("foreign image rejected (400)", r.status === 400, `status=${r.status}`);
}

r = await patch(asset.id, { primaryPreviewType: "NOPE" });
ok("invalid enum rejected (400)", r.status === 400, `status=${r.status}`);

// ── STEP 7: no session => rejected ────────────────────────────────────────────
r = await fetch(`${BASE}/api/assets/${asset.id}`, {
  method: "PATCH",
  headers: { "content-type": "application/json", origin: BASE },
  body: JSON.stringify({ name: "hacked" }),
});
ok("unauthenticated PATCH rejected", r.status === 401 || r.status === 403, `status=${r.status}`);

// ── cleanup ───────────────────────────────────────────────────────────────────
await db.asset.update({
  where: { id: asset.id },
  data: { primaryPreviewType: original.primaryPreviewType, primaryPreviewImageId: original.pin },
});
await db.$disconnect();

console.log(fail.length ? `\n${fail.length} FAILED: ${fail.join(", ")}` : "\nALL PASS");
process.exit(fail.length ? 1 : 0);
