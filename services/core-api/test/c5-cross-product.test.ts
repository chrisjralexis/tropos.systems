// Phase C.5.5, revised in C.6.0 (annual grid, public sites, three organisations, release ledger): cross-product reporting (Operations/Energy aggregates offered to a jurisdiction's institutions).
// Affirmative and negative cases: disabled by default, consent authority, missing and revoked consent, wrong tenant or
// jurisdiction, small counts (records and organisations), secondary suppression, partial coverage, no data, duplicates,
// synthetic exclusion, review with separation of duties, and isolation (no commercial identifiers reach the institution).
// Synthetic demonstration data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONTRIBUTION_MIN_ORGANISATIONS, contributionIndicator } from '@tropos/shared';
import { harness, U } from './helpers';
import { loadConfig } from '../src/config';
import { computeContribution } from '../src/modules/ecosystem-reporting';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const REAP_ADMIN = 'c55.reap.admin@example.invalid', GREEN_ADMIN = 'c55.green.admin@example.invalid', GOG_ADMIN = U.orgAdmin;
const CONTRIB = 'transition.contributor@example.invalid', REVIEWER = 'transition.reviewer@example.invalid', PUBLISHER = 'transition.publisher@example.invalid';
const VIEWER = 'transition.viewer@example.invalid', XA = 'transition.islanda@example.invalid';
const SESSIONS = 'ops.charging_sessions', ENERGY = 'ops.charging_energy_mwh', GEN = 'energy.monitored_generation_mwh';

beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  // Two synthetic organisation administrators (the fixtures have none for these operators).
  for (const [id, email, tenant] of [['usr_c55_reap_admin', REAP_ADMIN, 'ten_reap'], ['usr_c55_green_admin', GREEN_ADMIN, 'ten_green']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.5.5 admin',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,'org_admin')`, [id, tenant]);
  }
});
afterAll(async () => { await h.close(); });

const consent = (as: string, tenantId: string, indicator = SESSIONS, jurisdiction = 'GD') => h.req('POST', '/v1/ecosystem/consents', { as, body: { tenantId, jurisdiction, indicator } });
const revoke = (as: string, tenantId: string, indicator = SESSIONS, jurisdiction = 'GD') => h.req('POST', '/v1/ecosystem/consents/revoke', { as, body: { tenantId, jurisdiction, indicator } });
const preview = (indicator: string, period: string, as = CONTRIB, code = 'GD') => h.req('POST', `/v1/transition/jurisdictions/${code}/contributions/preview`, { as, body: { indicator, period } });
const submit = (indicator: string, period: string, as = CONTRIB, agencyId = 'tag_gd_utility') => h.req('POST', '/v1/transition/jurisdictions/GD/contributions', { as, body: { indicator, period, agencyId } });
const decide = (id: string, as: string, action: string, note?: string) => h.req('POST', `/v1/transition/contributions/${id}/decision`, { as, body: { action, ...(note ? { note } : {}) } });
/** Independent count of completed synthetic sessions at PUBLIC sites of the given operators, by local month or year. */
const sessionsIn = async (tenants: string[], period: string) => Number((await sys(`SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
  WHERE cs.state='completed' AND cs.simulated AND s.territory='GD' AND s.access='public' AND s.tenant_id = ANY($1) AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada', $3)=$2
  AND cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL`, [tenants, period, period.length === 4 ? 'YYYY' : 'YYYY-MM']))[0].n);
const ALL = ['ten_reap', 'ten_green', 'ten_gog'];

describe('cross-product reporting (C.5.5, revised C.6.0)', () => {
  it('is disabled by default and refused in production; disabled routes answer 503 before doing anything', async () => {
    expect(loadConfig({ TROPOS_ENV: 'test' } as NodeJS.ProcessEnv).CROSS_PRODUCT_REPORTING).toBe('off');
    const prod = { TROPOS_ENV: 'production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DEPLOYMENT_PROFILE: 'energy_production' };
    expect(loadConfig(prod as never).CROSS_PRODUCT_REPORTING).toBe('off');
    expect(() => loadConfig({ ...prod, CROSS_PRODUCT_REPORTING: 'on' } as never)).toThrow(/CROSS_PRODUCT_REPORTING=on is not allowed in production/);
    h.deps.cfg.CROSS_PRODUCT_REPORTING = 'off';
    try {
      expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(503);
      expect((await preview(SESSIONS, '2026')).json.error.code).toBe('capability_disabled');
      expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents`))[0].n).toBe(0);
    } finally { h.deps.cfg.CROSS_PRODUCT_REPORTING = 'on'; }
  });

  it('fixed annual granularity; with no consent nothing is aggregated and nothing is zero', async () => {
    expect((await preview(SESSIONS, '2026-10')).status).toBe(400); // months only inside a year's grid
    const r = await preview(SESSIONS, '2026');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ status: 'withheld', total: { value: null }, coverage: { consentingOrganisationsWithData: null }, stored: false });
    expect(r.json.cells.every((c: any) => c.status === 'suppressed')).toBe(true); // C7-06: no no-data pattern when nothing is released
    expect(r.json.coverage).not.toHaveProperty('troposOrganisationsWithData'); // how many organisations hold data is not disclosed
    expect((await submit(SESSIONS, '2026')).status).toBe(422);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_contributions`))[0].n).toBe(0);
  });

  it('only the organisation\'s own administrator grants consent, for its own jurisdiction; repeats are idempotent and audited', async () => {
    expect((await consent(U.operator, 'ten_reap')).status).toBe(403);
    expect((await consent(U.admin, 'ten_reap')).status).toBe(403);
    expect((await consent(GOG_ADMIN, 'ten_reap')).status).toBe(403);
    expect((await consent(REAP_ADMIN, 'ten_reap', SESSIONS, 'XA')).status).toBe(422);
    expect((await consent(REAP_ADMIN, 'ten_reap', SESSIONS, 'ZZ')).status).toBe(404);
    expect((await consent(REAP_ADMIN, 'ten_reap', 'ops.driver_names')).status).toBe(400);
    const a = await consent(REAP_ADMIN, 'ten_reap');
    expect(a.status).toBe(201);
    expect((await consent(REAP_ADMIN, 'ten_reap')).json).toMatchObject({ id: a.json.id, changed: false });
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='ecosystem.consent.granted' AND tenant_id='ten_reap'`))[0].n).toBe(1);
    expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_reap', { as: GOG_ADMIN })).status).toBe(403);
    expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_reap', { as: REAP_ADMIN })).json.consents).toEqual([expect.objectContaining({ indicator: SESSIONS, jurisdiction: 'GD', active: true })]);
  });

  it('one or two organisations are withheld (each could learn the other\'s figure); nothing can be submitted', async () => {
    expect(CONTRIBUTION_MIN_ORGANISATIONS).toBe(3);
    expect((await preview(SESSIONS, '2026')).json).toMatchObject({ status: 'withheld', total: { value: null, records: null } });
    expect((await consent(GREEN_ADMIN, 'ten_green')).status).toBe(201);
    const two = (await preview(SESSIONS, '2026')).json;
    expect(two).toMatchObject({ status: 'withheld', total: { value: null }, coverage: { consentingOrganisationsWithData: null }, quality: { excludedRecords: null, excludedRecordsBand: null } });
    expect(two.cells.every((c: any) => c.value === null)).toBe(true);
    expect((await submit(SESSIONS, '2026')).status).toBe(422);
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_release_ledger`))[0].n).toBe(0); // nothing shown, nothing recorded
  });

  it('three consenting operators: the year equals an independent public-site count; empty months are null; nothing is scaled up', async () => {
    expect((await consent(GOG_ADMIN, 'ten_gog')).status).toBe(201);
    const r = (await preview(SESSIONS, '2026')).json;
    const expected = await sessionsIn(ALL, '2026');
    expect(['published', 'partly_suppressed']).toContain(r.status);
    expect(r.total).toMatchObject({ value: expected, records: expected, status: 'published', organisations: 3 });
    expect(r.coverage.consentingOrganisationsWithData).toBe(3);
    expect(r.indicator).toMatchObject({ id: SESSIONS, unit: 'sessions', scope: expect.stringContaining('Public') });
    expect(r.cells).toHaveLength(12);
    expect(r.cells.find((c: any) => c.period === '2026-03')).toEqual({ period: '2026-03', value: null, records: null, status: 'no_data' });
    for (const c of r.cells.filter((x: any) => x.status === 'published')) expect(c.value).toBe(await sessionsIn(ALL, c.period));
    expect((await sys(`SELECT kind, orgs FROM ecosystem_release_ledger`))).toEqual([{ kind: 'preview', orgs: ['ten_gog', 'ten_green', 'ten_reap'] }]);
    // Energy (MWh) needs its own consent.
    expect((await preview(ENERGY, '2026')).json.status).toBe('withheld');
  });

  it('only a contributor of the jurisdiction prepares; isolation from other jurisdictions and from commercial users', async () => {
    expect((await preview(SESSIONS, '2026', REVIEWER)).status).toBe(403);
    expect((await preview(SESSIONS, '2026', VIEWER)).status).toBe(403);
    expect((await preview(SESSIONS, '2026', REAP_ADMIN)).status).toBe(404);
    expect((await preview(SESSIONS, '2026', U.admin)).status).toBe(404);
    expect((await preview(SESSIONS, '2026', XA)).status).toBe(404);
    expect((await preview(SESSIONS, '2026', XA, 'XA')).json).toMatchObject({ status: 'withheld', total: { value: null } });
    expect((await submit(SESSIONS, '2026', CONTRIB, 'tag_gd_regulator')).status).toBe(403);
  });

  let accepted = '';
  it('submission → review → acceptance by different people; duplicates refused; nothing published; no identifiers inside', async () => {
    const s0 = await submit(SESSIONS, '2026');
    expect(s0.status, JSON.stringify(s0.json)).toBe(201);
    const id = s0.json.id as string;
    expect((await submit(SESSIONS, '2026')).status).toBe(409);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/contributions', { as: VIEWER })).status).toBe(403);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: VIEWER })).status).toBe(403);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: XA })).status).toBe(404);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: REAP_ADMIN })).status).toBe(404);
    const detail = await h.req('GET', `/v1/transition/contributions/${id}`, { as: REVIEWER });
    expect(detail.json).toMatchObject({ state: 'submitted', publishedByTropos: false, contribution: { total: { status: 'published' } } });
    const text = JSON.stringify(detail.json);
    for (const leak of ['ten_reap', 'ten_green', 'ten_gog', 'usr_', 'reap-grand-anse', 'REAP', 'Green Power', 'consent_ids', '_orgs', 'sess_', 'veh_', 'pay_']) expect(text).not.toContain(leak);
    expect((await decide(id, PUBLISHER, 'accept')).status).toBe(409);
    expect((await decide(id, REVIEWER, 'accept')).status).toBe(403);
    expect((await decide(id, REVIEWER, 'return')).status).toBe(422);
    expect((await decide(id, VIEWER, 'review')).status).toBe(403);
    expect((await decide(id, REVIEWER, 'review')).json).toMatchObject({ state: 'reviewed' });
    expect((await decide(id, REVIEWER, 'review')).status).toBe(409);
    expect((await decide(id, PUBLISHER, 'accept')).json).toMatchObject({ state: 'accepted', publishedByTropos: false });
    expect((await decide(id, PUBLISHER, 'return', 'too late')).status).toBe(409);
    const hist = (await h.req('GET', `/v1/transition/contributions/${id}`, { as: CONTRIB })).json.history;
    expect(hist.map((x: any) => x.to)).toEqual(['submitted', 'reviewed', 'accepted']);
    const acts = (await sys(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [id])).map((r) => r.action);
    expect(acts).toEqual(['ecosystem.contribution.submitted', 'ecosystem.contribution.reviewed', 'ecosystem.contribution.accepted']);
    expect((await sys(`SELECT count(*)::int n FROM transition_datasets WHERE source_statement ILIKE '%Tropos Operations%'`))[0].n).toBe(0);
    const mine = (await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_green', { as: GREEN_ADMIN })).json;
    expect(mine.usedIn).toEqual([expect.objectContaining({ id, indicator: SESSIONS, period: '2026', state: 'accepted' })]);
    accepted = id;
  });

  it('separation of duties holds even for a person with both roles, and in the database', async () => {
    await sys(`INSERT INTO transition_members (user_id,jurisdiction,agency_id,role) VALUES ('usr_tr_review','GD','tag_gd_regulator','publisher')`);
    try {
      const id = (await submit(SESSIONS, '2026')).json.id as string;
      expect((await decide(id, REVIEWER, 'review')).status).toBe(200);
      expect((await decide(id, REVIEWER, 'accept')).status).toBe(403);
      await expect(sys(`UPDATE ecosystem_contributions SET state='accepted', accepted_by=reviewed_by WHERE id=$1`, [id])).rejects.toThrow();
      await expect(sys(`UPDATE ecosystem_contributions SET payload='{}'::jsonb WHERE id=$1`, [id])).rejects.toThrow(/never changes/);
      expect((await decide(id, PUBLISHER, 'return', 'Coverage too low for our purposes')).json.state).toBe('returned');
      await expect(sys(`UPDATE ecosystem_contributions SET state='submitted' WHERE id=$1`, [id])).rejects.toThrow(/returned and cannot change/);
      await expect(sys(`DELETE FROM ecosystem_release_ledger`)).rejects.toThrow(/append-only/);
    } finally {
      await sys(`DELETE FROM transition_members WHERE user_id='usr_tr_review' AND role='publisher'`);
    }
  });

  it('revoking consent withdraws contributions under review, keeps accepted ones, and excludes the organisation from then on', async () => {
    const id = (await submit(SESSIONS, '2026')).json.id as string;
    expect((await revoke(REAP_ADMIN, 'ten_reap')).json).toMatchObject({ active: false, withdrawnContributions: 1 });
    expect((await revoke(REAP_ADMIN, 'ten_reap')).status).toBe(404);
    expect((await h.req('GET', `/v1/transition/contributions/${id}`, { as: REVIEWER })).json.state).toBe('withdrawn');
    expect((await decide(id, REVIEWER, 'review')).status).toBe(409);
    expect((await h.req('GET', `/v1/transition/contributions/${accepted}`, { as: REVIEWER })).json.state).toBe('accepted');
    expect((await preview(SESSIONS, '2026')).json).toMatchObject({ status: 'withheld', total: { value: null } }); // two organisations left
    expect((await consent(REAP_ADMIN, 'ten_reap')).status).toBe(201);
    expect((await preview(SESSIONS, '2026')).json.total.value).toBe(await sessionsIn(ALL, '2026'));
    expect((await sys(`SELECT count(*)::int n FROM ecosystem_consents WHERE tenant_id='ten_reap'`))[0].n).toBe(2);
  });

  it('small groups of sites: monitored generation in Grenada (4 sites over 2 months) is withheld', async () => {
    for (const [admin, t] of [[REAP_ADMIN, 'ten_reap'], [GOG_ADMIN, 'ten_gog']] as const) expect((await consent(admin, t, GEN)).status).toBe(201);
    for (const t of ['ten_harbour', 'ten_coral']) await sys(`INSERT INTO ecosystem_consents (tenant_id,jurisdiction,indicator,granted_by,granted_at) VALUES ($1,'GD',$2,'usr_c55_reap_admin',now())`, [t, GEN]);
    const r = (await preview(GEN, '2026')).json;
    expect(r).toMatchObject({ status: 'withheld', total: { value: null }, coverage: { consentingOrganisationsWithData: null }, indicator: { unit: 'MWh', record: 'monitored site' } });
    expect(r.quality.excludedRecords).toBeNull(); // not disclosed for a withheld release
  });

  it('the application role cannot read consents, contributions or the ledger at all', async () => {
    for (const t of ['ecosystem_consents', 'ecosystem_contributions', 'ecosystem_contribution_events', 'ecosystem_release_ledger']) {
      await expect(h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_c55_reap_admin' }, (q) => q.query(`SELECT * FROM ${t}`))).rejects.toThrow(/permission denied/);
      await expect(h.deps.db.tx({ tenantIds: [], userId: 'usr_tr_review' }, (q) => q.query(`SELECT * FROM ${t}`))).rejects.toThrow(/permission denied/);
    }
  });

  it('synthetic exclusion: a real jurisdiction never counts synthetic records; a demonstration one counts only synthetic records', async () => {
    const ind = contributionIndicator(SESSIONS)!;
    const at = (demonstration: boolean) => h.deps.db.sys((q) => computeContribution(q, { code: 'GD', indicator: ind, period: '2026', demonstration, consenting: ALL, now: h.deps.now() }));
    expect(await at(false)).toMatchObject({ status: 'withheld', _status: 'no_data', total: { value: null }, synthetic: false });
    const before = (await at(true)).total.value!;
    const one = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.access='public' AND s.tenant_id='ten_green' ORDER BY cs.id DESC LIMIT 1`))[0].id;
    await sys(`UPDATE charging_sessions SET simulated=false WHERE id=$1`, [one]);
    expect((await at(true)).total.value).toBe(before - 1);
    h.deps.cfg.REPORTS_INCLUDE_SYNTHETIC = 'off';
    try { expect((await preview(SESSIONS, '2026')).status).toBe(409); } finally { h.deps.cfg.REPORTS_INCLUDE_SYNTHETIC = 'on'; }
  });

  it('revisions through the API: a later release that differs by a few sessions is withheld rather than differenced', async () => {
    // The ledger holds the 2026 releases above. Two sessions now end in 2025 instead: the year's total moves by 2.
    const two = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND cs.simulated AND s.access='public' AND s.tenant_id='ten_reap' ORDER BY cs.id LIMIT 2`)).map((r) => r.id);
    await sys(`UPDATE charging_sessions SET started_at='2025-06-01T12:00:00Z', ended_at='2025-06-01T13:00:00Z' WHERE id = ANY($1)`, [two]);
    const r = (await preview(SESSIONS, '2026')).json;
    expect(r).toMatchObject({ status: 'withheld', total: { value: null } });
    expect(r.reasons).toHaveLength(1); // C7-06: one generic reason; the cause is in the audit trail only
    const cause = (await sys(`SELECT detail FROM audit_events WHERE action='ecosystem.contribution.previewed' ORDER BY id DESC LIMIT 1`))[0].detail;
    expect(cause).toMatchObject({ status: 'withheld', cause: 'withheld_revision' });
    expect((await submit(SESSIONS, '2026')).status).toBe(422);
  });
});
