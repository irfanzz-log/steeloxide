import { NextResponse } from "next/server";
import { readFile, stat } from "node:fs/promises";
import { verifyLocalToken, resolveObjectPath, contentTypeFor } from "@/modules/storage/local-token";


/**
 * Signed download redirect target for the local storage driver (dev only).
 * Production uses R2 presigned URLs, so this route is never hit there.
 */
export async function GET(request) {
  if (process.env.STORAGE_DRIVER === "r2" && process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const url = new URL(request.url);
  const bucket = url.searchParams.get("bucket") ?? "";
  const key = url.searchParams.get("key") ?? "";
  const expires = url.searchParams.get("expires") ?? "";
  const token = url.searchParams.get("token") ?? "";
  const download = url.searchParams.get("download") ?? "";

  const valid = verifyLocalToken({ kind: "get", bucket, key, expires, token, extra: `:${download}` });
  if (!valid) return new NextResponse("Forbidden", { status: 403 });

  try {
    const filePath = resolveObjectPath(bucket, key);
    const info = await stat(filePath);
    const data = await readFile(filePath);

    return new NextResponse(data, {
      headers: {
        "content-type": contentTypeFor(key),
        "content-length": String(info.size),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        ...(download
          ? { "content-disposition": `attachment; filename="${download.replace(/["\\\r\n]/g, "")}"` }
          : { "content-disposition": "inline" }),
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
