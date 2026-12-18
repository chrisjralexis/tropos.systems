// Phase C.7.1, defect C7-06: the whole institutional response is disclosure-controlled, not only the figures.
// Not-released responses are indistinguishable whatever the cause; linked indicators (sessions and their metered energy)
// constrain each other; excluded-record metadata cannot be differenced; the cause is kept in the audit trail only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { computeContribution } from '../src/modules/ecosystem-reporting';
import { ledgerEntry } from '../src/services/disclosure';
import { contributionIndicator } from '@tropos/shared';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const REAP_ADMIN = 'c7m.reap.admin@example.invalid', GREEN_ADMIN = 'c7m.green.admin@example.invalid', GOG_ADMIN = U.orgAdmin;
const CONTRIB = 'transition.contributor@example.invalid';
const SESSIONS = 'ops.charging_sessions', ENERGY = 'ops.charging_energy_mwh';
const consent = (as: string, tenantId: string, indicator: string) => h.req('POST', '/v1/ecosystem/consents', { as, body: { tenantId, jurisdiction: 'GD', indicator } });
const preview = (indicator: string, period = '2026') => h.req('POST', '/v1/transition/jurisdictions/GD/contributions/preview', { as: CONTRIB, body: { indicator, period } }).then((r) => r.json);
/** The parts of a response that must not differ between causes of withholding. */
const outward = (r: any) => ({ status: r.status, total: r.total, cells: r.cells, reasons: r.reasons, coverage: r.coverage, quality: r.quality, suppressedCells: r.suppression.suppressedCells });

beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  for (const [id, email, tenant] of [['usr_c7m_reap', REAP_ADMIN, 'ten_reap'], ['usr_c7m_green', GREEN_ADMIN, 'ten_green']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.7 admin',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,'org_admin')`, [id, tenant]);
  }
});
afterAll(async () => { await h.close(); });

describe('C7-06 metadata disclosure', () => {
  it('no consent, one consenting organisation, two, and a year with no data all look the same', async () => {
    const none = outward(await preview(SESSIONS));
    expect((await consent(REAP_ADMIN, 'ten_reap', SESSIONS)).status).toBe(201);
    const one = outward(await preview(SESSIONS));
    expect((await consent(GREEN_ADMIN, 'ten_green', SESSIONS)).status).toBe(201);
    const two = outward(await preview(SESSIONS));
    expect((await consent(GOG_ADMIN, 'ten_gog', SESSIONS)).status).toBe(201);
    const empty = outward(await preview(SESSIONS, '2019')); // three consenting organisations, no records that year
    expect(one).toEqual(none);
    expect(two).toEqual(none);
    expect({ ...empty, cells: empty.cells.map((c: any) => ({ ...c, period: c.period.replace('2019', '2026') })) }).toEqual(none);
    expect(none.status).toBe('withheld');
    expect(none.cells.every((c: any) => c.status === 'suppressed' && c.value === null && c.records === null)).toBe(true);
    expect(none.quality).toMatchObject({ excludedRecords: null, excludedRecordsBand: null });
    // The specific cause is recorded for audit (platform administrators), never returned.
    const causes = (await sys(`SELECT detail->>'cause' c FROM audit_events WHERE action='ecosystem.contribution.previewed' ORDER BY id`)).map((x) => x.c);
    expect(causes).toEqual(['no_consent', 'suppressed', 'suppressed', 'no_data']);
  });

  it('a released year never carries organisation identifiers, an exact excluded count or a cause', async () => {
    const r = await preview(SESSIONS);
    expect(['published', 'partly_suppressed']).toContain(r.status);
    expect(r.quality.excludedRecords).toBeNull();
    expect(['0', '1–4', '5+']).toContain(r.quality.excludedRecordsBand);
    expect(JSON.stringify(r)).not.toMatch(/ten_|usr_|_orgs|_snapshot|_status|_band|snapshot/);
  });

  it('linked indicators: metered energy cannot reveal a change in the session count released for sessions', async () => {
    const released = (await preview(SESSIONS)).total.records as number;
    // Two of one organisation's sessions move out of 2026 after the sessions release.
    const two = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND cs.simulated AND s.access='public' AND s.tenant_id='ten_reap'
      AND cs.meter_start_wh IS NOT NULL AND cs.meter_stop_wh IS NOT NULL ORDER BY cs.id LIMIT 2`)).map((x) => x.id);
    await sys(`UPDATE charging_sessions SET started_at='2025-06-01T12:00:00Z', ended_at='2025-06-01T13:00:00Z' WHERE id = ANY($1)`, [two]);
    for (const [a, t] of [[REAP_ADMIN, 'ten_reap'], [GREEN_ADMIN, 'ten_green'], [GOG_ADMIN, 'ten_gog']] as const) expect((await consent(a, t, ENERGY)).status).toBe(201);
    const e = await preview(ENERGY);
    // Released, the energy grid's record count would be `released - 2`: one organisation's change. It is withheld.
    expect(e.status).toBe('withheld');
    expect(e.total.records).toBeNull();
    expect(released).toBeGreaterThan(0);
    const cause = (await sys(`SELECT detail FROM audit_events WHERE action='ecosystem.contribution.previewed' ORDER BY id DESC LIMIT 1`))[0].detail;
    expect(cause.cause).toBe('withheld_revision');
  });

  it('the excluded-records band is not shown when it differs from an earlier release of the year', async () => {
    const ind = contributionIndicator(SESSIONS)!;
    const run = (ledger: any[]) => h.deps.db.sys((q) => computeContribution(q, { code: 'GD', indicator: ind, period: '2026', demonstration: true, consenting: ['ten_reap', 'ten_green', 'ten_gog'], now: h.deps.now(), ledger })) as Promise<any>;
    const r1 = await run([]);
    expect(r1.total.status).toBe('published');
    const entry = (band: string) => ({ ...ledgerEntry({ ...r1, orgs: r1._orgs, snapshot: r1._snapshot }), band });
    expect((await run([entry(r1._band)])).quality.excludedRecordsBand).toBe(r1._band);
    expect((await run([entry(r1._band === '0' ? '5+' : '0')])).quality.excludedRecordsBand).toBeNull();
    const stored = await sys(`SELECT release->>'band' band FROM ecosystem_release_ledger ORDER BY id`);
    expect(stored.every((x) => ['0', '1–4', '5+'].includes(x.band))).toBe(true);
  });
});
