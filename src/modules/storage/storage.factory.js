import { CloudflareR2Provider } from "./providers/cloudflare-r2.provider";
import { LocalStorageProvider } from "./providers/local.provider";

const globalForStorage = globalThis;

function createProvider() {
  const driver = (process.env.STORAGE_DRIVER ?? "local").toLowerCase();

  if (driver === "r2") {
    const accountId = process.env.R2_ACCOUNT_ID;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    if (!accountId || !accessKeyId || !secretAccessKey) {
      throw new Error(
        "STORAGE_DRIVER=r2 requires R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY",
      );
    }
    return new CloudflareR2Provider({
      accountId,
      accessKeyId,
      secretAccessKey,
      publicBaseUrl: process.env.R2_PUBLIC_BASE_URL,
    });
  }

  return new LocalStorageProvider();
}

export function getStorage() {
  if (!globalForStorage.__steeloxideStorage) {
    globalForStorage.__steeloxideStorage = createProvider();
  }
  return globalForStorage.__steeloxideStorage;
}

export function bucketFor(visibility) {
  return visibility === "public"
    ? (process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public")
    : (process.env.R2_BUCKET_PRIVATE ?? "steeloxide-private");
}

/** Object key layout — versioned previews for cache-busting. */
export const objectKeys = {
  original: (assetId, ext) => `assets/${assetId}/original/source.${ext}`,
  extracted: (assetId, relativePath) => `assets/${assetId}/extracted/${relativePath}`,
  preview: (assetId, version = 1) => `assets/${assetId}/preview/model-v${version}.glb`,
  thumbnail: (assetId, version = 1) => `assets/${assetId}/preview/thumbnail-v${version}.webp`,
  manualPreview: (assetId, version = 1) => `assets/${assetId}/manual-preview/preview-v${version}.webp`,
  image: (assetId, filename) => `assets/${assetId}/images/${filename}`,
};
