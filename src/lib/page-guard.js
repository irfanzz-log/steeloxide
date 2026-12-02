import { getSessionUser } from "./auth";
import { hasRole, ROLES } from "./rbac";

/**
 * Per-page role guard.
 *
 * A redirect fired from a route-group layout does NOT prevent the sibling page
 * segment from rendering: with Cache Components / PPR the page streams its RSC
 * payload while the layout resolves, so page-level data would still reach an
 * unauthorized client even though the browser is redirected.
 *
 * Every protected page therefore calls this at the top of its data-loading
 * island, BEFORE issuing any query. Returns the viewer on success, or null —
 * in which case the caller renders a neutral notice and never touches the
 * database.
 *
 * Route handlers are separate: they use requireUser({ role }) from ./rbac.
 */
export async function guardPage(role = ROLES.MEMBER) {
  const user = await getSessionUser();
  if (!user) return null;
  if (!hasRole(user, role)) return null;
  return user;
}

/** Guard for /admin/* islands. */
export async function guardAdminPage() {
  return guardPage(ROLES.ADMIN);
}

/** Guard for /superadmin/* islands. */
export async function guardSuperadminPage() {
  return guardPage(ROLES.SUPERADMIN);
}
