// Universal 3D format registry + content-based signature detection + deep GLB
// validation helpers.
//
// Shared by the web process (upload validation) and the worker (identification).
// Everything here is pure data + buffer inspection — no Node APIs beyond Buffer,
// so it is safe to import from both Next.js and plain Node (worker/).

/** Model formats that can become a browser GLB preview. */
export const MODEL_EXTENSIONS = new Set([
  "glb", "gltf", "blend", "fbx", "obj", "stl", "dae", "3ds", "ply", "abc",
  "usd", "usdc", "usda", "usdz", "3mf",
]);

/** Archive formats that get extracted before detection. */
export const ARCHIVE_EXTENSIONS = new Set(["zip"]);

/** Everything the upload endpoint accepts as a single admin upload. */
export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  ...MODEL_EXTENSIONS,
  ...ARCHIVE_EXTENSIONS,
]);

/** Material / texture sidecars that travel with models (esp. inside ZIPs). */
export const SUPPORT_EXTENSIONS = new Set([
  "mtl", // Wavefront material
  "png", "jpg", "jpeg", "tga", "tif", "tiff", "webp", "exr", "hdr", "ktx2", "dds", "bmp",
]);

/** Extensions that are never extracted as runnable and never treated as content. */
export const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "com", "scr", "msi", "msp", "mst", "dll", "so", "dylib", "app",
  "dmg", "pkg", "deb", "rpm", "jar", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf",
  "hta", "cpl", "pif", "lnk", "sh", "bash", "zsh", "py", "pyc", "rb", "pl", "cgi",
  "svg", // scripts can hide inside SVG
]);

export const MIME_BY_EXTENSION = {
  glb: ["model/gltf-binary", "application/octet-stream", ""],
  gltf: ["model/gltf+json", "application/json", "text/plain", "application/octet-stream", ""],
  blend: ["application/octet-stream", "application/x-blender", ""],
  fbx: ["application/octet-stream", "application/x-fbx", "model/vnd.fbx", ""],
  obj: ["text/plain", "application/octet-stream", "model/obj", ""],
  mtl: ["text/plain", "application/octet-stream", ""],
  stl: ["application/octet-stream", "model/stl", "application/vnd.ms-pki.stl", ""],
  dae: ["model/vnd.collada+xml", "application/xml", "text/xml", "application/octet-stream", ""],
  "3ds": ["application/octet-stream", "image/x-3ds", ""],
  ply: ["application/octet-stream", "model/ply", "text/plain", ""],
  abc: ["application/octet-stream", "application/vnd.alembic", ""],
  usd: ["application/octet-stream", "model/vnd.usd", ""],
  usdc: ["application/octet-stream", "model/vnd.usd+zip", ""],
  usda: ["text/plain", "application/octet-stream", ""],
  usdz: ["model/vnd.usdz+zip", "application/zip", "application/octet-stream", ""],
  "3mf": ["model/3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", "application/zip", "application/octet-stream", ""],
  zip: ["application/zip", "application/x-zip-compressed", "application/octet-stream", ""],
};

/**
 * Conversion support matrix, shown in the admin UI. `level` reflects what the
 * configured engine stack can actually deliver:
 *  full       — geometry + materials + UV + normals + hierarchy (+rig/animation when the source has it)
 *  partial    — geometry-focused; some material/animation loss is expected
 *  native     — already browser-ready
 *  unsupported— no automated path; job ends NEEDS_MANUAL_ACTION
 */
export const CONVERSION_SUPPORT = {
  glb: { level: "native", converter: "passthrough", note: "Already browser-compatible; deep-validated." },
  gltf: { level: "full", converter: "blender", note: "Re-exported to a self-contained GLB (buffers/textures embedded)." },
  blend: { level: "full", converter: "blender", note: "Native Blender open + GLB export; materials, UVs, hierarchy, rigging, animation preserved where the glTF exporter supports them." },
  fbx: { level: "full", converter: "fbx2gltf|blender|assimp", note: "FBX2glTF preferred (best material/animation fidelity); Blender/assimp fallbacks." },
  obj: { level: "partial", converter: "blender|assimp", note: "Geometry + OBJ/MTL materials + UVs + textures; no rigging/animation (OBJ has none)." },
  stl: { level: "partial", converter: "blender|assimp", note: "Geometry + normals only; STL carries no material/UV." },
  dae: { level: "partial", converter: "assimp|blender", note: "Collada via assimp; materials/UV when present, animation often lost." },
  "3ds": { level: "partial", converter: "assimp|blender", note: "Legacy format via assimp; materials may degrade." },
  ply: { level: "partial", converter: "assimp|blender", note: "Mesh PLY keeps geometry + vertex colors; point clouds render poorly." },
  abc: { level: "partial", converter: "blender|assimp", note: "Alembic caches via Blender's native importer (assimp builds often lack the reader); geometry kept, materials/animations usually lost." },
  usd: { level: "full", converter: "usd(blender|assimp)", note: "USD via Blender USD importer or assimp; material binding depends on USD version." },
  usdc: { level: "full", converter: "usd(blender|assimp)", note: "Binary USD (crate) via Blender/assimp." },
  usda: { level: "full", converter: "usd(blender|assimp)", note: "ASCII USD via Blender/assimp." },
  usdz: { level: "full", converter: "usd(blender|assimp)", note: "USDZ unpacked (stored ZIP per spec) then USD pipeline." },
  "3mf": { level: "partial", converter: "assimp|blender", note: "3MF is a ZIP/OPC package; assimp reads it directly (keep the .3mf extension), Blender fallback needs the io_mesh_3mf addon. Textures usually kept." },
};

// ---------------------------------------------------------------------------
// Signature (magic byte) detection
// ---------------------------------------------------------------------------

function ascii(buf, start, len) {
  return buf.subarray(start, Math.min(start + len, buf.length)).toString("latin1");
}

/**
 * Inspect the first bytes of a buffer and return the most likely format key.
 * Returns null when nothing matches. Used to cross-check the declared extension
 * (anti-spoofing) and to detect the real format inside archives.
 */
export function detectSignature(buf) {
  if (!buf || buf.length < 4) return null;

  // ZIP container family: zip, usdz, 3mf, docx...
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07)) {
    return "zip";
  }
  // GLB
  if (buf.readUInt32LE(0) === 0x46546c67) return "glb";
  // Blender
  if (ascii(buf, 0, 7) === "BLENDER") return "blend";
  // FBX binary: "Kaydara FBX Binary  \x00"
  if (ascii(buf, 0, 18) === "Kaydara FBX Binary") return "fbx";
  // 3DS
  if (buf[0] === 0x4d && buf[1] === 0x4d) return "3ds";
  // USD crate
  if (ascii(buf, 0, 8) === "PXR-USDC") return "usdc";
  // Alembic — Ogawa container (what Blender/Modo export) or legacy HDF5.
  if (ascii(buf, 0, 5) === "Ogawa") return "abc";
  if (buf[0] === 0x89 && ascii(buf, 1, 3) === "HDF") return "abc";
  // PLY
  if (ascii(buf, 0, 3) === "ply") return "ply";
  // Images
  if (buf[0] === 0x89 && ascii(buf, 1, 3) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 4) === "WEBP") return "webp";
  if (buf.readUInt32LE(0) === 0x762f3101) return "exr";
  if (ascii(buf, 0, 8) === "#?RADIANCE" || ascii(buf, 0, 6) === "#?RGBE") return "hdr";
  if (buf[0] === 0xab && ascii(buf, 1, 3) === "KTX") return "ktx2";
  if (ascii(buf, 0, 3) === "DDS") return "dds";
  if (ascii(buf, 0, 2) === "BM") return "bmp";

  // Text-based formats: sniff tokens in the first 4 KB.
  const text = buf.subarray(0, Math.min(buf.length, 4096)).toString("utf8");
  if (/^\s*\{/.test(text)) {
    if (/"asset"\s*:/.test(text) && /"version"\s*:/.test(text)) return "gltf";
  }
  if (/^<\?xml[^>]*>\s*<COLLADA/i.test(text) || /<COLLADA[\s>]/i.test(text.slice(0, 2000))) return "dae";
  if (/^\s*solid[\s]/i.test(text) && /facet|endsolid/i.test(text)) return "stl-ascii";
  if (/^(v|vt|vn|f|o|g|s|usemtl|mtllib|l)\s/m.test(text)) return "obj";
  if (/^\s*newmtl\s/m.test(text) || /^\s*(Ka|Kd|Ks|Ns|map_Kd)\s/m.test(text)) return "mtl";
  if (/^#?\s*usd/i.test(text) || /^def\s+\w+\s*\(/m.test(text)) return "usda";

  return null;
}

/** Human-readable label for a detected extension. */
export function formatLabel(ext) {
  return (ext ?? "unknown").toUpperCase();
}

// ---------------------------------------------------------------------------
// Primary-model selection inside an extracted archive
// ---------------------------------------------------------------------------

/**
 * Score extracted entries and rank model candidates.
 *
 * Heuristics, in priority order:
 *  1. Format preference (glb > gltf/blend > fbx/usdz > obj/usd > dae/3ds/3mf > stl/ply/abc)
 *  2. Location: files near the archive root beat deeply nested ones
 *  3. Size: larger files are more likely the actual model than tiny fragments
 *  4. Name: model/main/scene/export in the basename is a positive signal
 *
 * The caller decides what to do with ties: with a single clear winner the
 * pipeline proceeds automatically; with several comparable candidates the job
 * is parked as NEEDS_CHOICE and the admin picks from `candidates`.
 *
 * @param {Array<{path: string, size: number, ext: string}>} entries
 */
export function selectPrimaryModel(entries) {
  const models = [];
  const supports = [];
  const others = [];

  for (const entry of entries) {
    if (MODEL_EXTENSIONS.has(entry.ext)) models.push(entry);
    else if (SUPPORT_EXTENSIONS.has(entry.ext)) supports.push(entry);
    else others.push(entry);
  }

  const extRank = {
    glb: 6, gltf: 5, blend: 5, fbx: 4, usdz: 4,
    usd: 3, usdc: 3, usda: 3, obj: 3,
    dae: 2, "3ds": 2, "3mf": 2,
    stl: 1, ply: 1, abc: 1,
  };

  const scored = models
    .map((m) => {
      const depth = m.path.split("/").length;
      const rootBonus = depth <= 2 ? 2 : 0;
      const sizeScore = Math.min(3, Math.log10(Math.max(m.size, 1)));
      const nameBonus = /(^|\/)(model|main|asset|scene|export)[^/]*\./i.test(m.path) ? 1 : 0;
      // OBJ/MTL pairs: prefer an OBJ that has a sibling MTL (richer material).
      const siblingBonus =
        m.ext === "obj" &&
        models.some((o) => false) // placeholder, replaced below
          ? 0
          : 0;
      return { ...m, score: (extRank[m.ext] ?? 0) * 2 + rootBonus + sizeScore + nameBonus + siblingBonus };
    })
    .sort((a, b) => b.score - a.score);

  // Sibling-MTL bonus: OBJ with a same-directory .mtl scores higher.
  const mtlDirs = new Set(
    supports.filter((s) => s.ext === "mtl").map((s) => s.path.split("/").slice(0, -1).join("/")),
  );
  for (const m of scored) {
    if (m.ext === "obj" && mtlDirs.has(m.path.split("/").slice(0, -1).join("/"))) m.score += 1.5;
  }
  scored.sort((a, b) => b.score - a.score);

  const primary = scored[0] ?? null;
  // "Choice needed" when the top two candidates are within 1.5 points and both
  // are plausible models (not a 1 KB fragment next to a 50 MB mesh).
  const ambiguous =
    scored.length > 1 &&
    scored[1].score >= scored[0].score - 1.5 &&
    scored[0].ext !== scored[1].ext &&
    scored[1].size > 1024;

  return {
    primary,
    candidates: scored,
    models,
    supports,
    others,
    ambiguous,
  };
}

/** Validate a GLB buffer structurally (magic, version, chunk layout). */
export function validateGlb(buffer) {
  if (!buffer || buffer.length < 20) return { valid: false, reason: "File too small to be a GLB." };
  if (buffer.readUInt32LE(0) !== 0x46546c67) return { valid: false, reason: "Missing GLB magic header." };
  const version = buffer.readUInt32LE(4);
  if (version !== 2) return { valid: false, reason: `Unsupported GLB version ${version}.` };
  const declared = buffer.readUInt32LE(8);
  if (declared > buffer.length) return { valid: false, reason: "GLB length header exceeds file size." };
  if (buffer.subarray(16, 20).toString("latin1") !== "JSON") {
    return { valid: false, reason: "First GLB chunk is not JSON." };
  }
  // Parse the JSON chunk to make sure it is real glTF JSON with an asset block.
  try {
    const jsonLen = buffer.readUInt32LE(12);
    const json = JSON.parse(buffer.subarray(20, 20 + jsonLen).toString("utf8"));
    if (!json.asset || !json.asset.version) return { valid: false, reason: "GLB JSON chunk has no asset.version." };
  } catch {
    return { valid: false, reason: "GLB JSON chunk is not valid JSON." };
  }
  return { valid: true, version, declaredLength: declared, size: buffer.length };
}
