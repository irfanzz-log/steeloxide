// Debug helper: attach sidecar files (tri.bin, tex2.png, .mtl...) to an asset
// so a .gltf/.obj source with external dependencies can be converted.
// Usage: node --import ./worker/register.mjs scripts/debug-e2e-gltf.mjs <assetId> <file>...
import { db } from "../src/lib/db.js";
import { getStorage, bucketFor, objectKeys } from "../src/modules/storage/storage.factory.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const assetId = process.argv[2];
const files = process.argv.slice(3);
const storage = getStorage();
const bucket = bucketFor("private");

for (const f of files) {
  const body = await readFile(f);
  const rel = path.basename(f);
  const key = objectKeys.extracted(assetId, rel);
  await storage.uploadObject({ bucket, key, body, contentType: "application/octet-stream" });
  await db.assetFile.upsert({
    where: { bucket_objectKey: { bucket, objectKey: key } },
    update: { sizeBytes: BigInt(body.length) },
    create: {
      assetId, role: "EXTRACTED", provider: "LOCAL", bucket, objectKey: key,
      originalFilename: rel, mimeType: "application/octet-stream",
      extension: path.extname(rel).slice(1).toLowerCase(),
      sizeBytes: BigInt(body.length), checksum: createHash("sha256").update(body).digest("hex"),
      isDownloadable: false,
    },
  });
  console.log("attached", rel, "->", key);
}
await db.$disconnect();
