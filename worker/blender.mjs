// Blender conversion helpers for the processing worker.
//
// Every call shells out to Blender in background/headless mode (-b) with a
// generated Python script. Blender writes a single self-contained GLB plus a
// turntable-independent thumbnail, so the web app never depends on the .blend
// internals or on external textures at preview time.

import { spawn } from "node:child_process";
import { access, writeFile } from "node:fs/promises";
import path from "node:path";

const BLENDER_BIN = process.env.BLENDER_BIN || "blender";
const CONVERT_TIMEOUT_MS = Number(process.env.PROCESSING_TIMEOUT_MS ?? 15 * 60 * 1000);

export async function blenderAvailable() {
  const bin = BLENDER_BIN.includes(path.sep) ? BLENDER_BIN : null;
  if (bin) {
    try {
      await access(bin);
      return true;
    } catch {
      return false;
    }
  }
  // Resolve through PATH without spawning a full Blender session.
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", `command -v ${JSON.stringify(BLENDER_BIN)}`], {
      stdio: "ignore",
    });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

function runBlender(args, { cwd, timeoutMs = CONVERT_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(BLENDER_BIN, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timer = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
    };

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 200_000) stdout = stdout.slice(-100_000);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });

    timer = setTimeout(() => {
      child.kill("SIGKILL");
      cleanup();
      reject(Object.assign(new Error("Blender conversion timed out."), { code: "TIME_TIMEOUT" }));
    }, timeoutMs);

    child.on("error", (error) => {
      cleanup();
      reject(Object.assign(error, { code: "BLENDER_SPAWN_FAILED" }));
    });

    child.on("exit", (code) => {
      cleanup();
      if (code === 0) resolve({ stdout, stderr });
      else {
        reject(
          Object.assign(new Error(`Blender exited with code ${code}.`), {
            code: "BLENDER_FAILED",
            stdout,
            stderr,
          }),
        );
      }
    });
  });
}

// Blender 4.x changed the FBX import operator name. Probe both signatures so
// the same script works on 3.x and 4.x installs.
const IMPORT_FBX = `
def import_fbx(path):
    try:
        bpy.ops.import_scene.fbx(filepath=path, use_custom_normals=True)
    except TypeError:
        bpy.ops.import_scene.fbx(filepath=path)
`;

const IMPORT_OBJ = `
def import_obj(path):
    if hasattr(bpy.ops.wm, "obj_import"):
        bpy.ops.wm.obj_import(filepath=path)
    else:
        bpy.ops.import_scene.obj(filepath=path)
`;

function buildScript({ sourcePath, outGlb, outThumb, extension }) {
  const importer = {
    blend: `bpy.ops.wm.open_mainfile(filepath=SOURCE)`,
    fbx: `import_fbx(SOURCE)`,
    obj: `import_obj(SOURCE)`,
    glb: `bpy.ops.import_scene.gltf(filepath=SOURCE)`,
    gltf: `bpy.ops.import_scene.gltf(filepath=SOURCE)`,
  }[extension];

  if (!importer) throw new Error(`No Blender importer for .${extension}`);

  return `
import bpy, sys, os, math
from mathutils import Vector

SOURCE = ${JSON.stringify(sourcePath)}
OUT_GLB = ${JSON.stringify(outGlb)}
OUT_THUMB = ${JSON.stringify(outThumb)}

${IMPORT_FBX}
${IMPORT_OBJ}

# Start from an empty scene so imported data is the only content.
bpy.ops.wm.read_factory_settings(use_empty=True)
${importer}

# --- normalize: select all meshes, frame them, export ---------------------------------
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    print("STEELOXIDE_ERROR: no mesh objects found", file=sys.stderr)
    sys.exit(3)

for obj in bpy.context.scene.objects:
    obj.select_set(obj.type in {"MESH", "ARMATURE"})

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_texcoords=True,
    export_normals=True,
)

# --- thumbnail: camera + light + render ----------------------------------------------
scene = bpy.context.scene

# Bounding box of all meshes in world space.
corners = []
for obj in meshes:
    for corner in obj.bound_box:
        corners.append(obj.matrix_world @ Vector(corner))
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

scene.render.engine = "BLENDER_EEVEE_NEXT" if hasattr(bpy.types, "RenderEngine") else "BLENDER_EEVEE"
try:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1024
scene.render.resolution_y = 768
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = OUT_THUMB
bpy.ops.render.render(write_still=True)

print("STEELOXIDE_OK")
`;
}

/**
 * Convert a source model into a self-contained GLB + PNG thumbnail.
 * Returns { glbPath, thumbPath, log } or throws with a machine-readable code.
 */
export async function convertToGlb({ sourcePath, workDir, extension }) {
  const outGlb = path.join(workDir, "preview.glb");
  const outThumb = path.join(workDir, "thumbnail.png");
  const scriptPath = path.join(workDir, "convert.py");

  await writeFile(scriptPath, buildScript({ sourcePath, outGlb, outThumb, extension }), "utf8");

  try {
    const { stdout, stderr } = await runBlender(
      ["--background", "--factory-startup", "--python", scriptPath],
      { cwd: workDir },
    );
    if (!stdout.includes("STEELOXIDE_OK")) {
      throw Object.assign(new Error("Blender finished without the success marker."), {
        code: "BLENDER_INCOMPLETE",
        stderr,
      });
    }
    await access(outGlb);
    await access(outThumb);
    return { glbPath: outGlb, thumbPath: outThumb, log: stdout.slice(-4000) };
  } catch (error) {
    if (error.code === "ENOENT") {
      throw Object.assign(new Error("Blender binary not found."), { code: "BLENDER_UNAVAILABLE" });
    }
    throw error;
  }
}

/**
 * Unpack a .blend archive: extract the model + textures into workDir and return
 * the path of the primary .blend file to open.
 */
export async function extractArchive({ zipPath, workDir, maxEntries, maxBytes }) {
  const unzipper = await import("unzipper");
  const directory = await unzipper.Open.file(zipPath);

  if (directory.files.length > maxEntries) {
    throw Object.assign(new Error(`Archive has more than ${maxEntries} entries.`), {
      code: "ZIP_TOO_MANY_FILES",
    });
  }

  let total = 0;
  let primary = null;
  const extracted = [];

  for (const entry of directory.files) {
    const name = entry.path;
    if (name.startsWith("__MACOSX/") || name.endsWith(".DS_Store")) continue;

    const normalized = path.posix.normalize(name.replaceAll("\\", "/"));
    if (normalized.startsWith("..") || path.posix.isAbsolute(normalized)) {
      throw Object.assign(new Error("Archive contains unsafe paths."), { code: "ZIP_PATH_TRAVERSAL" });
    }
    const mode = (entry.externalFileAttributes ?? 0) >>> 16;
    if ((mode & 0o170000) === 0o120000) {
      throw Object.assign(new Error("Archive contains symbolic links."), { code: "ZIP_SYMLINK" });
    }
    if (entry.type === "Directory") continue;

    total += entry.uncompressedSize ?? 0;
    if (total > maxBytes) {
      throw Object.assign(new Error("Extracted archive would exceed the size limit."), {
        code: "ZIP_TOO_LARGE",
      });
    }

    const destination = path.join(workDir, "extracted", normalized);
    if (!destination.startsWith(path.join(workDir, "extracted") + path.sep)) {
      throw Object.assign(new Error("Archive entry escapes the work directory."), {
        code: "ZIP_PATH_TRAVERSAL",
      });
    }

    const { mkdir, writeFile: write } = await import("node:fs/promises");
    await mkdir(path.dirname(destination), { recursive: true });
    await write(destination, await entry.buffer());
    extracted.push(destination);

    const ext = path.posix.extname(normalized).slice(1).toLowerCase();
    if (!primary && ["blend", "fbx", "obj", "glb", "gltf"].includes(ext)) primary = destination;
  }

  if (!primary) {
    throw Object.assign(new Error("Archive contains no convertible model file."), {
      code: "NO_MODEL_IN_ARCHIVE",
    });
  }

  const extension = path.extname(primary).slice(1).toLowerCase();
  return { primaryPath: primary, extension, entries: extracted.length, bytes: total };
}

export { BLENDER_BIN };
