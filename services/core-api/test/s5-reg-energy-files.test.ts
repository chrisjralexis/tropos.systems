// Stage 5, regression of the energy figures: what a file may bring in, and what it may not. Worked out by hand before; by an AI tester, no approval by an engineer.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, HEADS, hhmm, isSun, NIGHT, ofIntervals, std, SUN, text, type Any, type Bench, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31';
/** Refused, with a line or a heading and a reason, at the check and at the import; nothing is stored and the page knows nothing. */
const refused = async (csv: string, why: RegExp, q = '') => {
  const id = await b.site(), c = await b.send(id, csv, `${q ? `${q}&` : '?'}dryRun=1`), r = await b.send(id, csv, q), said = JSON.stringify(r.json.report?.errors ?? r.json.error ?? r.json);
  const stored = (await b.rows(id)).length; expect({ check: c.status >= 400 || (c.json.report?.errorCount ?? 0) > 0, import: r.status, stored }, said.slice(0, 500)).toEqual({ check: true, import: 422, stored: 0 }); expect(said).toMatch(why);
  expect((await b.perf(id, D, E)).k.generation.value).toBeNull(); return said;
};
const swap = (k: number, r: Row) => file([D], (x) => (x === k ? r : std(x)));

describe('B: the same time twice', () => {
  for (const [name, r] of [['equal values', SUN], ['different values', [0.9, 0.5, 0, 0.4]]] as [string, Row][]) it(`B01 in one file, ${name}: refused, both lines are named`, async () => {
    const lines = file([D]).trim().split('\n'); lines.push([`${D} 12:00`, ...r].join(',')); const said = await refused(lines.join('\n') + '\n', /98/); expect(said).toMatch(/50/);
  });
  it('B02 two files that overlap with equal values: 144 kWh, nothing counted twice, nothing called corrected', async () => {
    const id = await b.site(); expect((await b.bring(id, file(['2026-10-28', '2026-10-29']))).written).toBe(192); const r = await b.bring(id, file(['2026-10-29', D])); expect({ written: r.written, corrected: r.corrected, unchanged: r.unchanged }).toEqual({ written: 96, corrected: 0, unchanged: 96 });
    const e = await everywhere(b, id, '2026-10-28', E, { generation: 144, consumption: 108, imp: 36, exp: 72, expected: 120, savings: 100.8, received: 100, selfConsumption: 50 }); expect(e.bad).toEqual([]); expect(e.iv).toHaveLength(288);
  });
  it('B03 two files that overlap with other values: the later file counts, once: 48 + 43.2 + 48 = 139.2', async () => {
    const id = await b.site(); await b.bring(id, file(['2026-10-28', '2026-10-29'])); const r = await b.bring(id, file(['2026-10-29', D], (k, d) => (d === '2026-10-29' && isSun(k) ? [0.9, 0.5, 0, 0.4] : std(k))));
    expect({ written: r.written, corrected: r.corrected, unchanged: r.unchanged }).toEqual({ written: 96, corrected: 48, unchanged: 48 });
    const e = await everywhere(b, id, '2026-10-28', E, { generation: 139.2, consumption: 108, imp: 36, exp: 67.2, expected: 120, deviation: 16, savings: 72 + 0.4 * 67.2, received: 100 }); expect(e.bad).toEqual([]); expect(e.day.series.map((x: Any) => x.generationKwh)).toEqual([48, 43.2, 48]);
  });
  it('B05 a file with fewer columns: what it does not hold stays as it was', async () => {
    const id = await b.site(); await b.bring(id, file([D])); await b.bring(id, file([D], (k) => [isSun(k) ? 0.9 : 0], 1)); const e = await everywhere(b, id, D, E, { generation: 43.2, consumption: 36, imp: 12, exp: 24 }, {}); expect(e.bad).toEqual([]);
  });
});

describe('C01: commas and semicolons', () => {
  const rows = (sep: string, dec: string, n = (x: number) => String(x)) => [['timestamp', ...HEADS.slice(0, 4)].join(sep), ...Array.from({ length: 96 }, (_, k) => [`${D} ${hhmm(k)}`, ...std(k).map((v) => n(Number(v)).replace('.', dec))].join(sep))].join('\n') + '\n';
  it('semicolons and a decimal comma', async () => { await refused(rows(';', ','), /semicolon|comma|column|timestamp/i); });
  it('semicolons and a decimal point', async () => { await refused(rows(';', '.'), /semicolon|comma|column|timestamp/i); });
  it('commas for both', async () => { await refused(rows(',', ',', (x) => x.toFixed(1)), /comma|cells|columns/i); });
  it('commas between the columns, "0,5" in quotation marks', async () => { await refused([['timestamp', 'generation_kwh'].join(','), `${D} 12:00,"0,5"`, `${D} 12:15,"0,5"`].join('\n') + '\n', /comma|0,5/i); });
  it('"1,234" can be 1.234 or 1234: refused', async () => { await refused(`timestamp,generation_kwh\n${D} 12:00,"1,234"\n`, /1,234|comma/i); });
});

describe('C02: units', () => {
  const one = (head: string, v = 1) => ['timestamp,' + head, ...Array.from({ length: 96 }, (_, k) => `${D} ${hhmm(k)},${isSun(k) ? v : 0}`)].join('\n') + '\n';
  for (const head of ['generation_kw', 'Generation (kW)', 'Generation [kW]', 'generation_wh', 'Generation (Wh)', 'generation_mwh', 'Generation (MWh)', 'Generation (MJ)', 'Generation (BTU)', 'Generation (GWh)', 'Generation (kVAh)', 'Generation W', 'Generation (kWh/kWp)', 'generation_kwh_kwp'])
    it(`the heading ${head}`, async () => { await refused(one(head), /kWh|unit|kW|generation/i); });
  for (const unit of ['kW', 'Wh', 'MWh', 'MJ', 'BTU', 'therm', 'kvarh', 'kWh/kWp', '%'])
    it(`a column unit: ${unit}`, async () => { const c = file([D], std, 4, { head: 'unit', cell: () => unit }); await refused(c, /kWh/); });
  it('a column unit: kWh is accepted, and 48 kWh are 48', async () => { const id = await b.site(); await b.bring(id, file([D], std, 4, { head: 'unit', cell: () => 'kWh' })); expect((await b.perf(id, D, E)).k.generation.value).toBe(48); });
  it('one row of 96 in Wh', async () => { await refused(file([D], std, 4, { head: 'unit', cell: (k) => (k === 50 ? 'Wh' : 'kWh') }), /52/); });
});

describe('C03, C04: estimated, forecast', () => {
  it('C04 one row of a forecast: refused', async () => { await refused(file([D], std, 4, { head: 'forecast', cell: (k) => (k === 50 ? 'yes' : 'no') }), /simulated|planned|forecast/i); });
  it('C03 one hour marked as estimated: 48 kWh, called estimated wherever a figure has a source; the other 92 rows stay reported', async () => {
    const id = await b.site(), r = await b.bring(id, file([D], std, 4, { head: 'estimated', cell: (k) => (k >= 48 && k < 52 ? 'yes' : 'no') })); expect(JSON.stringify(r.checked.report.warnings)).toMatch(/marked_readings/);
    const e = await everywhere(b, id, D, E, { generation: 48, consumption: 36, imp: 12, exp: 24, savings: 33.6 }, { issue: true }); expect(e.bad).toEqual([]);
    const db = await b.rows(id); expect(db.filter((x) => x.source === 'estimated').map((x) => new Date(x.t).toISOString().slice(11, 16))).toEqual(['16:00', '16:15', '16:30', '16:45']); expect(db.filter((x) => x.source === 'reported')).toHaveLength(92);
    expect(e.p.k.generation.provenance).toBe('estimated'); expect(e.day.provenance.generation).toBe('estimated'); expect(e.row.provenance.generation).toBe('estimated'); expect(e.csv).toMatch(/generation,48,kWh,estimated/); expect(e.issued!.csv).toMatch(/generation,48,kWh,estimated/); expect(text(e.issued!.html)).toMatch(/Generation 48 kWh Estimated/); expect(e.iv.filter((x) => x.source === 'estimated')).toHaveLength(4);
  });
  it('C03s a doubtful reading: its value counts nowhere and is no 0', async () => {
    const id = await b.site(); await b.bring(id, file([D], std, 4, { head: 'quality', cell: (k) => (k === 48 ? 'suspect' : 'good') })); const e = await everywhere(b, id, D, E, { generation: 47 }); expect(e.bad).toEqual([]); expect(e.day.series[0].complete).toBe(false); expect(e.iv[48]!.generation_kwh).toBe('');
  });
});

describe('C05: values that cannot be', () => {
  for (const v of ['-1', '-0.001', 'NaN', 'Infinity', '-Infinity', '1e999', '1e12', '0x10', 'n/a', '1 000', '--', '5.01', '1.2.3', '#REF!']) it(`generation ${v}`, async () => { await refused(swap(48, [v, 0.5, 0, 0.5]), /50/); });
  it('exactly twice the installed power for a quarter hour is accepted', async () => { const id = await b.site(); await b.bring(id, swap(48, [5, 0.5, 0, 4.5])); const e = await everywhere(b, id, D, E, { generation: 52, exp: 28 }); expect(e.bad).toEqual([]); });
  for (const [c, r] of [['consumption', [1, -0.5, 0, 0.5]], ['import', [1, 0.5, -0.1, 0.5]], ['export', [1, 0.5, 0, -0.5]], ['consumption 1e12', [1, 1e12, 0, 0.5]]] as [string, Row][]) it(`${c}: refused`, async () => { await refused(swap(48, r), /50/); });
  it('an empty cell is a gap, a 0 is a 0', async () => { const id = await b.site(); await b.bring(id, file([D], (k) => (k === 48 ? ['', 0.5, 0, 0.5] : k === 49 ? [0, 0.5, 0.5, 0] : std(k)))); const db = await b.rows(id); expect([db[48].g, db[49].g]).toEqual([null, 0]); });
});

describe('C06, C07: hours and registers', () => {
  it('C06 an hourly file: four calculated quarters, 48 kWh, called calculated', async () => {
    const id = await b.site(); await b.bring(id, [['timestamp', ...HEADS.slice(0, 4)].join(','), ...Array.from({ length: 24 }, (_, h) => [`${D} ${String(h).padStart(2, '0')}:00`, ...(h >= 6 && h < 18 ? [4, 2, 0, 2] : [0, 1, 1, 0])].join(','))].join('\n') + '\n', '?interval=60');
    const e = await everywhere(b, id, D, E, { generation: 48, consumption: 36, imp: 12, exp: 24, savings: 33.6, selfConsumption: 50, received: 100 }); expect(e.bad).toEqual([]); expect(e.p.k.generation.provenance).toBe('calculated'); expect(e.day.provenance.generation).toBe('calculated'); expect(new Set(e.iv.map((x) => x.source))).toEqual(new Set(['calculated'])); expect(text(e.html)).toMatch(/Generation 48 kWh Calculated/);
  });
  it('C07 a register that is replaced at 12:00: that interval is missing, not negative and not 0', async () => {
    // 100 at 06:00, one kWh a quarter; the new meter begins at 0 with the reading of 12:00. 24 differences before, one lost, 23 after.
    const id = await b.site(), lines = ['timestamp,generation_kwh']; for (let k = 24; k <= 72; k++) lines.push(`${D} ${hhmm(k)},${k < 48 ? 100 + (k - 24) : k - 48}`); const r = await b.bring(id, lines.join('\n') + '\n', '?mode=cumulative'); expect(r.report.resets).toBe(1);
    const e = await everywhere(b, id, D, E, { generation: 47 }); expect(e.bad).toEqual([]); expect((await b.rows(id)).every((x) => x.g == null || x.g >= 0)).toBe(true); expect(e.day.series[0].complete).toBe(false);
  });
  it('the export of Tropos can be imported again and says the same', async () => {
    const id = await b.site(); await b.bring(id, file([D], (k) => (k === 48 ? null : k === 50 ? ['', 0.5, 0, 0.5] : std(k)), 4, { head: 'estimated', cell: (k) => (k === 52 ? 'yes' : 'no') })); const out = (await b.raw('energy.manager@example.invalid', 'GET', `/v1/energy/sites/${id}/intervals.csv?from=${D}&to=${E}`)).text;
    const two = await b.site(); await b.bring(two, out); const [x, y] = [await b.intervals(id, D, E), await b.intervals(two, D, E)]; const bare = (r: Any[]) => r.map(({ interval_start, interval_start_utc, generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, source }) => [interval_start ?? interval_start_utc, generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, source]);
    expect(bare(y)).toEqual(bare(x)); expect(ofIntervals(y).generation).toBe(46);
  });
  it('NIGHT and SUN are what the file holds', () => { expect(file([D]).split('\n')[1]).toBe(`${D} 00:00,${NIGHT.join(',')}`); expect(file([D]).split('\n')[25]).toBe(`${D} 06:00,${SUN.join(',')}`); });
});
