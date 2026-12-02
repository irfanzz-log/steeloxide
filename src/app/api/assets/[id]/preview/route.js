import { z } from "zod";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { AppError, ErrorCodes } from "@/lib/errors";
import { attachManualPreviewFile, attachManualPreviewImage } from "@/modules/assets/asset.preview.service";
import { ok, route, headersPrivate } from "@/lib/http";


const kindSchema = z.enum(["glb", "image", "package"]);

const packageSchema = z.object({
  packageId: z.string().optional(),
  name: z.string().trim().min(1).max(80).default("Standard"),
  fileIds: z.array(z.string().min(1)).min(1).max(50),
});

/**
 * Manual preview fallback + package composition.
 * multipart/form-data with `kind=glb|image` and a `file` field,
 * or JSON { kind: "package", name, fileIds }.
 */
export const POST = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id: assetId } = await params;

  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const kind = kindSchema.parse(String(form.get("kind") ?? ""));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new AppError(ErrorCodes.VALIDATION, "A file is required.", { status: 422 });
    }
    if (kind === "glb") {
      const record = await attachManualPreviewFile(admin, assetId, file);
      return ok({ fileId: record.id, version: record.version }, { headers: headersPrivate });
    }
    if (kind === "image") {
      const record = await attachManualPreviewImage(admin, assetId, file);
      return ok({ imageId: record.id }, { headers: headersPrivate });
    }
    throw new AppError(ErrorCodes.VALIDATION, "Unsupported preview kind.", { status: 422 });
  }

  const body = await request.json().catch(() => ({}));
  if (body?.kind !== "package") {
    throw new AppError(ErrorCodes.VALIDATION, "Unsupported request.", { status: 422 });
  }
  const data = packageSchema.parse(body);

  const { db } = await import("@/lib/db");
  // Files must belong to this asset and must be downloadable-eligible roles.
  const files = await db.assetFile.findMany({
    where: { id: { in: data.fileIds }, assetId },
    select: { id: true, role: true },
  });
  const usable = files.filter((f) => ["ORIGINAL", "EXTRACTED"].includes(f.role));
  if (usable.length === 0) {
    throw new AppError(ErrorCodes.VALIDATION, "Select at least one original or extracted file.", {
      status: 422,
    });
  }

  const existing = data.packageId
    ? await db.assetPackage.findFirst({ where: { id: data.packageId, assetId } })
    : await db.assetPackage.findFirst({ where: { assetId } });

  const pkg = existing
    ? await db.assetPackage.update({ where: { id: existing.id }, data: { name: data.name } })
    : await db.assetPackage.create({ data: { assetId, name: data.name } });

  await db.$transaction(async (tx) => {
    await tx.assetPackageItem.deleteMany({ where: { packageId: pkg.id } });
    await tx.assetPackageItem.createMany({
      data: usable.map((f) => ({ packageId: pkg.id, fileId: f.id })),
      skipDuplicates: true,
    });
    await tx.assetFile.updateMany({
      where: { id: { in: usable.map((f) => f.id) } },
      data: { isDownloadable: true },
    });
  });

  return ok({ packageId: pkg.id, fileCount: usable.length }, { headers: headersPrivate });
});
