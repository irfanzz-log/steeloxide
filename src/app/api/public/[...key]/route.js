import { NextResponse } from "next/server";
import { readFile, stat } from "node:fs/promises";
import { resolveObjectPath, contentTypeFor } from "@/modules/storage/local-token";


/**
 * Public object delivery for the local storage driver (dev).
 * In production these previews are served straight from the R2 public bucket
 * (or its CDN domain), never through the Next.js server.
 */
export async function GET(request, { params }) {
  if (process.env.STORAGE_DRIVER === "r2" && process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const { key } = await params;
  const joined = Array.isArray(key) ? key.join("/") : key;
  try {
    // Public objects always live under the local "public" root, regardless of
    // the configured R2 bucket name.
    const filePath = resolveObjectPath("public", joined);
    const info = await stat(filePath);
    const data = await readFile(filePath);
    return new NextResponse(data, {
      headers: {
        "content-type": contentTypeFor(joined),
        "content-length": String(info.size),
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
