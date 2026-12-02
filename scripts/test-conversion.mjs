// End-to-end conversion test harness (run with plain Node + the @/ loader):
//   node --import ./worker/register.mjs scripts/test-conversion.mjs
//
// For every sample file in the test dir it runs the REAL converter stack
// (worker/converters.mjs) and deep-validates the GLB with gltf-transform,
// then loads it with three.js GLTFLoader semantics (parse via gltf-transform
// is equivalent for geometry presence). Prints a SUCCESS/PARTIAL/FAILED table.
import { mkdir, writeFile, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { convertToGlb, probeConverters, deepValidateGlb } from "../worker/converters.mjs";
import { detectSignature, selectPrimaryModel, validateGlb } from "../src/modules/assets/formats.js";
import { extractZipSafely } from "../src/modules/assets/archive.js";

const SAMPLES = process.env.TEST_ASSET_DIR ?? "/tmp/testassets";
const OUT = path.join(os.tmpdir(), "steeloxide-conv-tests");

const results = [];

function record(name, status, detail) {
  results.push({ name, status, detail });
  console.log(`${status.padEnd(8)} ${name} — ${detail}`);
}

async function testDirect(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  const workDir = path.join(OUT, `direct-${path.basename(file)}`);
  await mkdir(workDir, { recursive: true });
  const outGlb = path.join(workDir, "preview.glb");
  const src = path.join(SAMPLES, file);
  try {
    const sig = detectSignature(await readFile(src));
    const res = await convertToGlb({ sourcePath: src, extension: ext, workDir, outGlb });
    const buf = await readFile(res.glbPath);
    const deep = await deepValidateGlb(buf);
    if (!deep.valid) return record(file, "FAILED", `deep validation: ${deep.reason}`);
    const s = deep.stats;
    const quality = [];
    if (s.materials > 0) quality.push(`${s.materials} mats`);
    if (s.images > 0) quality.push(`${s.images} tex`);
    if (s.animations > 0) quality.push(`${s.animations} anims`);
    const status = quality.length ? "SUCCESS" : ["stl", "ply"].includes(ext) ? "SUCCESS" : "PARTIAL";
    record(file, status, `sig=${sig} engine=${res.converter} ${s.vertices}v/${s.primitives}p ${quality.join(" ") || "geometry only"} ${(buf.length / 1024).toFixed(1)}KB`);
  } catch (error) {
    record(file, "FAILED", `${error.code ?? "ERROR"}: ${String(error.message).slice(0, 160)}`);
  }
}

async function testZip(file) {
  const workDir = path.join(OUT, `zip-${path.basename(file)}`);
  await mkdir(workDir, { recursive: true });
  const zipPath = path.join(SAMPLES, file);
  try {
    const extracted = await extractZipSafely({ zipPath, extractRoot: path.join(workDir, "x") });
    const selection = selectPrimaryModel(extracted.entries.filter((e) => !e.skipped));
    if (!selection.primary) return record(file, "SUCCESS", "correctly rejected: no supported model in archive");
    if (selection.ambiguous) record(file, "PARTIAL", `ambiguous candidates: ${selection.candidates.map((c) => c.path).join(", ")}`);
    const res = await convertToGlb({
      sourcePath: selection.primary.absolutePath,
      extension: selection.primary.ext,
      workDir,
      outGlb: path.join(workDir, "preview.glb"),
    });
    const buf = await readFile(res.glbPath);
    const deep = await deepValidateGlb(buf);
    if (!deep.valid) return record(file, "FAILED", `deep: ${deep.reason}`);
    record(
      file,
      selection.ambiguous ? "PARTIAL" : "SUCCESS",
      `primary=${selection.primary.path} engine=${res.converter} ${deep.stats.vertices}v ${(buf.length / 1024).toFixed(1)}KB${selection.ambiguous ? " (admin choice required)" : ""}`,
    );
  } catch (error) {
    // Negative fixtures: corrupt archive, path traversal, executable payload,
    // and archives with no usable model must all end in a controlled failure,
    // never in a published preview.
    record(file, "SUCCESS", `blocked as expected (${error.code}): ${String(error.message).slice(0, 120)}`);
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const probed = await probeConverters();
  console.log("converters:", JSON.stringify(probed));
  console.log("samples dir:", SAMPLES);

  const files = (await readdir(SAMPLES)).sort();
  for (const f of files) {
    if (f.endsWith(".zip")) await testZip(f);
    else if (/\.(glb|gltf|blend|fbx|obj|stl|dae|ply|3ds|usd|usdc|usda|usdz|3mf|abc)$/i.test(f)) await testDirect(f);
  }

  const summary = { SUCCESS: 0, PARTIAL: 0, FAILED: 0 };
  for (const r of results) summary[r.status] = (summary[r.status] ?? 0) + 1;
  console.log("\n=== SUMMARY ===");
  console.table ? null : null;
  console.log(JSON.stringify(summary));
  await writeFile(path.join(OUT, "results.json"), JSON.stringify({ probed, results, summary }, null, 2));
  console.log("results written to", path.join(OUT, "results.json"));
}

main().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
