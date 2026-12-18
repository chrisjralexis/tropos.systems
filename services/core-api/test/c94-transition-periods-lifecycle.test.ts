// C.9.4.7: reporting conventions (fiscal year) and electricity-system lifecycle through the API. SYNTHETIC test
// configuration only: no real institution's convention, boundary or decision is implied.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const T = { contrib: 'transition.contributor@example.invalid', publish: 'transition.publisher@example.invalid', viewer: 'transition.viewer@example.invalid', xa: 'transition.islanda@example.invalid' };
const conv = (as: string, body: object) => h.req('POST', '/v1/transition/jurisdictions/GD/reporting-convention', { as, body });

describe('reporting convention (C.9.4.7)', () => {
  it('defaults to the calendar year; members can read it; non-members get 404', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/reporting-convention', { as: T.viewer });
    expect(r.status).toBe(200);
    expect(r.json.current).toMatchObject({ fiscalYearStartMonth: 1, source: 'default_calendar', version: null });
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/reporting-convention', { as: U.operator })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/reporting-convention', { as: T.xa })).status).toBe(404);
  });

  it('only a publisher of the jurisdiction may record one, with an authority reference and explicit confirmation', async () => {
    const body = { fiscalYearStartMonth: 4, labelRule: 'span', authorityReference: 'Test decision ref TST-001 (synthetic)', confirm: true };
    expect((await conv(T.viewer, body)).status).toBe(403);
    expect((await conv(T.contrib, body)).status).toBe(403);
    expect((await conv(U.admin, body)).status).toBe(404); // a platform administrator does not decide for an institution
    expect((await conv(T.publish, { ...body, confirm: false })).status).toBe(400);
    expect((await conv(T.publish, { ...body, authorityReference: '' })).status).toBe(400);
    expect((await conv(T.publish, { ...body, fiscalYearStartMonth: 1 })).status).toBe(400); // January + span is not a convention
    const r = await conv(T.publish, body);
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ version: 1, unchanged: false });
    expect((await conv(T.publish, body)).json).toMatchObject({ unchanged: true, version: 1 });
    const g = (await h.req('GET', '/v1/transition/jurisdictions/GD/reporting-convention', { as: T.viewer })).json;
    expect(g.current).toMatchObject({ fiscalYearStartMonth: 4, labelRule: 'span', version: 1, source: 'recorded' });
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='transition.reporting_convention.recorded'`))[0].n).toBe(1);
  });

  it('fiscal-year views follow the convention; published releases are not edited; levels are never summed', async () => {
    const before = await sys(`SELECT id, state, version FROM transition_datasets WHERE jurisdiction='GD' AND state='published' ORDER BY id`);
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/fiscal-years?metric=generation_mwh', { as: T.viewer });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json.convention).toMatchObject({ fiscalYearStartMonth: 4, labelRule: 'span' });
    for (const fy of r.json.fiscalYears) {
      expect(fy.label).toMatch(/^FY\d{4}\/\d{2}$/);
      expect(fy.from.slice(5)).toBe('04'); expect(fy.to.slice(5)).toBe('03');
      for (const t of fy.byTechnology) if (t.monthsComplete < 12) expect(t.value).toBeNull();
      if (!fy.complete) expect(fy.partialReason).toBeTruthy();
    }
    expect(await sys(`SELECT id, state, version FROM transition_datasets WHERE jurisdiction='GD' AND state='published' ORDER BY id`)).toEqual(before);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/fiscal-years?metric=capacity_mw_ac', { as: T.viewer })).status).toBe(400);
    // Changing the convention back to the calendar year is a new version; history keeps both.
    const back = await conv(T.publish, { fiscalYearStartMonth: 1, labelRule: 'start_year', authorityReference: 'Test decision ref TST-002 (synthetic)', confirm: true });
    expect(back.json.version).toBe(2);
    const g = (await h.req('GET', '/v1/transition/jurisdictions/GD/reporting-convention', { as: T.viewer })).json;
    expect(g.history.map((x: any) => [x.version, x.status])).toEqual([[2, 'active'], [1, 'superseded']]);
    const cal = (await h.req('GET', '/v1/transition/jurisdictions/GD/fiscal-years', { as: T.viewer })).json;
    for (const fy of cal.fiscalYears) expect(fy.label).toMatch(/^\d{4}$/);
  });
});

describe('electricity-system lifecycle (C.9.4.7)', () => {
  const life = (id: string, body: object, as = U.admin) => h.req('POST', `/v1/transition/admin/systems/${id}/lifecycle`, { as, body });

  it('only platform administrators record a lifecycle; a retirement needs a note', async () => {
    expect((await life('GD-PM', { retiredOn: '2030-01-31', note: 'Test retirement (synthetic)' }, T.publish)).status).toBe(403);
    expect((await life('GD-PM', { retiredOn: '2030-01-31' })).status).toBe(400);
  });

  it('a system cannot be retired before data already submitted for it', async () => {
    const [last] = await sys(`SELECT max(period_label) p FROM transition_observations WHERE system_id='GD-PM'`);
    if (!last.p) return;
    const r = await life('GD-PM', { retiredOn: '2000-01-31', note: 'Test retirement before its data (synthetic)' });
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/stays part of the record/);
  });

  it('retirement keeps history, refuses later observations (API and database), and later periods do not need it', async () => {
    const [last] = await sys(`SELECT max(period_label) p FROM transition_observations WHERE system_id='GD-PM' AND period_label ~ '^\\d{4}-\\d{2}$'`);
    const lastMonth: string = last.p ?? '2026-06';
    const end = new Date(Date.UTC(Number(lastMonth.slice(0, 4)), Number(lastMonth.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const obsBefore = (await sys(`SELECT count(*)::int n FROM transition_observations WHERE system_id='GD-PM'`))[0].n;
    const dry = await life('GD-PM', { retiredOn: end, note: 'Test retirement after its last month (synthetic)', dryRun: true });
    expect(dry.json).toMatchObject({ dryRun: true, action: 'updated' });
    expect((await sys(`SELECT retired_on FROM transition_systems WHERE id='GD-PM'`))[0].retired_on).toBeNull();
    const r = await life('GD-PM', { retiredOn: end, note: 'Test retirement after its last month (synthetic)' });
    expect(r.status).toBe(200);
    expect(r.json.note).toMatch(/History, published releases and evidence are kept/);
    // Nothing deleted.
    expect((await sys(`SELECT count(*)::int n FROM transition_observations WHERE system_id='GD-PM'`))[0].n).toBe(obsBefore);
    // A retirement is fixed.
    expect((await life('GD-PM', { retiredOn: '2099-12-31', note: 'Moving the retirement (synthetic)' })).status).toBe(409);
    // The database refuses a later observation even on the privileged path.
    const [ds] = await sys(`SELECT id FROM transition_datasets WHERE jurisdiction='GD' LIMIT 1`);
    const next = `${Number(lastMonth.slice(0, 4)) + 1}-01`;
    await expect(sys(`INSERT INTO transition_observations (dataset_id,jurisdiction,system_id,period_label,metric,technology,value,data_status) VALUES ($1,'GD','GD-PM',$2,'generation_mwh','diesel',1,'reported')`, [ds.id, next]))
      .rejects.toThrow(/retired on/);
    // A submission for a later period naming the retired system is refused by validation (unknown system for that period).
    const G = 'system_id,period,metric,technology,value,data_status,note';
    const sub = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period: next, title: 'After retirement (test)',
      csv: `${G}\nGD-PM,${next},generation_mwh,diesel,1,reported,`, sourceStatement: 'Synthetic test', synthetic: true } });
    expect([403, 422]).toContain(sub.status);
    if (sub.status === 422) expect(JSON.stringify(sub.json)).toMatch(/GD-PM|system/);
    // The dashboard still lists the system, labelled with its retirement.
    const d = (await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.viewer })).json;
    expect(JSON.stringify(d)).toContain('GD-PM');
  });

  it('a commissioning date after existing data is refused; a valid one is recorded', async () => {
    const [first] = await sys(`SELECT min(period_label) p FROM transition_observations WHERE system_id='GD-CARRIACOU'`);
    if (first.p) expect((await life('GD-CARRIACOU', { commissionedOn: '2099-01-01' })).status).toBe(409);
    expect((await life('GD-CARRIACOU', { commissionedOn: '1990-01-01' })).status).toBe(200);
  });
});
