// Plan cache backed by KV, with an in-memory fallback for local dev and tests.
// KV writes are best-effort: the free tier allows only 1,000 writes/day, so a
// failed write is silently ignored (the plan is simply rebuilt next time).

export interface CacheStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
}

export const PLAN_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24h

export function createCache(kv?: KVNamespace): CacheStore {
  if (kv) {
    return {
      async get(key) {
        try {
          return await kv.get(key);
        } catch {
          return null;
        }
      },
      async put(key, value, ttlSeconds) {
        try {
          await kv.put(key, value, { expirationTtl: ttlSeconds });
        } catch {
          // Ignore: cache is best-effort.
        }
      },
    };
  }

  const mem = new Map<string, { value: string; expiresAt: number }>();
  return {
    async get(key) {
      const entry = mem.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        mem.delete(key);
        return null;
      }
      return entry.value;
    },
    async put(key, value, ttlSeconds) {
      mem.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    },
  };
}
