import { randomBytes } from "node:crypto";
import { requireUser, ROLES } from "@/lib/rbac";
import { requireAdminWrite } from "@/lib/admin-access";
import { assertCsrf } from "@/lib/csrf";
import { route, ok, headersPrivate } from "@/lib/http";
import { AppError, ErrorCodes } from "@/lib/errors";
import { getStorage, bucketFor, objectKeys } from "@/modules/storage/storage.factory";
import { readImageMetadata } from "@/modules/assets/image-metadata";
import { MAX_IMAGES, MAX_IMAGE_BYTES, IMAGE_MIME_EXT } from "@/modules/assets/image-limits";
import { db } from "@/lib/db";

/**
 * Reject a whole upload batch BEFORE any write, so one oversized or wrong-type
 * file in a multi-image selection doesn't leave half the set attached.
 * MIME is the contract (the picker only offers these types); the extension is
 * trusted only when it agrees with the MIME — otherwise it is derived from the
 * MIME so stored keys never lie about what the bytes actually are.
 */
function validateBatch(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, "No files uploaded.", { status: 400 });
  }
  if (files.length > MAX_IMAGES) {
    throw new AppError(ErrorCodes.UPLOAD_POLICY, `Maximum ${MAX_IMAGES} images per upload.`, { status: 400 });
  }
  for (const f of files) {
    if (!(f instanceof File) || f.size === 0) {
      throw new AppError(ErrorCodes.UPLOAD_POLICY, "One of the files could not be read.", { status: 400 });
    }
    if (!IMAGE_MIME_EXT[f.type]) {
      throw new AppError(ErrorCodes.UPLOAD_POLICY, `${f.name} is not a supported image (PNG, JPG, WEBP, AVIF).`, { status: 400 });
    }
    if (f.size > MAX_IMAGE_BYTES) {
      throw new AppError(ErrorCodes.UPLOAD_POLICY, `${f.name} is larger than ${Math.round(MAX_IMAGE_BYTES / 1048576)} MB.`, { status: 400 });
    }
  }
}

export const POST = route(async (request, { params }) => {
  await assertCsrf(request);
  const admin = await requireAdminWrite(await requireUser({ role: ROLES.ADMIN }));
  const { id } = await params;

  const asset = await db.asset.findUnique({ where: { id }, select: { id: true } });
  if (!asset) {
    throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });
  }

  const form = await request.formData();
  const files = form.getAll("files");
  validateBatch(files);

  const storage = getStorage();
  const bucket = bucketFor("public");

  const [existingCount, top] = await Promise.all([
    db.assetImage.count({ where: { assetId: id } }),
    db.assetImage.findFirst({
      where: { assetId: id },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    }),
  ]);
  if (existingCount + files.length > MAX_IMAGES) {
    throw new AppError(
      ErrorCodes.UPLOAD_POLICY,
      `Maximum ${MAX_IMAGES} images per asset (${existingCount} already attached).`,
      { status: 409 },
    );
  }
  let sortOrder = (top?.sortOrder ?? -1) + 1;

  const uploaded = [];
  const writtenKeys = []; // rollback list — only object-storage writes can orphan
  try {
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());

      const declaredExt = IMAGE_MIME_EXT[file.type];
      const nameExt = `.${file.name.split(".").pop().toLowerCase()}`.replace(".jpeg", ".jpg");
      const ext = nameExt === declaredExt ? nameExt : declaredExt;
      const safeName = `${Date.now()}-${randomBytes(6).toString("hex")}${ext}`;
      const key = objectKeys.image(id, safeName);

      await storage.uploadObject({ bucket, key, body: buffer, contentType: file.type });
      writtenKeys.push(key);

      // Dimensions from real header bytes — the gallery uses them to reserve
      // aspect space, the storefront to build blur placeholders.
      const meta = readImageMetadata(buffer, file.type);

      const image = await db.assetImage.create({
        data: {
          assetId: id,
          objectKey: key,
          mimeType: file.type,
          width: meta?.width ?? null,
          height: meta?.height ?? null,
          sortOrder: sortOrder++,
        },
      });
      uploaded.push({ ...image, url: storage.publicUrl({ key, bucket }) ?? null });
    }
  } catch (error) {
    // DB failure mid-batch: undo everything already written to storage so no
    // orphan objects pile up.
    await Promise.allSettled(writtenKeys.map((k) => storage.deleteObject({ bucket, key: k })));
    throw error;
  }

  return ok({ images: uploaded, count: uploaded.length }, { headers: headersPrivate });
});
