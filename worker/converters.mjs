// Universal 3D → GLB conversion engine for the processing worker.
//
// Engine routing per source format (see CONVERSION_SUPPORT in
// src/modules/assets/formats.js):
//   glb        → passthrough, deep-validated with gltf-transform
//   gltf       → Blender re-export to self-contained GLB (embeds buffers/textures)
//   blend      → Blender headless open + GLB export (richest fidelity)
//   fbx        → FBX2glTF (best material/animation fidelity), fallback Blender, fallback assimp
//   obj        → Blender (loads sibling .mtl/.textures relative to the model), fallback assimp
//   stl        → Blender STL importer (binary+ascii), fallback assimp
//   dae/3ds/ply/abc → assimp, fallback Blender
//   usd/usdc/usda → Blender USD importer if built in, else assimp; usdz unzipped first
//   3mf        → ZIP container; model3d/model.model extracted and converted via assimp
//
// Every external process is spawned WITHOUT a shell (argv array only), in the
// job work dir, with a hard timeout (SIGKILL), an address-space limit via
// prlimit, and a minimal environment. Output GLB is deep-validated
// (gltf-transform parse + non-empty mesh check), not just magic-byte checked.

import { spawn } from "node:child_process";
import { access, writeFile, readFile, mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { validateGlb, detectSignature } from "../src/modules/assets/formats.js";

const BLENDER_BIN = process.env.BLENDER_BIN || "blender";
const ASSIMP_BIN = process.env.ASSIMP_BIN || "assimp";
const FBX2GLTF_BIN = process.env.FBX2GLTF_BIN || "FBX2glTF";
const USDCONVERT_BIN = process.env.USDCONVERT_BIN || "usdconvert";
const TIMEOUT_MS = Number(process.env.PROCESSING_TIMEOUT_MS ?? 15 * 60 * 1000);
const MEMORY_LIMIT_BYTES = Number(
  process.env.PROCESSING_MEMORY_LIMIT_BYTES ?? 6 * 1024 * 1024 * 1024,
);
const PRLIMIT_BIN = process.env.PRLIMIT_BIN || "prlimit";

// Resolve a binary: absolute path if it exists, otherwise look it up on PATH.
// Never interpolate user-controlled data into a command string.
async function which(bin) {
  if (bin.includes("/")) {
    try {
      await access(bin);
      return bin;
    } catch {
      return null;
    }
  }
  const dirs = (process.env.PATH ?? "").split(path.delimiter);
  for (const dir of dirs) {
    const candidate = path.join(dir, bin);
    try {
      await access(candidate);
      return candidate;
    } catch {
      /* next */
    }
  }
  return null;
}

export async function probeConverters() {
  const [blender, assimp, fbx2gltf, usdconvert, prlimit] = await Promise.all([
    which(BLENDER_BIN),
    which(ASSIMP_BIN),
    which(FBX2GLTF_BIN),
    which(USDCONVERT_BIN),
    which(PRLIMIT_BIN),
  ]);
  return { blender, assimp, fbx2gltf, usdconvert, prlimit };
}

/**
 * Run an external command with timeout + memory limit, no shell.
 * argv must be an array of strings; values are passed verbatim to execvp.
 */
export function runCommand(argv, { cwd, timeoutMs = TIMEOUT_MS, memoryLimitBytes = MEMORY_LIMIT_BYTES, prlimitBin = null, env } = {}) {
  return new Promise((resolve, reject) => {
    const finalArgv =
      prlimitBin && memoryLimitBytes > 0
        ? [prlimitBin, `--as=${memoryLimitBytes}`, "--", ...argv]
        : argv;

    const child = spawn(finalArgv[0], finalArgv.slice(1), {
      cwd,
      env: env ?? { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp", LANG: "C.UTF-8" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const cap = (s, chunk) => (s.length > 400_000 ? s.slice(-200_000) + chunk.toString() : s + chunk.toString());
    child.stdout.on("data", (c) => (stdout = cap(stdout, c)));
    child.stderr.on("data", (c) => (stderr = cap(stderr, c)));

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(Object.assign(new Error(`Converter timed out after ${Math.round(timeoutMs / 1000)}s.`), { code: "CONVERT_TIMEOUT" }));
    }, timeoutMs);

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(Object.assign(error, { code: "CONVERTER_SPAWN_FAILED" }));
    });
    child.on("exit", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else {
        reject(
          Object.assign(new Error(`${path.basename(String(argv[0]))} exited with ${signal ?? `code ${code}`}.`), {
            code: "CONVERTER_FAILED",
            stdout: stdout.slice(-2000),
            stderr: stderr.slice(-2000),
          }),
        );
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Deep GLB validation via gltf-transform (parses JSON chunk + BIN chunk,
// verifies accessors and requires at least one non-empty mesh).
// ---------------------------------------------------------------------------

let _io = null;
async function glbIO() {
  if (!_io) {
    const [{ NodeIO }, extensions] = await Promise.all([
      import("@gltf-transform/core"),
      import("@gltf-transform/extensions"),
    ]);
    const io = new NodeIO();
    io.registerExtensions(extensions.ALL_EXTENSIONS);
    // Optional Draco decoding: only wired when the wasm assets resolve
    // (they live inside the draco3dgltf package; missing them must never
    // block non-Draco files).
    try {
      const draco = await import("draco3dgltf");
      // createDecoderModule() loads the wasm from the package dir in Node;
      // older NodeIO builds look for draco_decoder.wasm which this package
      // names draco_decoder_gltf.wasm — point dependencies at the module
      // objects directly instead of relying on path conventions.
      const decoder = await draco.createDecoderModule();
      io.registerDependencies({ "draco3d.decoder": decoder });
    } catch { /* Draco decode unavailable — fine for non-Draco GLBs */ }
    _io = io;
  }
  return _io;
}

/**
 * Parse a GLB with gltf-transform and verify it actually contains geometry.
 * Returns { valid, reason?, stats? }.
 */
export async function deepValidateGlb(buffer) {
  const magic = validateGlb(buffer);
  if (!magic.valid) return magic;
  try {
    const io = await glbIO();
    const doc = await io.readBinary(new Uint8Array(buffer));
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
    const meshes = doc.getRoot().listMeshes();
    const animations = doc.getRoot().listAnimations();
    let primCount = 0;
    let vertexCount = 0;
    let hasIndices = false;
    for (const mesh of meshes) {
      for (const prim of mesh.listPrimitives()) {
        primCount += 1;
        const pos = prim.getAttribute("POSITION");
        if (pos) vertexCount += pos.getCount();
        if (prim.getIndices()) hasIndices = true;
      }
    }
    const images = doc.getRoot().listTextures().length;
    const materials = doc.getRoot().listMaterials().length;
    if (primCount === 0 || vertexCount === 0) {
      return { valid: false, reason: "GLB parses but contains no mesh primitives with vertices (empty scene)." };
    }
    return {
      valid: true,
      stats: {
        meshes: meshes.length,
        primitives: primCount,
        vertices: vertexCount,
        indexed: hasIndices,
        nodes: scene ? scene.listChildren().length : 0,
        animations: animations.length,
        materials,
        images,
      },
    };
  } catch (error) {
    return { valid: false, reason: `gltf-transform parse failed: ${error.message?.slice(0, 300)}` };
  }
}

/**
 * Optional optimization pass: dedup + prune + weld light. Non-destructive;
 * skipped on any error (quality first).
 */
export async function optimizeGlb(buffer, { maxBytes = Number(process.env.GLTF_OPTIMIZE_MAX_BYTES ?? 100 * 1024 * 1024) } = {}) {
  if (buffer.length > maxBytes) return { buffer, optimized: false, reason: "too large to optimize safely" };
  try {
    const io = await glbIO();
    const { weld, dedup, prune } = await import("@gltf-transform/functions");
    const doc = await io.readBinary(new Uint8Array(buffer));
    await doc.transform(weld({ tolerance: 0.0001 }), dedup(), prune());
    const out = Buffer.from(await io.writeBinary(doc));
    // Never accept an optimization that broke the file.
    const check = await deepValidateGlb(out);
    if (!check.valid) return { buffer, optimized: false, reason: `optimization produced invalid GLB (${check.reason})` };
    if (out.length >= buffer.length) return { buffer, optimized: false, reason: "no size gain" };
    return { buffer: out, optimized: true, before: buffer.length, after: out.length };
  } catch (error) {
    return { buffer, optimized: false, reason: error.message?.slice(0, 200) };
  }
}

// ---------------------------------------------------------------------------
// Blender headless conversion
// ---------------------------------------------------------------------------

/**
 * Reliably check whether a Blender build exposes a given importer operator.
 * hasattr() on bpy.ops does NOT reflect addons that are present but disabled,
 * so probe by actually enumerating the operator idnames in a subprocess.
 */
async function probeBlenderImporter(blenderBin, opName, space, workDir, timeoutMs, memoryLimitBytes, prlimitBin) {
  if (!blenderBin) return false;
  const scriptPath = path.join(workDir, "probe-import.py");
  const script = `
import bpy
ids = [o.identifier for o in dir(bpy.ops.${space}) if hasattr(bpy.ops.${space}, o)]
search = ${JSON.stringify(opName)}
found = any(search in i for i in ids) or hasattr(bpy.ops.${space}, search)
print("PROBE_RESULT", "YES" if found else "NO")
`;
  try {
    await writeFile(scriptPath, script, "utf8");
    const { stdout } = await runCommand(
      [blenderBin, "--background", "--factory-startup", "--python", scriptPath],
      { cwd: workDir, timeoutMs: Math.min(timeoutMs ?? TIMEOUT_MS, 60_000), memoryLimitBytes: Math.min(memoryLimitBytes ?? MEMORY_LIMIT_BYTES, 2 * 1024 ** 3), prlimitBin },
    );
    return /PROBE_RESULT YES/.test(stdout);
  } catch {
    return false;
  }
}

const BLENDER_IMPORTERS = `
def import_model(src, ext):
    ext = ext.lower()
    if ext == "blend":
        bpy.ops.wm.open_mainfile(filepath=src)
    elif ext == "fbx":
        bpy.ops.import_scene.fbx(filepath=src, use_custom_normals=True)
    elif ext == "obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=src)
        else:
            bpy.ops.import_scene.obj(filepath=src)
    elif ext == "stl":
        if hasattr(bpy.ops.wm, "stl_import"):
            bpy.ops.wm.stl_import(filepath=src)
        else:
            bpy.ops.import_mesh.stl(filepath=src)
    elif ext in ("glb", "gltf"):
        bpy.ops.import_scene.gltf(filepath=src)
    elif ext in ("usd", "usdc", "usda"):
        if hasattr(bpy.ops.wm, "usd_import"):
            bpy.ops.wm.usd_import(filepath=src)
        elif hasattr(bpy.ops.import_scene, "usd"):
            bpy.ops.import_scene.usd(filepath=src)
        else:
            raise RuntimeError("This Blender build has no USD importer.")
    elif ext == "dae":
        bpy.ops.wm.collada_import(filepath=src)
    elif ext == "ply":
        if hasattr(bpy.ops.wm, "ply_import"):
            bpy.ops.wm.ply_import(filepath=src)
        else:
            bpy.ops.import_mesh.ply(filepath=src)
    elif ext == "3ds":
        bpy.ops.import_scene.max3ds(filepath=src)
    elif ext == "3mf":
        if hasattr(bpy.ops.import_mesh, "threemf"):
            bpy.ops.import_mesh.threemf(filepath=src)
        else:
            raise RuntimeError("This Blender build has no 3MF importer.")
    elif ext == "abc":
        if hasattr(bpy.ops.wm, "alembic_import"):
            bpy.ops.wm.alembic_import(filepath=src)
        else:
            raise RuntimeError("This Blender build has no Alembic importer.")
    else:
        raise RuntimeError("No Blender importer for ." + ext)
`;

/**
 * Build the Blender python script. The script:
 *  - starts from an empty scene
 *  - imports the model (cwd-relative sidecar files like .mtl resolve because
 *    Blender resolves them relative to the source file path)
 *  - fails hard (exit 3) when no mesh exists
 *  - exports a self-contained GLB (textures embedded, yup, animations on)
 *  - optionally renders a thumbnail PNG with a fitted camera + lights
 */
function buildBlenderScript({ sourcePath, outGlb, outThumb, extension, wantThumb }) {
  return `
import bpy, sys, os
from mathutils import Vector

SOURCE = ${JSON.stringify(sourcePath)}
EXT = ${JSON.stringify(extension)}
OUT_GLB = ${JSON.stringify(outGlb)}
OUT_THUMB = ${JSON.stringify(outThumb)}
WANT_THUMB = ${wantThumb ? "True" : "False"}

${BLENDER_IMPORTERS}

bpy.ops.wm.read_factory_settings(use_empty=True)
import_model(SOURCE, EXT)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    print("STEELOXIDE_ERROR: no mesh objects found", file=sys.stderr)
    sys.exit(3)

for obj in bpy.context.scene.objects:
    obj.select_set(obj.type in {"MESH", "ARMATURE", "EMPTY", "CAMERA", "LIGHT"})

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_animations=True,
    export_skins=True,
    export_morph=True,
)

if WANT_THUMB:
    scene = bpy.context.scene
    corners = []
    for obj in meshes:
        for corner in obj.bound_box:
            corners.append(obj.matrix_world @ Vector(corner))
    if corners:
        min_v = Vector((min(c.x for c in corners), min(c.y for c in corners), min(c.z for c in corners)))
        max_v = Vector((max(c.x for c in corners), max(c.y for c in corners), max(c.z for c in corners)))
        center = (min_v + max_v) / 2
        size = max((max_v - min_v).length, 0.001)

        cam_data = bpy.data.cameras.new("SO_Cam")
        cam = bpy.data.objects.new("SO_Cam", cam_data)
        scene.collection.objects.link(cam)
        cam.location = center + Vector((size * 1.0, -size * 1.0, size * 0.75))
        direction = center - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.camera = cam

        key = bpy.data.objects.new("SO_Key", bpy.data.lights.new("SO_Key", type="AREA"))
        key.data.energy = 600
        key.data.size = size
        key.location = center + Vector((size, -size, size * 1.5))
        scene.collection.objects.link(key)

        fill = bpy.data.objects.new("SO_Fill", bpy.data.lights.new("SO_Fill", type="AREA"))
        fill.data.energy = 250
        fill.data.size = size
        fill.location = center + Vector((-size, -size * 0.5, size * 0.5))
        scene.collection.objects.link(fill)

        world = bpy.data.worlds.new("SO_World")
        world.use_nodes = True
        world.node_tree.nodes["Background"].inputs[0].default_value = (0.043, 0.051, 0.063, 1)
        scene.world = world

        for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
            try:
                scene.render.engine = engine
                break
            except TypeError:
                continue
        scene.render.resolution_x = 1024
        scene.render.resolution_y = 768
        scene.render.film_transparent = True
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = OUT_THUMB
        bpy.ops.render.render(write_still=True)

print("STEELOXIDE_OK")
`;
}

async function convertWithBlender({ blenderBin, sourcePath, extension, workDir, outGlb, outThumb, wantThumb, timeoutMs, memoryLimitBytes, prlimitBin }) {
  const scriptPath = path.join(workDir, "convert.py");
  await writeFile(
    scriptPath,
    buildBlenderScript({ sourcePath, outGlb, outThumb, extension, wantThumb }),
    "utf8",
  );
  const { stdout, stderr } = await runCommand(
    [blenderBin, "--background", "--factory-startup", "--python", scriptPath],
    { cwd: workDir, timeoutMs, memoryLimitBytes, prlimitBin },
  );
  if (!stdout.includes("STEELOXIDE_OK")) {
    throw Object.assign(new Error("Blender finished without the success marker."), {
      code: "CONVERTER_INCOMPLETE",
      stderr: stderr.slice(-2000),
    });
  }
  return { log: stdout.slice(-4000) };
}

// ---------------------------------------------------------------------------
// assimp CLI
// ---------------------------------------------------------------------------

async function convertWithAssimp({ assimpBin, sourcePath, outGlb, workDir, timeoutMs, memoryLimitBytes, prlimitBin }) {
  await runCommand([assimpBin, "export", sourcePath, outGlb, "glb2"], {
    cwd: workDir,
    timeoutMs,
    memoryLimitBytes,
    prlimitBin,
  });
  return { log: "assimp export ok" };
}

// ---------------------------------------------------------------------------
// FBX2glTF (dedicated FBX → glTF pipeline, best fidelity for FBX)
// ---------------------------------------------------------------------------

async function convertWithFbx2gltf({ fbx2gltfBin, sourcePath, outGlb, workDir, timeoutMs, memoryLimitBytes, prlimitBin }) {
  const outGltf = path.join(workDir, "fbx2gltf.gltf");
  await runCommand(
    [fbx2gltfBin, "--binary", "--keep-attribute", "fbx", "--input", sourcePath, "--output", outGltf],
    { cwd: workDir, timeoutMs, memoryLimitBytes, prlimitBin },
  );
  // FBX2glTF --binary emits .glb next to the .gltf path when output ends .glb;
  // to stay explicit, ask for .glb directly.
  return { log: "FBX2glTF ok", glbPath: outGlb };
}

async function convertFbxWithFbx2gltf({ fbx2gltfBin, sourcePath, outGlb, workDir, timeoutMs, memoryLimitBytes, prlimitBin }) {
  await runCommand(
    [fbx2gltfBin, "--binary", "--input", sourcePath, "--output", outGlb],
    { cwd: path.dirname(sourcePath), timeoutMs, memoryLimitBytes, prlimitBin },
  );
  return { log: "FBX2glTF --binary ok" };
}

// ---------------------------------------------------------------------------
// USD / USDZ
// ---------------------------------------------------------------------------

async function convertUsd({ usdconvertBin, blenderBin, assimpBin, sourcePath, extension, workDir, outGlb, timeoutMs, memoryLimitBytes, prlimitBin }) {
  let ext = extension;
  let src = sourcePath;

  if (ext === "usdz") {
    const { extractZipSafely } = await import("../src/modules/assets/archive.js");
    const { entries } = await extractZipSafely({
      zipPath: src,
      extractRoot: path.join(workDir, "usdz"),
      maxTotalBytes: Number(process.env.ZIP_MAX_TOTAL_BYTES ?? 4 * 1024 * 1024 * 1024),
    });
    const usdEntry = entries.find((e) => ["usd", "usdc", "usda"].includes(e.ext) && !e.skipped);
    if (!usdEntry) {
      throw Object.assign(new Error("USDZ archive contains no USD layer."), { code: "NO_MODEL_IN_ARCHIVE" });
    }
    src = usdEntry.absolutePath;
    ext = usdEntry.ext;
  }

  if (usdconvertBin) {
    const stage = path.join(workDir, `stage.${ext === "usda" ? "usda" : "usdc"}`);
    await runCommand([usdconvertBin, src, stage], { cwd: workDir, timeoutMs, memoryLimitBytes, prlimitBin });
    src = stage;
    ext = path.extname(stage).slice(1);
  }

  if (blenderBin) {
    return convertWithBlender({
      blenderBin, sourcePath: src, extension: ext, workDir,
      outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false,
      timeoutMs, memoryLimitBytes, prlimitBin,
    });
  }
  if (assimpBin) {
    return convertWithAssimp({ assimpBin, sourcePath: src, outGlb, workDir, timeoutMs, memoryLimitBytes, prlimitBin });
  }
  throw Object.assign(new Error("No USD-capable converter available (need Blender-with-USD or assimp)."), {
    code: "USD_CONVERTER_UNAVAILABLE",
  });
}

// ---------------------------------------------------------------------------
// 3MF (ZIP container holding model.model XML + textures)
// ---------------------------------------------------------------------------

async function convert3mf({ assimpBin, blenderBin, sourcePath, workDir, outGlb, timeoutMs, memoryLimitBytes, prlimitBin }) {
  const { extractZipSafely } = await import("../src/modules/assets/archive.js");
  const { entries } = await extractZipSafely({
    zipPath: sourcePath,
    extractRoot: path.join(workDir, "3mf"),
    maxTotalBytes: Number(process.env.ZIP_MAX_TOTAL_BYTES ?? 4 * 1024 * 1024 * 1024),
  });
  const modelEntry =
    entries.find((e) => /\/model\.model$/i.test(e.path) && !e.skipped) ??
    entries.find((e) => e.path.toLowerCase().endsWith(".model") && !e.skipped);
  if (!modelEntry) {
    throw Object.assign(new Error("3MF package contains no model.model."), { code: "NO_MODEL_IN_ARCHIVE" });
  }
  // assimp's 3MF reader expects the OPC ZIP package itself (with the real
  // .3mf extension — it has no reader for a bare .model XML file). Copy the
  // source package under a .3mf name in the work dir.
  const modelPath = path.join(workDir, "model.3mf");
  await writeFile(modelPath, await readFile(sourcePath));
  const blenderHas3mf = await probeBlenderImporter(blenderBin, "threemf", "import_mesh", workDir, timeoutMs, memoryLimitBytes, prlimitBin);
  if (assimpBin) {
    return convertWithAssimp({ assimpBin, sourcePath: modelPath, outGlb, workDir, timeoutMs, memoryLimitBytes, prlimitBin });
  }
  if (blenderBin && blenderHas3mf) {
    return convertWithBlender({
      blenderBin, sourcePath: modelPath, extension: "3mf", workDir,
      outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false,
      timeoutMs, memoryLimitBytes, prlimitBin,
    });
  }
  throw Object.assign(new Error("3MF conversion needs assimp (or Blender with the 3MF import addon)."), { code: "CONVERTER_UNAVAILABLE" });
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

/**
 * Convert a model file to GLB. Throws { code } on failure.
 * Returns { glbPath, converter, log, glbBytes, stats }.
 * The returned file at outGlb is deep-validated before this returns.
 */
export async function convertToGlb({ sourcePath, extension, workDir, outGlb, converters, timeoutMs, memoryLimitBytes }) {
  const ext = extension.toLowerCase();
  const c = converters ?? (await probeConverters());
  const limits = { timeoutMs, memoryLimitBytes, prlimitBin: c.prlimit };

  const engines = [];
  const tryEngine = async (name, fn) => {
    engines.push(name);
    const result = await fn();
    const buf = await readFile(outGlb).catch(() => null);
    if (!buf) throw Object.assign(new Error(`${name} produced no GLB output file.`), { code: "CONVERTER_NO_OUTPUT" });
    const deep = await deepValidateGlb(buf);
    if (!deep.valid) {
      throw Object.assign(new Error(`${name} output failed deep GLB validation: ${deep.reason}`), {
        code: "INVALID_CONVERSION_OUTPUT",
        engine: name,
      });
    }
    return { glbPath: outGlb, converter: name, log: result.log ?? "", glbBytes: buf.length, stats: deep.stats };
  };

  switch (ext) {
    case "glb":
    case "gltf": {
      if (ext === "glb") {
        const buf = await readFile(sourcePath);
        const deep = await deepValidateGlb(buf);
        if (!deep.valid) throw Object.assign(new Error(`Source GLB failed validation: ${deep.reason}`), { code: "INVALID_GLTF" });
        await writeFile(outGlb, buf);
        return { glbPath: outGlb, converter: "passthrough", log: "validated source GLB", glbBytes: buf.length, stats: deep.stats };
      }
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      throw Object.assign(new Error(".gltf needs Blender or assimp to become a self-contained GLB."), { code: "CONVERTER_UNAVAILABLE" });
    }
    case "blend":
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      throw Object.assign(new Error(".blend needs Blender."), { code: "CONVERTER_UNAVAILABLE" });
    case "fbx":
      if (c.fbx2gltf) {
        try {
          return await tryEngine("fbx2gltf", () => convertFbxWithFbx2gltf({ fbx2gltfBin: c.fbx2gltf, sourcePath, outGlb, workDir, ...limits }));
        } catch (error) {
          if (error.code !== "CONVERTER_FAILED" && error.code !== "INVALID_CONVERSION_OUTPUT" && error.code !== "CONVERTER_NO_OUTPUT") throw error;
          // fall through to Blender
        }
      }
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      throw Object.assign(new Error(".fbx needs FBX2glTF, Blender or assimp."), { code: "CONVERTER_UNAVAILABLE" });
    case "obj":
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      throw Object.assign(new Error(".obj needs Blender or assimp."), { code: "CONVERTER_UNAVAILABLE" });
    case "stl":
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      throw Object.assign(new Error(".stl needs Blender or assimp."), { code: "CONVERTER_UNAVAILABLE" });
    case "dae":
    case "3ds":
    case "ply":
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      throw Object.assign(new Error(`.${ext} needs assimp or Blender.`), { code: "CONVERTER_UNAVAILABLE" });
    case "abc":
      // Alembic readers are often absent from assimp builds; Blender's
      // native Alembic importer is the reliable path here.
      if (c.blender) return tryEngine("blender", () => convertWithBlender({ blenderBin: c.blender, sourcePath, extension: ext, workDir, outGlb, outThumb: path.join(workDir, "thumbnail.png"), wantThumb: false, ...limits }));
      if (c.assimp) return tryEngine("assimp", () => convertWithAssimp({ assimpBin: c.assimp, sourcePath, outGlb, workDir, ...limits }));
      throw Object.assign(new Error(`.${ext} needs Blender or assimp.`), { code: "CONVERTER_UNAVAILABLE" });
    case "usd":
    case "usdc":
    case "usda":
    case "usdz":
      return tryEngine("usd", () => convertUsd({ usdconvertBin: c.usdconvert, blenderBin: c.blender, assimpBin: c.assimp, sourcePath, extension: ext, workDir, outGlb, ...limits }));
    case "3mf":
      if (c.assimp || c.blender) return tryEngine("assimp-3mf", () => convert3mf({ assimpBin: c.assimp, blenderBin: c.blender, sourcePath, workDir, outGlb, ...limits }));
      throw Object.assign(new Error(".3mf needs assimp or Blender."), { code: "CONVERTER_UNAVAILABLE" });
    default:
      throw Object.assign(new Error(`Unsupported format .${ext}.`), { code: "UNSUPPORTED_FORMAT" });
  }
}

/**
 * Render a PNG thumbnail from a GLB using Blender. Returns the path, or null
 * when Blender is unavailable / rendering fails (caller falls back to an
 * archive image).
 */
export async function renderThumbnail({ glbPath, workDir, outPng, converters, timeoutMs, memoryLimitBytes }) {
  const c = converters ?? (await probeConverters());
  if (!c.blender) return null;
  const scriptPath = path.join(workDir, "thumb.py");
  await writeFile(
    scriptPath,
    buildBlenderScript({ sourcePath: glbPath, outGlb: path.join(workDir, "noop.glb"), outThumb: outPng, extension: "glb", wantThumb: true }),
    "utf8",
  );
  try {
    await runCommand(
      [c.blender, "--background", "--factory-startup", "--python", scriptPath],
      { cwd: workDir, timeoutMs: Math.min(timeoutMs ?? TIMEOUT_MS, 5 * 60 * 1000), memoryLimitBytes, prlimitBin: c.prlimit },
    );
  } catch {
    return null;
  }
  try {
    await access(outPng);
    return outPng;
  } catch {
    return null;
  }
}

export { TIMEOUT_MS, MEMORY_LIMIT_BYTES };
