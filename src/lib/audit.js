import { db } from "./db";
import { sha256 } from "./utils";

/**
 * Append-only audit trail for sensitive actions.
 * Never log secrets, passwords, tokens or signed URLs here.
 */
export async function audit({ actorId, action, targetType, targetId, metadata, request }) {
  const ip =
    request?.headers?.get?.("x-forwarded-for")?.split(",")[0]?.trim() ||
    request?.headers?.get?.("x-real-ip") ||
    null;

  try {
    await db.auditLog.create({
      data: {
        actorId: actorId ?? null,
        action,
        targetType: targetType ?? null,
        targetId: targetId ?? null,
        metadata: metadata ?? undefined,
        ipHash: ip ? sha256(ip).slice(0, 32) : null,
      },
    });
  } catch (error) {
    // Audit failures must not break the primary action, but must be visible.
    console.error("[audit] failed to write entry", { action, targetId }, error);
  }
}
