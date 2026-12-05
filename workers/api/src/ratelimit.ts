/**
 * Fixed-window rate limiter held in isolate memory (no KV / Durable Object —
 * zero extra cost, and the limits only exist to blunt brute-force guessing of
 * transaction ids and webhook replay storms, not to be a WAF).
 *
 * Scope, by design (see docs/zh/FULFILLMENT.md):
 *   - Per Cloudflare isolate. A busy colo runs many isolates, so the effective
 *     ceiling is `limit x isolates`, not `limit`.
 *   - Keys are `${client ip}:${path}`; the ip comes from `cf-connecting-ip`,
 *     which the Workers edge sets (never the client).
 *   - Memory is bounded: at most MAX_BUCKETS keys, the oldest is forgotten first.
 */
export const MAX_BUCKETS = 10_000;

interface Bucket {
  windowStart: number;
  windowMs: number;
  count: number;
}

export interface RateLimitVerdict {
  ok: boolean;
  /** Seconds until the current window ends: 0 when allowed, never below 1 when refused. */
  retryAfter: number;
}

const buckets = new Map<string, Bucket>();

function evictExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart >= bucket.windowMs) buckets.delete(key);
  }
}

export function rateLimit(key: string, limit: number, now = Date.now(), windowMs = 60_000): RateLimitVerdict {
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart >= windowMs) {
    if (!bucket && buckets.size >= MAX_BUCKETS) {
      evictExpired(now);
      if (buckets.size >= MAX_BUCKETS) {
        // Map iteration order is insertion order → this is the oldest key.
        buckets.delete(buckets.keys().next().value as string);
      }
    }
    bucket = { windowStart: now, windowMs, count: 0 };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count <= limit) return { ok: true, retryAfter: 0 };
  return {
    ok: false,
    retryAfter: Math.max(1, Math.ceil((bucket.windowStart + bucket.windowMs - now) / 1000)),
  };
}

export function resetRateLimiter(): void {
  buckets.clear();
}