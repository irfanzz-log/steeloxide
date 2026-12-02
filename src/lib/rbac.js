import { redirect } from "next/navigation";
import { getSessionUser } from "./auth";
import { AppError, ErrorCodes } from "./errors";

export const ROLES = { MEMBER: "MEMBER", ADMIN: "ADMIN", SUPERADMIN: "SUPERADMIN" };

const RANK = { MEMBER: 0, ADMIN: 1, SUPERADMIN: 2 };

export function hasRole(user, role) {
  if (!user) return false;
  return RANK[user.role] >= RANK[role];
}

/** For route handlers: returns the user or throws a typed error. */
export async function requireUser({ role = ROLES.MEMBER } = {}) {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError(ErrorCodes.UNAUTHENTICATED, "Sign in required.", { status: 401 });
  }
  if (!hasRole(user, role)) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Insufficient role.", { status: 403 });
  }
  return user;
}

/** For pages/layouts: redirects instead of throwing. */
export async function requirePageUser({ role, loginPath = "/login", next } = {}) {
  const user = await getSessionUser();
  if (!user) {
    const target = next ? `${loginPath}?next=${encodeURIComponent(next)}` : loginPath;
    redirect(target);
  }
  if (role && !hasRole(user, role)) redirect("/");
  return user;
}

/**
 * Only a superadmin may modify roles. Admins can never touch superadmin accounts,
 * and nobody can promote themselves.
 */
export function assertCanManageRole(actor, targetUser, nextRole) {
  if (!actor || actor.role !== ROLES.SUPERADMIN) {
    throw new AppError(ErrorCodes.FORBIDDEN, "Only superadmins manage roles.", {
      status: 403,
    });
  }
  if (actor.id === targetUser.id) {
    throw new AppError(ErrorCodes.FORBIDDEN, "You cannot change your own role.", {
      status: 403,
    });
  }
  if (nextRole === ROLES.SUPERADMIN) {
    throw new AppError(
      ErrorCodes.FORBIDDEN,
      "Superadmin promotion is not allowed through the API.",
      { status: 403 },
    );
  }
}
