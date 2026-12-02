/**
 * Storage abstraction contract.
 * Every storage backend (Cloudflare R2, local disk) implements these methods.
 * Application code must always go through this interface — never import the
 * Cloudflare SDK from pages or components.
 */
export class StorageInterface {
  /* eslint-disable no-unused-vars */
  async createUploadUrl(params) {
    throw new Error("createUploadUrl not implemented");
  }
  async createDownloadUrl(params) {
    throw new Error("createDownloadUrl not implemented");
  }
  async uploadObject(params) {
    throw new Error("uploadObject not implemented");
  }
  async downloadObject(params) {
    throw new Error("downloadObject not implemented");
  }
  async deleteObject(params) {
    throw new Error("deleteObject not implemented");
  }
  async objectExists(params) {
    throw new Error("objectExists not implemented");
  }
  async getObjectMetadata(params) {
    throw new Error("getObjectMetadata not implemented");
  }
  async createMultipartUpload(params) {
    throw new Error("createMultipartUpload not implemented");
  }
  async createPresignedPartUrls(params) {
    throw new Error("createPresignedPartUrls not implemented");
  }
  async completeMultipartUpload(params) {
    throw new Error("completeMultipartUpload not implemented");
  }
  async abortMultipartUpload(params) {
    throw new Error("abortMultipartUpload not implemented");
  }
  /** Public URL for a public-bucket object, or a signed URL otherwise. */
  publicUrl(params) {
    throw new Error("publicUrl not implemented");
  }
  /* eslint-enable no-unused-vars */
}
