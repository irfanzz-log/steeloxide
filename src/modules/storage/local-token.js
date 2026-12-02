import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const baseDir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "./.storage");
const publicBucketName = process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public";
const privateBucketName = process.env.R2_BUCKET_PRIVATE ?? "steeloxide-private";
const roots = {
  public: path.join(baseDir, "public"),
  private: path.join(baseDir, "private"),
  [publicBucketName]: path.join(baseDir, "public"),
  [privateBucketName]: path.join(baseDir, "private"),
};

function secret() {
  return process.env.LOCAL_STORAGE_SECRET ?? "steeloxide-local-dev-secret";
}

function signPayload(payload) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Shared token verification for the dev-only local storage routes
 * (/api/files, /api/upload, /api/upload/parts).
 */
export function verifyLocalToken({ kind, bucket, key, expires, token, extra = "" }) {
  if (!bucket || !key || !expires || !token) return false;
  if (Number(expires) < Date.now()) return false;
  if (!roots[bucket]) return false;
  const expected = signPayload(`${kind}:${bucket}:${key}:${expires}${extra}`);
  return safeEqual(expected, token);
}

export function verifyPartToken({ bucket, key, uploadId, partNumber, expires, token }) {
  if (Number(expires) < Date.now()) return false;
  if (!roots[bucket]) return false;
  const expected = signPayload(`part:${bucket}:${key}:${uploadId}:${partNumber}:${expires}`);
  return safeEqual(expected, token);
}

export function resolveObjectPath(bucket, key) {
  const root = roots[bucket];
  if (!root) throw new Error("Unknown bucket");
  const resolved = path.resolve(root, key);
  if (!resolved.startsWith(root + path.sep)) throw new Error("Invalid object key");
  return resolved;
}

export async function readObject(bucket, key) {
  return readFile(resolveObjectPath(bucket, key));
}

export function contentTypeFor(key) {
  const ext = path.extname(key).toLowerCase();
  return (
    {
      ".glb": "model/gltf-binary",
      ".gltf": "model/gltf+json",
      ".bin": "application/octet-stream",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".avif": "image/avif",
      ".zip": "application/zip",
      ".blend": "application/octet-stream",
      ".fbx": "application/octet-stream",
      ".obj": "text/plain",
      ".mtl": "text/plain",
    }[ext] ?? "application/octet-stream"
  );
}
