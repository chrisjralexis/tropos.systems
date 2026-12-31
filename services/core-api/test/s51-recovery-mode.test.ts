// Stage 5.1C: a database that was restored from a backup lets only platform administrators in, starts no work by itself, and opens only when one of them has
// answered for every point. A database that was never restored notices nothing.
import { describedAnswers, operationsOf } from './openapi';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { harness, U } from './helpers';
import { startEngine } from '../src/services/engine';
import { jobHandlers } from '../src/services/handlers';
import { healthChecks } from '../src/services/monitor';
import { processOutbox } from '../src/services/payments';
import { acceptanceProblems } from '../src/modules/recovery';
import { readMark, RECOVERY_ITEM_KEYS } from '../src/services/recovery';

const RECOVERY = '/v1/platform/recovery';
let h: Awaited<ReturnType<typeof harness>>;
const mark = async (m: Record<string, unknown> | string | null) => {
  const o = await h.owner(), name = (await o.query<{ d: string }>('SELECT current_database() AS d')).rows[0]!.d;
  const text = m === null ? 'NULL' : `'${(typeof m === 'string' ? m : `tropos-recovery ${JSON.stringify(m)}`).replaceAll("'", "''")}'`;
  await o.exec(`COMMENT ON DATABASE "${name}" IS ${text}`);
  h.deps.recovery.forget();
};
const fresh = () => ({ id: `rec_${randomUUID().replaceAll('-', '').slice(0, 20)}`, phase: 'recovery', since: h.deps.now().toISOString(), backup: 'tropos-20261120T020000Z.dump', taken: '2026-11-20T02:00:00Z' });
const one = async (sql: string, args: unknown[] = []) => (await h.deps.db.sys((q) => q.query<any>(sql, args))).rows[0];
const session = async (email: string) => h.req('POST', '/v1/auth/session', { body: { idToken: await h.token(email) } });
const bearer = (t: string) => ({ headers: { authorization: `Bearer ${t}` } });
const answers = (outcome = 'reconciled', note: string | undefined = 'SYNTHETIC: looked through and ended once more') => Object.fromEntries(RECOVERY_ITEM_KEYS.map((k) => [k, { outcome, ...(note ? { note } : {}) }]));
const LIST = 'a'.repeat(64);

let seen: Set<string>;
beforeAll(async () => { h = await harness(); seen = describedAnswers(h, RECOVERY); await mark(null); for (const u of [U.admin, U.energyMgr, U.harbour, U.driver]) await h.token(u); });
afterAll(async () => { await mark(null); await h.close(); });
beforeEach(async () => { h.advance(60_000); await mark(null); });

describe('a database that was never restored', () => {
  it('has no mark, says nothing about recovery and lets everybody in; the comment of a provider is not one of ours', async () => {
    for (const comment of [null, 'managed by the provider']) {
      await mark(comment);
      expect((await h.req('GET', '/readyz')).json.recovery).toBeUndefined();
      expect((await h.req('GET', '/v1/me', { as: U.driver })).status).toBe(200);
      expect((await h.req('GET', '/v1/platform/recovery', { as: U.admin })).json).toMatchObject({ mode: 'normal', restoration: null });
      expect((await healthChecks(h.deps)).some((c) => c.name === 'recovery')).toBe(false);
    }
  });
  it('cannot be "accepted", and nobody ends the access of others this way', async () => {
    expect((await h.req('POST', '/v1/platform/recovery/accept', { as: U.admin, body: { recoveryId: 'rec_00000000', oldDatabase: 'read', listSha256: LIST, items: answers(), understood: true } })).status).toBe(409);
    expect((await h.req('POST', '/v1/platform/recovery/end-again', { as: U.admin, body: { kind: 'edge_gateway', id: 'x', reason: 'SYNTHETIC: not possible here' } })).status).toBe(409);
  });
});

describe('while a restored system waits', () => {
  it('ordinary people get 503 in words, signed in, signing in, with an invitation or without an account; no session is made for them', async () => {
    await mark(fresh());
    const before = (await one('SELECT count(*)::int AS n FROM auth_sessions')).n;
    const got = [
      await h.req('GET', '/v1/me', { as: U.energyMgr }), await h.req('GET', '/v1/energy/sites', { as: U.harbour }), await session(U.driver),
      await h.req('POST', '/v1/auth/dev-login', { body: { email: U.operator } }), await h.req('GET', '/v1/public/sites'), await h.req('POST', '/v1/edge/telemetry', { body: {} }),
      await h.req('POST', '/v1/invitations/accept', { as: U.admin, body: { token: 'x'.repeat(30), displayName: 'SYNTHETIC person' } }),
    ];
    for (const r of got) { expect(r.status).toBe(503); expect(r.json.error.code).toBe('recovery_mode'); expect(r.json.error.message).toMatch(/restored from a backup.*Only platform administrators/); }
    expect((await one('SELECT count(*)::int AS n FROM auth_sessions')).n).toBe(before);
    for (const p of ['/healthz', '/v1/meta', '/v1/capabilities']) expect((await h.req('GET', p)).status, p).toBe(200);
  });
  it('a platform administrator can sign in and work; readiness and health say what is going on', async () => {
    await mark(fresh());
    const s = await session(U.admin); expect(s.status).toBe(201);
    expect((await h.req('GET', '/v1/platform/overview', bearer(s.json.accessToken))).status).toBe(200);
    expect((await h.req('GET', '/readyz')).json).toMatchObject({ status: 'ready', recovery: true });
    expect((await healthChecks(h.deps)).find((c) => c.name === 'recovery')).toMatchObject({ ok: false });
    const v = (await h.req('GET', '/v1/platform/recovery', { as: U.admin })).json;
    expect([v.mode, v.items.map((i: any) => i.key), v.accepted]).toEqual(['recovery', [...RECOVERY_ITEM_KEYS], null]);
    expect(v.administrators.map((a: any) => a.email)).toContain(U.admin);
    expect(v.notRecovered).toMatch(/was not brought back/);
  });
  it('an account that only administers a customer decides nothing', async () => {
    await mark(fresh());
    for (const as of [U.orgAdmin, U.energyMgr]) {
      h.forget(as);
      await mark(null); await h.token(as); await mark(fresh());
      expect((await h.req('GET', '/v1/platform/recovery', { as })).status).toBe(503);
      expect((await h.req('POST', '/v1/platform/recovery/accept', { as, body: {} })).status).toBe(503);
    }
  });
  it('a support access of the backup is not in force', async () => {
    const admin = await one('SELECT id FROM users WHERE email=$1', [U.admin]), other = await one('SELECT id FROM users WHERE email=$1', [U.admin2]);
    const at = h.deps.now(), id = `apr_${randomUUID().slice(0, 8)}`;
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO approval_requests (id, kind, tenant_id, requested_by, reason, payload, state, requested_at, decided_by, decided_at, expires_at) VALUES ($1,'support_access','ten_harbour',$2,'SYNTHETIC support','{}','approved',$4,$3,$4,$5)`, [id, admin.id, other.id, at, new Date(at.getTime() + 3_600_000)]);
      await q.query(`INSERT INTO support_access_grants (id, tenant_id, grantee_user_id, permissions, reason, approval_id, starts_at, expires_at) VALUES ($1,'ten_harbour',$2,'{energy.read}','SYNTHETIC',$1,$3,$4)`, [id, admin.id, at, new Date(at.getTime() + 3_600_000)]);
    });
    h.advance(1_000);
    const seen = async () => (await h.req('GET', '/v1/energy/sites', { as: U.admin })).json.data?.length ?? 0;
    expect(await seen()).toBeGreaterThan(0);
    const m = fresh(); await mark(m); expect(await seen()).toBe(0);
    expect((await h.req('POST', '/v1/platform/recovery/accept', { as: U.admin, body: { recoveryId: m.id, oldDatabase: 'read', listSha256: LIST, items: answers(), understood: true } })).json.supportAccessEnded).toBe(1);
    expect(await seen()).toBe(0);
  });
  it('no job, no payment and no message starts by itself, and it goes on after the acceptance', async () => {
    const m = fresh(); await mark(m);
    let ran = 0; const key = `s51-${m.id}`;
    await h.deps.jobs.enqueue('s51.effect', {}, { dedupeKey: key });
    const jobs = async () => (await one('SELECT count(*)::int AS n FROM jobs')).n, waiting = await jobs();
    const stop = startEngine(h.deps, h.svc, { jobsMs: 20, sessionMs: 1e6, outboxMs: 1e6, heartbeatMs: 1e6, handlers: { ...Object.fromEntries(Object.keys(jobHandlers(h.deps)).map((k) => [k, async () => {}])), 's51.effect': async () => { ran++; } } });
    try {
      await new Promise((r) => setTimeout(r, 400));
      expect([ran, await jobs(), (await one('SELECT state FROM jobs WHERE dedupe_key=$1', [key])).state]).toEqual([0, waiting, 'queued']);
      expect(h.deps.heartbeat.engineAt, 'the worker lives and says so').not.toBeNull();
      expect(await processOutbox(h.deps)).toEqual({ done: 0, failed: 0 });
      expect((await h.req('POST', '/v1/platform/recovery/accept', { as: U.admin, body: { recoveryId: m.id, oldDatabase: 'read', listSha256: LIST, items: answers(), understood: true } })).status).toBe(200);
      for (let i = 0; i < 200 && !ran; i++) await new Promise((r) => setTimeout(r, 50));
      expect(ran).toBe(1);
    } finally { stop(); await new Promise((r) => setTimeout(r, 200)); }
  });
});

describe('a restoration that did not come to its end, and a mark that cannot be read', () => {
  it('keep everybody out, administrators too, and the instance is not ready', async () => {
    for (const m of [{ ...fresh(), phase: 'restoring' }, 'tropos-recovery {"id":"rec_', 'tropos-recovery {}', { ...fresh(), since: 'yesterday' }]) {
      await mark(m);
      for (const r of [await h.req('GET', '/v1/platform/recovery', { as: U.admin }), await session(U.admin), await h.req('GET', '/v1/me', { as: U.driver })]) expect([r.status, r.json.error.code]).toEqual([503, 'recovery_mode']);
      const ready = await h.req('GET', '/readyz'); expect([ready.status, ready.json.recovery]).toEqual([503, true]);
    }
    expect(readMark('a comment of somebody else')).toBeNull();
  });
});

describe('sessions of the backup', () => {
  it('never work again, neither while it waits nor afterwards; a new one does', async () => {
    const old = (await session(U.driver)).json, oldAdmin = (await session(U.admin)).json;
    expect((await h.req('GET', '/v1/me', bearer(old.accessToken))).status).toBe(200);
    h.advance(5_000); const m = fresh(); await mark(m); h.advance(5_000);
    expect((await h.req('GET', '/v1/me', bearer(oldAdmin.accessToken))).status).toBe(401);
    expect((await h.req('POST', '/v1/auth/refresh', { body: { refreshToken: oldAdmin.refreshToken } })).status).toBe(401);
    const now = (await session(U.admin)).json;
    const r = await h.req('POST', '/v1/platform/recovery/accept', { ...bearer(now.accessToken), body: { recoveryId: m.id, oldDatabase: 'read', listSha256: LIST, items: answers(), understood: true } });
    expect(r.status).toBe(200); expect(r.json.sessionsEnded).toBeGreaterThanOrEqual(2);
    expect((await h.req('GET', '/v1/me', bearer(old.accessToken))).status).toBe(401);
    expect((await h.req('POST', '/v1/auth/refresh', { body: { refreshToken: old.refreshToken } })).status).toBe(401);
    expect((await h.req('GET', '/v1/me', bearer(now.accessToken))).status).toBe(200);
    expect((await session(U.driver)).status).toBe(201);
  });
});

describe('opening it again', () => {
  const accept = (m: { id: string }, more: Record<string, unknown> = {}) => h.req('POST', '/v1/platform/recovery/accept', { as: U.admin, body: { recoveryId: m.id, oldDatabase: 'read', listSha256: LIST, items: answers(), understood: true, ...more } });
  it('needs an answer to every point, the list of the old database, and the restoration that was looked at', async () => {
    const m = fresh(); await mark(m);
    for (const k of RECOVERY_ITEM_KEYS) { const items: Record<string, unknown> = answers(); delete items[k]; expect((await accept(m, { items })).status, k).toBe(400); }
    expect((await accept(m, { understood: false })).status).toBe(400);
    expect((await accept(m, { listSha256: undefined })).status).toBe(422);
    expect((await accept(m, { items: answers('reconciled', '') })).status).toBe(422);
    expect((await accept({ id: 'rec_00000000' })).status).toBe(409);
    expect((await h.req('GET', '/v1/me', { as: U.driver })).status, 'still closed').toBe(503);
  });
  it('without the old database, "nothing found" is not an answer: somebody confirms it, or it is not established', async () => {
    const m = fresh(); await mark(m);
    const r = await accept(m, { oldDatabase: 'unavailable', listSha256: undefined, items: answers('none_found') });
    expect([r.status, r.json.error.details.problems.length]).toEqual([422, RECOVERY_ITEM_KEYS.length]);
    const items = { ...answers('confirmed_by_person', 'SYNTHETIC: asked by telephone on 20 November'), lost_evidence: { outcome: 'not_established', note: 'SYNTHETIC: two customers did not answer' } };
    const ok = await accept(m, { oldDatabase: 'unavailable', listSha256: undefined, items });
    expect([ok.status, ok.json.notEstablished]).toEqual([200, ['lost_evidence']]); expect(ok.json.notRecovered).toMatch(/does not say that it is complete/);
    expect(acceptanceProblems({ oldDatabase: 'unavailable', listSha256: LIST, items: items as never })).toHaveLength(1);
  });
  it('is one entry of the audit log with every answer, happens once, and another restoration asks again', async () => {
    const m = fresh(); await mark(m);
    const both = await Promise.all([accept(m), accept(m)]); expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const e = await one(`SELECT count(*) OVER ()::int AS n, a.* FROM audit_events a WHERE action='system.recovery.accepted' AND target_id=$1`, [m.id]);
    const detail = typeof e.detail === 'string' ? JSON.parse(e.detail) : e.detail;
    expect([e.n, e.actor_user_id, Object.keys(detail.items).sort(), detail.listSha256, detail.complete]).toEqual([1, (await one('SELECT id FROM users WHERE email=$1', [U.admin])).id, [...RECOVERY_ITEM_KEYS].sort(), LIST, false]);
    expect((await h.req('GET', '/v1/me', { as: U.driver })).status).toBe(200);
    expect((await h.req('GET', '/readyz')).json.recovery).toBeUndefined();
    expect((await h.req('GET', '/v1/platform/recovery', { as: U.admin })).json).toMatchObject({ mode: 'normal', accepted: { by: e.actor_user_id } });
    await mark(fresh()); expect((await h.req('GET', '/v1/me', { as: U.driver })).status).toBe(503);
  });
});

describe('ending once more what was ended after the backup', () => {
  it('a platform administrator does it for the customer, with a reason, and it only takes away', async () => {
    const at = h.deps.now(), later = new Date(at.getTime() + 86_400_000), driver = await one('SELECT id FROM users WHERE email=$1', [U.driver]), owner = await one('SELECT id FROM users WHERE email=$1', [U.harbour]), site = await one(`SELECT id, tenant_id FROM energy_sites WHERE tenant_id <> 'ten_reap' ORDER BY id LIMIT 1`), v = await one('SELECT id, tenant_id FROM vehicles ORDER BY id LIMIT 1');
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO service_delegations (id, provider_tenant_id, customer_tenant_id, energy_site_ids, activities, effective_from, expires_at, status, requested_by, requested_at) VALUES ('dlg_s51','ten_reap',$1,ARRAY[$2],'{service_visit}',$3,$4,'proposed',$5,$3)`, [site.tenant_id, site.id, at, later, driver.id]);
      await q.query(`UPDATE service_delegations SET status='active', decided_by=$1, decided_at=$2 WHERE id='dlg_s51'`, [owner.id, at]);
      await q.query(`INSERT INTO consents (id, tenant_id, subject_user_id, vehicle_id, purpose, provider, scopes, notice_version) VALUES ('cns_s51',$1,$2,$3,'vehicle_telemetry','sim','{soc}','x')`, [v.tenant_id, driver.id, v.id]);
    });
    await mark(fresh());
    const end = (kind: string, id: string, reason = 'SYNTHETIC: ended after the backup, by the list') => h.req('POST', '/v1/platform/recovery/end-again', { as: U.admin, body: { kind, id, reason } });
    expect((await end('service_delegation', 'dlg_s51', 'short')).status).toBe(400);
    for (const [kind, id] of [['service_delegation', 'dlg_s51'], ['vehicle_consent', 'cns_s51']] as const) { expect((await end(kind, id)).status, kind).toBe(200); expect((await end(kind, id)).status, `${kind} twice`).toBe(404); }
    expect((await one(`SELECT status FROM service_delegations WHERE id='dlg_s51'`)).status).toBe('revoked');
    expect((await one(`SELECT revoked_at FROM consents WHERE id='cns_s51'`)).revoked_at).not.toBeNull();
    expect((await one(`SELECT count(*)::int AS n FROM audit_events WHERE (action='field.delegation.revoked' AND target_id='dlg_s51' AND detail->>'by'='recovery') OR (action='consent.revoked' AND detail->>'consentId'='cns_s51' AND detail->>'by'='recovery')`)).n).toBe(3);
    for (const k of ['reporting_consent', 'edge_gateway']) expect((await end(k, 'nothing')).status).toBe(404);
    // The ways that platform administrators had already.
    const usr = (await one('SELECT id FROM users WHERE email=$1', [U.greenOp])).id;
    expect((await h.req('POST', `/v1/platform/users/${usr}/suspend`, { as: U.admin, body: { reason: 'SYNTHETIC: left after the backup' } })).status).toBe(200);
  });
});

it('every operation of recovery mode answered and was held against the document', () => { expect(operationsOf(RECOVERY)).toHaveLength(3); expect(operationsOf(RECOVERY).filter((o) => !seen.has(o))).toEqual([]); });
