// What a tariff and an emission factor rest on (migration 0101, docs/53 §4c). A rate that is confirmed for this year is not confirmed for the last one, a factor that nobody
// approved or whose time is over makes an estimate and no verified reduction, and an issued report keeps the assumptions it was issued with. All values are synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EMISSION_FACTORS, emissionFactor, factorNote, factorStands, type EmissionFactor } from '@tropos/shared';
import { harness, U } from './helpers';
import { bench, day, daylight, plain, printed } from './s1-site';
import { tariffStanding } from '../src/services/energy-tariff';
import { dataBasis } from '../src/services/aggregate';
import { reportHtml } from '../src/services/energy-report';
import { buildReportInput } from '../src/services/energy-report-input';

const SITE = 'esite_harbour_cold', ZONE = 'America/Grenada';
let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const update = (body: unknown, as: string = U.energyMgr) => h.req('POST', `/v1/energy/sites/${SITE}/update`, { as, body });
const page = async (q = 'from=2026-11-01&to=2026-11-20', as: string = U.energyMgr) => (await h.req('GET', `/v1/energy/sites/${SITE}?${q}`, { as })).json;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('the standing of an emission factor', () => {
  const good: EmissionFactor = { id: 'x', territory: 'XX', gridKgCo2PerKwh: 0.5, method: 'm', source: 's', vintage: 'v', status: 'approved', unit: 'kg', dataPeriod: { from: 2024, to: 2024 }, validity: 'current', effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31', approval: { institution: 'SYNTHETIC', reference: 'R-1', decidedOn: '2025-12-01' } };
  it('stands only with a recorded approval and inside its validity', () => {
    expect([good, { ...good, status: 'verify' as const }, { ...good, approval: null }, { ...good, validity: 'lapsed' as const }, { ...good, validity: 'not_stated' as const }].map((f) => factorStands(f, '2026-06-01'))).toEqual([true, false, false, false, false]);
    expect(['2025-12-31', '2026-01-01', '2026-12-31', '2027-01-01'].map((d) => factorStands(good, d))).toEqual([false, true, true, false]);
    expect(factorNote(good, '2026-06-01')).toBeNull(); expect(factorNote(good, '2027-01-01')).toMatch(/past its period of validity/); expect(factorNote(null)).toBeNull();
  });
  it('the factor of Grenada is said to be neither confirmed nor in force, and nobody has approved one here', () => {
    expect(emissionFactor('gd-grid-cm-2014')).toMatchObject({ gridKgCo2PerKwh: 0.634, status: 'verify', validity: 'lapsed', approval: null, territory: 'GD' });
    expect(EMISSION_FACTORS.filter((f) => factorStands(f))).toEqual([]);
  });
  it('a report with a factor that was approved once and has lapsed is not official', () => {
    const b = { includeSynthetic: false, sessions: () => '', intervals: () => '' }, of = (factor: EmissionFactor) => dataBasis(b, { containsSynthetic: false, methodologyApproved: true, factor });
    expect(of({ ...good, effectiveTo: null })).toMatchObject({ official: true }); expect(of({ ...good, validity: 'lapsed' })).toMatchObject({ official: false, reasons: [expect.stringMatching(/past its period of validity/)] });
  });
  it('the indicator, the API and the assistant say so beside the figure', async () => {
    const r = (await h.req('GET', `/v1/energy/sites/${SITE}/performance`, { as: U.energyMgr })).json;
    expect(r.emissionFactor.note).toMatch(/no verified reduction/); const k = r.kpis.find((x: any) => x.id === 'avoided_emissions'); expect(k.value).toBeGreaterThan(0); expect(k.note).toMatch(/has not been confirmed by the responsible authority/);
    expect((await h.req('GET', '/v1/emission-factors')).json.data[0]).toMatchObject({ unit: expect.any(String), dataPeriod: { from: 2010, to: 2012 }, effectiveFrom: null, effectiveTo: null, approval: null });
  });
});

describe('the standing of a tariff', () => {
  const w = (a: string, b: string) => ({ from: new Date(`${a}T04:00:00Z`), to: new Date(`${b}T04:00:00Z`) }), s = (o: object) => ({ tariffs_confirmed: true, tariff_effective_from: null, tariff_effective_to: null, ...o });
  it('holds from its first to its last day, on the clock of the facility', () => {
    const y = s({ tariff_effective_from: '2026-01-01', tariff_effective_to: '2026-12-31' });
    expect([w('2026-01-01', '2027-01-01'), w('2025-12-31', '2026-02-01'), w('2026-12-01', '2027-01-02')].map((x) => tariffStanding(y, x, ZONE).confirmed)).toEqual([true, false, false]);
    expect(tariffStanding(y, w('2025-01-01', '2025-02-01'), ZONE).note).toBe('site tariffs are confirmed only from 2026-01-01 until 2026-12-31, which is not the whole of this period');
    expect(tariffStanding(s({}), w('2020-01-01', '2020-02-01'), ZONE)).toEqual({ confirmed: true, note: null }); expect(tariffStanding(s({ tariffs_confirmed: false }), w('2026-01-01', '2026-02-01'), ZONE)).toEqual({ confirmed: false, note: null });
  });

  it('keeps source, days, who and when; a new rate forgets them, and an edit of something else does not', async () => {
    expect((await page()).tariffs).toMatchObject({ source: null, effectiveFrom: null, effectiveTo: null });
    expect((await update({ importTariffMinorPerKwh: 90, exportCreditMinorPerKwh: 30, tariffsConfirmed: true, tariffSource: 'SYNTHETIC schedule A', tariffEffectiveFrom: '2026-11-10', tariffEffectiveTo: '2026-12-31' })).status).toBe(200);
    expect((await page()).tariffs).toEqual({ importMinorPerKwh: 90, exportCreditMinorPerKwh: 30, currency: 'XCD', confirmed: true, source: 'SYNTHETIC schedule A', effectiveFrom: '2026-11-10', effectiveTo: '2026-12-31', confirmedAt: '2026-11-20T15:00:00.000Z' });
    h.advance(60_000); expect((await update({ name: 'SYNTHETIC other name' })).status).toBe(200);
    expect(await sys(`SELECT tariffs_confirmed_by b, tariff_source s FROM energy_sites WHERE id=$1`, [SITE])).toEqual([{ b: 'usr_energymgr', s: 'SYNTHETIC schedule A' }]); expect((await page()).tariffs.confirmedAt).toBe('2026-11-20T15:00:00.000Z');
    expect((await sys(`SELECT detail FROM audit_events WHERE action='energy.site.updated' AND target_id=$1 ORDER BY id LIMIT 1`, [SITE]))[0].detail.changes).toMatchObject({ tariffSource: { from: null, to: 'SYNTHETIC schedule A' }, tariffEffectiveFrom: { from: null, to: '2026-11-10' } });
    expect((await update({ importTariffMinorPerKwh: 95 })).status).toBe(200); expect((await page()).tariffs).toMatchObject({ importMinorPerKwh: 95, confirmed: false, source: null, effectiveFrom: null, effectiveTo: null, confirmedAt: null });
    expect((await update({ tariffEffectiveFrom: '2026-12-01', tariffEffectiveTo: '2026-11-01' })).status).toBe(400); expect((await update({ tariffSource: 'SYNTHETIC foreign' }, U.host)).status).toBe(404);
  });

  it('a period outside of these days has amounts that are said not to rest on confirmed rates; an issued text keeps its own', async () => {
    await update({ importTariffMinorPerKwh: 90, exportCreditMinorPerKwh: 30, tariffsConfirmed: true, tariffSource: 'SYNTHETIC schedule A', tariffEffectiveFrom: '2026-11-10' });
    expect(await page('from=2026-11-10&to=2026-11-20')).toMatchObject({ tariffsConfirmed: true, tariffNote: null });
    const early = await page('from=2026-11-01&to=2026-11-20'); expect(early).toMatchObject({ tariffsConfirmed: false, tariffNote: expect.stringMatching(/only from 2026-11-10/) });
    expect((await page('from=2026-11-01&to=2026-11-20', U.tech))).toMatchObject({ tariffs: null, tariffNote: null });
    const input = async (a: string) => (await buildReportInput(h.deps, null, SITE, new Date(`${a}T04:00:00Z`), new Date('2026-11-20T04:00:00Z'), true))!.input;
    const savings = (i: any) => i.kpis.find((k: any) => k.id === 'estimated_savings' && k.value != null) ?? i.kpis.find((k: any) => k.id === 'system_savings');
    expect(savings(await input('2026-11-01')).note).toMatch(/site tariffs are confirmed only from 2026-11-10/); expect(savings(await input('2026-11-10')).note).not.toMatch(/placeholders|confirmed only/);
    const text = reportHtml({ ...(await input('2026-11-01')), financial: { importTariffMinorPerKwh: 90, exportCreditMinorPerKwh: 30, currency: 'XCD', source: 'SYNTHETIC <schedule>', effectiveFrom: '2026-11-10' } });
    expect(text).toContain('Source: SYNTHETIC &lt;schedule&gt;.'); expect(text).toMatch(/Site tariffs are confirmed only from 2026-11-10/); expect(text).toMatch(/under verification<\/strong>\. The emission factor is past its period of validity/); expect(text).not.toContain('versioned and approved');
  });

});

describe('an issued report', () => {
  let b: Awaited<ReturnType<typeof bench>>;
  beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
  it('keeps the rates, their source and the factor it was issued with, when the rates change afterwards', async () => {
    const id = await b.site({ confirmed: true }); await b.sys(`UPDATE energy_sites SET tariff_source='SYNTHETIC schedule B', tariff_effective_from='2026-01-01' WHERE id=$1`, [id]);
    // 48 quarter hours with 2 kWh, all of it used: 96 kWh × EC$ 1.00 = EC$ 96.00.
    expect((await b.send(id, day(['generation', 'consumption', 'grid_import', 'grid_export'], (x) => (daylight(x) ? { generation: 2, consumption: 2 } : {})))).status).toBe(200);
    const { html, rv } = await b.issue(id), text = plain(html), stored = async () => b.sys('SELECT variant, format, content, sha256 FROM energy_report_artifacts WHERE revision_id=$1 ORDER BY 1, 2', [rv]), was = await stored();
    expect(printed(html, 'Estimated savings from solar energy')?.value).toMatch(/96\.00$/); expect(text).toContain('Source: SYNTHETIC schedule B. They hold from 1 Jan 2026. Somebody compared them with a bill.');
    expect(text).toMatch(/0\.634 kg of CO₂ for each kWh.*under verification.*past its period of validity.*no verified reduction/); expect(was.filter((a: any) => a.variant === 'restricted').some((a: any) => a.content.includes('schedule B'))).toBe(false);
    await b.sys(`UPDATE energy_sites SET import_tariff_minor_per_kwh=500, tariff_source='SYNTHETIC schedule C', tariffs_confirmed=false WHERE id=$1`, [id]);
    expect(await stored()).toEqual(was); expect((await b.sys('SELECT snapshot->\'financial\' f FROM energy_report_revisions WHERE id=$1', [rv]))[0].f).toMatchObject({ importTariffMinorPerKwh: 100, source: 'SYNTHETIC schedule B', effectiveFrom: '2026-01-01' });
  });
});
