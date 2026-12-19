import { redis } from "@/lib/redis";

/**
 * The caller's IP as Vercel reports it. Vercel overwrites X-Forwarded-For at
 * its edge, so a client can't spoof it there. Locally this is often "unknown".
 */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

// INCR and EXPIRE in one step, so a counter can never be left without an expiry.
const INCR_WITH_TTL =
  "local n = redis.call('INCR', KEYS[1]) if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return n";

let warned = false;
function warnNoRedis() {
  if (warned || process.env.NODE_ENV !== "production") return;
  warned = true;
  console.warn("rate limit: UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set, limits are off");
}

/**
 * Add one to `key` and return the new count. The counter expires
 * `windowSeconds` after its first hit. Returns 0 when Redis isn't set up or is
 * unreachable, so an outage doesn't take the site down with it.
 */
export async function bump(key: string, windowSeconds: number): Promise<number> {
  if (!redis) {
    warnNoRedis();
    return 0;
  }
  try {
    return Number(await redis.eval(INCR_WITH_TTL, [key], [String(windowSeconds)]));
  } catch (e) {
    console.error("rate limit: Redis unavailable", e);
    return 0;
  }
}

/** Count a hit and say whether `key` is still within `limit` hits per window. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return (await bump(key, windowSeconds)) <= limit;
}

/** Without counting anything, say whether `key` has already reached `limit`. */
export async function atLimit(key: string, limit: number): Promise<boolean> {
  if (!redis) {
    warnNoRedis();
    return false;
  }
  try {
    return Number((await redis.get(key)) ?? 0) >= limit;
  } catch (e) {
    console.error("rate limit: Redis unavailable", e);
    return false;
  }
}
