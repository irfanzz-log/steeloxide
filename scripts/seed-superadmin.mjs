// Bootstrap the first superadmin.
//
// SUPERADMIN is never assignable through the API (assertCanManageRole refuses
// it), so the top of the role ladder has to be seeded out-of-band. This script
// is that out-of-band path — run it once per environment:
//
//   SUPERADMIN_EMAIL=you@example.com SUPERADMIN_PASSWORD=... npm run seed:superadmin
//
// Behaviour:
//  - Creates the account if it does not exist.
//  - If it exists, only promotes the role; the password is left untouched
//    unless SUPERADMIN_RESET_PASSWORD=1 is set.
//  - Never prints the password.
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma-js/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { hash as argonHash } from "@node-rs/argon2";

const ARGON_OPTIONS = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 };

const email = (process.env.SUPERADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.SUPERADMIN_PASSWORD ?? "";
const resetPassword = process.env.SUPERADMIN_RESET_PASSWORD === "1";

function fail(message) {
  console.error(`seed:superadmin — ${message}`);
  process.exit(1);
}

if (!email) fail("SUPERADMIN_EMAIL is required.");
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("SUPERADMIN_EMAIL is not a valid address.");
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

try {
  const existing = await db.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });

  if (existing) {
    if (existing.role === "SUPERADMIN" && !resetPassword) {
      console.log(`seed:superadmin — ${email} is already a superadmin; nothing to do.`);
    } else {
      if (resetPassword) {
        if (password.length < 10) fail("SUPERADMIN_PASSWORD must be at least 10 characters to reset.");
        await db.user.update({
          where: { id: existing.id },
          data: {
            role: "SUPERADMIN",
            isActive: true,
            passwordHash: await argonHash(password, ARGON_OPTIONS),
          },
        });
        console.log(`seed:superadmin — ${email} promoted to superadmin and password reset.`);
      } else {
        await db.user.update({
          where: { id: existing.id },
          data: { role: "SUPERADMIN", isActive: true },
        });
        console.log(`seed:superadmin — ${email} promoted to superadmin (password unchanged).`);
      }
      // Role changes must invalidate existing sessions.
      await db.session.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  } else {
    if (password.length < 10) fail("SUPERADMIN_PASSWORD must be at least 10 characters for a new account.");
    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      fail("SUPERADMIN_PASSWORD must include letters and numbers (same rule as registration).");
    }
    const user = await db.user.create({
      data: {
        email,
        name: "Superadmin",
        passwordHash: await argonHash(password, ARGON_OPTIONS),
        role: "SUPERADMIN",
      },
      select: { id: true },
    });
    await db.auditLog.create({
      data: {
        actorId: null,
        action: "user.seeded_superadmin",
        targetType: "User",
        targetId: user.id,
        metadata: { email, source: "scripts/seed-superadmin.mjs" },
      },
    });
    console.log(`seed:superadmin — created superadmin ${email}.`);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  await db.$disconnect();
}
