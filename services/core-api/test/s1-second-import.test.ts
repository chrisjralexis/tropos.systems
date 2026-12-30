// Stage 1, second challenge (review of 9d081c9): the importer. Files as portals, utilities and building systems write them, with invented content. Real readings
// that are refused without need matter as much as marks that are not understood. "New": 0e8d9c5 accepted the same file. Synthetic data only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const FILE = 'import';
// ── driving the API (the same block in every s1-second file, so that each file stands alone) ──
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ORGANISATION_EXPORT: 'synthetic' }); });
afterAll(async () => { await h.close(); if (process.env.S1_OUT) { mkdirSync(process.env.S1_OUT, { recursive: true }); writeFileSync(path.join(process.env.S1_OUT, `second-${FILE}.json`), JSON.stringify(seen, null, 1)); } });
/** What was expected and what happened, for BASELINE2.md (S1_OUT=<dir>). Never part of a verdict. */
const seen: { test: string; expected: string; actual: string }[] = [];
const record = (expected: string, actual: string) => { seen.push({ test: expect.getState().currentTestName ?? '', expected, actual }); };
type Any = any; // eslint-disable-line
const Q = Array.from({ length: 96 }, (_, k) => k), sun = (k: number) => k >= 24 && k < 72, night = (k: number) => k < 4, evening = (k: number) => k >= 76 && k < 80;
const clock = (date: string, k: number) => `${date} ${String(k >> 2).padStart(2, '0')}:${String((k % 4) * 15).padStart(2, '0')}`;
const plus = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
const span = (from: string, to: string) => { const out: string[] = []; for (let d = from; d < to; d = plus(d, 1)) out.push(d); return out; };
const at = (iso: string) => h.advance(Date.parse(iso) - h.deps.now().getTime());
const raw = async (as: string, method: string, p: string, body?: string) => { const r = await h.app.request(p, { method, headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'text/csv' }, body }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const must = (r: { status: number; json: Any }, status: number) => { expect(r.status, JSON.stringify(r.json)).toBe(status); return r.json; };
const sql = <T = Any>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<Any>(text, params)).then((r) => r.rows as T[]);
let made = 0;
/** A client facility made through the API, in service since `since` by two people, with recorded tariffs of EC$1.00 and EC$0.40. */
async function facility(o: { since?: string; dcKwp?: number; tenant?: string } = {}) {
  const id = `esite_s2_${FILE.replace(/\W/g, '')}_${++made}`;
  must(await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: o.tenant ?? 'ten_harbour', portfolio: 'S1 second', id, name: `SYNTHETIC second ${made}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: o.dcKwp ?? 50 } }), 201);
  must(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 100, exportCreditMinorPerKwh: 40 } }), 200);
  const l = must(await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: o.since ?? '2026-01-01', statement: 'SYNTHETIC: in operation before Tropos, by the owner' } }), 201);
  must(await h.req('POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { as: U.reviewer, body: { decision: 'confirmed' } }), 200);
  return id;
}
const battery = async (id: string, extra: Record<string, unknown> = {}) => must(await h.req('POST', `/v1/energy/sites/${id}/devices`, { as: U.energyMgr, body: { kind: 'battery', manufacturer: 'SYNTHETIC', model: 'BAT', serial: `S2-${FILE}-${++made}`, capacityKwh: 40, ratedKw: 20, ...extra } }), 201).id as string;
type Flow = { pv?: number | ''; load?: number | ''; imp?: number | ''; exp?: number | ''; bch?: number | ''; bdis?: number | '' };
const HEAD = { pv: 'generation_kwh', load: 'consumption_kwh', imp: 'grid_import_kwh', exp: 'grid_export_kwh', bch: 'battery_charge_kwh', bdis: 'battery_discharge_kwh' } as const, ALL6 = ['pv', 'load', 'imp', 'exp', 'bch', 'bdis'] as const, FOUR = ['pv', 'load', 'imp', 'exp'] as const;
/** A file of whole days. null: the quarter hour is not in the file. */
const file = (days: string[], f: (date: string, k: number) => Flow | null, cols: readonly (keyof Flow)[] = ALL6) => [['timestamp', ...cols.map((c) => HEAD[c])].join(','), ...days.flatMap((d) => Q.flatMap((k) => { const x = f(d, k); return x ? [[clock(d, k), ...cols.map((c) => x[c] ?? 0)].join(',')] : []; }))].join('\n') + '\n';
async function bring(id: string, csv: string, query = '') { const r = await raw(U.energyMgr, 'POST', `/v1/energy/sites/${id}/import${query}`, csv), json = JSON.parse(r.text); expect(r.status, JSON.stringify(json.report?.errors ?? json).slice(0, 400)).toBe(200); return json; }
/** An ordinary day without a battery: 96 kWh of sun, 33.6 sold; load 84, 21.6 bought. 65 %, EC$75.84. */
const ORDINARY = (_d: string, k: number): Flow => (sun(k) ? { pv: 2, load: 1.5, exp: 0.7, imp: 0.2 } : { load: 0.25, imp: 0.25 });
void [at, night, evening, battery, span, ORDINARY, file, bring, FOUR];
type Col = [string, string | number | ((k: number) => string | number)];
const D = '2026-10-31', G: Col = ['Generation (kWh)', (k) => (sun(k) ? 2 : 0)], irr = (k: number) => (sun(k) ? 520 : 0), once = (text: string, at0 = 44) => (k: number) => (k === at0 ? text : '');
const table = (cols: Col[], head = 'timestamp') => [[head, ...cols.map(([t]) => t)].join(','), ...Q.map((k) => [clock(D, k), ...cols.map(([, v]) => (typeof v === 'function' ? v(k) : v))].join(','))].join('\n') + '\n';
async function read(cols: Col[]) {
  const id = await facility(), r = await raw(U.energyMgr, 'POST', `/v1/energy/sites/${id}/import`, table(cols)), j = JSON.parse(r.text), rows = await sql('SELECT source, quality, count(*)::int n, sum(generation_kwh)::float8 g FROM energy_intervals WHERE energy_site_id=$1 GROUP BY 1,2 ORDER BY 1,2', [id]);
  return { status: r.status, rows, said: r.status === 200 ? `stored ${rows.map((x) => `${x.n} ${x.source}/${x.quality}`).join(' + ')}; ignored ${JSON.stringify(j.report.ignoredColumns)}${j.report.warnings.length ? `; "${j.report.warnings[0].message.slice(0, 80)}"` : ''}` : `refused: ${j.report?.errors?.[0]?.message?.slice(0, 210)}`, names: JSON.stringify([j.report.warnings, j.report.errors]) };
}
const real = async (cols: Col[]) => { const r = await read(cols); record('96 reported/good, 96 kWh', r.said); expect(r.status, r.said).toBe(200); expect(r.rows).toEqual([{ source: 'reported', quality: 'good', n: 96, g: 96 }]); };

describe('real readings beside a column about something else', () => {
  it.each<[string, ...Col[]]>([
    ['inverter portal: status in words', ['Inverter status', (k) => (sun(k) ? 'Producing' : 'Standby')], ['Grid status', 'On grid'], ['Temperature (C)', 41]], ['inverter portal: status numbers', ['Status', (k) => (sun(k) ? 512 : 0)], ['Isolation (kOhm)', 2400]], ['one fault in the day', ['Status', (k) => (k === 50 ? 'Fault' : 'Normal')]],
    ['weather station: irradiance in W/m²', ['Irradiance (W/m²)', irr], ['GHI (W/m2)', irr], ['Wind speed (m/s)', 4]], ['weather forecast in words', ['Weather forecast', 'sunny'], ['Rain forecast', (k) => (k > 60 ? 'yes' : 'no')], ['Forecast temperature (C)', 31]], ['power beside the same energy', ['Generation (kW)', (k) => (sun(k) ? 8 : 0)], ['Battery SoC (%)', 55]],
    ['tariff plan by name', ['Plan', 'Commercial'], ['Tariff', 'C1']], ['names with test or demo in them', ['Device', 'Demo inverter 3'], ['Site', 'Test Beach Hotel'], ['Meter', 'testbed-02']], ['unit of a temperature and of a rated power', ['Temperature unit', 'C'], ['Rated power unit', 'kW'], ['Business unit', 'Kitchen']], ['German headings', ['Wechselrichter-Status', 'Einspeisung'], ['Einheit', 'kWh'], ['Wettervorhersage', 'sonnig']], ['Spanish headings', ['Estado', 'Normal'], ['Unidad', 'kWh'], ['Calidad', 'Buena']], ['multiplier 1', ['Multiplier', 1]],
  ])('control: %s', async (_n, ...cols) => { await real([G, ...cols]); });
  it.each<[string, ...Col[]]>([
    ['plane-of-array irradiance as every sensor gives it', ['POA (W/m2)', irr], ['Module temperature (C)', 48]], ['poa_w_m2', ['poa_w_m2', irr]], ['a weather service in J/cm²', ['Global radiation', irr], ['Global radiation unit', 'J/cm2']], ['the capacity of the battery in MWh', ['Battery capacity', 0.04], ['Battery capacity unit', 'MWh']], ['load as power only', ['Consumption (kW)', 6]], ['battery as power only', ['Battery charge (kW)', 0]],
    ['time-of-use category P and O', ['Category', (k) => (k >= 72 ? 'P' : 'O')]], ['customer class S', ['Class', 'S']], ['market of the price', ['Market', 'Day-ahead'], ['Price (EC$/kWh)', 0.41]], ['a device called Test 1', ['Device', 'Test 1']], ['(refused before as well) a building called Demo', ['Building', 'Demo']], ['a customer called Budget', ['Customer', 'Budget']], ['a customer called Target', ['Customer', 'Target']], ['maintenance that was planned', ['Maintenance', once('planned')]], ['an outage that was planned', ['Outage type', once('Planned')]], ['a test of the generator', ['Event', once('Test')]],
    ['the building system: unit = chiller', ['Unit', 'Chiller 2']], ['the apartment', ['Unit', '4B']], ['the source of the weather', ['Weather source', 'Solcast forecast']], 
  ])('new: %s', async (_n, ...cols) => { await real([G, ...cols]); });
  // Finding 9, decided: these can mean that the values are something else (a plan, not yet multiplied, estimated), and nobody but the person who has the
  // file can tell. They stay refused, but the message asks, and no longer states what may be untrue.
  it.each<[string, ...Col[]]>([
    ['tariff plan by number', ['Plan', 1]], ['the utility: multiplier that is already in the values', ['Multiplier', 40], ['Service point', 'SP-0042']], ['the current transformer', ['CT ratio', '200/5']], ['a power factor headed "Factor"', ['Factor', 0.97]], ['a remark: better than forecast', ['Comment', once('Better than forecast')]], ['a remark: simulated grid failure', ['Event', once('Simulated grid failure for the insurer')]], ['status F for fault', ['Status', (k) => (k === 50 ? 'F' : 'N')]],
  ])('asked about, not stated: %s', async (_n, ...cols) => { const r = await read([G, ...cols]); record('refused with a question', r.said); expect(r.status, r.said).toBe(422); expect(r.said).toMatch(/\bIf (it|the)\b/); expect(r.said).not.toMatch(/this reading is simulated|still have to be multiplied\. Write/); });
  it('a remark about the cost of a repair does not make the readings of the month estimated', async () => { const r = await read([G, ['Comment', once('Estimated repair cost EC$400')]]); record('96 reported/good', r.said); expect(r.rows).toEqual([{ source: 'reported', quality: 'good', n: 96, g: 96 }]); });
});

describe('marks that are not understood: refused, stored weaker, or at least named in a warning', () => {
  it.each<[string, Col]>([
    ['German: Prognose = ja', ['Prognose', 'ja']], ['German: Datentyp = Prognose', ['Datentyp', 'Prognose']], ['German: Status = Sollwert', ['Status', 'Sollwert']], ['German: Qualität = Ersatzwert', ['Qualität', 'Ersatzwert']], ['Spanish: Pronóstico = sí', ['Pronóstico', 'sí']], ['Spanish: Estado = Estimado', ['Estado', 'Estimado']], ['Spanish: Origen = Simulado', ['Origen', 'Simulado']], ['French: Prévision = oui', ['Prévision', 'oui']],
    ['utility: Read type = E', ['Read type', 'E']], ['Source = PVsyst', ['Source', 'PVsyst']], ['Data set = Typical meteorological year', ['Data set', 'Typical meteorological year']], ['Data source = AI model', ['Data source', 'AI model']],
  ])('%s', async (_n, col) => { const r = await read([G, col]), good = r.rows.some((x) => x.source === 'reported' && x.quality === 'good' && x.g > 0); record('not stored as good reported readings without a warning', r.said); expect(!good || r.names.includes(col[0]), r.said).toBe(true); });
});
