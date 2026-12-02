import { Prisma } from "@/generated/prisma-js/client.js";

/**
 * Turn a thrown Prisma driver error into a short, UI-safe reason string.
 * Used by admin pages so a down/degraded database renders a notice instead of
 * a 500, without ever echoing a connection string.
 */
export function dbErrorCode(error) {
  if (error instanceof Prisma.PrismaClientInitializationError) return "DATABASE_UNREACHABLE";
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code ?? "DB_ERROR";
  if (
    String(error?.message ?? "")
      .toLowerCase()
      .match(/econnrefused|connect|timeout|ENOTFOUND/)
  ) {
    return "DATABASE_UNREACHABLE";
  }
  return "DB_ERROR";
}

export function dbErrorMessage(code) {
  switch (code) {
    case "DATABASE_UNREACHABLE":
      return "The database is not reachable. Start Postgres (or check DATABASE_URL) and reload.";
    case "P2021":
    case "P2022":
      return "The database schema is out of date. Run the Prisma migrations.";
    default:
      return "The database query failed. Check the server logs for details.";
  }
}
