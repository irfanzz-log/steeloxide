import { PrismaClient } from "@/generated/prisma-js/client.js";
import { PrismaPg } from "@prisma/adapter-pg";

// Singleton Prisma Client — avoids connection exhaustion in dev HMR.
const globalForPrisma = globalThis;

function createClient() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.__steeloxidePrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__steeloxidePrisma = db;
}
