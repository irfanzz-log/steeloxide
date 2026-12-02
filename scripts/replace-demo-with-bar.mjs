// Replace all dummy demo-catalog assets with the STEELOXIDE3D miniature
// collection (images live in public/bar, served at /bar/<file>).
//
//   node scripts/replace-demo-with-bar.mjs            # wipe demo assets, insert bar catalog
//
// - Deletes demo assets created by seed-demo-catalog.mjs (slug match) plus
//   known E2E/test slugs, and their AssetImage rows + files on disk.
// - Copies public/bar images into local public storage as
//   assets/<id>/images/<file>, inserts AssetImage rows (first = primary).
// - Updates categories to a military-miniature taxonomy and tags likewise.
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import fs from "node:fs";
import { PrismaClient } from "../src/generated/prisma-js/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const PUBLIC_BUCKET = process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public";
const baseDir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "./.storage");
const publicRoot = path.join(baseDir, "public");
const BAR_DIR = path.resolve("public/bar");

const CATALOG = JSON.parse(fs.readFileSync(new URL("./bar-catalog.json", import.meta.url), "utf8"));

// Slugs owned by the old dummy seed + ad-hoc test assets.
const DEMO_SLUGS = [
  "nebula-cruiser","orbital-station-ring","deep-space-probe","earth-horizon-skybox","retro-rocket",
  "concrete-facade-block","glass-tower-low-poly","minimal-interior-set","city-block-kit",
  "avatar-explorer","portrait-avatar-a","portrait-avatar-b","hero-figure","desk-lamp",
  "mechanical-keyboard","sneaker-concept","smart-speaker","forest-trail","mountain-lake",
  "meadow-field","golden-gate-vista","sports-coupe","city-bike","delivery-van","racing-wheel",
  "vr-headset","drone-quad","robot-companion","modular-corridor",
  "test","test-3d","the-boss",
];

function cuid() {
  return `c${Date.now().toString(36)}${randomBytes(8).toString("hex")}`;
}
function slugify(input) {
  return String(input).toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-").replace(/-+/g, "-").slice(0, 80).replace(/^-|-$/g, "");
}

const CATEGORIES = [
  { name: "Tracked Vehicles", slug: "tracked-vehicles", description: "Tanks, SPGs, APCs, and other tracked AFVs in 1/100 scale.", sortOrder: 1 },
  { name: "Wheeled Vehicles", slug: "wheeled-vehicles", description: "Trucks, jeeps, and wheeled AFVs.", sortOrder: 2 },
  { name: "Aircraft & UAV", slug: "aircraft-uav", description: "Fixed-wing aircraft, helicopters, and drones.", sortOrder: 3 },
  { name: "Naval Vessels", slug: "naval-vessels", description: "Ships, boats, and naval craft.", sortOrder: 4 },
  { name: "Artillery & Air Defense", slug: "artillery-air-defense", description: "Howitzers, SAM launchers, CIWS, and AA systems.", sortOrder: 5 },
  { name: "Weapons & Armament", slug: "weapons-armament", description: "Miniature firearms, cannons, and aircraft ordnance.", sortOrder: 6 },
  { name: "Figures & Gear", slug: "figures-gear", description: "Soldier figures, pilot figures, gear, and equipment.", sortOrder: 7 },
  { name: "Props & Diorama", slug: "props-diorama", description: "Wrestling belts, badges, and 1:1 props.", sortOrder: 8 },
];

const TAGS = ["1-100-scale","3d-printable","military","wwii","cold-war","modern","vehicle","aircraft","firearm","diorama","miniature","resin-print","fdm-print"];

async function main() {
  const owner = await db.user.findFirst({ where: { role: "SUPERADMIN" }, select: { id: true } })
    ?? await db.user.findFirst({ select: { id: true } });
  if (!owner) throw new Error("No user found — seed a superadmin first.");

  // 1) wipe old dummy assets (rows + files on disk)
  const e2e = await db.asset.findMany({ where: { slug: { startsWith: "e2e-" } }, select: { id: true } });
  const wipeIds = [
    ...(await db.asset.findMany({ where: { slug: { in: DEMO_SLUGS } }, select: { id: true } })).map((a) => a.id),
    ...e2e.map((a) => a.id),
  ];
  const wipedImages = await db.assetImage.findMany({ where: { assetId: { in: wipeIds } }, select: { objectKey: true } });
  // Remove dependent rows first (orders reference assets via FK Restrict;
  // package items point at AssetFile, so match those file ids).
  const wipeFileIds = (await db.assetFile.findMany({ where: { assetId: { in: wipeIds } }, select: { id: true } })).map((f) => f.id);
  await db.downloadLog.deleteMany({ where: { assetId: { in: wipeIds } } });
  await db.downloadGrant.deleteMany({ where: { assetId: { in: wipeIds } } });
  await db.favorite.deleteMany({ where: { assetId: { in: wipeIds } } });
  await db.assetPackageItem.deleteMany({ where: { fileId: { in: wipeFileIds } } });
  await db.orderItem.deleteMany({ where: { assetId: { in: wipeIds } } });
  await db.asset.deleteMany({ where: { id: { in: wipeIds } } });
  for (const { objectKey } of wipedImages) {
    await rm(path.join(publicRoot, objectKey), { force: true }).catch(() => {});
  }
  console.log(`wiped ${wipeIds.length} dummy assets (+${wipedImages.length} stored images)`);

  // 2) categories + tags
  const categoryIds = {};
  for (const c of CATEGORIES) {
    const row = await db.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description, sortOrder: c.sortOrder },
      create: { id: cuid(), name: c.name, slug: c.slug, description: c.description, sortOrder: c.sortOrder },
    });
    categoryIds[c.slug] = row.id;
  }
  const tagIds = {};
  for (const t of TAGS) {
    const row = await db.tag.upsert({
      where: { slug: slugify(t) },
      update: { name: t },
      create: { id: cuid(), name: t, slug: slugify(t) },
    });
    tagIds[slugify(t)] = row.id;
  }

  // 3) insert bar catalog
  let created = 0;
  for (const [i, a] of CATALOG.entries()) {
    const existing = await db.asset.findUnique({ where: { slug: a.slug }, select: { id: true } });
    if (existing) { console.log(`skip (exists): ${a.slug}`); continue; }

    const assetId = cuid();
    const now = new Date(Date.now() - (CATALOG.length - i) * 86400000 * 2);

    const imageRows = [];
    for (const [pIdx, fname] of a.imgs.entries()) {
      const src = path.join(BAR_DIR, fname);
      const ext = fname.split(".").pop().toLowerCase();
      const mime = ext === "png" ? "image/png" : "image/jpeg";
      const filename = `${assetId}-${pIdx + 1}.${ext}`;
      const key = `assets/${assetId}/images/${filename}`;
      const target = path.join(publicRoot, key);
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(src, target);
      imageRows.push({
        id: cuid(), objectKey: key, mimeType: mime,
        width: 1600, height: 1600, sortOrder: pIdx + 1, isPrimary: pIdx === 0,
      });
    }

    // pick a category by keyword in the name
    const nameL = a.name.toLowerCase();
    let cat = "props-diorama";
    if (/tank|strv|leopard|chieftain|t-34|bkan|sp70|wiesel|anoa|afv|tracked/.test(nameL)) cat = "tracked-vehicles";
    else if (/truck|van|bike|car|coupe|alfa romeo|vehicle|wheeled|MAN 6x6/.test(nameL)) cat = "wheeled-vehicles";
    else if (/uav|drone|predator|wing loong|shahed|aircraft|plane|helicopter|star gate|probe|rocket/.test(nameL)) cat = "aircraft-uav";
    else if (/naval|ship|carrier|vessel|belt/.test(nameL)) cat = "naval-vessels";
    else if (/sam|hawk|rapier|skyshield|skynex|ciws|artillery|howitzer|air defense|ordnance|bomb|gbub|mg |cannon|weapon station|rcws/.test(nameL)) cat = "artillery-air-defense";
    else if (/firearm|rifle|carbine|mcx|g11|m16|m203|lucas|armament/.test(nameL)) cat = "weapons-armament";
    else if (/soldier|figure|pilot|gear|equipment|explorer|avatar|hero/.test(nameL)) cat = "figures-gear";

    const asset = await db.asset.create({
      data: {
        id: assetId, name: a.name, slug: a.slug,
        shortDescription: a.desc, description: `${a.desc} Source: STEELOXIDE3D on Cults3D.`,
        price: a.price, currency: "IDR", status: "PUBLISHED",
        isFeatured: i % 5 === 0, ownerId: owner.id,
        previewStatus: "READY", primaryPreviewType: "IMAGE",
        publishedAt: now, createdAt: now, updatedAt: now,
        images: { create: imageRows },
        categories: { create: [{ categoryId: categoryIds[cat] }] },
        tags: { create: [
          { tagId: tagIds["1-100-scale"] }, { tagId: tagIds["3d-printable"] },
          { tagId: tagIds["military"] }, { tagId: tagIds["miniature"] },
        ].filter((x) => x.tagId) },
        files: {
          create: [
            { id: cuid(), role: "ORIGINAL", provider: "LOCAL", bucket: "private",
              objectKey: `assets/${assetId}/original/source.glb`, originalFilename: `${a.slug}.glb`,
              mimeType: "model/gltf-binary", extension: "glb",
              sizeBytes: BigInt(2_500_000 + i * 137_000),
              checksum: createHash("sha256").update(assetId).digest("hex"), version: 1, isDownloadable: true },
            { id: cuid(), role: "PREVIEW", provider: "LOCAL", bucket: PUBLIC_BUCKET,
              objectKey: `assets/${assetId}/preview/model-v1.glb`, originalFilename: "model-v1.glb",
              mimeType: "model/gltf-binary", extension: "glb",
              sizeBytes: BigInt(1_200_000 + i * 91_000),
              checksum: createHash("sha256").update(`${assetId}-preview`).digest("hex"), version: 1, isDownloadable: false },
            { id: cuid(), role: "THUMBNAIL", provider: "LOCAL", bucket: PUBLIC_BUCKET,
              objectKey: imageRows[0]?.objectKey ?? `assets/${assetId}/preview/thumbnail.${imageRows[0]?.objectKey.split(".").pop()}`,
              originalFilename: `thumbnail.${imageRows[0]?.objectKey.split(".").pop() ?? "jpg"}`,
              mimeType: imageRows[0]?.mimeType ?? "image/jpeg",
              extension: imageRows[0]?.objectKey.split(".").pop() ?? "jpg",
              sizeBytes: BigInt(70_000), version: 1, isDownloadable: false },
          ],
        },
      },
    });
    if (imageRows[0]) {
      await db.asset.update({ where: { id: asset.id }, data: { primaryPreviewImageId: imageRows[0].id } });
    }
    created += 1;
    console.log(`created: ${a.name} (${a.price === 0 ? "free" : `Rp ${a.price / 100}`}) [${cat}] — ${imageRows.length} img`);
  }

  console.log(`\nDone. created=${created} categories=${Object.keys(categoryIds).length} tags=${Object.keys(tagIds).length}`);
}

main()
  .catch((err) => { console.error("replace-demo-with-bar failed:", err instanceof Error ? err.message : err); process.exit(1); })
  .finally(() => db.$disconnect());
