// Minimal ESM loader that resolves Next.js-style "@/..." path aliases and
// extensionless imports when running plain Node (worker, scripts).
// Keeps the worker importing the exact same modules the app does.
import { pathToFileURL } from "node:url";
import path from "node:path";
import { existsSync, statSync } from "node:fs";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const EXTENSIONS = [".js", ".mjs", ".cjs", ".jsx", ".json"];

function statIsDir(target) {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function withExtension(basePath) {
  // A real file with no extension in the specifier.
  if (existsSync(basePath) && !statIsDir(basePath)) return basePath;

  // basePath + ".js" / ".jsx" / ...
  for (const ext of EXTENSIONS) {
    const candidate = basePath + ext;
    if (existsSync(candidate)) return candidate;
  }

  // Directory import → index file.
  for (const ext of EXTENSIONS) {
    const candidate = path.join(basePath, `index${ext}`);
    if (existsSync(candidate)) return candidate;
  }

  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const target = path.join(SRC, specifier.slice(2));
    const resolved = withExtension(target) ?? target;
    return nextResolve(pathToFileURL(resolved).href, context);
  }

  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
    const parentDir = path.dirname(new URL(context.parentURL).pathname);
    const target = path.resolve(parentDir, specifier);
    if (!existsSync(target)) {
      const resolved = withExtension(target);
      if (resolved) return nextResolve(pathToFileURL(resolved).href, context);
    }
    return nextResolve(specifier, context);
  }

  return nextResolve(specifier, context);
}
