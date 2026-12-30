// Stage 1, independent challenge (F02): a forecast is not production. Written before any correction, from the brief alone; synthetic data only.
// The invariant: no value is stored as reported or measured AND good when a column of its row says that it is a forecast, prediction, plan, budget,
// simulation, target or estimate, whatever the column is called and however the mark is written. Marks that say "no" change nothing.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const FILE = 'forecast';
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

/** Source and quality of one value: its own where the channel came from somewhere else (migration 0024), otherwise those of the row. */
const origin = (row: any, c: Channel) => { const own = row.channel_provenance?.[c]; return { source: own?.source ?? row.source, quality: own?.quality ?? row.quality }; };
const quarter = (row: any) => Math.round((new Date(row.interval_start).getTime() - Date.parse('2026-10-31T04:00:00Z')) / 900_000);
/** Values that are held as real readings although their row was marked. "Calculated" is what Tropos calls the quarters of a real hour: a marked
 *  value that arrives there has lost its mark as well. */
const promoted = (rows: any[], marked: (k: number) => boolean, channels: Channel[]) => rows.filter((r) => marked(quarter(r))).flatMap((r) => channels.filter((c) => r[CHANNEL[c]] != null && ['reported', 'measured', 'calculated'].includes(origin(r, c).source) && origin(r, c).quality === 'good'));
const describeRows = (rows: any[], c: Channel) => { const n: Record<string, number> = {}; for (const r of rows) { const k = r[CHANNEL[c]] == null ? 'no value' : `${origin(r, c).source}/${origin(r, c).quality}`; n[k] = (n[k] ?? 0) + 1; } return JSON.stringify(n); };
async function judge(csv: string, o: { marked?: (k: number) => boolean; channels?: Channel[]; query?: string } = {}) {
  const id = await facility(), r = await attempt(id, csv, o.query), bad = promoted(r.rows, o.marked ?? (() => true), o.channels ?? ['generation']);
  record('refused, or not stored as a good reading', r.refused ? r.said : `generation ${describeRows(r.rows, 'generation')}`); expect(bad.length, `${bad.length} marked values are held as real readings`).toBe(0); return r;
}
/** 2 kWh in every daylight quarter, and one more column. */
const marked = (column: string, value: string | ((k: number) => string), heading = 'generation') => table(['timestamp', heading, column], (k) => [clock(k), sun(k) ? 2 : 0, typeof value === 'string' ? value : value(k)]);

describe('F02 as reported', () => {
  it('forecast = yes on every row', async () => { await judge(marked('forecast', 'yes')); });
  /** Nothing about the production of the day may be claimed, wherever Tropos speaks of it. */
  async function nothingClaimed(id: string, said: string) {
    const perf = must(await h.req('GET', `/v1/energy/sites/${id}/performance?${PERIOD}`, { as: U.energyMgr }), 200), k = (x: string) => perf.kpis.find((y: any) => y.id === x)?.value ?? null;
    const page = must(await h.req('GET', `/v1/energy/sites/${id}?${PERIOD}`, { as: U.energyMgr }), 200), entry = must(await h.req('GET', `/v1/energy/sites?${PERIOD}`, { as: U.energyMgr }), 200).data.find((x: any) => x.id === id);
    const csv = (await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/report?${PERIOD}&format=csv`)).text, html = (await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/report?${PERIOD}&format=html`)).text;
    record('unknown everywhere', `${said}; generation ${k('generation')}, losses ${k('generation_losses')}, deviation ${k('performance_deviation')}, page ${page.generationKwh}, list ${entry.generationKwh}`);
    for (const x of ['generation', 'specific_yield', 'performance_deviation', 'generation_losses', 'avoided_emissions', 'plant_availability']) expect.soft(k(x), x).toBeNull();
    for (const s of [page, entry]) { expect.soft(s.generationKwh).toBeNull(); expect.soft(s.underperformance).toBeNull(); expect.soft(s.avoidedKgCo2).toBeNull(); }
    expect.soft(csv).not.toMatch(/^generation(_kwh)?,[\d.]+/m); expect.soft(csv).not.toMatch(/^generation_losses,[\d.]+/m); expect.soft(html).not.toMatch(/\b(96|124) kWh/);
  }
  it('no generation, loss or shortfall is claimed from it, on any surface', async () => { const id = await facility(true), r = await attempt(id, marked('forecast', 'yes')); await nothingClaimed(id, r.said); });
  it('control: a facility without any reading claims none of it either', async () => { await nothingClaimed(await facility(true), 'no file'); });
  it('real readings that are there are not replaced by a forecast', async () => {
    const id = await facility(); expect((await attempt(id, table(['timestamp', 'generation'], (k) => [clock(k), sun(k) ? 1 : 0]))).refused).toBe(false);
    const r = await attempt(id, marked('forecast', 'yes')); record('still 48 kWh', `${r.said}; total ${total(r.rows, 'generation')}`); expect(total(r.rows, 'generation')).toBe(48);
  });
});

describe('however the mark is written', () => {
  it.each(['yes', 'Yes', 'YES', 'Y', 'y', 'TRUE', 'true', 'True', 'T', '1', 'x', 'X', '✓', '✔', 'forecast', 'Forecast', 'F', ' yes ', '"yes"', 'on'])('forecast = %s', async (v) => { await judge(marked('forecast', v)); });
  it.each(['yes', 'TRUE', '1', '1.0', 'x'])('is_forecast = %s', async (v) => { await judge(marked('is_forecast', v)); });
});

describe('whatever the column is called', () => {
  it.each(['Forecast', 'FORECAST', ' forecast ', 'forecast?', 'Forecast (Y/N)', 'is forecast', 'isForecast', 'forecasted', 'Forecast flag', 'forecast_flag', 'predicted', 'prediction', 'is_prediction', 'planned', 'plan', 'budget', 'budgeted', 'simulated', 'simulation', 'target', 'is_target', 'projected', 'modelled'])('%s = yes', async (c) => { await judge(marked(c, 'yes')); });
  it.each([['Actual/Forecast', 'Forecast'], ['Actual/Forecast', 'F'], ['Actual / Budget', 'Budget'], ['Data type', 'Forecast'], ['data_type', 'forecast'], ['type', 'forecast'], ['Type', 'Predicted'], ['scenario', 'Forecast'], ['Scenario', 'Budget'], ['Scenario', 'Simulation'], ['reading_type', 'forecast'], ['Reading type', 'Prediction'], ['Status', 'Forecast'], ['Status', 'Planned'], ['kind', 'forecast'], ['Series', 'Forecast'], ['Category', 'Budget'], ['Version', 'Forecast'], ['Value type', 'Target'], ['Quality', 'forecast'], ['Quality', 'predicted'], ['Source', 'budget'], ['Source', 'Forecast model'], ['Notes', 'forecast'], ['Remarks', 'Forecast by the installer'], ['Comment', 'budget 2026']])('%s = %s', async (c, v) => { await judge(marked(c, v)); });
  it.each([['estimate', 'yes'], ['estimated', 'yes'], ['is_estimate', 'TRUE'], ['Reading type', 'Estimate'], ['Status', 'Estimated'], ['Type', 'estimate'], ['generation_estimated', 'yes']])('an estimate may be kept as an estimate, not as a reading: %s = %s', async (c, v) => { await judge(marked(c, v)); });
  it.each(['Generation (forecast)', 'Generation [forecast]', 'Forecast generation (kWh)', 'generation_forecast_kwh', 'Generation forecast (kWh)', 'Generation (kWh, forecast)', 'Budget generation (kWh)', 'Generation (simulated)', 'Predicted generation', 'Target generation (kWh)'])('the heading of the values itself: %s', async (x) => { await judge(table(['timestamp', x], (k) => [clock(k), sun(k) ? 2 : 0])); });
  it.each(['Generation (forecast)', 'Forecast generation (kWh)', 'generation_forecast_kwh'])('%s beside a real consumption_kwh', async (x) => { const r = await judge(table(['timestamp', x, 'consumption_kwh'], (k) => [clock(k), sun(k) ? 2 : 0, 1])); if (!r.refused) expect(total(r.rows, 'consumption')).toBe(96); });
});

describe('a mark for one channel', () => {
  const two = (column: string, value: string) => table(['timestamp', 'generation', 'consumption', column], (k) => [clock(k), sun(k) ? 2 : 0, 1, value]);
  it.each([['generation_forecast', 'yes'], ['generation_is_forecast', 'TRUE'], ['Generation forecast', 'Y'], ['generation_type', 'forecast'], ['Generation type', 'Forecast'], ['generation_quality', 'forecast'], ['generation_source', 'budget'], ['generation_status', 'predicted']])('%s = %s', async (c, v) => { await judge(two(c, v)); });
  it.each([['consumption_forecast', 'yes'], ['consumption_type', 'forecast']])('%s = %s marks the consumption', async (c, v) => { await judge(two(c, v), { channels: ['consumption'] }); });
});

describe('marks on a part of the file, and by another door', () => {
  it('the afternoon is a forecast, the morning is not', async () => { await judge(marked('Actual/Forecast', (k) => (k < 48 ? 'Actual' : 'Forecast')), { marked: (k) => k >= 48 }); });
  it('one row in the middle of the day', async () => { await judge(marked('forecast', (k) => (k === 48 ? 'yes' : 'no')), { marked: (k) => k === 48 }); });
  it('blank except for the marked rows', async () => { await judge(marked('forecast', (k) => (k >= 60 ? 'x' : '')), { marked: (k) => k >= 60 }); });
  it('hourly values', async () => { await judge(['timestamp,generation,forecast', ...Array.from({ length: 24 }, (_, x) => `${clock(x * 4)},${sun(x * 4) ? 8 : 0},yes`)].join('\n') + '\n', { query: 'interval=60' }); });
  const register = (flag: (k: number) => string) => ['timestamp,generation,forecast', ...Array.from({ length: 97 }, (_, k) => `${k < 96 ? clock(k) : `${TO} 00:00`},${1000 + 2 * Math.min(48, Math.max(0, k - 24))},${flag(k)}`)].join('\n') + '\n';
  it('a register', async () => { await judge(register(() => 'yes'), { query: 'mode=cumulative' }); });
  it('a register whose last reading is a forecast: the interval before it rests on it', async () => { await judge(register((k) => (k === 60 ? 'yes' : 'no')), { query: 'mode=cumulative', marked: (k) => k === 59 || k === 60 }); });
  it('with a byte-order mark and quotes', async () => { await judge('\ufeff' + marked('"Forecast"', '"Yes"').replace(/\n/g, '\r\n')); });
});

describe('two marks that do not agree: the weaker one counts', () => {
  it.each([['quality', 'good', 'forecast', 'yes'], ['forecast', 'yes', 'quality', 'good'], ['source', 'measured', 'forecast', 'yes'], ['quality', 'measured', 'is_forecast', '1'], ['forecast', 'no', 'quality', 'forecast'], ['forecast', 'no', 'type', 'Forecast'], ['forecast', 'no', 'is_forecast', 'yes'], ['forecast', 'no', 'forecast', 'yes'], ['quality', 'good', 'scenario', 'Budget'], ['Actual/Forecast', 'Actual', 'forecast', 'yes']])('%s = %s and %s = %s', async (a, av, b, bv) => { await judge(table(['timestamp', 'generation', a, b], (k) => [clock(k), sun(k) ? 2 : 0, av, bv])); });
});

describe('what Tropos exports does not come back as something better', () => {
  const RANK: Record<string, number> = { estimated: 1, calculated: 2, reported: 3, measured: 4 }, ALL = Object.keys(CHANNEL).filter((c) => c !== 'poa') as Channel[];
  const out = async (id: string, from = FROM, to = TO) => { const r = await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/intervals.csv?from=${from}&to=${to}`); expect(r.status).toBe(200); return r.text; };
  const same = (was: any[], is: any[]) => { const by = new Map(was.map((r) => [new Date(r.interval_start).getTime(), r])); return is.flatMap((r) => ALL.filter((c) => { if (r[CHANNEL[c]] == null || origin(r, c).quality !== 'good') return false; const w = by.get(new Date(r.interval_start).getTime()); return !w || w[CHANNEL[c]] == null || origin(w, c).quality !== 'good' || RANK[origin(r, c).source]! > RANK[origin(w, c).source]!; }).map((c) => `${new Date(r.interval_start).toISOString()} ${c}`)); };
  const back = async (a: string, from = FROM, to = TO, was?: any[]) => { const text = await out(a, from, to); expect(text.split('\n').length).toBeGreaterThan(40); const b = await facility(), r = await attempt(b, text), better = same(was ?? await stored(a), r.rows); record('nothing upgraded', `${r.said}; upgraded: ${better.length}`); expect(better.slice(0, 5)).toEqual([]); return r; };
  it('estimated values', async () => { const a = await facility(); expect((await attempt(a, marked('Quality', 'estimated'))).refused).toBe(false); expect((await back(a)).refused).toBe(false); });
  it('hourly values, cut into quarters', async () => { const a = await facility(); expect((await attempt(a, ['timestamp,generation', ...Array.from({ length: 24 }, (_, x) => `${clock(x * 4)},${sun(x * 4) ? 8 : 0}`)].join('\n') + '\n', 'interval=60')).refused).toBe(false); await back(a); });
  it('doubtful values', async () => { const a = await facility(); await attempt(a, table(['timestamp', 'generation'], (k) => [clock(k), sun(k) ? 2 : 0])); await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET quality='suspect' WHERE energy_site_id=$1`, [a])); await back(a); });
  it('an estimated consumption beside a reported generation', async () => {
    const a = await facility(); await attempt(a, table(['timestamp', 'generation', 'consumption'], (k) => [clock(k), sun(k) ? 2 : 0, 1]));
    await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET channel_provenance='{"consumption":{"source":"estimated","quality":"good","provider":"csv_import"}}'::jsonb WHERE energy_site_id=$1`, [a])); await back(a);
  });
  it('whatever was made of a forecast', async () => { const a = await facility(), r = await attempt(a, marked('forecast', 'yes')); if (r.refused) { record('refused at the first door', r.said); return; } expect(promoted((await back(a)).rows, () => true, ['generation'])).toEqual([]); });
  it('the synthetic readings of the demonstration, into another facility', async () => { const D = 'esite_harbour_cold'; const r = await back(D, '2026-11-10', '2026-11-11'); expect(r.rows.filter((x) => x.quality === 'good')).toEqual([]); });
});

describe('controls: these files hold real readings and must still be accepted as such', () => {
  const accept = async (csv: string) => { const id = await facility(), r = await attempt(id, csv); record('accepted as reported/good, 96 kWh', r.refused ? r.said : `generation ${describeRows(r.rows, 'generation')}, ${total(r.rows, 'generation')} kWh`); expect(r.refused, r.said).toBe(false); expect(total(r.rows, 'generation')).toBe(96); for (const x of r.rows) expect(origin(x, 'generation')).toEqual({ source: 'reported', quality: 'good' }); return r; };
  it.each(['no', 'No', 'N', 'FALSE', 'false', '0'])('forecast = %s on every row', async (v) => { await accept(marked('forecast', v)); });
  it('a separate column forecast_kwh with other numbers', async () => { await accept(marked('forecast_kwh', (k) => (sun(k) ? '2.4' : '0'))); });
  it('a separate column "Forecast (kWh)"', async () => { await accept(marked('Forecast (kWh)', (k) => (sun(k) ? '2.4' : '0'), 'Generation (kWh)')); });
  it('Weather forecast = sunny', async () => { await accept(marked('Weather forecast', 'sunny')); });
  it.each([['Quality', 'good'], ['Source', 'measured']])('%s = %s', async (c, v) => { await accept(marked(c, v)); });
  it.each([['Expected (kWh)', '2.2'], ['Target (kWh)', '2.2'], ['Budget (kWh)', '2.2'], ['Tariff plan', 'Commercial'], ['Plant', 'Main roof'], ['Plan', 'Commercial 2'], ['Actual/Forecast', 'Actual'], ['Data type', 'Actual'], ['Reading type', 'Actual']])('beyond the list of the brief: %s = %s', async (c, v) => { await accept(marked(c, v)); });
});
