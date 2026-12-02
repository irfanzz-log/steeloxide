import { getSessionUser, revokeSession, clearSessionCookie } from "@/lib/auth";
import { assertCsrf, clearCsrfCookie } from "@/lib/csrf";
import { audit } from "@/lib/audit";
import { ok, route } from "@/lib/http";

export const POST = route(async (request) => {
  await assertCsrf(request);
  const user = await getSessionUser();
  if (user) {
    await revokeSession(user.sessionId);
    await audit({ actorId: user.id, action: "auth.logout", targetType: "User", targetId: user.id, request });
  }
  // Clear BOTH cookies so no stale credential (session or CSRF) survives logout.
  await clearSessionCookie();
  await clearCsrfCookie();
  return ok({ ok: true });
});
