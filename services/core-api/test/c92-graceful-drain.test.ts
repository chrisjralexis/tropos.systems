// C.9.2.8 (REL-C92-03): during shutdown, new requests are refused with 503 + Connection: close, in-flight requests
// finish, and shutdown waits for them (or the grace period) before the database pool closes.
import { describe, expect, it } from 'vitest';
import { drainable } from '../src/http/drain';

const slow = (ms: number) => async () => { await new Promise((r) => setTimeout(r, ms)); return new Response('ok'); };

describe('graceful drain (C.9.2.8)', () => {
  it('counts in-flight requests and waits for them before reporting idle', async () => {
    const d = drainable(slow(80));
    const inFlight = d.fetch(new Request('http://x/a'), {});
    expect(d.inflight()).toBe(1);
    d.startDraining();
    const t = Date.now();
    expect(await d.idle(2000)).toBe(true);
    expect(Date.now() - t).toBeGreaterThanOrEqual(60);
    expect((await inFlight).status).toBe(200); // the in-flight request completed normally
    expect(d.inflight()).toBe(0);
  });
  it('refuses new requests once draining, with Connection: close and Retry-After', async () => {
    const d = drainable(slow(1));
    d.startDraining();
    const r = await d.fetch(new Request('http://x/b'), {});
    expect(r.status).toBe(503);
    expect(r.headers.get('connection')).toBe('close');
    expect(r.headers.get('retry-after')).toBe('2');
    expect(d.inflight()).toBe(0);
  });
  it('reports false when the grace period ends first, and counts down even when the handler throws', async () => {
    const d = drainable(slow(300));
    void d.fetch(new Request('http://x/c'), {});
    expect(await d.idle(20)).toBe(false);
    const e = drainable(async () => { throw new Error('boom'); });
    await expect(e.fetch(new Request('http://x/d'), {})).rejects.toThrow('boom');
    expect(e.inflight()).toBe(0);
    expect(await e.idle(10)).toBe(true);
  });
});
