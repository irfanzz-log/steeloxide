import { z } from "zod";
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MIME_BY_EXTENSION,
} from "@/modules/assets/formats";

/** Allowed original upload formats for the Smart Upload pipeline (all 3D + ZIP). */
export const ALLOWED_EXTENSIONS = [...ALLOWED_UPLOAD_EXTENSIONS];

export { MIME_BY_EXTENSION };

export function extensionOf(filename) {
  const clean = String(filename ?? "").trim().toLowerCase();
  const idx = clean.lastIndexOf(".");
  if (idx < 0) return "";
  return clean.slice(idx + 1);
}

export function sanitizeFilename(filename) {
  return String(filename ?? "upload")
    .replace(/[\\/]/g, "_")
    .replace(/[^\w.\-() ]/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 180);
}

export const uploadInitSchema = z.object({
  filename: z.string().min(1).max(255),
  size: z.coerce.number().int().positive(),
  mimeType: z.string().max(200).optional().default(""),
  // Optional: bind the upload to an existing draft asset.
  assetId: z.string().cuid().optional(),
});

export const MAX_UPLOAD_BYTES = Number(process.env.UPLOAD_MAX_BYTES ?? 2 * 1024 * 1024 * 1024);
export const MULTIPART_THRESHOLD = Number(process.env.UPLOAD_MULTIPART_THRESHOLD ?? 64 * 1024 * 1024);

/**
 * Validate an upload against the storage policy. Returns the normalized
 * descriptor or throws a policy error listing the reason.
 * Content signature verification happens later, in the processing pipeline,
 * where the actual bytes are available (anti-spoofing at rest).
 */
export function validateUploadDescriptor({ filename, size, mimeType }) {
  const ext = extensionOf(filename);
  if (!ext) return { ok: false, code: "UPLOAD_POLICY", message: "File has no extension." };
  if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      code: "UPLOAD_POLICY",
      message: `Unsupported format .${ext}. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}.`,
    };
  }
  if (size <= 0) return { ok: false, code: "UPLOAD_POLICY", message: "File is empty." };
  if (size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "UPLOAD_POLICY",
      message: `File exceeds the ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB upload limit.`,
    };
  }
  const allowedMimes = MIME_BY_EXTENSION[ext] ?? [];
  const mime = String(mimeType ?? "").toLowerCase();
  if (mime && allowedMimes.length && !allowedMimes.some((m) => m === mime)) {
    return {
      ok: false,
      code: "UPLOAD_POLICY",
      message: `MIME type ${mime} does not match .${ext} files.`,
    };
  }
  return { ok: true, ext, safeName: sanitizeFilename(filename), requiresMultipart: size > MULTIPART_THRESHOLD };
}

export const assetDraftSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and dashes only")
    .max(90)
    .optional(),
  shortDescription: z.string().trim().max(280).optional().or(z.literal("")),
  description: z.string().trim().max(8000).optional().or(z.literal("")),
  price: z.coerce.number().int().min(0).max(1_000_000_000),
  currency: z.string().length(3).default("IDR"),
  isFeatured: z.coerce.boolean().optional().default(false),
  categoryIds: z.array(z.string().cuid()).max(6).optional().default([]),
  tagNames: z.array(z.string().trim().min(1).max(32)).max(12).optional().default([]),
  /**
   * Primary preview control — which media the storefront leads with.
   * MODEL pins the converted GLB, IMAGE pins `primaryPreviewImageId`.
   * Validated here, resolved by resolvePrimaryMedia(), never interpreted
   * per-page.
   */
  primaryPreviewType: z.enum(["AUTO", "MODEL", "IMAGE"]).optional(),
  primaryPreviewImageId: z.string().min(1).nullable().optional(),
});

/** Image extensions Preview Control accepts as a pinned cover. */
export const PREVIEW_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];
