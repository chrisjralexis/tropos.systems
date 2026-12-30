// Stage 1, F03 and F04: what the meters can prove about solar energy and the bill (src/domain/solar-use.ts).
//
// The cases in fixtures/solar-use-cases.json were written, with their expected values, by a reviewer in the role of a PV metering engineer who saw
// neither this code nor its tests. Each has a reason in words. `alternatives` are answers that the reviewer accepts as well.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { computePerformance, energyValueMinor, expectedBy, hideMoney, KPI_METHODS, MONEY_KPIS, shareText, solarSums, solarUse, withheld, withoutMoney, type Figure, type PerformanceInput, type Quarter } from '../src';

type Row = Record<string, number | null>;
interface Case { id: string; description: string; why: string; site: { battery_registered: boolean };
  rows: { default: Row; ranges: ({ from: string; to: string } & Row)[]; suspect?: { from: string; to: string; channels: string[] }[]; rows_not_in_file?: { from: string; to: string }[] };
  expect: { figures: Record<'solar_self_consumption' | 'solar_share_of_consumption' | 'solar_only_benefit' | 'whole_system_bill_change', Expected> } }
interface Expected { value: number | 'unavailable'; tolerance: number; status?: 'partial'; alternatives?: Expected[] }
const { cases } = JSON.parse(readFileSync(new URL('./fixtures/solar-use-cases.json', import.meta.url), 'utf8')) as { cases: Case[] };
const CHANNELS = { generation: 'gen', consumption: 'cons', grid_import: 'imp', grid_export: 'exp', battery_charge: 'bch', battery_discharge: 'bdis' } as const;
const at = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h! * 4 + m! / 15; };

/** The 96 quarter hours of a case, on the given day; a row that is not in the file is left out. */
export function quarters(c: Pick<Case, 'rows'>, day = 'd'): Quarter[] {
  const rows: (Row | null)[] = Array.from({ length: 96 }, () => ({ ...c.rows.default }));
  const each = (g: { from: string; to: string }, fn: (t: number) => void) => { for (let t = at(g.from); t < at(g.to); t++) fn(t); };
  for (const g of c.rows.ranges) each(g, (t) => Object.assign(rows[t]!, g));
  for (const g of c.rows.suspect ?? []) each(g, (t) => { for (const k of g.channels) rows[t]![k] = null; });
  for (const g of c.rows.rows_not_in_file ?? []) each(g, (t) => { rows[t] = null; });
  return rows.flatMap((r, t) => (r ? [{ day, night: t < 24 || t >= 72, ...Object.fromEntries(Object.entries(CHANNELS).map(([k, v]) => [v, r[k] ?? null])) } as Quarter] : []));
}
const batteryOf = (c: Case, q: Quarter[]) => c.site.battery_registered || q.some((x) => (x.bch ?? 0) + (x.bdis ?? 0) > 0);
const one = (c: Case) => { const q = quarters(c), battery = batteryOf(c, q); return solarUse(solarSums(q, battery), { battery, expected: { quarters: 96, daylight: 48 } }); };
const money = (f: Figure<{ usedKwh: number; exportedKwh: number }>) => (withheld(f) ? null : energyValueMinor(f.value.usedKwh, f.value.exportedKwh, 100, 40) / 100);
const percent = (f: Figure<number>) => (withheld(f) ? null : f.value * 100);
const find = (id: string) => cases.find((c) => c.id === id)!;

describe('reference cases of the metering reviewer', () => {
  it('has the cases of both findings, meters that disagree and hidden batteries', () => { expect(cases.length).toBeGreaterThanOrEqual(60); for (const id of ['F03-01', 'F04-01', 'F04-02', 'BAL-03']) expect(find(id), id).toBeTruthy(); });
  it.each(cases.map((c) => [c.id, c.description, c] as const))('%s: %s', (_id, _d, c) => {
    const u = one(c), whole = withheld(u.wholeSystem) ? null : energyValueMinor(u.wholeSystem.value.avoidedImportKwh, u.wholeSystem.value.exportedKwh, 100, 40) / 100;
    const got = { solar_self_consumption: percent(u.selfConsumption), solar_share_of_consumption: percent(u.solarShare), solar_only_benefit: money(u.solarEnergy),
      whole_system_bill_change: whole ?? (u.battery ? null : money(u.solarEnergy)) }; // without a battery the product shows the solar figure only
    for (const [k, want] of Object.entries(c.expect.figures) as [keyof typeof got, Expected][]) {
      const accepted = [want, ...(want.alternatives ?? [])];
      const ok = accepted.some((x) => (x.value === 'unavailable' ? got[k] === null : got[k] !== null && Math.abs(got[k]! - x.value) <= x.tolerance + 1e-9));
      expect(ok, `${c.id} ${k}: ${got[k]}, wanted ${accepted.map((x) => x.value).join(' or ')}. ${c.why}`).toBe(true);
    }
    for (const f of [u.selfConsumption, u.solarShare, u.solarEnergy, u.wholeSystem] as Figure<unknown>[]) if (withheld(f)) expect(f.text.length, 'a figure that is not shown says why').toBeGreaterThan(12);
    if (c.expect.figures.solar_only_benefit.status === 'partial' && !withheld(u.solarEnergy)) { expect(u.solarEnergy.partial).toBe(true); expect(u.solarEnergy.note).toMatch(/^covers \d+ of (the )?\d+ .*what is missing is not in this figure/); }
  });
});

describe('F03: a battery that the grid charged is not solar energy', () => {
  const night = find('F03-01');
  it('uses all solar energy on site, EC$ 48.00, and the bill of the whole system falls by EC$ 34.40: two figures', () => {
    const u = one(night); expect(percent(u.selfConsumption)).toBe(100); expect(percent(u.solarShare)).toBe(100); expect(money(u.solarEnergy)).toBe(48);
    expect(withheld(u.wholeSystem) ? null : energyValueMinor(u.wholeSystem.value.avoidedImportKwh, u.wholeSystem.value.exportedKwh, 100, 40)).toBe(3440);
  });
  it('says what is known at least when solar energy went through the battery', () => {
    const f = one(find('F03-02')).selfConsumption; expect(f).toMatchObject({ reason: 'solar_in_battery' }); expect(withheld(f) && f.text).toMatch(/At least 50 % of the solar energy was used directly/);
  });
  it('a battery in the register without its readings is unknown, not idle', () => expect(one(find('F03-13')).selfConsumption).toMatchObject({ reason: 'battery_not_metered' }));
});

describe('F04: the share of the energy counts, not the number of rows', () => {
  it('one missing export reading at the only quarter hour with generation: no figure and the reason; a measured zero: EC$ 10.00', () => {
    const u = one(find('F04-01')); expect(u.evidence).toMatchObject({ pairedQuarters: 95, generationKwh: 10, supportedKwh: 0 }); expect(u.evidence.readings.gridExport).toBe(95);
    expect(u.solarEnergy).toMatchObject({ reason: 'energy_not_supported' }); expect(withheld(u.solarEnergy) && u.solarEnergy.text).toMatch(/read for 0 % of the solar energy \(needs 95 %\)/);
    expect(money(one(find('F04-02')).solarEnergy)).toBe(10);
  });
});

describe('a period of several days', () => {
  const day = (id: string, n: number) => quarters(find(id), `day ${String(n).padStart(3, '0')}`);
  const month = (ids: string[], expected = ids.length) => { const q = ids.flatMap((id, n) => (id ? day(id, n) : [])); return solarUse(solarSums(q, false), { battery: false, expected: { quarters: expected * 96, daylight: expected * 48 } }); };
  const good = 'F04-03'; // half of the solar energy is exported
  it('two days offline of 30: both figures stay, as partial figures that name the days', () => {
    const u = month([...Array(28).fill(good), '', '']); expect(percent(u.selfConsumption)).toBeCloseTo(50, 6);
    for (const f of [u.selfConsumption, u.solarEnergy] as Figure<unknown>[]) expect(f).toMatchObject({ partial: true, note: 'covers 28 of 30 days; what is missing is not in this figure' });
  });
  it('six days offline of 30: no percentage any more, the money as a lower bound; half a month: neither', () => {
    const u = month([...Array(24).fill(good), ...Array(6).fill('')]); expect(u.selfConsumption).toMatchObject({ reason: 'generation_gaps' }); expect(withheld(u.selfConsumption) && u.selfConsumption.text).toMatch(/read on 24 of 30 days \(needs 90 %\)/);
    expect(money(u.solarEnergy)).toBeCloseTo(24 * money(one(find(good)).solarEnergy)!, 6); expect(u.solarEnergy).toMatchObject({ partial: true });
    expect(month([...Array(15).fill(good), ...Array(15).fill('')]).solarEnergy).toMatchObject({ reason: 'generation_gaps' });
  });
  it('generation that was not read counts by what it hides: the only quarter hour of the day that gave something', () => {
    const day = (gen: number | null, row = true) => quarters(find('F04-02')).flatMap((q, k) => (k !== 48 ? [q] : row ? [{ ...q, gen }] : []));
    const judge = (q: Quarter[]) => solarUse(solarSums(q, false), { battery: false, expected: { quarters: 96, daylight: 48 } });
    const blank = judge(day(null)); // 47 of 48 readings are there, and all of them say zero. The building used 10 kWh at noon and bought none
    expect(blank.solarEnergy).toMatchObject({ reason: 'generation_gaps' }); expect(withheld(blank.solarEnergy) && blank.solarEnergy.text).toMatch(/47 of the 48 quarter hours .*at least 10 kWh were generated in the rest/);
    expect(judge(day(null, false)).solarEnergy).toMatchObject({ reason: 'generation_gaps' }); // the row is not there at all: "nothing generated" is said only when all of the day was read
    expect(money(judge(day(0).map((q) => ({ ...q, cons: 0 }))).solarEnergy)).toBe(0); // read, and nothing generated: a real zero
  });
  it('one day whose readings contradict each other is left out and named; three of 30 are too many', () => {
    const wrong = 'F03-19'; expect(one(find(wrong)).selfConsumption).toMatchObject({ reason: 'readings_contradict' });
    const u = month([...Array(29).fill(good), wrong]); expect(percent(u.selfConsumption)).toBeCloseTo(50, 6); expect(!withheld(u.selfConsumption) && u.selfConsumption.note).toMatch(/one day is left out because the readings contradict each other/);
    expect(month([...Array(27).fill(good), wrong, wrong, wrong]).selfConsumption).toMatchObject({ reason: expect.stringMatching(/readings_contradict|energy_not_supported/) });
  });
});

describe('what is expected by now', () => {
  const zone = 'America/Grenada', from = new Date('2026-10-01T04:00:00Z'), to = new Date('2026-10-31T04:00:00Z'), service = { from, to, days: 30 };
  it('a period that is over expects all of it; a running one only what can have been read', () => {
    expect(expectedBy(service, new Date('2026-12-01T00:00:00Z'), zone)).toEqual({ quarters: 2880, daylight: 1440 });
    expect(expectedBy(service, new Date('2026-10-02T16:07:00Z'), zone)).toEqual({ quarters: 96 + 44, daylight: 48 + 20 }); // 12:07 of the second day; what is less than an hour old may still be on its way
    expect(expectedBy(service, new Date('2026-10-01T04:00:00Z'), zone)).toEqual({ quarters: 0, daylight: 0 });
  });
  it.each([['2026-03-08', 23, 92], ['2026-11-01', 25, 100]] as const)('the day of the clock change %s has %i hours, %i quarter hours and the same daylight', (d, hours, n) => {
    const a = new Date(`${d}T0${d < '2026-06' ? 5 : 4}:00:00Z`), b = new Date(a.getTime() + hours * 3_600_000);
    expect(expectedBy({ from: a, to: b, days: hours / 24 }, new Date('2027-01-01T00:00:00Z'), 'America/New_York')).toEqual({ quarters: n, daylight: 48 });
  });
  it('a share that is not complete is not printed as complete', () => { expect(shareText(9996, 10_000)).toBe('99.9 %'); expect(shareText(10, 10)).toBe('100 %'); expect(shareText(0, 0)).toBe('0 %'); });
});

describe('the indicators', () => {
  const input = (c: Case, more: Partial<PerformanceInput> = {}): PerformanceInput => ({ dcKwp: 50, refYieldPerDay: 4.5, days: 1, timeZone: 'America/Grenada', inverterCount: 1, batteryUsableKwh: null, batteryRecorded: c.site.battery_registered, inverterFaults: [], alarms: [], faultsWatched: false,
    tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 40, confirmed: true }, emissionFactorKgPerKwh: 0.6, periodEnd: Date.parse('2026-11-01T04:00:00Z'),
    intervals: quarters(c).map((q, n) => ({ t: Date.parse('2026-10-31T04:00:00Z') + n * 900_000, gen: q.gen, cons: q.cons, imp: q.imp, exp: q.exp, bch: q.bch, bdis: q.bdis, poa: null, missing: false })), ...more });
  const kpis = (c: Case, more?: Partial<PerformanceInput>) => Object.fromEntries(computePerformance(input(c, more)).map((k) => [k.id, k]));
  it('show both amounts for a facility with a battery, and one for a facility without', () => {
    const k = kpis(find('F03-01')); expect(k.self_consumption!.value).toBe(100); expect(k.estimated_savings!.value).toBe(4800); expect(k.system_savings!.value).toBe(3440);
    expect(kpis(find('F04-02'))).not.toHaveProperty('system_savings'); expect(KPI_METHODS.some((m) => m.id === 'system_savings')).toBe(true);
  });
  it('carry the reason and never a zero in place of an unknown amount', () => { const k = kpis(find('F04-01')).estimated_savings!; expect(k).toMatchObject({ value: null, provenance: 'unavailable', reason: 'energy_not_supported' }); });
  it('mark a partial amount as partial, beside the tariff that nobody confirmed', () => {
    const k = kpis(find('F04-15'), { tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 40, confirmed: false } }).estimated_savings!;
    expect(k).toMatchObject({ value: 4500, partial: true }); expect(k.note).toBe('minor currency units; covers 45 of the 48 quarter hours between 06:00 and 18:00; what is missing is not in this figure; site tariffs are placeholders until confirmed');
  });
  it('without a tariff there is no amount and that is the reason', () => expect(kpis(find('F04-02'), { tariffs: { importMinorPerKwh: null, exportMinorPerKwh: null, confirmed: false } }).estimated_savings).toMatchObject({ value: null, note: 'no tariff is recorded for this facility' }));
  it('hide every amount, and what is said about it, from a role that may not see money', () => {
    for (const k of computePerformance(input(find('F03-01'))).map(withoutMoney)) if (MONEY_KPIS.has(k.id)) expect(k).toEqual({ id: k.id, value: null, unit: 'currency', provenance: 'unavailable' }); else expect(k.id).not.toMatch(/saving/);
    const s = hideMoney({ estimatedSavings: { amountMinor: 1, currency: 'XCD' }, systemSavings: { amountMinor: 2, currency: 'XCD' }, figureNotes: { selfConsumption: 'a', selfSufficiency: 'b', estimatedSavings: 'c', systemSavings: 'd' } });
    expect(s).toEqual({ estimatedSavings: null, systemSavings: null, figureNotes: { selfConsumption: 'a', selfSufficiency: 'b', estimatedSavings: null, systemSavings: null } });
  });
});
