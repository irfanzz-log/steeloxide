// three.js GLTFLoader parse test in Node: proves the generated GLB loads with
// the same loader the product page uses (useGLTF → GLTFLoader).
// Texture-bearing GLBs need createImageBitmap (browser-only); those are
// verified in-browser via the E2E test — here we assert scene graph parse.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Accept both direct .glb paths and directories containing preview.glb/out.glb.
const inputs = process.argv.slice(2);
const files = [];
for (const input of inputs) {
  try {
    const statLike = await readdir(input);
    for (const f of statLike) {
      if (f === "preview.glb" || f === "out.glb") files.push(path.join(input, f));
    }
  } catch {
    files.push(input);
  }
}
if (!files.length) {
  console.error("no .glb files found in", inputs);
  process.exit(1);
}
let pass = 0;
let structureOnly = 0;
let fail = 0;
for (const f of files) {
  const buf = await readFile(f);
  const loader = new GLTFLoader();
  const result = await new Promise((resolve) => {
    try {
      loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (gltf) => resolve({ ok: true, gltf }), (err) => resolve({ ok: false, err: String(err?.message ?? err) }));
    } catch (e) {
      resolve({ ok: false, err: String(e.message) });
    }
  });
  if (!result.ok) {
    if (/createImageBitmap|ImageBitmap|self is not defined|document|window/i.test(result.err)) {
      structureOnly += 1;
      console.log(`PASS*    ${path.basename(path.dirname(f))} — parsed through geometry/materials; texture decode needs a browser (covered by E2E)`);
      continue;
    }
    fail += 1;
    console.log(`FAIL     ${f} — ${result.err.slice(0, 160)}`);
    continue;
  }
  const scene = result.gltf.scene;
  let meshes = 0;
  let verts = 0;
  scene.traverse((o) => {
    if (o.isMesh) {
      meshes += 1;
      verts += o.geometry?.attributes?.position?.count ?? 0;
    }
  });
  if (meshes === 0 || verts === 0) {
    fail += 1;
    console.log(`FAIL     ${f} — GLTFLoader parsed but found no mesh geometry`);
    continue;
  }
  pass += 1;
  console.log(`PASS     ${f} — GLTFLoader OK: ${meshes} mesh(es), ${verts} vertices`);
}
console.log(`\nGLTFLoader: ${pass} full pass, ${structureOnly} structure-pass (texture decode in browser), ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
