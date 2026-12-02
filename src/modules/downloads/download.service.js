import { db } from "@/lib/db";

/** Files in this set are never downloadable through the customer API. */
const NON_DOWNLOADABLE_ROLES = new Set(["PREVIEW", "THUMBNAIL", "MANUAL_PREVIEW"]);

/**
 * Resolve the packages a user is entitled to for an asset.
 * Entitlement rules (evaluated server-side only):
 *  - Free asset (price = 0) & published & the file is part of a package → granted
 *  - Paid asset → requires a PAID order item + a DownloadGrant row
 */
export async function packagesForUser(userId, assetId) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true },
  });
  if (!user?.isActive) return { packages: [], canDownloadAll: false, isAdmin: false };

  const isAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";

  const asset = await db.asset.findUnique({
    where: { id: assetId },
    select: {
      id: true,
      status: true,
      price: true,
      packages: {
        select: {
          id: true,
          name: true,
          items: { select: { fileId: true, file: { select: { role: true, isDownloadable: true } } } },
        },
      },
    },
  });
  if (!asset) return { packages: [], canDownloadAll: false, isAdmin };

  if (isAdmin) {
    return { packages: asset.packages, canDownloadAll: true, isAdmin: true };
  }

  const paid = await db.orderItem.findFirst({
    where: {
      assetId,
      order: { userId, status: "PAID" },
    },
    select: { id: true, packageId: true },
  });

  const free = asset.price === 0 && asset.status === "PUBLISHED";

  const packages = asset.packages
    .filter((p) => (free ? true : p.id === paid?.packageId))
    .map((p) => ({
      id: p.id,
      name: p.name,
      files: p.items
        .filter((i) => i.file.isDownloadable && !NON_DOWNLOADABLE_ROLES.has(i.file.role))
        .map((i) => i.fileId),
    }))
    .filter((p) => p.files.length > 0);

  const grantedIds = new Set(
    (
      await db.downloadGrant.findMany({
        where: { userId, assetId, revokedAt: null },
        select: { fileId: true, expiresAt: true },
      })
    )
      .filter((g) => !g.expiresAt || g.expiresAt.getTime() > Date.now())
      .map((g) => g.fileId),
  );

  const allowed = new Set();
  for (const p of packages) for (const fileId of p.files) allowed.add(fileId);

  const available = await db.assetFile.findMany({
    where: {
      assetId,
      isDownloadable: true,
      role: { notIn: [...NON_DOWNLOADABLE_ROLES] },
    },
    select: { id: true, originalFilename: true, extension: true, sizeBytes: true, role: true },
    orderBy: { createdAt: "asc" },
  });

  return {
    packages,
    isAdmin: false,
    canDownloadAll: false,
    free,
    purchased: Boolean(paid),
    files: available.map((f) => ({
      ...f,
      sizeBytes: Number(f.sizeBytes),
      allowed: allowed.has(f.id) || grantedIds.has(f.id),
    })),
  };
}

/**
 * Authorize a single file download. Throws a typed error if not permitted.
 * Returns the AssetFile row (never exposes storage keys to callers that
 * forward the response to a browser — the route only uses them server-side).
 */
export async function authorizeDownload(userId, fileId) {
  const file = await db.assetFile.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      assetId: true,
      role: true,
      isDownloadable: true,
      objectKey: true,
      bucket: true,
      originalFilename: true,
      mimeType: true,
      extension: true,
      sizeBytes: true,
      asset: { select: { id: true, status: true, price: true } },
    },
  });

  if (!file) return { ok: false, reason: "NOT_FOUND" };
  if (!file.isDownloadable) return { ok: false, reason: "NOT_DOWNLOADABLE", file };
  if (NON_DOWNLOADABLE_ROLES.has(file.role)) return { ok: false, reason: "PREVIEW_ONLY", file };
  if (file.asset.status !== "PUBLISHED") return { ok: false, reason: "ASSET_UNAVAILABLE", file };

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true },
  });
  if (!user?.isActive) return { ok: false, reason: "FORBIDDEN", file };

  const isAdmin = user.role === "ADMIN" || user.role === "SUPERADMIN";
  if (isAdmin) return { ok: true, file };

  // File must belong to a package on this asset (no loose originals).
  const inPackage = await db.assetPackageItem.findFirst({
    where: { fileId, package: { assetId: file.assetId } },
    select: { packageId: true },
  });
  if (!inPackage) return { ok: false, reason: "NOT_IN_PACKAGE", file };

  const grant = await db.downloadGrant.findFirst({
    where: {
      userId,
      fileId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { id: true },
  });
  if (grant) return { ok: true, file };

  // Free assets: package membership is the entitlement.
  if (file.asset.price === 0) return { ok: true, file, reason: "FREE" };

  // Paid assets: require a PAID order for this asset.
  const paid = await db.orderItem.findFirst({
    where: { assetId: file.assetId, order: { userId, status: "PAID" } },
    select: { id: true },
  });
  if (paid) return { ok: true, file, reason: "PURCHASED" };

  return { ok: false, reason: "NOT_ENTITLED", file };
}

export async function logDownload({ userId, assetId, fileId, result, ip }) {
  const { sha256 } = await import("@/lib/utils");
  await db.downloadLog.create({
    data: {
      userId,
      assetId,
      fileId,
      result: result.slice(0, 40),
      ipHash: ip ? sha256(ip).slice(0, 32) : null,
    },
  });
}

export async function grantEntitlementsForOrder(orderId) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      userId: true,
      status: true,
      items: {
        select: {
          assetId: true,
          packageId: true,
          asset: { select: { packages: { select: { id: true, items: { select: { fileId: true } } } } } },
        },
      },
    },
  });
  if (!order || order.status !== "PAID") return { granted: 0 };

  const rows = [];
  for (const item of order.items) {
    const pkgs = order.items.length && item.packageId
      ? item.asset.packages.filter((p) => p.id === item.packageId)
      : item.asset.packages;
    for (const pkg of pkgs) {
      for (const file of pkg.items) {
        rows.push({
          userId: order.userId,
          assetId: item.assetId,
          fileId: file.fileId,
          orderId: order.id,
          reason: "PURCHASE",
        });
      }
    }
  }
  if (!rows.length) return { granted: 0 };
  const res = await db.downloadGrant.createMany({ data: rows, skipDuplicates: true });
  return { granted: res.count };
}
