// CLI glue: generate the Prisma client with the same driver settings as the app,
// then compile Prisma's TypeScript output to ESM JavaScript via tsc so plain
// JavaScript Next.js code can import it.
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync, readFileSync, rmSync, cpSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const genDir = path.join(root, "src/generated/prisma");
const jsDir = path.join(root, "src/generated/prisma-js");

function run(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit", cwd: root });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

run(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "generate"]);

// --- compile generated TS -> JS (ESM) --------------------------------------
const work = mkdtempSync(path.join(tmpdir(), "prisma-js-"));
cpSync(genDir, work, { recursive: true });
writeFileSync(
  path.join(work, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        allowImportingTsExtensions: true,
        rewriteRelativeImportExtensions: true,
        skipLibCheck: true,
        esModuleInterop: true,
        declaration: false,
        rootDir: ".",
        outDir: "out",
      },
      include: ["**/*.ts"],
    },
    null,
    2,
  ),
);

const tscPath = path.join(
  path.dirname(require.resolve("next/package.json")),
  "node_modules/typescript/bin/tsc",
);
const tsc = existsSync(tscPath)
  ? tscPath
  : path.join(root, "node_modules/typescript/bin/tsc");

run(process.execPath, [tsc, "-p", path.join(work, "tsconfig.json")]);

rmSync(jsDir, { recursive: true, force: true });
cpSync(path.join(work, "out"), jsDir, { recursive: true });
rmSync(work, { recursive: true, force: true });

// Sanity: ensure the runtime file exists
const mainFile = path.join(jsDir, "client.js");
if (!existsSync(mainFile)) {
  console.error("prisma:js — expected", mainFile);
  process.exit(1);
}
const pkg = { type: "module", sideEffects: true };
writeFileSync(path.join(jsDir, "package.json"), JSON.stringify(pkg, null, 2));
console.log("prisma:js — compiled client ->", path.relative(root, jsDir));
