import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { StorageInterface } from "../storage.interface";

const DEFAULT_EXPIRES = 60 * 15;

export class CloudflareR2Provider extends StorageInterface {
  constructor(config) {
    super();
    this.config = config;
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    this.publicBase = config.publicBaseUrl?.replace(/\/$/, "") ?? null;
  }

  async createUploadUrl({ bucket, key, contentType, expiresIn = DEFAULT_EXPIRES }) {
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn });
  }

  async createDownloadUrl({ bucket, key, filename, expiresIn = DEFAULT_EXPIRES }) {
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: filename
        ? `attachment; filename="${filename.replace(/"/g, "")}"`
        : undefined,
    });
    return getSignedUrl(this.client, command, { expiresIn });
  }

  async uploadObject({ bucket, key, body, contentType, metadata }) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        Metadata: metadata,
      }),
    );
    return { bucket, key };
  }

  async downloadObject({ bucket, key }) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const chunks = [];
    for await (const chunk of res.Body) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  async deleteObject({ bucket, key }) {
    await this.client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  async objectExists({ bucket, key }) {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return true;
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404) return false;
      throw error;
    }
  }

  async getObjectMetadata({ bucket, key }) {
    try {
      const head = await this.client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      return {
        size: head.ContentLength ?? null,
        contentType: head.ContentType ?? null,
        etag: head.ETag?.replaceAll('"', "") ?? null,
        metadata: head.Metadata ?? {},
        lastModified: head.LastModified ?? null,
      };
    } catch (error) {
      if (error?.$metadata?.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async createMultipartUpload({ bucket, key, contentType }) {
    const res = await this.client.send(
      new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
    );
    return { uploadId: res.UploadId };
  }

  async createPresignedPartUrls({ bucket, key, uploadId, partNumbers, expiresIn = 60 * 60 }) {
    return Promise.all(
      partNumbers.map(async (partNumber) => ({
        partNumber,
        url: await getSignedUrl(
          this.client,
          new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }),
          { expiresIn },
        ),
      })),
    );
  }

  async completeMultipartUpload({ bucket, key, uploadId, parts }) {
    await this.client.send(
      new CompleteMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })),
        },
      }),
    );
  }

  async abortMultipartUpload({ bucket, key, uploadId }) {
    await this.client.send(
      new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }),
    );
  }

  publicUrl({ key }) {
    if (!this.publicBase) return null;
    return `${this.publicBase}/${key.replace(/^\/+/, "")}`;
  }
}
