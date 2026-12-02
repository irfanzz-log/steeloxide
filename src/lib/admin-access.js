import { db } from "@/lib/db";
import { ROLES } from "@/lib/rbac";
import { AppError, ErrorCodes } from "@/lib/errors";

/**
 * Global Admin Access Control.
 *
 * Single source of truth: the SiteSetting row with key `admin.access.enabled`.
 * Read on EVERY request (no cache) so a toggle takes effect immediately for
 * admins that are already logged in — no logout/login required.
 *
 * Default is ENABLED when the row is missing, so existing deployments keep
 * working until a superadmin explicitly disables admin access.
 */
export const ADMIN_ACCESS_KEY = "admin.access.enabled";

/** @returns {Promise<boolean>} true when admin operational access is enabled. */
export async function isAdminAccessEnabled() {
  const row = await db.siteSetting.findUnique({ where: { key: ADMIN_ACCESS_KEY } });
  if (!row) return true;
  // value is Json; accept boolean true or { enabled: true } shapes.
  if (typeof row.value === "boolean") return row.value;
  if (row.value && typeof row.value === "object" && "enabled" in row.value) {
    return row.value.enabled !== false;
  }
  return true;
}

/**
 * Reusable authorization guard for every ADMIN mutation (API route, server
 * action, upload endpoint). Call it right after requireUser({ role: ADMIN }).
 *
 * - SUPERADMIN is never blocked (they manage the toggle itself).
 * - ADMIN gets HTTP 403 when global admin access is disabled.
 * - Everyone else is left to requireUser's own role check.
 *
 * Throws AppError so the shared route() wrapper renders a proper 403 JSON.
 */
export async function requireAdminWrite(user) {
  if (!user) {
    throw new AppError(ErrorCodes.UNAUTHENTICATED, "Sign in required.", { status: 401 });
  }
  if (user.role === ROLES.SUPERADMIN) return user;
  if (user.role === ROLES.ADMIN) {
    const enabled = await isAdminAccessEnabled();
    if (!enabled) {
      throw new AppError(
        ErrorCodes.ADMIN_ACCESS_DISABLED,
        "Admin access is currently disabled by a superadmin.",
        { status: 403 },
      );
    }
  }
  return user;
}
