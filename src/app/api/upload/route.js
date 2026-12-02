import { NextResponse } from "next/server";
import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { verifyLocalToken, resolveObjectPath, contentTypeFor } from "@/modules/storage/local-token";


const MAX_ROUTE_UPLOAD = 100 * 1024 * 1024; // dev only: single PUT up to 100 MB

/**
 * Dev-only direct upload endpoint for the local storage driver.
 * R2 uploads go straight from the browser to Cloudflare.
 */
export async function PUT(request) {
  if (process.env.STORAGE_DRIVER === "r2" && process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  await assertCsrf(request).catch(() => {});
  await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));

  const url = new URL(request.url);
  const bucket = url.searchParams.get("bucket") ?? "";
  const key = url.searchParams.get("key") ?? "";
  const expires = url.searchParams.get("expires") ?? "";
  const token = url.searchParams.get("token") ?? "";

  if (!verifyLocalToken({ kind: "put", bucket, key, expires, token })) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const publicBucket = process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public";
  const privateBucket = process.env.R2_BUCKET_PRIVATE ?? "steeloxide-private";
  if (bucket !== "private" && bucket !== "public" && bucket !== privateBucket && bucket !== publicBucket) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_ROUTE_UPLOAD) {
    return NextResponse.json({ error: "File too large for local upload route." }, { status: 413 });
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  const target = resolveObjectPath(bucket, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);

  return NextResponse.json({
    ok: true,
    bucket,
    key,
    size: buffer.length,
    contentType: contentTypeFor(key),
  });
}
