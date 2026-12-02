import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  // Storage
  STORAGE_DRIVER: z.enum(["r2", "local"]).default("local"),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_PUBLIC: z.string().default("steeloxide-public"),
  R2_BUCKET_PRIVATE: z.string().default("steeloxide-private"),
  R2_PUBLIC_BASE_URL: z.string().optional(),
  LOCAL_STORAGE_DIR: z.string().default("./.storage"),

  // Queue
  REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
  QUEUE_DRIVER: z.enum(["bullmq", "inline"]).default("inline"),

  // Upload policy
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(2 * 1024 * 1024 * 1024),
  UPLOAD_MULTIPART_THRESHOLD: z.coerce.number().int().positive().default(64 * 1024 * 1024),
});

function loadEnv() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join("\n")}`);
  }
  return parsed.data;
}

let cached;
export function getEnv() {
  if (!cached) cached = loadEnv();
  return cached;
}
