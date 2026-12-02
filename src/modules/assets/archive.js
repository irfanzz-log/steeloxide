// Safe archive extraction shared by the worker and the inline pipeline.
//
// Security invariants:
//  - ZIP slip / path traversal: every entry is normalized and must resolve
//    inside the extraction root; absolute paths and ".." are rejected outright.
//  - ZIP bomb: entry count and cumulative uncompressed size are bounded.
//  - Symlinks/hardlinks and device nodes are rejected (external file attributes).
//  - Executables/scripts are NEVER written to disk — they are recorded as
//    skipped and dropped from the model candidates.
//  - Directories are created explicitly; entry paths cannot escape via encoding.

import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { BLOCKED_EXTENSIONS, MODEL_EXTENSIONS, SUPPORT_EXTENSIONS } from "@/modules/assets/formats";

const DEFAULT_MAX_ENTRIES = Number(process.env.ZIP_MAX_ENTRIES ?? 5000);
const DEFAULT_MAX_TOTAL_BYTES = Number(process.env.ZIP_MAX_TOTAL_BYTES ?? 4 * 1024 * 1024 * 1024);
const DEFAULT_MAX_SINGLE_BYTES = Number(process.env.ZIP_MAX_SINGLE_BYTES ?? 2 * 1024 * 1024 * 1024);

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

/** Normalize an archive entry path; returns null for junk entries to skip. */
function normalizeEntryPath(rawName) {
  if (!rawName || rawName.startsWith("__MACOSX/") || rawName.endsWith(".DS_Store")) return null;
  const normalized = path.posix.normalize(String(rawName).replaceAll("\\", "/"));
  if (
    normalized === "." ||
    normalized.startsWith("../") ||
    normalized === ".." ||
    path.posix.isAbsolute(normalized) ||
    normalized.includes("\0")
  ) {
    fail("ZIP_PATH_TRAVERSAL", `Archive contains an unsafe path: ${rawName.slice(0, 120)}`);
  }
  return normalized;
}

function isSymlinkOrSpecial(entry) {
  const mode = (entry.externalFileAttributes ?? 0) >>> 16;
  const type = mode & 0o170000;
  // Reject symlinks, sockets, devices; allow regular files and dirs.
  return type !== 0 && type !== 0o100000 && type !== 0o040000;
}

/**
 * List + safely extract a ZIP archive.
 *
 * @returns {Promise<{
 *   root: string,
 *   entries: Array<{path: string, absolutePath: string, size: number, ext: string,
 *                   kind: "model"|"support"|"other"|"blocked", skipped: boolean}>,
 *   totalBytes: number,
 * }>}
 */
export async function extractZipSafely({
  zipPath,
  extractRoot,
  maxEntries = DEFAULT_MAX_ENTRIES,
  maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES,
  maxSingleBytes = DEFAULT_MAX_SINGLE_BYTES,
  writeFiles = true,
}) {
  const unzipper = await import("unzipper");
  const directory = await unzipper.Open.file(zipPath);

  if (directory.files.length > maxEntries) {
    fail("ZIP_TOO_MANY_FILES", `Archive has more than ${maxEntries} entries.`);
  }

  await mkdir(extractRoot, { recursive: true });
  const rootReal = path.resolve(extractRoot);

  let total = 0;
  const entries = [];

  for (const entry of directory.files) {
    const normalized = normalizeEntryPath(entry.path);
    if (normalized === null) continue;
    if (isSymlinkOrSpecial(entry)) {
      fail("ZIP_SYMLINK", `Archive contains a link or special file: ${normalized.slice(0, 120)}`);
    }
    if (entry.type === "Directory") {
      if (writeFiles) await mkdir(path.join(rootReal, normalized), { recursive: true });
      continue;
    }

    const size = entry.uncompressedSize ?? 0;
    total += size;
    if (total > maxTotalBytes) {
      fail("ZIP_TOO_LARGE", `Extracted archive would exceed the ${Math.round(maxTotalBytes / 1024 / 1024)} MB limit.`);
    }
    if (size > maxSingleBytes) {
      fail("ZIP_ENTRY_TOO_LARGE", `Archive entry ${normalized.slice(0, 120)} exceeds the per-file limit.`);
    }

    const ext = path.posix.extname(normalized).slice(1).toLowerCase();
    const kind = BLOCKED_EXTENSIONS.has(ext)
      ? "blocked"
      : MODEL_EXTENSIONS.has(ext)
        ? "model"
        : SUPPORT_EXTENSIONS.has(ext)
          ? "support"
          : "other";

    const absolutePath = path.join(rootReal, normalized);
    // Defense in depth: resolved path must stay inside extractRoot.
    if (!absolutePath.startsWith(rootReal + path.sep)) {
      fail("ZIP_PATH_TRAVERSAL", `Archive entry escapes the extraction directory: ${normalized.slice(0, 120)}`);
    }

    // Executables/scripts are never written to disk.
    const skipped = kind === "blocked";
    if (writeFiles && !skipped) {
      await mkdir(path.dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, await entry.buffer());
    }

    entries.push({ path: normalized, absolutePath, size, ext, kind, skipped });
  }

  return { root: rootReal, entries, totalBytes: total };
}

/**
 * Inspection-only variant: classify entries WITHOUT writing anything to disk.
 * Used to detect the primary model and validate the archive before committing
 * to extraction.
 */
export async function inspectZip({
  zipPath,
  maxEntries = DEFAULT_MAX_ENTRIES,
  maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES,
}) {
  const unzipper = await import("unzipper");
  const directory = await unzipper.Open.file(zipPath);

  if (directory.files.length > maxEntries) {
    return { ok: false, code: "ZIP_TOO_MANY_FILES", message: `Archive has more than ${maxEntries} entries.` };
  }

  let total = 0;
  const entries = [];
  for (const entry of directory.files) {
    const normalized = normalizeEntryPath(entry.path);
    if (normalized === null) continue;
    if (isSymlinkOrSpecial(entry)) {
      return { ok: false, code: "ZIP_SYMLINK", message: `Archive contains a link or special file: ${normalized.slice(0, 120)}` };
    }
    if (entry.type === "Directory") continue;
    const size = entry.uncompressedSize ?? 0;
    total += size;
    if (total > maxTotalBytes) {
      return { ok: false, code: "ZIP_TOO_LARGE", message: `Extracted archive would exceed the ${Math.round(maxTotalBytes / 1024 / 1024)} MB limit.` };
    }
    const ext = path.posix.extname(normalized).slice(1).toLowerCase();
    entries.push({
      path: normalized,
      size,
      ext,
      kind: BLOCKED_EXTENSIONS.has(ext) ? "blocked" : MODEL_EXTENSIONS.has(ext) ? "model" : SUPPORT_EXTENSIONS.has(ext) ? "support" : "other",
    });
  }

  return { ok: true, entries, entryCount: entries.length, totalUncompressed: total };
}
