// Stage 5, regression of the energy figures: days, months and clocks; a facility that was closed. By an AI tester, no approval by an engineer.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, hhmm, isSun, NIGHT, span, std, SUN, U, type Any, type Bench, type Figures } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const A01: Figures = { generation: 48, consumption: 36, imp: 12, exp: 24, yield: 4.8, expected: 40, selfConsumption: 50, solarShare: 100 * 24 / 36, savings: 33.6, co2: 48 * 0.634, received: 100, availability: 100, losses: 0, deviation: 20 };

describe('midnight and the end of a month', () => {
  it('J01 23:45 on 31 October is October, 00:00 on 1 November is November (Grenada)', async () => {
    const id = await b.site(); await b.bring(id, 'timestamp,consumption_kwh,grid_import_kwh\n2026-10-31 23:45,0.7,0.7\n2026-11-01 00:00,0.9,0.9\n'); expect((await b.rows(id)).map((r) => new Date(r.t).toISOString())).toEqual(['2026-11-01T03:45:00.000Z', '2026-11-01T04:00:00.000Z']);
    const oct = await everywhere(b, id, '2026-10-01', '2026-11-01', { generation: null, consumption: 0.7, imp: 0.7 }), nov = await everywhere(b, id, '2026-11-01', '2026-11-02', { generation: null, consumption: 0.9, imp: 0.9 }); expect([...oct.bad, ...nov.bad]).toEqual([]);
    const both = await b.page(id, '2026-10-01', '2026-12-01', 'month'); expect(both.series.filter((x: Any) => x.consumptionKwh != null).map((x: Any) => [x.t.slice(0, 7), x.consumptionKwh, x.complete])).toEqual([['2026-10', 0.7, false], ['2026-11', 0.9, false]]);
  });
  it('J05 48 kWh on the last day, 24 on the first: each month has its own', async () => {
    const id = await b.site(); await b.bring(id, file(['2026-10-31', '2026-11-01'], (k, d) => (isSun(k) ? (d < '2026-11' ? SUN : [0.5, 0.5, 0, 0]) : NIGHT)));
    const oct = await everywhere(b, id, '2026-10-31', '2026-11-01', A01), nov = await everywhere(b, id, '2026-11-01', '2026-11-02', { generation: 24, consumption: 36, imp: 12, exp: 0, expected: 40, losses: 16, deviation: -40, savings: 24, selfConsumption: 100 }); expect([...oct.bad, ...nov.bad]).toEqual([]);
    const m = await b.page(id, '2026-10-01', '2026-12-01', 'month'); expect(m.series.filter((x: Any) => x.generationKwh != null).map((x: Any) => x.generationKwh)).toEqual([48, 24]); const y = await b.page(id, '2026-10-01', '2026-12-01', 'year'); expect(y.series.map((x: Any) => x.generationKwh)).toEqual([72]);
  });
});

describe('other zones', () => {
  for (const [zone, first] of [['Asia/Kolkata', '2026-10-29T18:30:00.000Z'], ['Asia/Tokyo', '2026-10-29T15:00:00.000Z'], ['Pacific/Kiritimati', '2026-10-29T10:00:00.000Z'], ['Asia/Kathmandu', '2026-10-29T18:15:00.000Z']] as const)
    it(`J02 a day in ${zone}: the same figures, from local midnight`, async () => {
      const id = await b.site({ zone }); await b.bring(id, file(['2026-10-29', '2026-10-30', '2026-10-31'], (k, d) => (d === '2026-10-30' ? std(k) : isSun(k) ? [0.5, 0.5, 0, 0] : NIGHT)));
      const e = await everywhere(b, id, '2026-10-30', '2026-10-31', A01, { issue: true }); expect(e.bad).toEqual([]); expect(e.iv).toHaveLength(96); expect(JSON.stringify(e.iv[0])).toContain(first.slice(0, 16)); expect(e.day.series).toHaveLength(1); expect(e.day.series[0]).toMatchObject({ generationKwh: 48, complete: true }); expect(e.hour.series.find((x: Any) => x.t.slice(11, 13) === '06').generationKwh).toBe(4);
      const all = await b.page(id, '2026-10-29', '2026-11-01'); expect(all.series.map((x: Any) => x.generationKwh)).toEqual([24, 48, 24]);
    });
});

describe('J03 New York: days of 25 and 23 hours', () => {
  /** Every quarter hour of a local day with its offset, so that the hour that comes twice is written twice. */
  const dst = (startUtc: string, n: number, off: (k: number) => string, wall: (k: number) => number, date: string, f = std) => ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh', ...Array.from({ length: n }, (_, k) => { const w = wall(k); void startUtc; return [`${date}T${hhmm(w)}:00${off(k)}`, ...f(w)].join(','); })].join('\n') + '\n';
  it('1 November 2026: 100 quarter hours, 37 kWh used', async () => {
    const id = await b.site({ zone: 'America/New_York' }); await b.bring(id, dst('', 100, (k) => (k < 8 ? '-04:00' : '-05:00'), (k) => (k < 8 ? k : k - 4), '2026-11-01'));
    const e = await everywhere(b, id, '2026-11-01', '2026-11-02', { ...A01, consumption: 37, imp: 13, solarShare: 100 * 24 / 37 }, { issue: true }); expect(e.bad).toEqual([]); expect(e.iv).toHaveLength(100); expect(e.day.series[0].complete).toBe(true); expect(new Set(e.iv.map((x) => Object.values(x)[0])).size).toBe(100);
    expect(e.hour.series.reduce((a: number, x: Any) => a + x.consumptionKwh, 0)).toBeCloseTo(37, 6);
  });
  it('8 March 2026: 92 quarter hours, 35 kWh used', async () => {
    const id = await b.site({ zone: 'America/New_York' }); await b.bring(id, dst('', 92, (k) => (k < 8 ? '-05:00' : '-04:00'), (k) => (k < 8 ? k : k + 4), '2026-03-08'));
    const e = await everywhere(b, id, '2026-03-08', '2026-03-09', { ...A01, consumption: 35, imp: 11, solarShare: 100 * 24 / 35 }, { issue: true }); expect(e.bad).toEqual([]); expect(e.iv).toHaveLength(92); expect(e.day.series[0].complete).toBe(true);
  });
  it('96 rows on the day of 100: 96 % received, not complete', async () => {
    const id = await b.site({ zone: 'America/New_York' }); await b.bring(id, dst('', 96, () => '-05:00', (k) => k, '2026-11-01')); const e = await everywhere(b, id, '2026-11-01', '2026-11-02', { generation: 48, consumption: 36, received: 96 }); expect(e.bad).toEqual([]); expect(e.day.series[0].complete).toBe(false);
  });
  it('an hour that does not exist, and one that comes twice without an offset, are refused', async () => {
    const id = await b.site({ zone: 'America/New_York' }); for (const t of ['2026-03-08 02:30', '2026-11-01 01:30']) { const r = await b.send(id, `timestamp,generation_kwh\n${t},0\n`); expect(r.status, t).toBe(422); } expect(await b.rows(id)).toHaveLength(0);
  });
});

describe('J04 29 February', () => {
  it('has a day of its own; the February of a leap year has 29', async () => {
    const id = await b.site(); await b.bring(id, file(span('2024-02-01', '2024-03-02'), (k, d) => (d === '2024-02-29' && isSun(k) ? [0.9, 0.5, 0, 0.4] : std(k))));
    const day = await everywhere(b, id, '2024-02-29', '2024-03-01', { generation: 43.2, consumption: 36, imp: 12, exp: 19.2, expected: 40, received: 100, savings: 24 + 7.68 }); expect(day.bad).toEqual([]);
    const m = await everywhere(b, id, '2024-02-01', '2024-03-01', { generation: 28 * 48 + 43.2, consumption: 29 * 36, expected: 29 * 40, received: 100, exp: 28 * 24 + 19.2, savings: 28 * 33.6 + 31.68 }, { issue: true }); expect(m.bad).toEqual([]); expect(m.day.series).toHaveLength(29); expect(m.p.j.period.days).toBe(29);
  });
  it('29 February 2026 does not exist: refused', async () => { const id = await b.site(), r = await b.send(id, 'timestamp,generation_kwh\n2026-02-29 12:00,1\n'); expect(r.status).toBe(422); expect(await b.rows(id)).toHaveLength(0); });
});

describe('E01 a facility that was closed after 15 October', () => {
  it('keeps its October of 15 days, has no November, and takes no later file', async () => {
    const id = await b.site(), before = (await b.list('2026-10-01', '2026-11-01')).portfolio, novBefore = (await b.list('2026-11-01', '2026-11-20')).portfolio; await b.bring(id, file(span('2026-10-01', '2026-10-16')));
    const c = b.must(await b.h.req('POST', `/v1/energy/sites/${id}/closures`, { as: U.energyMgr, body: { kind: 'close', closedOn: '2026-10-15', reason: 'SYNTHETIC: the roof is being replaced for good' } })); b.must(await b.h.req('POST', `/v1/energy/closures/${c.id}/decision`, { as: U.reviewer, body: { decision: 'applied' } }));
    const oct = await everywhere(b, id, '2026-10-01', '2026-11-01', { generation: 720, consumption: 540, expected: 600, received: 100, savings: 504, availability: 100, losses: 0, deviation: 20, selfConsumption: 50, yield: 72 }, { issue: true }); expect(oct.bad).toEqual([]); expect(oct.p.j.period.inServiceDays).toBe(15);
    expect(oct.all.portfolio.generationKwh - (before.generationKwh ?? 0)).toBeCloseTo(720, 1); expect(oct.all.portfolio.sites).toBe(before.sites - 1);
    const nov = await b.page(id, '2026-11-01', '2026-11-20'); expect([nov.generationKwh, nov.consumptionKwh, nov.dataCompleteness, nov.lifecycle]).toEqual([null, null, null, 'closed']); expect((await b.perf(id, '2026-11-01', '2026-11-20')).k.generation?.value ?? null).toBeNull(); expect((await b.list('2026-11-01', '2026-11-20')).portfolio.generationKwh).toBe(novBefore.generationKwh);
    const late = await b.send(id, file(['2026-10-16'])); expect(late.status).toBeGreaterThanOrEqual(400); expect(await b.rows(id)).toHaveLength(15 * 96);
  });
});
