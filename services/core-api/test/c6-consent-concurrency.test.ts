// Phase C.6.0: consent lifecycle and concurrency for cross-product reporting.
// Expiry, membership changes and concurrent grants run on both databases; the races (submission against revocation,
// concurrent decisions) are meaningful only on PostgreSQL, where requests really run in parallel.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const REAP_ADMIN = 'c6.reap.admin@example.invalid', GREEN_ADMIN = 'c6.green.admin@example.invalid', GOG_ADMIN = U.orgAdmin;
const CONTRIB = 'transition.contributor@example.invalid', REVIEWER = 'transition.reviewer@example.invalid';
const SESSIONS = 'ops.charging_sessions', ENERGY = 'ops.charging_energy_mwh';
const consent = (as: string, tenantId: string, indicator = SESSIONS, extra: Record<string, unknown> = {}) => h.req('POST', '/v1/ecosystem/consents', { as, body: { tenantId, jurisdiction: 'GD', indicator, ...extra } });
const revoke = (as: string, tenantId: string, indicator = SESSIONS) => h.req('POST', '/v1/ecosystem/consents/revoke', { as, body: { tenantId, jurisdiction: 'GD', indicator } });
const preview = (indicator: string) => h.req('POST', '/v1/transition/jurisdictions/GD/contributions/preview', { as: CONTRIB, body: { indicator, period: '2026' } });
const submit = (indicator: string) => h.req('POST', '/v1/transition/jurisdictions/GD/contributions', { as: CONTRIB, body: { indicator, period: '2026', agencyId: 'tag_gd_utility' } });

beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  for (const [id, email, tenant] of [['usr_c6_reap_admin', REAP_ADMIN, 'ten_reap'], ['usr_c6_green_admin', GREEN_ADMIN, 'ten_green']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.6 admin',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,'org_admin')`, [id, tenant]);
  }
});
afterAll(async () => { await h.close(); });

describe('C.6.0 consent lifecycle', () => {
  it('concurrent grants of the same consent create one active consent and one audit record', async () => {
    const r = await Promise.all([consent(REAP_ADMIN, 'ten_reap', ENERGY), consent(REAP_ADMIN, 'ten_reap', ENERGY), consent(REAP_ADMIN, 'ten_reap', ENERGY)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(r.map((x) => x.json.id)).size).toBe(1);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents WHERE tenant_id='ten_reap' AND indicator=$1`, [ENERGY]))[0].n).toBe(1);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='ecosystem.consent.granted' AND tenant_id='ten_reap'`))[0].n).toBe(1);
  });

  it('an expired consent counts as revoked; a new grant replaces it; past dates are refused', async () => {
    expect((await consent(GREEN_ADMIN, 'ten_green', ENERGY, { expiresOn: '2020-01-01' })).status).toBe(422);
    const tomorrow = new Date(h.deps.now().getTime() + 86_400_000).toISOString().slice(0, 10);
    expect((await consent(GREEN_ADMIN, 'ten_green', ENERGY, { expiresOn: tomorrow })).status).toBe(201);
    expect((await consent(GOG_ADMIN, 'ten_gog', ENERGY)).status).toBe(201);
    const p0 = (await preview(ENERGY)).json;
    expect(p0.total.organisations).toBe(3);
    h.advance(3 * 86_400_000);
    const list = (await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_green', { as: GREEN_ADMIN })).json.consents;
    expect(list).toEqual([expect.objectContaining({ indicator: ENERGY, active: false, expiresAt: expect.any(String) })]);
    // Green's consent has lapsed: two organisations remain, so nothing is released (and nothing is differenced).
    expect((await preview(ENERGY)).json).toMatchObject({ status: 'withheld', total: { value: null } });
    expect((await consent(GREEN_ADMIN, 'ten_green', ENERGY)).status).toBe(201);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents WHERE tenant_id='ten_green' AND indicator=$1 AND revoked_at IS NULL`, [ENERGY]))[0].n).toBe(1);
  });

  it('losing the administrator role removes the right to manage consent on the next request', async () => {
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
    await sys(`DELETE FROM memberships WHERE user_id='usr_c6_green_admin' AND tenant_id='ten_green'`);
    try {
      expect((await revoke(GREEN_ADMIN, 'ten_green')).status).toBe(403);
      expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_green', { as: GREEN_ADMIN })).status).toBe(403);
    } finally {
      await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c6_green_admin','ten_green','org_admin')`);
    }
  });

  it('a Transition member who loses their role can no longer decide', async () => {
    for (const [a, t] of [[REAP_ADMIN, 'ten_reap'], [GOG_ADMIN, 'ten_gog']] as const) await consent(a, t);
    const id = (await submit(SESSIONS)).json.id as string;
    expect(id).toBeTruthy();
    await sys(`DELETE FROM transition_members WHERE user_id='usr_tr_review' AND jurisdiction='GD'`);
    try {
      expect((await h.req('POST', `/v1/transition/contributions/${id}/decision`, { as: REVIEWER, body: { action: 'review' } })).status).toBe(404);
    } finally {
      await sys(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_review','GD','tag_gd_regulator','reviewer')`);
    }
    expect((await h.req('POST', `/v1/transition/contributions/${id}/decision`, { as: REVIEWER, body: { action: 'return', note: 'test cleanup' } })).status).toBe(200);
  });
});

describe('C.6.3 own-data preview', () => {
  it('shows an organisation only its own public-site figures; nobody else may call it; nothing enters the ledger', async () => {
    const before = (await sys(`SELECT count(*)::int n FROM ecosystem_release_ledger`))[0].n;
    const r = await h.req('GET', '/v1/ecosystem/own-preview?tenantId=ten_green&indicator=ops.charging_sessions&period=2026', { as: GREEN_ADMIN });
    expect(r.status).toBe(200);
    const own = Number((await sys(`SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND cs.simulated AND s.access='public'
      AND s.tenant_id='ten_green' AND cs.meter_start_wh IS NOT NULL AND cs.meter_stop_wh IS NOT NULL AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY')='2026'`))[0].n);
    expect(r.json.ownFigures.reduce((a: number, c: any) => a + (c.value ?? 0), 0)).toBe(own);
    expect(r.json.ownFigures.find((c: any) => c.period === '2026-03')).toEqual({ period: '2026-03', value: null, records: null });
    expect(JSON.stringify(r.json)).not.toMatch(/ten_reap|ten_gog/);
    expect((await h.req('GET', '/v1/ecosystem/own-preview?tenantId=ten_green&indicator=ops.charging_sessions&period=2026', { as: REAP_ADMIN })).status).toBe(403);
    expect((await h.req('GET', '/v1/ecosystem/own-preview?tenantId=ten_green&indicator=ops.charging_sessions&period=2026', { as: CONTRIB })).status).toBe(403);
    expect((await h.req('GET', '/v1/ecosystem/own-preview?tenantId=ten_green&indicator=ops.charging_sessions&period=2026-10', { as: GREEN_ADMIN })).status).toBe(400);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_release_ledger`))[0].n).toBe(before);
  });
});

describe.skipIf(!PG)('C.6.0 races (PostgreSQL)', () => {
  it('submission racing a revocation never leaves an open contribution that relies on a revoked consent', async () => {
    for (let i = 0; i < 6; i++) {
      if (i > 0) expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(201);
      await Promise.all([submit(SESSIONS), revoke(REAP_ADMIN, 'ten_reap')]);
      const bad = await sys(`SELECT k.id FROM ecosystem_contributions k JOIN ecosystem_consents c ON c.id = ANY(k.consent_ids)
        WHERE k.state IN ('submitted','reviewed') AND c.revoked_at IS NOT NULL`);
      expect(bad, `iteration ${i}`).toEqual([]);
    }
  });

  it('two concurrent decisions on one contribution: exactly one succeeds; one event is recorded', async () => {
    expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(201);
    const s = await submit(SESSIONS);
    expect(s.status).toBe(201);
    const decide = () => h.req('POST', `/v1/transition/contributions/${s.json.id}/decision`, { as: REVIEWER, body: { action: 'review' } });
    const r = await Promise.all([decide(), decide(), decide()]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409]);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_contribution_events WHERE contribution_id=$1 AND to_state='reviewed'`, [s.json.id]))[0].n).toBe(1);
  });

  it('concurrent submissions for one year: one contribution, the others refused', async () => {
    const open = await sys(`SELECT id FROM ecosystem_contributions WHERE state IN ('submitted','reviewed')`);
    for (const o of open) await h.req('POST', `/v1/transition/contributions/${o.id}/decision`, { as: 'transition.publisher@example.invalid', body: { action: 'return', note: 'race test reset' } });
    const r = await Promise.all([submit(SESSIONS), submit(SESSIONS), submit(SESSIONS)]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409, 409]);
  });
});
