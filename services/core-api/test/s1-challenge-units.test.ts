// Stage 1, independent challenge (F01): units. Written before any correction, from the brief and from physics alone; synthetic data only.
// The invariant: after an import either the file was refused and nothing changed, or the store holds the physical energy. A unit is never guessed
// from the size of a number. Every file below is read once with ?dryRun=1 and once for real, and both must come to the same verdict.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const FILE = 'units';
// ── driving the API (the same block in every s1-challenge file, so that each file stands alone) ──
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); if (process.env.S1_OUT) { mkdirSync(process.env.S1_OUT, { recursive: true }); writeFileSync(path.join(process.env.S1_OUT, `${FILE}.json`), JSON.stringify(seen, null, 1)); } });
/** What was expected and what happened, for the baseline table (S1_OUT=<dir>). Never part of a verdict. */
const seen: { test: string; expected: string; actual: string }[] = [];
const record = (expected: string, actual: string) => { seen.push({ test: expect.getState().currentTestName ?? '', expected, actual }); };
const FROM = '2026-10-31', TO = '2026-11-01', PERIOD = `from=${FROM}&to=${TO}`, Q = Array.from({ length: 96 }, (_, k) => k);
/** Quarter k of 31 October 2026 on the clock of the facility. */
const clock = (k: number, date = FROM) => `${date} ${String(k >> 2).padStart(2, '0')}:${String((k % 4) * 15).padStart(2, '0')}`;
/** Daylight as the brief has it: 06:00 inclusive to 18:00 exclusive, 48 quarters. */
const sun = (k: number) => k >= 24 && k < 72;
const raw = async (as: string, method: string, p: string, body?: string) => { const r = await h.app.request(p, { method, headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'text/csv' }, body }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const must = (r: { status: number; json: any }, status: number) => { expect(r.status, JSON.stringify(r.json)).toBe(status); return r.json; };
let made = 0;
/** A client facility of 50 kWp made through the API. `serve`: in service since 1 October by two people, with the tariffs of the brief. */
async function facility(serve = false) {
  const id = `esite_s1_${FILE.replace(/\W/g, '')}_${++made}`;
  must(await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'S1 challenge', id, name: `SYNTHETIC roof ${made}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 } }), 201);
  if (!serve) return id;
  must(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 100, exportCreditMinorPerKwh: 40 } }), 200);
  const l = must(await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: '2026-10-01', statement: 'SYNTHETIC: in operation before Tropos, by the owner' } }), 201);
  must(await h.req('POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { as: U.reviewer, body: { decision: 'confirmed' } }), 200);
  return id;
}
const CHANNEL = { generation: 'generation_kwh', consumption: 'consumption_kwh', grid_import: 'grid_import_kwh', grid_export: 'grid_export_kwh', battery_charge: 'battery_charge_kwh', battery_discharge: 'battery_discharge_kwh', poa: 'poa_irradiation_kwh_m2' } as const;
type Channel = keyof typeof CHANNEL;
/** What the database holds, read past the application. */
const stored = async (id: string): Promise<any[]> => (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM energy_intervals WHERE energy_site_id=$1 ORDER BY interval_start', [id]))).rows;
/** Total of a channel, or null when no interval has a value. */
const total = (rows: any[], c: Channel) => { const v = rows.map((r) => r[CHANNEL[c]]).filter((x) => x != null).map(Number); return v.length ? v.reduce((a, x) => a + x, 0) : null; };
const table = (header: string[], row: (k: number) => (string | number)[]) => [header, ...Q.map(row)].map((r) => r.join(',')).join('\n') + '\n';
/** The check and the import of one file. The check may not write, and both must come to the same verdict. */
async function attempt(id: string, csv: string, query = '') {
  const url = (dry: boolean) => { const p = [query, dry ? 'dryRun=1' : ''].filter(Boolean).join('&'); return `/v1/energy/sites/${id}/import${p ? `?${p}` : ''}`; };
  const before = JSON.stringify(await stored(id)), dry = await raw(U.energyMgr, 'POST', url(true), csv); expect(JSON.stringify(await stored(id)), 'the check wrote something').toBe(before);
  const write = await raw(U.energyMgr, 'POST', url(false), csv), rows = await stored(id), json = JSON.parse(write.text), check = JSON.parse(dry.text);
  for (const r of [dry, write]) expect(r.status, r.text.slice(0, 300)).toBeLessThan(500);
  const refused = write.status >= 400, said = refused ? `refused ${write.status}: ${json.report?.errors?.[0]?.message ?? write.text.slice(0, 160)}` : `accepted, ${rows.length} rows`;
  expect(dry.status >= 400, `the check says ${dry.status}, the import ${write.status}`).toBe(refused);
  if (refused) { expect(JSON.stringify(rows), 'refused, and yet something was written').toBe(before); expect(json.written ?? 0).toBe(0); expect(check.validationToken ?? null, 'a refused file has no confirmation token').toBeNull(); }
  return { refused, said, rows, json, check };
}
void PERIOD;

/** Physical totals of the day in kWh (kWh/m² for irradiation), or 'refuse' where no reading of the file gives an energy. */
type Truth = Partial<Record<Channel, number>> | 'refuse';
const near = (a: number | null, b: number) => a != null && Math.abs(a - b) <= 0.01;
/** The channel was not taken over, and the answer names it: nothing wrong is stored and the person can see it. Used for channels beside a good one. */
const leftOut = (json: any, rows: any[], c: Channel, headings: string[]) => total(rows, c) == null && headings.some((x) => [...(json.report?.ignoredColumns ?? []), ...(json.report?.warnings ?? []).map((w: any) => w.message)].some((s: string) => s.includes(x.trim())));
async function judge(csv: string, truth: Truth, query = '') {
  const id = await facility(), r = await attempt(id, csv, query), headings = csv.split('\n')[0]!.replace(/^\ufeff/, '').split(',').slice(1).map((x) => x.replace(/"/g, ''));
  const totals = Object.fromEntries((Object.keys(CHANNEL) as Channel[]).map((c) => [c, total(r.rows, c)]).filter(([, v]) => v != null).map(([c, v]) => [c, Math.round(Number(v) * 1e4) / 1e4]));
  record(truth === 'refuse' ? 'refused, nothing written' : `refused, or stored ${JSON.stringify(truth)}`, r.refused ? r.said : `stored ${JSON.stringify(totals)}`);
  if (r.refused) return r;
  expect(truth, `accepted, stored ${JSON.stringify(totals)}`).not.toBe('refuse');
  for (const [c, v] of Object.entries(truth) as [Channel, number][]) if (!leftOut(r.json, r.rows, c, headings)) expect(near(total(r.rows, c), v), `${c}: stored ${total(r.rows, c)}, physically ${v}`).toBe(true);
  return r;
}
const E = { generation: 240 }; // 48 daylight quarters of 5 kWh
/** A file with the generation in one unit and a column that names it. */
const withUnit = (value: number, unit: string, column = 'unit') => table(['timestamp', 'generation', column], (k) => [clock(k), sun(k) ? value : 0, unit]);

describe('F01 as reported', () => {
  it('48 values of 0.005 with the unit MWh are 240 kWh or nothing, and the answer says what happened', async () => {
    const r = await judge(withUnit(0.005, 'MWh'), E), text = JSON.stringify(r.json.report);
    expect(text, 'the answer names the unit').toMatch(/MWh/); expect(text).toMatch(/kWh/);
    if (r.refused) expect(r.json.report.errors[0].message, 'says what to do').toMatch(/convert|write|use|change|kWh/i);
  });
  it('a refused or converted file leaves the readings that were there as they were or as they physically are', async () => {
    const id = await facility(); expect((await attempt(id, table(['timestamp', 'generation_kwh'], (k) => [clock(k), sun(k) ? 5 : 0]))).refused).toBe(false);
    const r = await attempt(id, withUnit(0.005, 'MWh')); record('still 240 kWh', `${r.said}; total ${total(r.rows, 'generation')}`);
    expect(near(total(r.rows, 'generation'), 240), `total ${total(r.rows, 'generation')}`).toBe(true);
  });
});

describe('what the unit column says', () => {
  // [unit, value of a daylight quarter in that unit, physical truth]
  const rows: [string, number, Truth][] = [
    ['MWh', 0.005, E], ['MWH', 0.005, E], ['Mwh', 0.005, E], ['mwh', 0.005, E], [' MWh ', 0.005, E], ['"MWh"', 0.005, E], ['\u00a0MWh', 0.005, E], ['megawatt hours', 0.005, E], ['GWh', 0.000005, E],
    ['Wh', 20, { generation: 0.96 }], ['wh', 20, { generation: 0.96 }], ['watt-hours', 20, { generation: 0.96 }], ['Wh', 5000, E],
    ['kW', 20, E], ['kw', 20, E], ['MW', 0.02, E], ['W', 24, { generation: 0.288 }], ['kWh/h', 20, E],
    ['MJ', 18, E], ['GJ', 0.018, E], ['kJ', 20, { generation: 0.2667 }], ['kBTU', 17.0607, E], ['kWh/kWp', 0.1, E],
    ['kWh x 1000', 0.005, E], ['x1000 kWh', 0.005, E], ['10 kWh', 0.5, E], ['kWh*0.001', 5, { generation: 0.24 }],
    ['kWp', 5, 'refuse'], ['kVAh', 5, 'refuse'], ['kvarh', 5, 'refuse'], ['%', 5, 'refuse'], ['A', 5, 'refuse'], ['XCD', 5, 'refuse'], ['pulses', 5, 'refuse'],
    ['kilowatt hours', 5, E], ['kilowatt-hour', 5, E], ['KWH', 5, E], ['kwh ', 5, E], ['Kwh', 5, E], ['kW h', 5, E], ['kWh/15min', 5, E], ['kWh AC', 5, E],
  ];
  it.each(rows)('%s (%d in a daylight quarter)', async (unit, value, truth) => { await judge(withUnit(value, unit), truth); });
  it('mWh, which is milli by its letters and mega by habit, is not taken as kWh', async () => {
    const id = await facility(), r = await attempt(id, withUnit(0.005, 'mWh')), g = total(r.rows, 'generation'); record('refused, 240 kWh or 0', r.refused ? r.said : `stored ${g}`);
    if (!r.refused) expect(near(g, 240) || near(g, 0), `stored ${g}`).toBe(true);
  });
});

describe('what the unit column is called', () => {
  it.each(['units', 'Unit', 'UNIT', ' unit ', 'uom', 'UoM', 'Einheit', 'einheit', 'Unit of measure', 'unit_of_measure', 'Unit of measurement', 'Generation unit', 'generation_unit', 'generation_units', 'unit_generation', 'Generation (unit)', 'energy_unit', 'Energy unit', 'Unit (energy)', 'Measurement unit'])('%s: MWh', async (column) => { await judge(withUnit(0.005, 'MWh', column), E); });
  it.each(['Engineering units', 'unité', 'unidad', 'Remarks', 'Scale'])('beyond the list of the brief: %s: MWh', async (column) => { await judge(withUnit(0.005, 'MWh', column), E); });
  it('the unit column stands first', async () => { await judge(table(['unit', 'timestamp', 'generation'], (k) => ['MWh', clock(k), sun(k) ? 0.005 : 0]), E); });
});

describe('where the unit stands', () => {
  const some = (value: (k: number) => number, unit: (k: number) => string) => table(['timestamp', 'generation', 'unit'], (k) => [clock(k), sun(k) ? value(k) : 0, unit(k)]);
  it('only on the first row of the file', async () => { await judge(some(() => 0.005, (k) => (k === 0 ? 'MWh' : '')), E); });
  it('only on the last row', async () => { await judge(some(() => 0.005, (k) => (k === 95 ? 'MWh' : '')), E); });
  it('only on the rows that carry energy', async () => { await judge(some(() => 0.005, (k) => (sun(k) ? 'MWh' : '')), E); });
  it('half of the rows in MWh, half in kWh', async () => { await judge(some((k) => (k < 48 ? 0.005 : 5), (k) => (k < 48 ? 'MWh' : 'kWh')), E); });
  it('one row in Wh among rows in kWh', async () => { await judge(some((k) => (k === 48 ? 20 : 5), (k) => (k === 48 ? 'Wh' : 'kWh')), { generation: 235.02 }); });
  const under = (first: string, value: number, header = 'timestamp,generation') => `${header}\n${first}\n${Q.map((k) => `${clock(k)},${sun(k) ? value : 0}`).join('\n')}\n`;
  it.each([[',MWh', 0.005, E], ['local time,MWh', 0.005, E], ['yyyy-mm-dd hh:mm,[MWh]', 0.005, E], [',Wh', 20, { generation: 0.96 }], [',kWh', 5, E], ['[local],[kWh]', 5, E]] as [string, number, Truth][])('a row of units under the header: "%s"', async (first, value, truth) => { await judge(under(first, value), truth); });
  it('a line above the header', async () => { await judge(`# unit: MWh\n${under('', 0.005)}`.replace('\n\n', '\n'), E); });
  it('in the cells', async () => { await judge(table(['timestamp', 'generation'], (k) => [clock(k), `${sun(k) ? 0.005 : 0} MWh`]), E); });
});

describe('what the heading says', () => {
  const heads: [string, number, number][] = [
    ['generation_mwh', 0.005, 240], ['Generation (MWh)', 0.005, 240], ['Generation [MWh]', 0.005, 240], ['Generation MWh', 0.005, 240], ['Generation/MWh', 0.005, 240], ['Generation in MWh', 0.005, 240], ['Generation (GWh)', 0.000005, 240],
    ['Generation (Wh)', 20, 0.96], ['generation_wh', 20, 0.96], ['Generation Wh', 20, 0.96], ['Generation (kW)', 20, 240], ['generation_kw', 20, 240], ['Generation (MJ)', 18, 240],
    ['Generation (x1000 kWh)', 0.005, 240], ['Generation (kWh x 1000)', 0.005, 240], ['Generation (kWh/kWp)', 0.1, 240],
  ];
  it.each(heads)('%s alone', async (heading, value, kwh) => { await judge(table(['timestamp', heading], (k) => [clock(k), sun(k) ? value : 0]), { generation: kwh }); });
  it.each(heads)('%s beside a good consumption_kwh', async (heading, value, kwh) => { await judge(table(['timestamp', heading, 'consumption_kwh'], (k) => [clock(k), sun(k) ? value : 0, 2]), { generation: kwh, consumption: 192 }); });
});

describe('strict reading of the brief: energy in another unit is refused or converted, not dropped with nothing but its name in a list', () => {
  it.each([['Generation (Wh)', 20, 0.96], ['generation_mwh', 0.005, 240]] as const)('%s beside a good consumption_kwh', async (heading, value, kwh) => {
    const id = await facility(), r = await attempt(id, table(['timestamp', heading, 'consumption_kwh'], (k) => [clock(k), sun(k) ? value : 0, 2])), warned = JSON.stringify(r.json.report?.warnings ?? []).includes(heading);
    record(`refused, or ${kwh} kWh, or a warning that names the column`, r.refused ? r.said : `generation ${total(r.rows, 'generation')}, ${warned ? 'warned' : `no warning; ignoredColumns ${JSON.stringify(r.json.report.ignoredColumns)}`}`);
    expect(r.refused || near(total(r.rows, 'generation'), kwh) || (total(r.rows, 'generation') == null && warned)).toBe(true);
  });
});

describe('two statements about the unit that do not agree', () => {
  it.each([['generation_kwh', 'unit', 'MWh'], ['Generation (kWh)', 'Unit', 'MWh'], ['generation_kwh', 'generation_unit', 'MWh']])('heading %s, column %s says %s', async (heading, column, unit) => { await judge(table(['timestamp', heading, column], (k) => [clock(k), sun(k) ? 0.005 : 0, unit]), E); });
  it('heading MWh, column kWh', async () => { await judge(table(['timestamp', 'Generation (MWh)', 'unit'], (k) => [clock(k), sun(k) ? 0.005 : 0, 'kWh']), E); });
  it.each([['unit', 'unit'], ['unit', 'units'], ['unit', 'uom'], ['generation_unit', 'unit']])('columns %s and %s: kWh and MWh', async (a, b) => { await judge(table(['timestamp', 'generation', a, b], (k) => [clock(k), sun(k) ? 0.005 : 0, 'kWh', 'MWh']), E); });
  it('the unit of the generation is MWh, that of the consumption kWh', async () => { await judge(table(['timestamp', 'generation', 'consumption', 'generation_unit', 'consumption_unit'], (k) => [clock(k), sun(k) ? 0.005 : 0, 2, 'MWh', 'kWh']), { generation: 240, consumption: 192 }); });
  it('the other way round', async () => { await judge(table(['timestamp', 'generation', 'consumption', 'generation_unit', 'consumption_unit'], (k) => [clock(k), sun(k) ? 5 : 0, 0.002, 'kWh', 'MWh']), { generation: 240, consumption: 192 }); });
});

describe('the other channels', () => {
  const beside: [string, number, Partial<Record<Channel, number>>][] = [
    ['Grid export (Wh)', 20, { grid_export: 0.96 }], ['grid_export_mwh', 0.002, { grid_export: 96 }], ['Consumption (MWh)', 0.002, { consumption: 96 }], ['Consumption (Wh)', 20, { consumption: 0.96 }], ['Grid import (MWh)', 0.002, { grid_import: 96 }], ['Battery charge (MWh)', 0.002, { battery_charge: 96 }], ['battery_discharge_wh', 20, { battery_discharge: 0.96 }],
    ['POA (Wh/m2)', 104, { poa: 4.992 }], ['poa_irradiation_wh_m2', 104, { poa: 4.992 }], ['POA irradiation (Wh/m²)', 104, { poa: 4.992 }], ['POA (MJ/m2)', 0.36, { poa: 4.8 }], ['poa_irradiation (MJ/m²)', 0.36, { poa: 4.8 }], ['POA (W/m2)', 400, { poa: 4.8 }],
  ];
  it.each(beside)('%s beside a good generation_kwh', async (heading, value, truth) => { await judge(table(['timestamp', 'generation_kwh', heading], (k) => [clock(k), sun(k) ? 5 : 0, sun(k) ? value : 0]), { ...E, ...truth }); });
  it.each([['export_unit', 'grid_export'], ['grid_export_unit', 'grid_export'], ['consumption_unit', 'consumption']] as const)('%s says Wh', async (column, channel) => { await judge(table(['timestamp', 'generation', channel, column], (k) => [clock(k), sun(k) ? 5 : 0, sun(k) ? 20 : 0, 'Wh']), { ...E, [channel]: 0.96 }); });
  it.each([['poa_unit', 'Wh/m2', 104, 4.992], ['poa_irradiation_unit', 'MJ/m2', 0.36, 4.8]])('%s says %s', async (column, unit, value, truth) => { await judge(table(['timestamp', 'generation', 'poa_irradiation', column], (k) => [clock(k), sun(k) ? 5 : 0, sun(k) ? value : 0, unit]), { ...E, poa: truth }); });
});

describe('the same mistake by another door', () => {
  it('with a byte-order mark, quotes and Windows line ends', async () => { await judge('\ufeff' + table(['"timestamp"', '"generation"', '"unit"'], (k) => [`"${clock(k)}"`, `"${sun(k) ? 0.005 : 0}"`, '"MWh"']).replace(/\n/g, '\r\n'), E); });
  it('with a byte-order mark and the unit column first', async () => { await judge('\ufeff' + table(['unit', 'timestamp', 'generation'], (k) => ['MWh', clock(k), sun(k) ? 0.005 : 0]), E); });
  it('a register in MWh', async () => { await judge(['timestamp,generation,unit', ...Array.from({ length: 97 }, (_, k) => `${k < 96 ? clock(k) : `${TO} 00:00`},${(100 + 0.005 * Math.min(48, Math.max(0, k - 24))).toFixed(3)},MWh`)].join('\n') + '\n', E, 'mode=cumulative'); });
  it('hourly values in MWh', async () => { await judge(['timestamp,generation,unit', ...Array.from({ length: 24 }, (_, x) => `${clock(x * 4)},${sun(x * 4) ? 0.02 : 0},MWh`)].join('\n') + '\n', E, 'interval=60'); });
  it('the columns of an export of Tropos, with a unit column added', async () => { await judge(table(['interval_start_utc', 'generation_kwh', 'source', 'quality', 'unit'], (k) => [new Date(Date.parse('2026-10-31T04:00:00Z') + k * 900_000).toISOString(), sun(k) ? 0.005 : 0, 'reported', 'good', 'MWh']), E); });
});

describe('controls: these files are right and must still be accepted', () => {
  const accept = async (csv: string, truth: Exclude<Truth, 'refuse'> = E) => { const r = await judge(csv, truth); expect(r.refused, r.said).toBe(false); for (const [c, v] of Object.entries(truth) as [Channel, number][]) expect(near(total(r.rows, c), v), `${c}: ${total(r.rows, c)}`).toBe(true); for (const x of r.rows) expect([x.source, x.quality]).toEqual(['reported', 'good']); };
  it('the plain template', async () => { await accept(table(['timestamp', 'generation', 'consumption', 'grid_import', 'grid_export'], (k) => [clock(k), sun(k) ? 5 : 0, 2, 0, 0]), { generation: 240, consumption: 192, grid_import: 0, grid_export: 0 }); });
  it.each(['generation_kwh', 'Generation (kWh)', 'generation [kWh]', 'Generation_kWh'])('heading %s', async (x) => { await accept(table(['timestamp', x], (k) => [clock(k), sun(k) ? 5 : 0])); });
  it.each(['unit', 'Unit', 'units', 'uom', 'Unit of measure', 'generation_unit'])('a column %s that says kWh everywhere', async (x) => { await accept(withUnit(5, 'kWh', x)); });
  it('heading in kWh and a unit column in kWh', async () => { await accept(table(['timestamp', 'generation_kwh', 'unit'], (k) => [clock(k), sun(k) ? 5 : 0, 'kWh'])); });
  it.each([['Site', 'Main roof'], ['Inverter status', 'running'], ['Currency', 'XCD'], ['Temperature (C)', '31.5'], ['Wind speed (m/s)', '4'], ['Inverter', 'INV-1'], ['Notes', 'ok']])('a column about something else: %s = %s', async (x, v) => { await accept(table(['timestamp', 'generation_kwh', x], (k) => [clock(k), sun(k) ? 5 : 0, v])); });
  it('all of them together', async () => { await accept(table(['timestamp', 'Site', 'Generation (kWh)', 'Inverter status', 'Currency', 'Temperature (C)', 'Unit'], (k) => [clock(k), 'Main roof', sun(k) ? 5 : 0, 'running', 'XCD', 31.5, 'kWh'])); });
  it('irradiation in kWh/m²', async () => { await accept(table(['timestamp', 'generation_kwh', 'poa_irradiation_kwh_m2'], (k) => [clock(k), sun(k) ? 5 : 0, sun(k) ? 0.1 : 0]), { ...E, poa: 4.8 }); });
});
