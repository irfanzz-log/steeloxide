/**
 * Authorization helpers specific to assets.
 * Route handlers must call these — never trust UI state or client roles.
 */
import { AppError, ErrorCodes } from "@/lib/errors";
import { hasRole, ROLES } from "@/lib/rbac";

export function canManageAssets(user) {
  return hasRole(user, ROLES.ADMIN);
}

export function canDeleteAssets(user) {
  return hasRole(user, ROLES.SUPERADMIN);
}

export function assertCanManageAssets(user) {
  if (!canManageAssets(user)) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Admin role required.", { status: 403 });
  }
}

export function assertCanDeleteAssets(user) {
  if (!canDeleteAssets(user)) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Only superadmins can delete assets.", { status: 403 });
  }
}

/** Preview files for a published asset may be viewed publicly; drafts only by staff. */
export function canViewAssetPreview(user, asset) {
  if (asset?.status === "PUBLISHED") return true;
  return canManageAssets(user);
}
