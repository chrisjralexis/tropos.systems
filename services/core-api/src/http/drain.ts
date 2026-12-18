// C.9.2.8 (REL-C92-03): graceful drain. Found by the restart test under load: after SIGTERM, keep-alive connections kept
// delivering NEW requests during the grace period, and the database pool was closed while some were still running
// ("Cannot use a pool after calling end on the pool" → 500). Now, once draining starts, new requests are refused at once
// with 503 + Connection: close (clients retry elsewhere), and shutdown waits for the in-flight count to reach zero (or the
// grace period to end) before anything closes the pool.
export interface Drainable<E> {
  fetch: (req: Request, env: E) => Promise<Response>;
  startDraining: () => void;
  inflight: () => number;
  /** Resolves true when no request is in flight, false if `graceMs` elapsed first. */
  idle: (graceMs: number) => Promise<boolean>;
}

export function drainable<E>(inner: (req: Request, env: E) => Response | Promise<Response>): Drainable<E> {
  let draining = false;
  let active = 0;
  const waiters = new Set<() => void>();
  return {
    async fetch(req, env) {
      if (draining) {
        return new Response(JSON.stringify({ error: { code: 'unavailable', message: 'server is restarting; retry shortly' } }),
          { status: 503, headers: { 'content-type': 'application/json', connection: 'close', 'retry-after': '2' } });
      }
      active++;
      try { return await inner(req, env); } finally {
        active--;
        if (active === 0) for (const w of waiters) w();
      }
    },
    startDraining() { draining = true; },
    inflight: () => active,
    idle(graceMs) {
      if (active === 0) return Promise.resolve(true);
      return new Promise((resolve) => {
        const done = (ok: boolean) => { clearTimeout(t); waiters.delete(w); resolve(ok); };
        const w = () => done(true);
        const t = setTimeout(() => done(false), graceMs);
        waiters.add(w);
      });
    },
  };
}
