import { NextResponse } from "next/server";
import { writeFile, mkdir } from "node:fs/promises";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { verifyPartToken, resolveObjectPath } from "@/modules/storage/local-token";


/** Dev-only multipart part endpoint for the local storage driver. */
export async function PUT(request) {
  if (process.env.STORAGE_DRIVER === "r2" && process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));

  const url = new URL(request.url);
  const bucket = url.searchParams.get("bucket") ?? "";
  const key = url.searchParams.get("key") ?? "";
  const partNumber = Number(url.searchParams.get("partNumber") ?? 0);
  const expires = url.searchParams.get("expires") ?? "";
  const token = url.searchParams.get("token") ?? "";

  if (!verifyPartToken({ bucket, key, uploadId: "local", partNumber, expires, token })) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
    return new NextResponse("Bad request", { status: 400 });
  }

  const buffer = Buffer.from(await request.arrayBuffer());
  const target = resolveObjectPath(bucket, key);
  await mkdir(require_path_dirname(target), { recursive: true });
  await writeFile(`${target}.part${partNumber}`, buffer);

  return NextResponse.json({ ok: true, partNumber, size: buffer.length });
}

function require_path_dirname(p) {
  return p.slice(0, p.lastIndexOf("/")) || ".";
}
