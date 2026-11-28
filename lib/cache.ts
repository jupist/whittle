import "server-only";
import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

const TTL_SECONDS = 60 * 60 * 24 * 7;

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? Redis.fromEnv()
    : null;

const ratelimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(25, "1 m"),
      prefix: "whittle:rl",
      analytics: false,
    })
  : null;

// In-process fallbacks so local dev works without Upstash. They're per-instance
// only, which is fine for development but not real protection in production.
const memCache = new Map<string, { value: unknown; expires: number }>();
const memHits = new Map<string, number[]>();

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    if (redis) return (await redis.get<T>(key)) ?? null;
  } catch (e) {
    console.error("cache get failed", e);
    return null;
  }
  const hit = memCache.get(key);
  if (!hit || hit.expires < Date.now()) return null;
  return hit.value as T;
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    if (redis) {
      await redis.set(key, value, { ex: TTL_SECONDS });
      return;
    }
  } catch (e) {
    console.error("cache set failed", e);
    return;
  }
  if (memCache.size > 5000) memCache.clear();
  memCache.set(key, { value, expires: Date.now() + TTL_SECONDS * 1000 });
}

export async function rateLimit(ip: string): Promise<{ ok: boolean; reset?: number }> {
  if (ratelimit) {
    try {
      const r = await ratelimit.limit(ip);
      return { ok: r.success, reset: r.reset };
    } catch (e) {
      console.error("ratelimit failed", e);
      return { ok: true };
    }
  }
  const now = Date.now();
  const hits = (memHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  hits.push(now);
  memHits.set(ip, hits);
  return { ok: hits.length <= 25 };
}
