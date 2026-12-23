// C.10.8: a part that Core needs does not answer. Found and measured in the staging rehearsal (scripts/staging-faults.mjs); these are the
// rules behind it. Synthetic data only.
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db/db';
import { createApp } from '../src/http/app';
import { PartAway } from '../src/http/errors';
import { createS3Store } from '../src/storage/objects';
import { createWatch } from '../src/services/watch';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const PDF = new TextEncoder().encode('%PDF-1.4\n% SYNTHETIC\n%%EOF\n');
const upload = async () => {
  const r = await createApp(h.deps, h.svc).request('/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report', { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'application/pdf', 'x-filename': 'a.pdf' }, body: PDF });
  return { status: r.status, headers: r.headers, json: await r.json() as any };
};

describe('the file storage', () => {
  it('refuses an upload with 503, says what is away and how long to wait, and leaves nothing behind', async () => {
    const before = (await sys('SELECT (SELECT count(*) FROM documents) d, (SELECT count(*) FROM storage_upload_intents) i'))[0], put = h.deps.objects.put;
    h.deps.objects.put = async () => { throw new PartAway('storage', 'ECONNREFUSED'); };
    try {
      const r = await upload(); expect(r.status).toBe(503); expect(r.json.error).toMatchObject({ code: 'upstream_unavailable' });
      expect(r.json.error.message).toMatch(/file storage.*not stored/); expect(JSON.stringify(r.json)).not.toMatch(/ECONNREFUSED/); expect(r.headers.get('retry-after')).toBe('30');
    } finally { h.deps.objects.put = put; }
    expect((await sys('SELECT (SELECT count(*) FROM documents) d, (SELECT count(*) FROM storage_upload_intents) i'))[0]).toEqual(before);
    expect((await upload()).status).toBe(201);
  });
  it('no answer and a 5xx mean "away"; a refusal does not, because waiting does not help', async () => {
    const env = { AWS_ACCESS_KEY_ID: 'a', AWS_SECRET_ACCESS_KEY: 'b' }, store = (f: () => Promise<Response>) => createS3Store({ S3_ENDPOINT: 'https://o.example.invalid', S3_BUCKET: 'b', S3_REGION: undefined }, env, f as unknown as typeof fetch);
    const of = (f: () => Promise<Response>) => store(f).get('t/doc_1').then(() => null, (e: Error) => e);
    expect(await of(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); })).toMatchObject({ name: 'PartAway', part: 'storage' });
    expect(await of(async () => new Response('<Code>SlowDown</Code>', { status: 503 }))).toMatchObject({ name: 'PartAway', message: 'storage does not answer: 503 SlowDown' });
    expect(await of(async () => new Response('<Code>AccessDenied</Code>', { status: 403 }))).toMatchObject({ name: 'Error', message: 'object store GET failed (403 AccessDenied)' });
  });
});

describe('the watch of an API copy', () => {
  function watched() {
    const raised: string[] = []; let db: 'ok' | 'away' | 'silent' = 'ok', age = 0;
    const deps = { ...h.deps, cfg: { ...h.deps.cfg, ENGINE: 'off' as const }, heartbeat: { engineAt: null }, alerts: { alert: (k: string) => { raised.push(k); }, settled: async () => [] }, jobs: { ...h.deps.jobs },
      db: { ...h.deps.db, query: ((...a: Parameters<typeof h.deps.db.query>) => (db === 'ok' ? h.deps.db.query(...a) : db === 'silent' ? new Promise(() => {}) : Promise.reject(new PartAway('database', 'ECONNREFUSED')))) as typeof h.deps.db.query } };
    const worker = async (minutes: number) => { age = minutes; await sys(`DELETE FROM jobs WHERE kind='monitor.check'`); await sys(`INSERT INTO jobs (kind, payload, state, run_at, created_at, updated_at) VALUES ('monitor.check','{}','done',$1,$1,$1)`, [new Date(h.deps.now().getTime() - age * 60_000).toISOString()]); };
    // The real patience (20 s) for a database that answers: how long a healthy one takes is not what is tested here. A silent one is
    // waited for on a clock of the test.
    const watch = createWatch(deps as never);
    const look = async () => {
      if (db !== 'silent') return watch();
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try { const waiting = watch(); await vi.advanceTimersByTimeAsync(20_000); await waiting; } finally { vi.useRealTimers(); }
    };
    return { raised, look, set: (s: typeof db) => { db = s; }, worker };
  }
  it('says that the worker has stopped, at the second look, and that it is back', async () => {
    const w = watched(); await w.worker(1); await w.look(); await w.look(); expect(w.raised).toEqual([]);
    await w.worker(10); await w.look(); expect(w.raised).toEqual([]); await w.look(); expect(w.raised).toEqual(['health.worker']);
    await w.worker(0); await w.look(); await w.look(); expect(w.raised).toEqual(['health.worker', 'health.worker.recovered']);
  });
  it('says that the database is away, also when it gives no answer at all; and claims nothing about the worker then', async () => {
    for (const how of ['away', 'silent'] as const) { const w = watched(); await w.worker(0); w.set(how); await w.look(); await w.look(); expect(w.raised, how).toEqual(['health.database']); w.set('ok'); await w.look(); expect(w.raised).toEqual(['health.database', 'health.database.recovered']); }
  });
  it('a copy that is being stopped says nothing', async () => { const w = watched(); await w.worker(30); (h.deps.heartbeat as { draining?: boolean }).draining = false; await w.look(); expect(w.raised).toEqual([]); });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('the database, over a network that goes silent (PostgreSQL)', () => {
  it('a request stops waiting by itself, the connection is not used again, and the next request works', async () => {
    const real = new URL(process.env.TEST_DATABASE_URL!); let silent = false;
    const pipes = new Set<net.Socket>(), wire = net.createServer((c) => { const up = net.connect(Number(real.port || 5432), real.hostname); for (const s of [c, up]) { pipes.add(s); s.on('error', () => {}); s.on('close', () => { c.destroy(); up.destroy(); }); } c.on('data', (d) => { if (!silent) up.write(d); }); up.on('data', (d) => { if (!silent) c.write(d); }); });
    await new Promise<void>((ok) => { wire.listen(0, '127.0.0.1', ok); });
    const url = new URL(real); url.hostname = '127.0.0.1'; url.port = String((wire.address() as net.AddressInfo).port);
    const db = await openDb({ DATABASE_URL: url.toString(), PGLITE_DIR: undefined, DB_POOL_MAX: 1, DB_STATEMENT_TIMEOUT_MS: 500 } as never);
    try {
      expect((await db.query('SELECT 1 AS a')).rows).toEqual([{ a: 1 }]);
      silent = true; const t = Date.now(), e = await db.sys((q) => q.query('SELECT 1')).catch((x: Error) => x);
      expect(e).toMatchObject({ name: 'PartAway', part: 'database' }); expect(Date.now() - t).toBeLessThan(9_000); // 0.5 s for the server, 5 s more here
      silent = false; expect((await db.sys((q) => q.query('SELECT 2 AS a'))).rows).toEqual([{ a: 2 }]);
    } finally { await db.close(); for (const s of pipes) s.destroy(); wire.close(); }
  }, 20_000);
});

describe('documents-verify (after a restore)', () => {
  it('finds a missing and a changed file, and tells both from a storage that does not answer', async () => {
    const { verifyDocuments, formatDocuments } = await import('../src/ops/documents-verify');
    const ids: string[] = []; for (let i = 0; i < 3; i++) ids.push((await upload()).json.id);
    await sys(`UPDATE documents SET state='stored', scan_status='clean' WHERE id = ANY($1)`, [ids]);
    const good = await verifyDocuments(h.deps.db, h.deps.objects, 2); expect(good).toMatchObject({ ok: true, missing: [], changed: [], unread: [] }); expect(good.checked).toBeGreaterThanOrEqual(3);
    const get = h.deps.objects.get, of = (id: string) => (key: string) => key.endsWith(id);
    h.deps.objects.get = async (key) => { if (of(ids[0]!)(key)) return null; if (of(ids[1]!)(key)) return { bytes: new Uint8Array([1]), contentType: 'application/pdf' }; if (of(ids[2]!)(key)) throw new PartAway('storage', 'ECONNREFUSED'); return get.call(h.deps.objects, key); };
    try {
      const r = await verifyDocuments(h.deps.db, h.deps.objects); expect(r).toMatchObject({ ok: false, missing: [ids[0]], changed: [ids[1]], unread: [{ id: ids[2] }] });
      expect(formatDocuments(r)).toMatch(/1 missing, 1 changed, 1 not readable/); expect(formatDocuments(r)).not.toMatch(/a\.pdf/);
    } finally { h.deps.objects.get = get; }
  });
});
