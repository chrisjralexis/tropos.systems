// C.9.5 (A19), C.9.6 §15.5: orphaned-object reconciliation. Discovery is a dry run that stores a time-limited review;
// a different platform administrator approves it; execution runs once and re-validates every key (reference, upload
// claim, unchanged object) before deleting. Referenced, recent, claimed and unrecognised objects are never candidates.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { utimes } from 'node:fs/promises';
import path from 'node:path';
import { createApp } from '../src/http/app';
import { harness, U } from './helpers';
import { nightlyStorageLook } from '../src/modules/storage-reconcile';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
// C.9V VG-04: owner-level steps (simulated upgrades, tampering) use the schema owner's connection, not the runtime login.
const osys = async <T = any>(sql: string, args: unknown[] = []) => (await h.owner()).sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const put = (key: string) => h.deps.objects.put(key, new TextEncoder().encode('x'), 'text/plain');
const age = async (key: string, hours: number) => {
  const dir = h.deps.cfg.OBJECT_STORAGE_DIR;
  const t = new Date(h.deps.now().getTime() - hours * 3_600_000); // relative to the clock the API uses
  await utimes(path.join(dir, key), t, t);
};
const dry = (as: string, body: object = {}) => h.req('POST', '/v1/admin/storage/orphans', { as, body });
const rv = (id: string, action: string, as: string, body: object = {}) => h.req('POST', `/v1/admin/storage/orphan-reviews/${id}/${action}`, { as, body });
const local = () => h.deps.objects.kind === 'local';
let tenant = '';

beforeAll(async () => {
  h = await harness();
  for (const k of ['ten_c95/doc_orphan_old', 'ten_c95/doc_orphan_new', 'ten_c95/doc_referenced', 'probe/verify-left-over', 'ten_c95/doc_claimed', 'ten_c95/doc_late_ref', 'ten_c95/doc_rewritten', 'ten_c95/doc_excluded']) await put(k);
  tenant = (await sys<{ id: string }>(`SELECT id FROM tenants LIMIT 1`))[0]!.id;
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state) VALUES ('doc_referenced', $1, 'energy_site', 'esite_harbour_cold', 'datasheet', 'local://ten_c95/doc_referenced', repeat('a',64), 'stored')`, [tenant]);
  await sys(`INSERT INTO storage_upload_intents (object_key, tenant_id) VALUES ('ten_c95/doc_claimed', $1)`, [tenant]);
});
afterAll(async () => { await h.close(); });

describe('object storage orphan reconciliation (C.9.5, C.9.6 §15.5)', () => {
  it('only a platform admin may use any step; others are refused (cross-tenant negative)', async () => {
    for (const who of [U.orgAdmin, U.energyMgr, U.operator, U.driver]) {
      expect((await dry(who)).status).toBe(403);
      expect((await h.req('GET', '/v1/admin/storage/orphan-reviews', { as: who })).status).toBe(403);
      expect((await rv('sor_x', 'approve', who)).status).toBe(403);
      expect((await rv('sor_x', 'execute', who, { confirm: 'delete-orphans' })).status).toBe(403);
    }
    expect((await h.req('POST', '/v1/admin/storage/orphans', { body: {} })).status).toBe(401);
  });

  it('one-step deletion is gone: dryRun false is refused', async () => {
    const r = await dry(U.admin, { dryRun: false, confirm: 'delete-orphans' });
    expect(r.status).toBe(400);
    expect(r.json.error.message).toMatch(/second platform administrator/);
  });

  let review = '';
  it('a dry run stores a review and deletes nothing; claimed, recent, referenced and unrecognised keys are excluded', async () => {
    if (!local()) return;
    for (const k of ['ten_c95/doc_orphan_old', 'ten_c95/doc_referenced', 'probe/verify-left-over', 'ten_c95/doc_claimed', 'ten_c95/doc_late_ref', 'ten_c95/doc_rewritten', 'ten_c95/doc_excluded']) await age(k, 48);
    const r = await dry(U.admin);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ dryRun: true, approvable: true, uploadInProgress: 1 });
    review = r.json.reviewId;
    const keys = r.json.candidates.map((x: any) => x.key);
    expect(keys).toEqual(expect.arrayContaining(['ten_c95/doc_orphan_old', 'ten_c95/doc_late_ref', 'ten_c95/doc_rewritten', 'ten_c95/doc_excluded']));
    for (const k of ['ten_c95/doc_orphan_new', 'ten_c95/doc_referenced', 'probe/verify-left-over', 'ten_c95/doc_claimed']) expect(keys).not.toContain(k);
    expect(r.json.unrecognisedKeys).toContain('probe/verify-left-over');
    expect(await h.deps.objects.get('ten_c95/doc_orphan_old')).not.toBeNull();
    const g = await h.req('GET', `/v1/admin/storage/orphan-reviews/${review}`, { as: U.admin });
    expect(g.json).toMatchObject({ status: 'open', candidateCount: keys.length, createdBy: 'usr_admin' });
  });

  it('cannot execute before approval; the creator cannot approve; a short age threshold cannot be approved', async () => {
    if (!local()) return;
    expect((await rv(review, 'execute', U.admin, { confirm: 'delete-orphans' })).status).toBe(409);
    expect((await rv(review, 'approve', U.admin)).status).toBe(403);
    const short = await dry(U.admin, { minAgeHours: 1 });
    expect(short.json.approvable).toBe(false);
    expect((await rv(short.json.reviewId, 'approve', U.admin2)).status).toBe(422);
    expect((await rv(review, 'approve', U.admin2, { excludeKeys: ['ten_c95/not_a_candidate'] })).status).toBe(422);
  });

  it('execution re-validates each key: a new reference, a rewrite or an exclusion keeps the object; it runs once', async () => {
    if (!local()) return;
    const ap = await rv(review, 'approve', U.admin2, { excludeKeys: ['ten_c95/doc_excluded'] });
    expect(ap.status, JSON.stringify(ap.json)).toBe(200);
    // Between review and execution: a document row appears for one key, another object is rewritten.
    await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state) VALUES ('doc_late_ref', $1, 'energy_site', 'esite_harbour_cold', 'datasheet', 'local://ten_c95/doc_late_ref', repeat('a',64), 'stored')`, [tenant]);
    await age('ten_c95/doc_rewritten', 2);
    expect((await rv(review, 'execute', U.admin2, {})).status).toBe(400);
    const [x, y] = await Promise.all([rv(review, 'execute', U.admin2, { confirm: 'delete-orphans' }), rv(review, 'execute', U.admin, { confirm: 'delete-orphans' })]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const out = (x.status === 200 ? x : y).json;
    const by = Object.fromEntries(out.result.map((o: any) => [o.key, o]));
    expect(by['ten_c95/doc_orphan_old'].outcome, JSON.stringify(out.result)).toBe('deleted');
    expect(by['ten_c95/doc_late_ref']).toMatchObject({ outcome: 'kept', reason: expect.stringMatching(/document now refers/) });
    expect(by['ten_c95/doc_rewritten']).toMatchObject({ outcome: 'kept', reason: expect.stringMatching(/changed after the review/) });
    expect(by['ten_c95/doc_excluded'].outcome).toBe('excluded');
    expect(await h.deps.objects.get('ten_c95/doc_orphan_old')).toBeNull();
    for (const k of ['ten_c95/doc_orphan_new', 'ten_c95/doc_referenced', 'probe/verify-left-over', 'ten_c95/doc_claimed', 'ten_c95/doc_late_ref', 'ten_c95/doc_rewritten', 'ten_c95/doc_excluded']) expect(await h.deps.objects.get(k), k).not.toBeNull();
    expect((await rv(review, 'execute', U.admin2, { confirm: 'delete-orphans' })).status).toBe(409);
    await expect(sys(`UPDATE storage_orphan_reviews SET candidates='[]'::jsonb WHERE id=$1`, [review])).rejects.toThrow(/immutable/);
    const ev = await sys(`SELECT action FROM audit_events WHERE action LIKE 'storage.orphans.%' AND (target_id=$1 OR detail->>'reviewId'=$1) ORDER BY occurred_at, id`, [review]);
    expect(ev.map((e) => e.action)).toEqual(['storage.orphans.dry_run', 'storage.orphans.approved', 'storage.orphans.deleted']);
  });

  it('an already-absent object and an expired review are handled without deletion', async () => {
    if (!local()) return;
    await put('ten_c95/doc_vanishes'); await age('ten_c95/doc_vanishes', 48);
    const r = (await dry(U.admin)).json;
    await rv(r.reviewId, 'approve', U.admin2);
    await h.deps.objects.delete('ten_c95/doc_vanishes');
    const ex = (await rv(r.reviewId, 'execute', U.admin2, { confirm: 'delete-orphans' })).json;
    expect(ex.result.find((o: any) => o.key === 'ten_c95/doc_vanishes').outcome).toBe('already_absent');
    const old = (await dry(U.admin)).json;
    await osys(`ALTER TABLE storage_orphan_reviews DISABLE TRIGGER storage_orphan_reviews_guard`);
    await osys(`UPDATE storage_orphan_reviews SET expires_at = $2 WHERE id=$1`, [old.reviewId, new Date(h.deps.now().getTime() - 3_600_000).toISOString()]);
    await osys(`ALTER TABLE storage_orphan_reviews ENABLE TRIGGER storage_orphan_reviews_guard`);
    expect((await rv(old.reviewId, 'approve', U.admin2)).status).toBe(409);
    expect((await h.req('GET', `/v1/admin/storage/orphan-reviews/${old.reviewId}`, { as: U.admin })).json.status).toBe('expired');
  });

  it('an upload claims its key while in progress and releases it after the row commits', async () => {
    const app = createApp(h.deps, h.svc);
    let claimedDuringPut = false;
    const orig = h.deps.objects.put.bind(h.deps.objects);
    h.deps.objects.put = async (key, bytes, type) => {
      claimedDuringPut = (await sys(`SELECT 1 FROM storage_upload_intents WHERE object_key=$1`, [key])).length === 1;
      return orig(key, bytes, type);
    };
    try {
      const r = await app.request('/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=datasheet', { method: 'POST',
        headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'application/pdf', 'x-filename': 'claim.pdf' }, body: '%PDF-1.4\n% SYNTHETIC claim\n%%EOF\n' });
      expect(r.status, await r.clone().text()).toBe(201);
      const id = ((await r.json()) as { id: string }).id;
      expect(claimedDuringPut).toBe(true);
      const [d] = await sys(`SELECT storage_ref FROM documents WHERE id=$1`, [id]);
      expect(await sys(`SELECT 1 FROM storage_upload_intents WHERE object_key=$1`, [String(d.storage_ref).replace(/^(local|s3):\/\//, '')])).toHaveLength(0);
    } finally { h.deps.objects.put = orig; }
  });
});

describe('the nightly look (C.10.6, B29)', () => {
  it('counts the same files as a dry run, alerts once, creates nothing that could be approved, and deletes nothing', async () => {
    await put('ten_c95/doc_nightly'); await age('ten_c95/doc_nightly', 48);
    const before = (await h.deps.objects.list()).map((o) => o.key).sort(), reviews = (await sys('SELECT count(*)::int AS n FROM storage_orphan_reviews'))[0]!.n;
    const alerts: string[] = [], sink = h.deps.alerts.alert;
    h.deps.alerts.alert = ((key: string, message: string) => { alerts.push(`${key} ${message}`); }) as typeof sink;
    let counts: Record<string, number>;
    try { counts = await nightlyStorageLook(h.deps); } finally { h.deps.alerts.alert = sink; }
    expect(counts.orphans).toBeGreaterThan(0);
    expect((await sys('SELECT count(*)::int AS n FROM storage_orphan_reviews'))[0]!.n).toBe(reviews);
    expect((await h.deps.objects.list()).map((o) => o.key).sort()).toEqual(before);
    expect(alerts).toHaveLength(1); expect(alerts[0]).toMatch(/Nothing was deleted/); expect(alerts[0]).not.toContain('doc_nightly');
    const seen = (await h.req('GET', '/v1/admin/storage/orphan-reviews', { as: U.admin })).json.nightly;
    expect(seen).toMatchObject({ scheduled: false, last: { orphans: counts.orphans } });
    expect((await dry(U.admin)).json.orphans).toBe(counts.orphans);
  });

  it('is off unless it is switched on; then it is queued once a day, however many workers there are', async () => {
    const { startEngine } = await import('../src/services/engine');
    const queued = async (schedule: 'off' | 'dry-run') => {
      h.deps.cfg.STORAGE_RECONCILE_SCHEDULE = schedule;
      const stops = [1, 2].map(() => startEngine(h.deps, h.svc, { sessionMs: 1e8, outboxMs: 1e8, heartbeatMs: 1e8, jobsMs: 30, handlers: { 'storage.look': async () => { /* counted, not run */ } } }));
      await new Promise((r) => setTimeout(r, 400)); stops.forEach((s) => s()); await new Promise((r) => setTimeout(r, 100));
      return (await sys(`SELECT count(*)::int AS n FROM jobs WHERE kind='storage.look'`))[0]!.n;
    };
    expect(await queued('off')).toBe(0);
    expect(await queued('dry-run')).toBe(1);
    h.deps.cfg.STORAGE_RECONCILE_SCHEDULE = 'off';
  });
});
