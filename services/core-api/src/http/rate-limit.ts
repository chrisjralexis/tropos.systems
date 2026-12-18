// Fixed-window rate limiting.
// memory   — single instance (demo).
// postgres — shared across API instances (staging/production): one upserted row per key per minute.
import type { Db } from '../db/db';

export type Limiter = (key: string) => Promise<{ ok: boolean; remaining: number; reset: number }>;

export function createRateLimiter(limitPerMin: number, now: () => number = Date.now): Limiter {
  const hits = new Map<string, { n: number; reset: number }>();
  return async (key) => {
    const t = now();
    let h = hits.get(key);
    if (!h || h.reset <= t) { h = { n: 0, reset: t + 60_000 }; hits.set(key, h); }
    h.n++;
    if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset <= t) hits.delete(k);
    return { ok: h.n <= limitPerMin, remaining: Math.max(0, limitPerMin - h.n), reset: h.reset };
  };
}

export function createPgRateLimiter(db: Db, limitPerMin: number, now: () => number = Date.now): Limiter {
  return async (key) => {
    const t = now();
    const window = new Date(Math.floor(t / 60_000) * 60_000);
    const r = await db.sys((q) => q.query<{ hits: number }>(
      `INSERT INTO rate_limit_buckets (bucket_key, window_start, hits) VALUES ($1,$2,1)
       ON CONFLICT (bucket_key, window_start) DO UPDATE SET hits = rate_limit_buckets.hits + 1 RETURNING hits`, [key.slice(0, 200), window.toISOString()]));
    const n = Number(r.rows[0]!.hits);
    return { ok: n <= limitPerMin, remaining: Math.max(0, limitPerMin - n), reset: window.getTime() + 60_000 };
  };
}
