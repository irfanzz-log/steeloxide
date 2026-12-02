import { requireUser } from "@/lib/rbac";
import { authorizeDownload, logDownload } from "@/modules/downloads/download.service";
import { getStorage } from "@/modules/storage/storage.factory";
import { AppError, ErrorCodes } from "@/lib/errors";
import { route, ok, clientIp, headersPrivate } from "@/lib/http";

const REASON_MESSAGE = {
  NOT_FOUND: "File not found.",
  NOT_DOWNLOADABLE: "This file is not available for download.",
  PREVIEW_ONLY: "Preview files cannot be downloaded.",
  ASSET_UNAVAILABLE: "This asset is no longer available.",
  NOT_IN_PACKAGE: "This file is not part of any purchasable package.",
  NOT_ENTITLED: "Purchase this asset to download the file.",
  FORBIDDEN: "You are not authorized to download this file.",
};

/**
 * The ONLY endpoint that issues download URLs.
 * Authorization happens first; the signed URL lives for 5 minutes.
 */
export const POST = route(async (request) => {
  const user = await requireUser();
  const body = await request.json().catch(() => ({}));
  const fileId = typeof body.fileId === "string" ? body.fileId : null;
  if (!fileId) throw new AppError(ErrorCodes.VALIDATION, "fileId is required.", { status: 422 });

  const result = await authorizeDownload(user.id, fileId);
  const ip = clientIp(request);

  if (!result.ok) {
    const assetForLog = result.file ?? { assetId: "unknown", id: fileId };
    await logDownload({
      userId: user.id,
      assetId: assetForLog.assetId ?? "unknown",
      fileId: assetForLog.id,
      result: result.reason,
      ip,
    }).catch(() => {});
    throw new AppError(ErrorCodes.DOWNLOAD_FORBIDDEN, REASON_MESSAGE[result.reason] ?? "Not allowed.", {
      status: result.reason === "NOT_FOUND" ? 404 : 403,
    });
  }

  const file = result.file;
  const storage = getStorage();
  const url = await storage.createDownloadUrl({
    bucket: file.bucket,
    key: file.objectKey,
    filename: file.originalFilename,
    expiresIn: 300,
  });

  await logDownload({ userId: user.id, assetId: file.assetId, fileId: file.id, result: "GRANTED", ip });

  const { sha256 } = await import("@/lib/utils");
  return ok(
    {
      url,
      filename: file.originalFilename,
      sizeBytes: Number(file.sizeBytes),
      expiresIn: 300,
      checksum: sha256(file.id).slice(0, 8),
    },
    { headers: headersPrivate },
  );
});
