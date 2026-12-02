// Seed a realistic demo catalogue: categories, tags, and PUBLISHED assets whose
// gallery images are the STEELOXIDE3D renders from public/bar, copied into
// the local public storage, so cards/hero/search show actual thumbnails.
//
//   node scripts/seed-demo-catalog.mjs            # add missing demo data only
//   node scripts/seed-demo-catalog.mjs --reset    # wipe demo + bar-catalog assets first
//
// Idempotent: assets are matched by slug, existing rows are skipped.
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "../src/generated/prisma-js/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

const RESET = process.argv.includes("--reset");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const PUBLIC_BUCKET = process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public";
const baseDir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "./.storage");
const publicRoot = path.join(baseDir, "public");

function cuid() {
  // Prisma @default(cuid()) generates cuid v1-ish ids; any unique string works.
  const ts = Date.now().toString(36);
  return `c${ts}${randomBytes(8).toString("hex")}`;
}

function slugify(input) {
  return String(input)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

// Gallery images come from public/bar (STEELOXIDE3D renders), served locally.
const BAR_DIR = path.resolve("public/bar");
const barFiles = fs.existsSync(BAR_DIR)
  ? fs.readdirSync(BAR_DIR).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort()
  : [];
let barIdx = 0;

function nextBarImage() {
  if (barIdx >= barFiles.length) throw new Error("public/bar: not enough images for the catalog");
  const fname = barFiles[barIdx++];
  const ext = fname.split(".").pop().toLowerCase();
  return {
    buf: fs.readFileSync(path.join(BAR_DIR, fname)),
    ext,
    mime: ext === "png" ? "image/png" : "image/jpeg",
  };
}

async function storeImage(assetId, filename, buffer) {
  const key = `assets/${assetId}/images/${filename}`;
  const target = path.join(publicRoot, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);
  return key;
}

const CATEGORIES = [
  { name: "Sci-Fi & Space", slug: "sci-fi-space", description: "Ships, stations, robots, and deep-space scenes.", sortOrder: 1 },
  { name: "Architecture", slug: "architecture", description: "Buildings, facades, interiors, and city blocks.", sortOrder: 2 },
  { name: "Characters", slug: "characters", description: "Avatars, figures, and character-ready models.", sortOrder: 3 },
  { name: "Props & Objects", slug: "props-objects", description: "Everyday objects, furniture, tools, and gadgets.", sortOrder: 4 },
  { name: "Environments", slug: "environments", description: "Landscapes, forests, and HDRI-style backdrops.", sortOrder: 5 },
  { name: "Vehicles", slug: "vehicles", description: "Cars, bikes, and anything with wheels or wings.", sortOrder: 6 },
];

const TAGS = [
  "hard-surface", "low-poly", "pbr", "animated", "rigged", "interior",
  "exterior", " sci-fi", "fantasy", "minimal", "realistic", "stylized",
  "game-ready", "archviz", "product",
].map((t) => t.trim());

// Demo assets. `photos` entries are now unused placeholders kept for shape;
// gallery images are pulled in order from public/bar.
const ASSETS = [
  {
    name: "Nebula Cruiser", category: "sci-fi-space", tags: ["hard-surface", "sci-fi", "game-ready"],
    price: 250000, featured: true, photos: ["photo-1446776811953-b23d57bd21aa", "photo-1451187580459-43490279c0fa"],
    desc: "Long-range exploration cruiser with modular cargo bays.",
  },
  {
    name: "Orbital Station Ring", category: "sci-fi-space", tags: ["hard-surface", "sci-fi", "archviz"],
    price: 0, featured: true, photos: ["photo-1462331940025-496dfbfc7564", "photo-1419242902214-272b3f66ee7a"],
    desc: "Ring habitat with docking arms and solar arrays. Free sample.",
  },
  {
    name: "Deep Space Probe", category: "sci-fi-space", tags: ["hard-surface", "sci-fi", "minimal"],
    price: 120000, photos: ["photo-1465101162946-4377e57745c3", "photo-1447433589675-4aaa569f3e05"],
    desc: "Compact probe with antenna dish and RTG core.",
  },
  {
    name: "Earth Horizon Skybox", category: "sci-fi-space", tags: ["sci-fi", "realistic"],
    price: 0, photos: ["photo-1454789548928-9efd52dc4031"],
    desc: "360-degree Earth-from-orbit backdrop.",
  },
  {
    name: "Retro Rocket", category: "sci-fi-space", tags: ["hard-surface", "retro", "minimal"],
    price: 90000, photos: ["photo-1518709268805-4e9042af9f23"],
    desc: "Retro-futuristic rocket with fins and portholes.",
  },
  {
    name: "Concrete Facade Block", category: "architecture", tags: ["hard-surface", "archviz", "realistic"],
    price: 150000, featured: true, photos: ["photo-1486718448742-163732cd1544", "photo-1487958449943-2429e8be8625"],
    desc: "Brutalist concrete facade module, tileable.",
  },
  {
    name: "Glass Tower Low-Poly", category: "architecture", tags: ["low-poly", "archviz", "stylized"],
    price: 0, photos: ["photo-1449157291145-7efd050a4d0e", "photo-1496307653780-42ee777d4833"],
    desc: "Stylized glass tower for skyline backdrops. Free.",
  },
  {
    name: "Minimal Interior Set", category: "architecture", tags: ["interior", "minimal", "archviz"],
    price: 200000, photos: ["photo-1493397212122-2b85dda8106b", "photo-1554907984-15263bfd63bd"],
    desc: "Living-room prop set: sofa, lamp, shelves.",
  },
  {
    name: "City Block Kit", category: "architecture", tags: ["exterior", "game-ready", "low-poly"],
    price: 320000, photos: ["photo-1479839672679-a46483c0e7c8", "photo-1518005020951-eccb494ad742"],
    desc: "Downtown block kit with 12 buildings and props.",
  },
  {
    name: "Avatar Explorer", category: "characters", tags: ["rigged", "animated", "game-ready"],
    price: 450000, featured: true, photos: ["photo-1535713875002-d1d0cf377fde", "photo-1633332755192-727a05c4013d"],
    desc: "Rigged explorer character, 24 bones, blend shapes.",
  },
  {
    name: "Portrait Avatar A", category: "characters", tags: ["rigged", "realistic"],
    price: 180000, photos: ["photo-1507003211169-0a1dd7228f2d", "photo-1500648767791-00dcc994a43e"],
    desc: "Bust-ready character head with PBR textures.",
  },
  {
    name: "Portrait Avatar B", category: "characters", tags: ["rigged", "stylized"],
    price: 0, photos: ["photo-1547425260-76bcadfb4f2c", "photo-1533158326339-7f3cf2404354"],
    desc: "Stylized character portrait. Free sample.",
  },
  {
    name: "Hero Figure", category: "characters", tags: ["rigged", "animated", "fantasy"],
    price: 380000, photos: ["photo-1599566150163-29194dcaad36", "photo-1494790108377-be9c29b29330"],
    desc: "Cinematic hero figure with cloth simulation.",
  },
  {
    name: "Desk Lamp", category: "props-objects", tags: ["product", "minimal", "pbr"],
    price: 60000, photos: ["photo-1523275335684-37898b6baf30", "photo-1505740420928-5e560c06d30e"],
    desc: "Adjustable desk lamp, product-render ready.",
  },
  {
    name: "Mechanical Keyboard", category: "props-objects", tags: ["hard-surface", "product", "game-ready"],
    price: 140000, photos: ["photo-1587829741301-dc798b83add3", "photo-1618384887929-16ec33fab9ef"],
    desc: "75% mechanical keyboard with keycap variants.",
  },
  {
    name: "Sneaker Concept", category: "props-objects", tags: ["product", "realistic", "pbr"],
    price: 220000, featured: true, photos: ["photo-1542291026-7eec264c27ff", "photo-1560343090-f0409e92791a"],
    desc: "Concept sneaker with 4 colorways.",
  },
  {
    name: "Smart Speaker", category: "props-objects", tags: ["hard-surface", "product", "minimal"],
    price: 95000, photos: ["photo-1512446816042-444d641267d4", "photo-1545454675-3531b543be5d"],
    desc: "Compact smart speaker, matte finish.",
  },
  {
    name: "Forest Trail", category: "environments", tags: ["exterior", "realistic", "game-ready"],
    price: 260000, featured: true, photos: ["photo-1448375240586-882707db888b", "photo-1447752875215-b2761acb3c5d"],
    desc: "Pine forest trail segment with rocks and props.",
  },
  {
    name: "Mountain Lake", category: "environments", tags: ["exterior", "realistic"],
    price: 0, photos: ["photo-1470770841072-f978cf4d019e", "photo-1501854140801-50d01698950b"],
    desc: "Alpine lake with dock. Free environment.",
  },
  {
    name: "Meadow Field", category: "environments", tags: ["exterior", "stylized", "low-poly"],
    price: 80000, photos: ["photo-1472214103451-9374bd1c798e", "photo-1426604966848-d7adac402bff"],
    desc: "Rolling meadow with stylized vegetation.",
  },
  {
    name: "Golden Gate Vista", category: "environments", tags: ["exterior", "realistic", "archviz"],
    price: 175000, photos: ["photo-1501594907352-04cda38ebc29"],
    desc: "Bay vista backdrop with water and sky.",
  },
  {
    name: "Sports Coupe", category: "vehicles", tags: ["hard-surface", "realistic", "pbr"],
    price: 410000, featured: true, photos: ["photo-1503376780353-7e6692767b70", "photo-1552519507-da3b142c6e3d"],
    desc: "Low-poly sports coupe, 4 liveries included.",
  },
  {
    name: "City Bike", category: "vehicles", tags: ["low-poly", "stylized", "minimal"],
    price: 0, photos: ["photo-1485965120184-e220f721d03e", "photo-1532298229144-0ec0c57515c7"],
    desc: "Stylized city bicycle. Free.",
  },
  {
    name: "Delivery Van", category: "vehicles", tags: ["hard-surface", "game-ready", "low-poly"],
    price: 150000, photos: ["photo-1601584115197-04ecc0da31d7", "photo-1519003722824-194d4455a60c"],
    desc: "Boxy delivery van with signage slots.",
  },
  {
    name: "Racing Wheel", category: "props-objects", tags: ["hard-surface", "product", "pbr"],
    price: 110000, photos: ["photo-1592840496694-26d035b52b48", "photo-1558618666-fcd25c85cd64"],
    desc: "Sim-racing steering wheel with paddle shifters.",
  },
  {
    name: "VR Headset", category: "props-objects", tags: ["hard-surface", "product", "sci-fi"],
    price: 290000, photos: ["photo-1622979135225-d2ba269cf1ac", "photo-1593508512255-86ab42a8e620"],
    desc: "Next-gen VR headset with strap and lenses.",
  },
  {
    name: "Drone Quad", category: "vehicles", tags: ["hard-surface", "sci-fi", "animated"],
    price: 240000, photos: ["photo-1473968512647-3e447244af8f", "photo-1508614589041-895b88991e3e"],
    desc: "Camera drone with spinning rotor animation.",
  },
  {
    name: "Robot Companion", category: "sci-fi-space", tags: ["rigged", "animated", "sci-fi"],
    price: 520000, featured: true, photos: ["photo-1485827404703-89b55fcc595e", "photo-1535378917042-10a22c95931a"],
    desc: "Compact robot companion, fully rigged with 30 DOF.",
  },
  {
    name: "Modular Corridor", category: "architecture", tags: ["hard-surface", "sci-fi", "game-ready"],
    price: 340000, photos: ["photo-1518709268805-4e9042af9f23", "photo-1558618666-fcd25c85cd64"],
    desc: "Sci-fi corridor kit: straight, corner, junction pieces.",
  },
];

async function main() {
  const owner = await db.user.findFirst({ where: { role: "SUPERADMIN" }, select: { id: true } })
    ?? await db.user.findFirst({ select: { id: true } });
  if (!owner) throw new Error("No user found — seed a superadmin first.");

  // Categories + tags (upsert by slug).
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

  if (RESET) {
    // Also wipe the bar-catalog assets created by replace-demo-with-bar.mjs.
    const barSlugs = JSON.parse(fs.readFileSync(new URL("./bar-catalog.json", import.meta.url), "utf8")).map((a) => a.slug);
    const demoSlugs = [...ASSETS.map((a) => slugify(a.name)), ...barSlugs];
    const wipeIds = (await db.asset.findMany({ where: { slug: { in: demoSlugs } }, select: { id: true } })).map((a) => a.id);
    const wipeFileIds = (await db.assetFile.findMany({ where: { assetId: { in: wipeIds } }, select: { id: true } })).map((f) => f.id);
    const wipedImages = await db.assetImage.findMany({ where: { assetId: { in: wipeIds } }, select: { objectKey: true } });
    await db.downloadLog.deleteMany({ where: { assetId: { in: wipeIds } } });
    await db.downloadGrant.deleteMany({ where: { assetId: { in: wipeIds } } });
    await db.favorite.deleteMany({ where: { assetId: { in: wipeIds } } });
    await db.assetPackageItem.deleteMany({ where: { fileId: { in: wipeFileIds } } });
    await db.orderItem.deleteMany({ where: { assetId: { in: wipeIds } } });
    await db.asset.deleteMany({ where: { id: { in: wipeIds } } });
    for (const { objectKey } of wipedImages) {
      await rm(path.join(publicRoot, objectKey), { force: true }).catch(() => {});
    }
    console.log(`reset: removed ${wipeIds.length} demo assets (files kept on disk).`);
  }

  let created = 0;
  let skipped = 0;
  for (const [i, a] of ASSETS.entries()) {
    const slug = slugify(a.name);
    const existing = await db.asset.findUnique({ where: { slug }, select: { id: true } });
    if (existing) {
      skipped += 1;
      continue;
    }

    const assetId = cuid();
    const now = new Date(Date.now() - (ASSETS.length - i) * 86400000 * 3);

    // Pull gallery images in order from public/bar -> local public storage.
    const imageRows = [];
    for (const [pIdx] of a.photos.entries()) {
      const { buf, ext, mime } = nextBarImage();
      const filename = `${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
      const key = await storeImage(assetId, filename, buf);
      imageRows.push({
        id: cuid(),
        objectKey: key,
        mimeType: mime,
        width: 1600,
        height: 1600,
        sortOrder: pIdx + 1,
        isPrimary: pIdx === 0,
      });
    }

    const asset = await db.asset.create({
      data: {
        id: assetId,
        name: a.name,
        slug,
        shortDescription: a.desc,
        description: `${a.desc} Optimized GLB preview included; source files available on purchase or free for marked items.`,
        price: a.price,
        currency: "IDR",
        status: "PUBLISHED",
        isFeatured: !!a.featured,
        ownerId: owner.id,
        previewStatus: "READY",
        primaryPreviewType: "IMAGE",
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
        images: { create: imageRows },
        categories: { create: [{ categoryId: categoryIds[a.category] }] },
        tags: { create: a.tags.map((t) => ({ tagId: tagIds[slugify(t)] })).filter((x) => x.tagId) },
        files: {
          create: [
            {
              id: cuid(),
              role: "ORIGINAL",
              provider: "LOCAL",
              bucket: "private",
              objectKey: `assets/${assetId}/original/source.glb`,
              originalFilename: `${slug}.glb`,
              mimeType: "model/gltf-binary",
              extension: "glb",
              sizeBytes: BigInt(2_500_000 + i * 137_000),
              checksum: createHash("sha256").update(assetId).digest("hex"),
              version: 1,
              isDownloadable: true,
            },
            {
              id: cuid(),
              role: "PREVIEW",
              provider: "LOCAL",
              bucket: PUBLIC_BUCKET,
              objectKey: `assets/${assetId}/preview/model-v1.glb`,
              originalFilename: "model-v1.glb",
              mimeType: "model/gltf-binary",
              extension: "glb",
              sizeBytes: BigInt(1_200_000 + i * 91_000),
              checksum: createHash("sha256").update(`${assetId}-preview`).digest("hex"),
              version: 1,
              isDownloadable: false,
            },
            {
              id: cuid(),
              role: "THUMBNAIL",
              provider: "LOCAL",
              bucket: PUBLIC_BUCKET,
              objectKey: imageRows[0]?.objectKey ?? `assets/${assetId}/preview/thumbnail.${imageRows[0]?.objectKey.split(".").pop() ?? "jpg"}`,
              originalFilename: `thumbnail.${imageRows[0]?.objectKey.split(".").pop() ?? "jpg"}`,
              mimeType: imageRows[0]?.mimeType ?? "image/jpeg",
              extension: imageRows[0]?.objectKey.split(".").pop() ?? "jpg",
              sizeBytes: BigInt(70_000),
              version: 1,
              isDownloadable: false,
            },
          ],
        },
      },
    });

    // Pin the primary gallery image (matches primaryPreviewType=IMAGE).
    if (imageRows[0]) {
      await db.asset.update({
        where: { id: asset.id },
        data: { primaryPreviewImageId: imageRows[0].id },
      });
    }

    created += 1;
    console.log(`created: ${a.name} (${a.price === 0 ? "free" : `Rp ${a.price / 100}`}) — ${imageRows.length} images`);
  }

  console.log(`\nDone. created=${created} skipped=${skipped} categories=${Object.keys(categoryIds).length} tags=${Object.keys(tagIds).length}`);
}

main()
  .catch((err) => {
    console.error("seed:demo-catalog failed:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
