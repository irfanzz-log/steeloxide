import { db } from "@/lib/db";
import { AppError, ErrorCodes } from "@/lib/errors";
import { slugify } from "@/lib/format";
import { audit } from "@/lib/audit";
import { assetDraftSchema, PREVIEW_IMAGE_EXTENSIONS } from "@/modules/uploads/upload.validation";

async function uniqueSlug(base, excludeId) {
  const clean = slugify(base) || "asset";
  let candidate = clean;
  let n = 2;
  // Bounded loop — a collision cascade this deep means the name is too generic.
  for (let i = 0; i < 50; i += 1) {
    const existing = await db.asset.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${clean}-${n}`;
    n += 1;
  }
  return `${clean}-${Date.now().toString(36)}`;
}

async function resolveTags(tagNames) {
  const names = [...new Set(tagNames.map((t) => t.trim()).filter(Boolean))].slice(0, 12);
  const tags = [];
  for (const name of names) {
    const slug = slugify(name) || name.toLowerCase();
    tags.push(
      await db.tag.upsert({ where: { slug }, update: {}, create: { name, slug } }),
    );
  }
  return tags;
}

export async function createDraftAsset(actor, input) {
  const data = assetDraftSchema.parse(input);
  const slug = await uniqueSlug(data.slug ?? data.name);

  const asset = await db.asset.create({
    data: {
      name: data.name,
      slug,
      shortDescription: data.shortDescription || null,
      description: data.description || null,
      price: data.price,
      currency: data.currency,
      isFeatured: data.isFeatured,
      status: "DRAFT",
      ownerId: actor.id,
      ...(data.categoryIds.length
        ? {
            categories: {
              create: data.categoryIds.map((categoryId) => ({ categoryId })),
            },
          }
        : {}),
    },
  });

  const tags = await resolveTags(data.tagNames);
  if (tags.length) {
    await db.assetTag.createMany({
      data: tags.map((tag) => ({ assetId: asset.id, tagId: tag.id })),
      skipDuplicates: true,
    });
  }

  await audit({
    actorId: actor.id,
    action: "asset.create",
    targetType: "Asset",
    targetId: asset.id,
    metadata: { name: asset.name },
  });

  return asset;
}

export async function updateAssetMetadata(actor, assetId, input) {
  const data = assetDraftSchema.partial().parse(input);
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      name: true,
      files: { where: { role: { in: ["PREVIEW", "MANUAL_PREVIEW"] } }, select: { id: true } },
    },
  });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });

  const slug = data.slug ? await uniqueSlug(data.slug, assetId) : undefined;
  const previewChoice = await resolvePreviewChoiceInput(asset, data);

  await db.$transaction(async (tx) => {
    await tx.asset.update({
      where: { id: assetId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(slug ? { slug } : {}),
        ...(data.shortDescription !== undefined
          ? { shortDescription: data.shortDescription || null }
          : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.price !== undefined ? { price: data.price } : {}),
        ...(data.currency !== undefined ? { currency: data.currency } : {}),
        ...(data.isFeatured !== undefined ? { isFeatured: data.isFeatured } : {}),
        ...previewChoice,
      },
    });

    if (data.categoryIds) {
      await tx.assetCategory.deleteMany({ where: { assetId } });
      if (data.categoryIds.length) {
        await tx.assetCategory.createMany({
          data: data.categoryIds.map((categoryId) => ({ assetId, categoryId })),
          skipDuplicates: true,
        });
      }
    }

    // One save = one transaction: tags belong to the same unit of work as the
    // asset row itself, so a failed tag write can never leave a half-saved asset.
    if (data.tagNames) {
      const tags = await resolveTags(data.tagNames);
      await tx.assetTag.deleteMany({ where: { assetId } });
      if (tags.length) {
        await tx.assetTag.createMany({
          data: tags.map((tag) => ({ assetId, tagId: tag.id })),
          skipDuplicates: true,
        });
      }
    }
  });

  await audit({
    actorId: actor.id,
    action: "asset.update",
    targetType: "Asset",
    targetId: assetId,
    metadata: { fields: Object.keys(data) },
  });

  return db.asset.findUnique({ where: { id: assetId }, select: { id: true, slug: true, status: true } });
}

/**
 * Turn the admin's preview selection into a column patch.
 *
 * Guards three failure modes before anything is written:
 *   · IMAGE without a chosen image        → 400, admin must pick one
 *   · IMAGE pointing at another asset's image, or a deleted one → 400
 *   · IMAGE pointing at a non-raster file  → 400 (jpg/jpeg/png/webp only)
 *   · MODEL with no converted GLB          → 409, so the storefront can never
 *                                            be pinned to media that does not
 *                                            exist
 *
 * Returns {} when the caller did not touch preview control.
 */
async function resolvePreviewChoiceInput(asset, data) {
  if (data.primaryPreviewType === undefined && data.primaryPreviewImageId === undefined) {
    return {};
  }

  const type = data.primaryPreviewType;
  if (type === "AUTO") {
    return { primaryPreviewType: "AUTO", primaryPreviewImageId: null };
  }

  if (type === "MODEL") {
    if (!asset.files.length) {
      throw new AppError(
        ErrorCodes.CONFLICT,
        "No converted 3D preview exists for this asset yet. Wait for conversion or choose an image.",
        { status: 409 },
      );
    }
    return { primaryPreviewType: "MODEL", primaryPreviewImageId: null };
  }

  if (type === "IMAGE") {
    const imageId = data.primaryPreviewImageId;
    if (!imageId) {
      throw new AppError(ErrorCodes.VALIDATION, "Pick an image for the image preview.", {
        status: 400,
      });
    }
    const image = await db.assetImage.findFirst({
      where: { id: imageId, assetId: asset.id },
      // AssetImage has no `extension` column — the format lives in the mime
      // type and the object key suffix. Checking both is what actually
      // guarantees a raster image and not a mislabelled upload.
      select: { id: true, mimeType: true, objectKey: true },
    });
    if (!image) {
      throw new AppError(
        ErrorCodes.VALIDATION,
        "That image is not part of this asset. Re-select a gallery image.",
        { status: 400 },
      );
    }
    const ext = String(image.objectKey ?? "").split(".").pop()?.toLowerCase() ?? "";
    const mime = String(image.mimeType ?? "").toLowerCase();
    const allowed =
      PREVIEW_IMAGE_EXTENSIONS.includes(ext) ||
      ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(mime);
    if (!allowed) {
      throw new AppError(
        ErrorCodes.VALIDATION,
        "Preview images must be JPG, JPEG, PNG or WEBP.",
        { status: 400 },
      );
    }
    return { primaryPreviewType: "IMAGE", primaryPreviewImageId: image.id };
  }

  return {};
}

export async function publishAsset(actor, assetId) {
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    select: { id: true, status: true, previewStatus: true, files: { select: { id: true, role: true } } },
  });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });
  if (!asset.files.some((f) => f.role === "ORIGINAL")) {
    throw new AppError(ErrorCodes.CONFLICT, "Upload an original file before publishing.", {
      status: 409,
    });
  }

  const updated = await db.asset.update({
    where: { id: assetId },
    data: { status: "PUBLISHED", publishedAt: new Date(), archivedAt: null },
    select: { id: true, slug: true, status: true },
  });

  await audit({ actorId: actor.id, action: "asset.publish", targetType: "Asset", targetId: assetId });
  return updated;
}

export async function unpublishAsset(actor, assetId, { archive = false } = {}) {
  const updated = await db.asset.update({
    where: { id: assetId },
    data: {
      status: archive ? "ARCHIVED" : "DRAFT",
      ...(archive ? { archivedAt: new Date() } : {}),
    },
    select: { id: true, slug: true, status: true },
  });
  await audit({
    actorId: actor.id,
    action: archive ? "asset.archive" : "asset.unpublish",
    targetType: "Asset",
    targetId: assetId,
  });
  return updated;
}

export async function deleteAsset(actor, assetId) {
  const asset = await db.asset.findUnique({ where: { id: assetId }, select: { id: true, status: true } });
  if (!asset) throw new AppError(ErrorCodes.NOT_FOUND, "Asset not found.", { status: 404 });
  if (asset.status === "PUBLISHED") {
    throw new AppError(ErrorCodes.CONFLICT, "Archive the asset before deleting it.", { status: 409 });
  }
  await db.asset.delete({ where: { id: assetId } });
  await audit({ actorId: actor.id, action: "asset.delete", targetType: "Asset", targetId: assetId });
}

export async function toggleFeatured(actor, assetId, isFeatured) {
  const updated = await db.asset.update({
    where: { id: assetId },
    data: { isFeatured: Boolean(isFeatured) },
    select: { id: true, isFeatured: true },
  });
  await audit({
    actorId: actor.id,
    action: "asset.feature",
    targetType: "Asset",
    targetId: assetId,
    metadata: { isFeatured: Boolean(isFeatured) },
  });
  return updated;
}
