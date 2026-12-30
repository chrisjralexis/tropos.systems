// Stage 5, regression of the energy figures: an issued report keeps its figures and its method. By an AI tester, no approval by an engineer.
import { EMISSION_FACTORS } from '@tropos/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, isSun, ofCsv, ofHtml, std, text, U, type Any, type Bench } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31', FACTOR = EMISSION_FACTORS[0]! as Any, WAS = FACTOR.gridKgCo2PerKwh; afterEach(() => { FACTOR.gridKgCo2PerKwh = WAS; });
const tariff = (id: string, importTariffMinorPerKwh: number, exportCreditMinorPerKwh = 40) => b.h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh, exportCreditMinorPerKwh } });
/** The same bytes for the preparer and the customer, whatever happened since. */
const unchanged = async (i: { rv: string; html: string; csv: string }) => { for (const as of [U.energyMgr, U.harbour]) for (const f of ['html', 'csv'] as const) expect(await b.document(i.rv, f, as) === i[f], `${f} for ${as}`).toBe(true); };

describe('B04 a file that comes after the report', () => {
  it('the document stays at 40 kWh, the page has 48, the preparer sees it, the corrected revision has 48', async () => {
    const id = await b.site({ confirmed: true }); await b.bring(id, file([D], (k) => (k >= 40 && k < 48 ? null : std(k)))); const i = await b.issue(id, D, E); expect(ofCsv(i.csv).generation).toBe(40); expect(ofHtml(i.html).generation).toBe(40); expect(text(i.html)).toMatch(/EC\$ 28\.00/); expect(ofHtml(i.html).rows.get('Estimated savings from solar energy')!.join(' ')).toMatch(/covers 40 of the 48/i);
    const report = async () => b.must(await b.h.req('GET', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr })).data[0]; expect((await report()).readingsChangedAt).toBeNull(); b.h.advance(60_000);
    const late = await b.bring(id, file([D], (k) => (k >= 40 && k < 48 ? std(k) : null))); expect(late.written).toBe(8); expect((await report()).readingsChangedAt).not.toBeNull(); await unchanged(i);
    const e = await everywhere(b, id, D, E, { generation: 48, savings: 33.6, expected: 40, received: 100, selfConsumption: 50 }); expect(e.bad).toEqual([]);
    const rep = await report(), two = b.must(await b.h.req('POST', `/v1/energy/reports/${rep.id}/revisions`, { as: U.energyMgr, body: { reason: 'SYNTHETIC: two hours arrived late' } })), rv = (two.revisionId ?? two.id) as string; for (const s of ['submit', 'approve', 'issue']) b.must(s === 'approve' ? await b.approve(rv) : await b.step(rv, s));
    expect(ofCsv(await b.document(rv, 'csv')).generation).toBe(48); await unchanged(i); const st = b.must(await b.h.req('GET', `/v1/energy/report-revisions/${i.rv}/status`, { as: U.harbour })); expect(st.state).toBe('superseded');
  });
  it('a draft from before the file is not submitted, an approved one not issued', async () => {
    const id = await b.site(); await b.bring(id, file([D])); const d1 = await b.draft(id, D, E), d2 = await b.draft(id, '2026-10-29', E).catch(() => null); void d2; b.must(await b.step(d1.revisionId, 'submit')); b.must(await b.approve(d1.revisionId)); b.h.advance(60_000); await b.bring(id, file([D], (k) => (isSun(k) ? [0.9, 0.5, 0, 0.4] : std(k))));
    const r = await b.step(d1.revisionId, 'issue'); expect(r.status).toBe(409); expect(JSON.stringify(r.json)).toMatch(/generation/i);
  });
});

describe('H tariffs', () => {
  it('H01 placeholders are named until somebody confirms the tariff; the amount is the same', async () => {
    const [a, c] = [await b.site(), await b.site({ confirmed: true })]; for (const id of [a, c]) await b.bring(id, file([D])); const [x, y] = [await everywhere(b, a, D, E, { savings: 33.6 }, { issue: true }), await everywhere(b, c, D, E, { savings: 33.6 }, { issue: true })]; expect([...x.bad, ...y.bad]).toEqual([]);
    expect([x.day.tariffsConfirmed, y.day.tariffsConfirmed]).toEqual([false, true]); expect(x.p.k.estimated_savings.note).toMatch(/placeholder/); expect(y.p.k.estimated_savings.note ?? '').not.toMatch(/placeholder/); expect(text(x.issued!.html)).toMatch(/placeholder/i); expect(text(y.issued!.html)).not.toMatch(/placeholder/i); expect(x.issued!.csv).toMatch(/placeholder/); for (const z of [x, y]) expect(z.p.k.estimated_savings.provenance).toBe('estimated');
  });
  it('H02 a new tariff: the issued amount stays, an approved revision is stopped, the page takes the new rate for the whole period', async () => {
    const id = await b.site({ confirmed: true }); await b.bring(id, file([D])); const i = await b.issue(id, D, E); expect(text(i.html)).toMatch(/import 1\.00 and export credit 0\.40/); const d = await b.draft(id, D, E, 'annual'); b.must(await b.step(d.revisionId, 'submit')); b.must(await b.approve(d.revisionId)); b.must(await tariff(id, 120));
    await unchanged(i); const e = await everywhere(b, id, D, E, { savings: 38.4, generation: 48 }); expect(e.bad).toEqual([]); const r = await b.step(d.revisionId, 'issue'); expect(r.status).toBe(409); expect(JSON.stringify(r.json)).toMatch(/tariff/i);
  });
});

describe('I emissions', () => {
  it('I01 a territory without a factor: the page and the portfolio show none, and the total does not count the facility (the indicators and the report: s5-reg-energy-defects)', async () => {
    await b.sql(`INSERT INTO territories (code, name, currency, timezone, vat_rate_bps, status) VALUES ('LC','SYNTHETIC territory without a factor','XCD','America/St_Lucia',0,'planned') ON CONFLICT DO NOTHING`); const before = (await b.list(D, E)).portfolio, id = await b.site({ territory: 'LC' }); await b.bring(id, file([D]));
    const p = await b.page(id, D, E), all = await b.list(D, E); expect([p.generationKwh, p.avoidedKgCo2, p.emissionFactorId]).toEqual([48, null, null]); expect(all.data.find((x: Any) => x.id === id).avoidedKgCo2).toBeNull(); expect(all.portfolio.avoidedSitesReporting).toBe(before.avoidedSitesReporting); expect(all.portfolio.generationSitesReporting).toBe(before.generationSitesReporting + 1); expect(all.portfolio.avoidedKgCo2).toBe(before.avoidedKgCo2);
  });
  it('I02 a new factor in the program: the issued document keeps 0.634, the approved one is stopped, the page has 33.6 kg', async () => {
    const id = await b.site(); await b.bring(id, file([D])); const i = await b.issue(id, D, E); expect(ofCsv(i.csv).co2).toBe(30); const d = await b.draft(id, D, E, 'annual'); b.must(await b.step(d.revisionId, 'submit')); b.must(await b.approve(d.revisionId));
    FACTOR.gridKgCo2PerKwh = 0.7; await unchanged(i); const e = await everywhere(b, id, D, E, { co2: 33.6, generation: 48 }); expect(e.bad).toEqual([]); const r = await b.step(d.revisionId, 'issue'); expect(r.status).toBe(409); expect(text(i.html)).toMatch(/under verification/);
  });
  it('I03 the reference yield is changed: the issued expectation stays', async () => {
    const id = await b.site(); await b.bring(id, file([D])); const i = await b.issue(id, D, E); b.must(await b.h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { refYieldPerDay: 5 } })); await unchanged(i); const e = await everywhere(b, id, D, E, { expected: 50, losses: 2, deviation: -4 }); expect(e.bad).toEqual([]);
  });
});
