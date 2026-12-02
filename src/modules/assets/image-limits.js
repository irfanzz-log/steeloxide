/**
 * Shared image-upload limits. Imported by the API route (server) and the
 * admin gallery (client) so the two never drift apart.
 */
export const MAX_IMAGES = 12;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB per image
export const IMAGE_MIME_EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/avif": ".avif",
};
