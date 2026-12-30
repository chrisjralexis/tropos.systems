// Stage 5, regression of the energy figures: a part of a period is not the whole of it; a period that is still running. By an AI tester, no approval by an engineer.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, isSun, NIGHT, ofCsv, span, std, text, type Any, type Bench, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const LOW = (k: number): Row => (isSun(k) ? [0.5, 0.5, 0, 0] : NIGHT);

describe('seven of the 31 days of October have readings', () => {
  // 7 × 24 = 168 kWh against 7 × 40 = 280: 112 less than expected in these seven days. What was lost in the other 24 nobody knows.
  let r: Any; beforeAll(async () => { const id = await b.site(); await b.bring(id, file(span('2026-10-01', '2026-10-08'), LOW)); r = await everywhere(b, id, '2026-10-01', '2026-11-01', { generation: 168, consumption: 252, expected: 280, losses: 112, deviation: -40, received: 100 * 7 / 31, availability: null, selfConsumption: null, savings: null, solarShare: null }, { issue: true }); });
  it('L01 every surface has the figures of the seven days, and the others are gaps', () => {
    expect(r.bad).toEqual([]); const days = r.day.series; expect(days.filter((x: Any) => x.generationKwh != null)).toHaveLength(7); expect(days.some((x: Any) => x.t >= '2026-10-08' && x.generationKwh === 0)).toBe(false); expect(r.month.series[0].complete).toBe(false);
  });
  for (const id of ['generation', 'specific_yield', 'avoided_emissions']) // losses and deviation do not: s5-reg-energy-defects
    it(`L02 ${id} says that it covers a part of October only`, () => { expect(r.p.k[id].note ?? '', 'performance JSON').toMatch(/covers|part|days? with|7 of/i); expect(ofCsv(r.issued.csv).kpi[id]!.note, 'issued CSV').toMatch(/covers|part|days? with|7 of/i); });
  it('L02b the expected generation is that of the days with data, and its method says so', () => { expect(r.p.k.expected_generation.method.formula).toMatch(/days with data/); expect(text(r.issued.html)).toMatch(/Expected generation 280 kWh Estimated [^—]*days with data/); });
  it('L03 the issued report says it on paper', () => { const t = text(r.issued.html); expect(t).toMatch(/Generation 168 kWh Reported [^—]*(23|22\.5)\S*% of the period/); expect(t).toMatch(/7 of 31 days/); });
});

describe('a period that is still running', () => {
  // Now is 20 November, 11:00 in Grenada. Yesterday is complete; today every quarter hour until 10:45 has arrived (44). Nothing is missing.
  it('N01 the same figures on every surface, and the same share of the readings received', async () => {
    const id = await b.site(); await b.bring(id, file(['2026-11-19', '2026-11-20'], (k, d) => (d === '2026-11-20' && k >= 44 ? null : std(k))));
    const e = await everywhere(b, id, '2026-11-19', '2026-11-21', { generation: 48 + 20, consumption: 36 + 6 + 10, exp: 24 + 10, savings: 33.6 + 14, expected: 40 + 40 * 20 / 48 }); expect(e.bad).toEqual([]);
    const page = 100 * e.day.dataCompleteness, kpi = e.p.k.data_completeness.value; expect(Math.abs(page - kpi), `page ${page} %, indicator ${kpi} %`).toBeLessThan(0.1);
  });
  it('N02 a report of a running month says so', async () => {
    const id = await b.site(); await b.bring(id, file(span('2026-11-01', '2026-11-20'))); const d = await b.draft(id, '2026-11-01', '2026-12-01'), h = await b.document(d.revisionId, 'html'), c = ofCsv(await b.document(d.revisionId, 'csv')); expect(c.generation).toBe(19 * 48); expect(text(h)).toMatch(/not over|still running|has not ended|until|to date|running/i);
  });
});

describe('the portfolio', () => {
  it('P01 the total is the sum of the facilities that report, and says how many; one without readings is not 0', async () => {
    const day = ['2025-06-10', '2025-06-11'] as const, base = (await b.list(...day)).portfolio; const a = await b.site(), c = await b.site(), e = await b.site(); await b.bring(a, file([day[0]])); await b.bring(c, file([day[0]], LOW)); void e;
    const p = (await b.list(...day)).portfolio; expect(p.generationKwh - (base.generationKwh ?? 0)).toBeCloseTo(72, 6); expect(p.generationSitesReporting - base.generationSitesReporting).toBe(2); expect(p.sites - base.sites).toBe(3); expect(p.avoidedKgCo2 - (base.avoidedKgCo2 ?? 0)).toBeCloseTo(72 * 0.634, 3); expect(p.estimatedSavings, 'one of them has no amount').toBeNull();
    if (p.billChange) { expect(p.billChangeSitesReporting - (base.billChangeSitesReporting ?? 0)).toBe(2); expect(p.billChange.amountMinor - (base.billChange?.amountMinor ?? 0)).toBe(3360 + 2400); expect(p.billChangeSites - base.billChangeSites).toBe(3); }
  });
});
