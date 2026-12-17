// C.9.6.1 C961-05 / C961-06: orphan reconciliation identifies objects by ETag (S3) or SHA-256 (local), size and
// full-precision time; deletion is conditional on that identity; destructive execution is refused on a store whose
// conditional deletion is unverified; every key has a durable ledger row and an interrupted execution is recovered by
// inspection only — never resumed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createLocalStore, createS3Store } from '../src/storage/objects';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
// C.9V VG-04: owner-level steps (simulated upgrades, tampering) use the schema owner's connection, not the runtime login.
const osys = async <T = any>(sql: string, args: unknown[] = []) => (await h.owner()).sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const enc = (s: string) => new TextEncoder().encode(s);
const local = () => h.deps.objects.kind === 'local';
const at = async (key: string, t: Date) => utimes(path.join(h.deps.cfg.OBJECT_STORAGE_DIR, key), t, t);
const old = () => new Date(h.deps.now().getTime() - 48 * 3_600_000);
const dry = () => h.req('POST', '/v1/admin/storage/orphans', { as: U.admin, body: {} });
const rv = (id: string, action: string, as: string, body: object = {}) => h.req('POST', `/v1/admin/storage/orphan-reviews/${id}/${action}`, { as, body });
const approved = async () => { const r = (await dry()).json; expect((await rv(r.reviewId, 'approve', U.admin2)).status).toBe(200); return r; };

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('C961-05: object identity and conditional deletion', () => {
  it('a same-second, same-size rewrite is detected by content identity and kept', async () => {
    if (!local()) return;
    const t = old();
    await h.deps.objects.put('ten_c961/doc_same_second', enc('aaaa'), 'text/plain'); await at('ten_c961/doc_same_second', t);
    const r = await approved();
    const cand = r.candidates.find((x: any) => x.key === 'ten_c961/doc_same_second');
    expect(cand).toMatchObject({ size: 4, etag: expect.stringMatching(/^[0-9a-f]{64}$/) });
    await writeFile(path.join(h.deps.cfg.OBJECT_STORAGE_DIR, 'ten_c961/doc_same_second'), 'bbbb'); await at('ten_c961/doc_same_second', t);
    const ex = (await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' })).json;
    expect(ex.result.find((o: any) => o.key === 'ten_c961/doc_same_second')).toMatchObject({ outcome: 'kept', reason: expect.stringMatching(/changed/) });
    expect(new TextDecoder().decode((await h.deps.objects.get('ten_c961/doc_same_second'))!.bytes)).toBe('bbbb');
    expect(ex.ledger.every((l: any) => !['pending', 'deleting'].includes(l.state))).toBe(true);
  });

  it('local deleteIfMatch deletes only the reviewed version and never overwrites a newer one', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'c961-objects-'));
    const s = createLocalStore(dir);
    await s.put('t/doc_a', enc('one'), 'text/plain');
    const first = (await s.head('t/doc_a'))!;
    await s.put('t/doc_a', enc('two'), 'text/plain');
    expect(await s.deleteIfMatch('t/doc_a', first.etag)).toBe('changed');
    expect(await readFile(path.join(dir, 't/doc_a'), 'utf8')).toBe('two');
    expect(await s.deleteIfMatch('t/doc_a', (await s.head('t/doc_a'))!.etag)).toBe('deleted');
    expect(await s.head('t/doc_a')).toBeNull();
    expect(await s.deleteIfMatch('t/doc_a', first.etag)).toBe('absent');
    expect((await s.list()).map((o) => o.key)).toEqual([]);
  });

  it('S3: ETag and size come from LIST and HEAD; an entry without an ETag is refused; DELETE carries If-Match', async () => {
    const calls: { method: string; ifMatch: string | null }[] = [];
    let deleteStatus = 412;
    const fake = (async (req: Request) => {
      calls.push({ method: req.method, ifMatch: req.headers.get('if-match') });
      if (req.method === 'GET' && req.url.includes('list-type')) {
        return new Response('<ListBucketResult><Contents><Key>t/doc_a</Key><LastModified>2026-12-01T10:00:00.123Z</LastModified><ETag>&quot;abc&quot;</ETag><Size>3</Size></Contents></ListBucketResult>'.replace(/&quot;/g, '"'));
      }
      if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { 'last-modified': 'Tue, 01 Dec 2026 10:00:00 GMT', etag: '"abc"', 'content-length': '3' } });
      if (req.method === 'DELETE') return new Response(null, { status: deleteStatus });
      return new Response(null, { status: 500 });
    }) as unknown as typeof fetch;
    const env = { AWS_ACCESS_KEY_ID: 'synthetic', AWS_SECRET_ACCESS_KEY: 'synthetic' };
    const unverified = createS3Store({ S3_BUCKET: 'b', S3_ENDPOINT: 'https://s3.example.invalid', S3_REGION: 'us-east-1' }, env, fake);
    expect(unverified.conditionalDelete).toBe(false);
    await expect(unverified.deleteIfMatch('t/doc_a', 'abc')).rejects.toThrow(/not been verified/);
    const s = createS3Store({ S3_BUCKET: 'b', S3_ENDPOINT: 'https://s3.example.invalid', S3_REGION: 'us-east-1', S3_CONDITIONAL_DELETE: 'if-match' }, env, fake);
    expect(s.conditionalDelete).toBe(true);
    expect(await s.list()).toEqual([{ key: 't/doc_a', lastModified: new Date('2026-12-01T10:00:00.123Z'), etag: 'abc', size: 3 }]);
    expect(await s.head('t/doc_a')).toMatchObject({ etag: 'abc', size: 3 });
    expect(await s.deleteIfMatch('t/doc_a', 'abc')).toBe('changed');
    deleteStatus = 204;
    expect(await s.deleteIfMatch('t/doc_a', 'abc')).toBe('deleted');
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.ifMatch)).toEqual(['"abc"', '"abc"']);
    const noEtag = createS3Store({ S3_BUCKET: 'b', S3_ENDPOINT: 'https://s3.example.invalid' }, env,
      (async () => new Response('<ListBucketResult><Contents><Key>t/doc_a</Key><LastModified>2026-12-01T10:00:00Z</LastModified></Contents></ListBucketResult>')) as unknown as typeof fetch);
    await expect(noEtag.list()).rejects.toThrow(/without LastModified, ETag or Size/);
  });

  it('execution is refused when the store cannot delete conditionally; the review stays approved', async () => {
    const r = await approved();
    const saved = h.deps.objects.conditionalDelete;
    (h.deps.objects as { conditionalDelete: boolean }).conditionalDelete = false;
    try {
      const ex = await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' });
      expect(ex.status).toBe(409);
      expect(ex.json.error.message).toMatch(/destructive reconciliation is disabled/);
      expect((await h.req('GET', `/v1/admin/storage/orphan-reviews/${r.reviewId}`, { as: U.admin })).json.status).toBe('approved');
    } finally { (h.deps.objects as { conditionalDelete: boolean }).conditionalDelete = saved; }
    await rv(r.reviewId, 'cancel', U.admin);
  });

  it('a review stored before identity checks (no etag) keeps every object', async () => {
    if (!local()) return;
    await h.deps.objects.put('ten_c961/doc_legacy_review', enc('legacy'), 'text/plain'); await at('ten_c961/doc_legacy_review', old());
    const r = (await dry()).json;
    const stripped = r.candidates.map(({ etag: _e, size: _s, ...rest }: any) => rest);
    await osys(`ALTER TABLE storage_orphan_reviews DISABLE TRIGGER storage_orphan_reviews_guard`);
    await osys(`UPDATE storage_orphan_reviews SET candidates=$2 WHERE id=$1`, [r.reviewId, JSON.stringify(stripped)]);
    await osys(`ALTER TABLE storage_orphan_reviews ENABLE TRIGGER storage_orphan_reviews_guard`);
    await rv(r.reviewId, 'approve', U.admin2);
    const ex = (await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' })).json;
    expect(ex.result.every((o: any) => o.outcome === 'kept' && /predates/.test(o.reason))).toBe(true);
    expect(await h.deps.objects.get('ten_c961/doc_legacy_review')).not.toBeNull();
  });
});

describe('C961-06: durable ledger and recovery of an interrupted execution', () => {
  // Simulates the process dying at a chosen point: from then on every database call fails, as it would for a dead
  // process. The request ends in an error; the ledger holds whatever was committed before.
  const crashAfter = async (reviewId: string, whenDeleting: 'before_delete' | 'after_delete') => {
    const realSys = h.deps.db.sys.bind(h.deps.db);
    const realDel = h.deps.objects.deleteIfMatch.bind(h.deps.objects);
    let dead = false;
    h.deps.db.sys = (async (fn: any) => { if (dead) throw new Error('process stopped'); return realSys(fn); }) as typeof h.deps.db.sys;
    h.deps.objects.deleteIfMatch = async (key, etag) => {
      if (whenDeleting === 'after_delete') await realDel(key, etag);
      dead = true;
      if (whenDeleting === 'before_delete') throw Object.assign(new Error('process stopped'), { fatal: true });
      return 'deleted';
    };
    try { return await rv(reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' }); }
    finally { h.deps.db.sys = realSys; h.deps.objects.deleteIfMatch = realDel; }
  };
  // C.9.6.3: recovery also waits RECOVERY_MARGIN_MS after the lease (clock skew), so a lapsed lease is set well in the past.
  const lapse = (id: string, minutes = 10) => sys(`UPDATE storage_orphan_reviews SET lease_until = now() - make_interval(mins => $2) WHERE id=$1`, [id, minutes]);

  it('an interruption after deletion is recorded as deleting; recovery marks it absent and leaves the rest untouched', async () => {
    if (!local()) return;
    for (const k of ['ten_c961/doc_int_a', 'ten_c961/doc_int_b', 'ten_c961/doc_int_c']) { await h.deps.objects.put(k, enc(k), 'text/plain'); await at(k, old()); }
    const r = await approved();
    const keys: string[] = r.candidates.map((x: any) => x.key);
    const first = keys[0]!;
    const res = await crashAfter(r.reviewId, 'after_delete');
    expect(res.status).toBe(500);
    const rows = await sys(`SELECT object_key, state FROM storage_orphan_review_items WHERE review_id=$1 ORDER BY object_key`, [r.reviewId]);
    expect(rows.find((x) => x.object_key === first)!.state).toBe('deleting');
    expect(rows.filter((x) => x.object_key !== first).every((x) => x.state === 'pending')).toBe(true);
    // Lease still live: not interrupted yet, recovery refused; repeating execution is refused (a review runs once).
    expect((await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' })).status).toBe(409);
    expect((await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' })).status).toBe(409);
    await lapse(r.reviewId);
    expect((await h.req('GET', `/v1/admin/storage/orphan-reviews/${r.reviewId}`, { as: U.admin })).json.status).toBe('interrupted');
    for (const who of [U.orgAdmin, U.energyMgr, U.operator]) expect((await rv(r.reviewId, 'recover', who, { confirm: 'recover-interrupted' })).status).toBe(403);
    expect((await rv(r.reviewId, 'recover', U.admin, {})).status).toBe(400);
    const rec = await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' });
    expect(rec.status, JSON.stringify(rec.json)).toBe(200);
    expect(rec.json).toMatchObject({ status: 'executed', recoveredBy: 'usr_admin', note: expect.stringMatching(/Nothing was deleted by recovery/) });
    const by = Object.fromEntries(rec.json.ledger.map((l: any) => [l.key, l.state]));
    expect(by[first]).toBe('absent_after_interruption');
    for (const k of keys.slice(1)) {
      expect(by[k]).toBe('not_attempted');
      expect(await h.deps.objects.get(k), `${k} must not be deleted by recovery`).not.toBeNull();
    }
    expect((await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' })).status).toBe(409);
    await expect(sys(`UPDATE storage_orphan_review_items SET state='pending' WHERE review_id=$1`, [r.reviewId])).rejects.toThrow(/not allowed/);
    await expect(sys(`DELETE FROM storage_orphan_review_items WHERE review_id=$1`, [r.reviewId])).rejects.toThrow(/permanent/);
    const ev = await sys(`SELECT action FROM audit_events WHERE target_id=$1 AND action LIKE 'storage.orphans.%'`, [r.reviewId]);
    expect(ev.map((e) => e.action)).toContain('storage.orphans.recovered');
  });

  it('an interruption before deletion leaves the object; recovery records it present and does not retry', async () => {
    if (!local()) return;
    const r = await approved();
    const first: string = r.candidates[0].key;
    expect((await crashAfter(r.reviewId, 'before_delete')).status).toBe(500);
    await lapse(r.reviewId);
    const rec = (await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' })).json;
    expect(rec.ledger.find((l: any) => l.key === first)).toMatchObject({ state: 'present_after_interruption', reason: expect.stringMatching(/not retried/) });
    expect(await h.deps.objects.get(first)).not.toBeNull();
  });

  it('a recovered execution fences out the original executor: it stops at its next write and deletes nothing more', async () => {
    if (!local()) return;
    for (const k of ['ten_c961/doc_fence_a', 'ten_c961/doc_fence_b']) { await h.deps.objects.put(k, enc(k), 'text/plain'); await at(k, old()); }
    const r = await approved();
    const keys: string[] = r.candidates.map((x: any) => x.key);
    expect(keys.length).toBeGreaterThan(1);
    // The executor commits its intent for the first key, then its delete call stalls (as a slow store would) and
    // finally times out. Meanwhile its lease lapses and an administrator recovers the review.
    const realDel = h.deps.objects.deleteIfMatch.bind(h.deps.objects);
    let release!: () => void; const stalled = new Promise<void>((res) => { release = res; });
    let entered!: () => void; const inDelete = new Promise<void>((res) => { entered = res; });
    let calls = 0;
    h.deps.objects.deleteIfMatch = async (k, e) => {
      calls++;
      if (calls === 1) { entered(); await stalled; throw new Error('request timed out'); }
      return realDel(k, e);
    };
    const exec = rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' });
    try {
      await inDelete;
      await lapse(r.reviewId);
      const rec = await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' });
      expect(rec.status, JSON.stringify(rec.json)).toBe(200);
      expect(rec.json.ledger.find((l: any) => l.key === keys[0]).state).toBe('present_after_interruption');
    } finally { release(); }
    const out = await exec;
    h.deps.objects.deleteIfMatch = realDel;
    expect(out.status).toBe(409);
    expect(calls).toBe(1);
    for (const k of keys) expect(await h.deps.objects.get(k), k).not.toBeNull();
    const final = (await h.req('GET', `/v1/admin/storage/orphan-reviews/${r.reviewId}`, { as: U.admin })).json;
    expect(final).toMatchObject({ status: 'executed', recoveredBy: 'usr_admin' });
    expect(final.ledger.some((l: any) => l.state === 'deleted')).toBe(false);
  });

  it('C963-09: recovery waits for the lease plus a clock-skew margin; just-lapsed is not enough', async () => {
    if (!local()) return;
    for (const k of ['ten_c961/doc_margin_a']) { await h.deps.objects.put(k, enc(k), 'text/plain'); await at(k, old()); }
    const r = await approved();
    expect((await crashAfter(r.reviewId, 'before_delete')).status).toBe(500);
    await lapse(r.reviewId, 1);
    const early = await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' });
    expect(early.status).toBe(409);
    expect(early.json.error.message).toMatch(/may still be running/);
    await lapse(r.reviewId, 3);
    expect((await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' })).status).toBe(200);
  });

  it('C963-09: an executor paused after committing its intent does not send the delete once its lease is too short', async () => {
    if (!local()) return;
    for (const k of ['ten_c961/doc_pause_a', 'ten_c961/doc_pause_b']) { await h.deps.objects.put(k, enc(k), 'text/plain'); await at(k, old()); }
    const r = await approved();
    const { reconcileClock } = await import('../src/modules/storage-reconcile');
    const realNow = reconcileClock.now; const realHead = h.deps.objects.head.bind(h.deps.objects); const realDel = h.deps.objects.deleteIfMatch.bind(h.deps.objects);
    let offset = 0; let heads = 0; let deletes = 0;
    reconcileClock.now = () => Date.now() + offset;
    // The process freezes for 4 minutes right after re-validating the first object (inside the intent transaction).
    h.deps.objects.head = async (k) => { const out = await realHead(k); if (++heads === 1) offset = 4 * 60_000; return out; };
    h.deps.objects.deleteIfMatch = async (k, e) => { deletes++; return realDel(k, e); };
    try {
      const ex = await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' });
      expect(ex.status, JSON.stringify(ex.json)).toBe(200);
      const first = ex.json.ledger.find((l: any) => l.key === r.candidates[0].key);
      expect(first).toMatchObject({ state: 'ambiguous', reason: expect.stringMatching(/not sent/) });
      expect(await h.deps.objects.get(r.candidates[0].key)).not.toBeNull();
    } finally { reconcileClock.now = realNow; h.deps.objects.head = realHead; h.deps.objects.deleteIfMatch = realDel; }
    // Only the objects after the pause (with a fresh lease) were sent.
    expect(deletes).toBe(r.candidates.length - 1);
  });

  it('C963-09: recovery never claims certainty about an object that was mid-deletion', async () => {
    if (!local()) return;
    for (const k of ['ten_c961/doc_claim_a']) { await h.deps.objects.put(k, enc(k), 'text/plain'); await at(k, old()); }
    const r = await approved();
    expect((await crashAfter(r.reviewId, 'before_delete')).status).toBe(500);
    await lapse(r.reviewId);
    const rec = (await rv(r.reviewId, 'recover', U.admin, { confirm: 'recover-interrupted' })).json;
    expect(rec.ledger.find((l: any) => l.key === r.candidates[0].key).reason).toMatch(/cannot be ruled out/);
  });
});

// C.9R RC-08: deleting orphans is a separate operator decision; outside development and test it is off by default.
import { destructiveReconcileAllowed } from '../src/modules/storage-reconcile';
describe('C.9R RC-08: destructive reconciliation needs an explicit switch outside development and test', () => {
  it('defaults: on for development and test, off for staging and production; the explicit setting wins', () => {
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'development' })).toBe(true);
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'test' })).toBe(true);
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'staging' })).toBe(false);
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'production' })).toBe(false);
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'staging', STORAGE_RECONCILE_DESTRUCTIVE: 'enabled' })).toBe(true);
    expect(destructiveReconcileAllowed({ TROPOS_ENV: 'test', STORAGE_RECONCILE_DESTRUCTIVE: 'disabled' })).toBe(false);
  });

  it('switched off: an approved review is refused at execution and nothing is deleted; dry run and review still work', async () => {
    (h.deps.cfg as any).STORAGE_RECONCILE_DESTRUCTIVE = 'disabled';
    try {
      await h.deps.objects.put('ten_c9r/doc_switch_off', enc('keep me'), 'text/plain');
      if (local()) await at('ten_c9r/doc_switch_off', old());
      const r = await approved();
      const x = await rv(r.reviewId, 'execute', U.admin, { confirm: 'delete-orphans' });
      expect(x.status).toBe(409);
      expect(x.json.error.message).toMatch(/switched off/);
      expect(await h.deps.objects.get('ten_c9r/doc_switch_off')).not.toBeNull();
    } finally { delete (h.deps.cfg as any).STORAGE_RECONCILE_DESTRUCTIVE; }
  });
});
