import path from "node:path";
import { createHmac } from "node:crypto";
import { mkdir, writeFile, readFile, rm, stat, access } from "node:fs/promises";
import { StorageInterface } from "../storage.interface";
import { contentTypeFor, verifyLocalToken, verifyPartToken, resolveObjectPath } from "../local-token";

const baseDir = path.resolve(process.env.LOCAL_STORAGE_DIR ?? "./.storage");
const apiBase = process.env.APP_URL ?? "http://localhost:3000";

function signPayload(payload) {
  return createHmac("sha256", process.env.LOCAL_STORAGE_SECRET ?? "steeloxide-local-dev-secret")
    .update(payload)
    .digest("base64url");
}

function assertBucket(bucket) {
  if (bucket !== "public" && bucket !== "private"
    && bucket !== (process.env.R2_BUCKET_PUBLIC ?? "steeloxide-public")
    && bucket !== (process.env.R2_BUCKET_PRIVATE ?? "steeloxide-private")) {
    throw new Error(`Unknown bucket: ${bucket}`);
  }
}

/**
 * Local disk provider — development fallback with the same contract as R2.
 * Object keys are stored in the DB; URLs are short-lived signed dev routes.
 */
export class LocalStorageProvider extends StorageInterface {
  async createUploadUrl({ bucket, key, expiresIn = 900 }) {
    assertBucket(bucket);
    const expires = Date.now() + expiresIn * 1000;
    const token = signPayload(`put:${bucket}:${key}:${expires}`);
    const qs = new URLSearchParams({ bucket, key, expires: String(expires), token });
    return `${apiBase}/api/upload?${qs.toString()}`;
  }

  async createDownloadUrl({ bucket, key, filename, expiresIn = 900 }) {
    assertBucket(bucket);
    const expires = Date.now() + expiresIn * 1000;
    const token = signPayload(`get:${bucket}:${key}:${expires}:${filename ?? ""}`);
    const qs = new URLSearchParams({
      bucket,
      key,
      expires: String(expires),
      token,
      download: filename ?? "",
    });
    return `/api/files?${qs.toString()}`;
  }

  async uploadObject({ bucket, key, body, contentType }) {
    assertBucket(bucket);
    const target = resolveObjectPath(bucket, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
    return { bucket, key, contentType: contentType ?? contentTypeFor(key) };
  }

  async downloadObject({ bucket, key }) {
    return readFile(resolveObjectPath(bucket, key));
  }

  async deleteObject({ bucket, key }) {
    await rm(resolveObjectPath(bucket, key), { force: true });
  }

  async objectExists({ bucket, key }) {
    try {
      await access(resolveObjectPath(bucket, key));
      return true;
    } catch {
      return false;
    }
  }

  async getObjectMetadata({ bucket, key }) {
    try {
      const info = await stat(resolveObjectPath(bucket, key));
      return {
        size: info.size,
        contentType: contentTypeFor(key),
        etag: null,
        metadata: {},
        lastModified: info.mtime,
      };
    } catch {
      return null;
    }
  }

  async createMultipartUpload({ bucket, key }) {
    assertBucket(bucket);
    const target = resolveObjectPath(bucket, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(`${target}.parts`, "");
    return { uploadId: "local" };
  }

  async createPresignedPartUrls({ bucket, key, partNumbers, expiresIn = 3600 }) {
    assertBucket(bucket);
    const expires = Date.now() + expiresIn * 1000;
    return partNumbers.map((partNumber) => {
      const token = signPayload(`part:${bucket}:${key}:local:${partNumber}:${expires}`);
      const qs = new URLSearchParams({
        bucket,
        key,
        partNumber: String(partNumber),
        expires: String(expires),
        token,
      });
      return { partNumber, url: `/api/upload/parts?${qs.toString()}` };
    });
  }

  async completeMultipartUpload({ bucket, key, parts }) {
    assertBucket(bucket);
    const target = resolveObjectPath(bucket, key);
    const ordered = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    const buffers = [];
    for (const part of ordered) {
      buffers.push(await readFile(`${target}.part${part.partNumber}`));
      await rm(`${target}.part${part.partNumber}`, { force: true });
    }
    await writeFile(target, Buffer.concat(buffers));
    await rm(`${target}.parts`, { force: true });
  }

  async abortMultipartUpload({ bucket, key }) {
    assertBucket(bucket);
    const target = resolveObjectPath(bucket, key);
    await rm(`${target}.parts`, { force: true });
  }

  publicUrl({ key }) {
    return `/api/public/${key.replace(/^\/+/, "")}`;
  }
}

export { verifyLocalToken, verifyPartToken };
