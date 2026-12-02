// In-process sliding-window rate limiter.
// Single-node safe; if the app scales horizontally move the store to Redis.
const buckets = new Map();

const MAX_KEYS = 20_000;

/**
 * @returns {{ ok: boolean, remaining: number, retryAfter: number }}
 */
export function rateLimit(key, { limit = 10, windowMs = 60_000 } = {}) {
  const now = Date.now();
  let entry = buckets.get(key);

  if (!entry || now - entry.start >= windowMs) {
    entry = { start: now, count: 0 };
    buckets.set(key, entry);
  }

  entry.count += 1;

  if (buckets.size > MAX_KEYS) {
    // Cheap eviction: drop everything older than two windows.
    for (const [k, v] of buckets) {
      if (now - v.start > windowMs * 2) buckets.delete(k);
    }
  }

  const remaining = Math.max(0, limit - entry.count);
  return {
    ok: entry.count <= limit,
    remaining,
    retryAfter: Math.ceil((entry.start + windowMs - now) / 1000),
  };
}

export function clientKey(request, scope) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return `${scope}:${ip}`;
}
