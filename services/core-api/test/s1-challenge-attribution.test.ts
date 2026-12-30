// Stage 1, independent challenge (F03, F04): whose energy it was, and what is not known. Written before any correction, from the brief and from
// physics; synthetic data only. The invariant: self-consumption, savings and self-sufficiency are withheld with a reason, or within 0.5 % of the
// physical truth, on every surface. EC$0.00 where the truth is unknown is wrong. Tariffs: import EC$1.00, export credit EC$0.40 per kWh.
// Both truths of the savings are accepted wherever they differ: what the sun alone was worth, and what the whole installation took off the bill.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const FILE = 'attribution';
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
void [total, table];

// ── reading what Tropos says about self-consumption, savings and self-sufficiency, wherever it says it ──
type What = 'self-consumption' | 'savings' | 'self-sufficiency';
/** Self-consumption and self-sufficiency in %, savings in EC$. null: withheld. */
type Figure = { what: What; value: number | null; why: string };
/** Words that explain why a figure is not there, as against the formula of the figure. */
const REASON = /not shown|needs?\b|missing|without|unknown|not known|cannot|can't|incomplete|withheld|no [\w\s-]{0,30}(data|reading|value)|blank|absent|\bgaps?\b|covers|not (read|received|reported|recorded|every|all)|unpaired|attribut|separat|distinguish|origin|mixed|not solar|does not balance|contradict|\bmore\b.* than/i;
const money = (s: string) => { const m = /EC\$\s*(-?[\d,]+(?:\.\d+)?)/.exec(s); return m ? Number(m[1]!.replace(/,/g, '')) : null; };
const percent = (s: string) => { const m = /(-?[\d,]+(?:\.\d+)?)\s*%/.exec(s); return m ? Number(m[1]!.replace(/,/g, '')) : null; };
const plain = (s: string) => s.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const kindOf = (label: string): What | null => (/self.?consumption/i.test(label) ? 'self-consumption' : /self.?sufficiency/i.test(label) ? 'self-sufficiency' : /saving/i.test(label) ? 'savings' : null);
function fromPerformance(p: any): Figure[] { return p.kpis.flatMap((k: any) => { const what = kindOf(k.id); return what ? [{ what, value: k.value == null ? null : what === 'savings' ? k.value / 100 : k.value, why: k.note ?? '' }] : []; }); }
/** Page of a facility and entry of the list: the figures, and every sentence near them that could be a reason. */
function fromSummary(s: any): Figure[] {
  const texts: string[] = [], walk = (x: any, key: string) => { if (typeof x === 'string') { if (x.length >= 15 && /\s/.test(x)) texts.push(x); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!['name', 'source', 'series', 'devices', 'alarms', 'workOrders', 'integrations', 'period', 'reportPeriod', 'outsideService'].includes(k)) walk(v, `${key}.${k}`); }; walk(s, '');
  const why = texts.filter((t) => REASON.test(t)).join(' | '), share = (x: number | null) => (x == null ? null : x * 100);
  return [{ what: 'self-consumption', value: share(s.selfConsumption), why }, { what: 'savings', value: s.estimatedSavings == null ? null : s.estimatedSavings.amountMinor / 100, why }, { what: 'self-sufficiency', value: share(s.selfSufficiency), why }];
}
const cells = (line: string) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, '').replace(/""/g, '"'));
function fromCsv(text: string): Figure[] {
  const out: Figure[] = [], notes: Partial<Record<What, string>> = {}, lines = text.split(/\r?\n/).map(cells);
  for (const c of lines) { const what = kindOf(c[0] ?? ''); if (what && c.length >= 5) { const v = c[1] === '' ? null : Number(c[1]); out.push({ what, value: v == null ? null : what === 'savings' ? v / 100 : v, why: c.slice(4).join(' ') }); notes[what] = c.slice(4).join(' '); } }
  for (const c of lines) { const what = kindOf(c[0] ?? ''); if (what && c.length >= 2 && c.length < 5) { const v = c[1] === '' ? null : Number(c[1]); out.push({ what, value: v == null ? null : what === 'savings' ? v : v * 100, why: notes[what] ?? (what === 'self-sufficiency' ? 'without a line of its own among the indicators' : '') }); } }
  return out;
}
function fromHtml(html: string): Figure[] {
  const out: Figure[] = [], read = (what: What, s: string) => (what === 'savings' ? money(s) : percent(s));
  for (const tr of html.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? []) { const c = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => plain(m[1]!)); const what = kindOf(c[0] ?? ''); if (what && c.length >= 3) out.push({ what, value: read(what, c[1]!), why: c.slice(2).join(' ') }); }
  for (const m of html.matchAll(/<div class="tile[^"]*">\s*<span>([\s\S]*?)<\/span>\s*<b>([\s\S]*?)<\/b>/g)) { const what = kindOf(plain(m[1]!)); if (what && read(what, plain(m[2]!)) != null) out.push({ what, value: read(what, plain(m[2]!)), why: '' }); }
  return out;
}
/** What may be printed: any of these values within 0.5 %, or anything between two bounds; an empty list: only "not known". */
type May = (number | { from: number; to: number })[];
type Physical = Record<What, May>;
const allowed = (v: number, may: May) => may.some((m) => (typeof m === 'number' ? Math.abs(v - m) <= Math.max(0.005 * Math.abs(m), 0.0051) : v >= m.from * 0.995 && v <= m.to * 1.005));
const show = (f: Figure[]) => f.map((x) => `${x.what} ${x.value == null ? `withheld (${x.why.slice(0, 60) || 'no reason'})` : `${Math.round(x.value * 100) / 100}${x.what === 'savings' ? ' EC$' : ' %'}`}`).join('; ');
const wrong = (f: Figure[], p: Physical) => f.filter((x) => x.value != null && (!Number.isFinite(x.value) || (x.what !== 'savings' && (x.value < 0 || x.value > 100.0001)) || !allowed(x.value, p[x.what]))).map((x) => `${x.what} ${x.value}, physically ${JSON.stringify(p[x.what])}`);
const silent = (f: Figure[]) => f.filter((x) => x.what !== 'self-sufficiency' && x.value == null && !REASON.test(x.why)).map((x) => `${x.what} is withheld without a reason ("${x.why.slice(0, 80)}")`);
/** Every sentence and table cell of a document. */
const sentences = (doc: string) => doc.replace(/<style[\s\S]*?<\/style>/g, '').split(/<[^>]*>|\r?\n|(?<=[.;:])\s/).map(plain).filter(Boolean);

// ── the energy flows ──
type Flow = { pv?: number | ''; load?: number | ''; imp?: number | ''; exp?: number | ''; bch?: number | ''; bdis?: number | '' };
const HEAD = { pv: 'generation', load: 'consumption', imp: 'grid_import', exp: 'grid_export', bch: 'battery_charge', bdis: 'battery_discharge' } as const, ALL6 = ['pv', 'load', 'imp', 'exp', 'bch', 'bdis'] as const;
const flows = (f: (k: number) => Flow, cols: readonly (keyof Flow)[] = ALL6, skip: (k: number) => boolean = () => false) => [['timestamp', ...cols.map((c) => HEAD[c])].join(','), ...Q.filter((k) => !skip(k)).map((k) => { const x = f(k); return [clock(k), ...cols.map((c) => x[c] ?? 0)].join(','); })].join('\n') + '\n';
const night = (k: number) => k < 4, evening = (k: number) => k >= 76 && k < 80;
/** F03: the grid charges the battery from 00:00 to 01:00, the sun covers the load, the battery is sold from 19:00 to 20:00. */
const F03 = (k: number): Flow => (night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {});
/** F04: all the energy of the day is in the quarter of 12:00, where the export was not read. */
const F04 = (k: number): Flow => (k === 48 ? { pv: 10, load: 10, exp: '' } : {});
const F03_TRUTH: Physical = { 'self-consumption': [100], savings: [48, 34.4], 'self-sufficiency': [100] };
const F04_TRUTH: Physical = { 'self-consumption': [], savings: [], 'self-sufficiency': [100] };
/** An ordinary day without a battery. Sun: 96 kWh, of which 33.6 are sold; load 84 kWh, of which 21.6 are bought. */
const ORDINARY = (k: number): Flow => (sun(k) ? { pv: 2, load: 1.5, exp: 0.7, imp: 0.2 } : { load: 0.25, imp: 0.25 });
const ORDINARY_TRUTH: Physical = { 'self-consumption': [65], savings: [75.84], 'self-sufficiency': [100 * 62.4 / 84] };

type Scenario = { name: string; csv: string[]; truth: Physical; known?: boolean };
const DAY_BEFORE = [['timestamp', ...ALL6.map((c) => HEAD[c])].join(','), ...Q.map((k) => `${clock(k, '2026-10-30')},0,0,${k >= 92 ? 5 : 0},0,${k >= 92 ? 5 : 0},0`)].join('\n') + '\n';
const SCENARIOS: Scenario[] = [
  { name: 'F03: the battery is charged from the grid at night and sold in the evening', csv: [flows(F03)], truth: F03_TRUTH },
  { name: 'F03 without the battery columns', csv: [flows(F03, ['pv', 'load', 'imp', 'exp'])], truth: F03_TRUTH },
  { name: 'F03 with only generation, import and export', csv: [flows(F03, ['pv', 'imp', 'exp'])], truth: { ...F03_TRUTH, 'self-sufficiency': [100] } },
  { name: 'F03, and the charge was not read', csv: [flows((k) => ({ ...F03(k), ...(night(k) ? { bch: '' as const } : {}) }))], truth: F03_TRUTH },
  { name: 'F03, and the import of the charging hour was not read', csv: [flows((k) => ({ ...F03(k), ...(night(k) ? { imp: '' as const } : {}) }))], truth: F03_TRUTH },
  { name: 'F03, and the discharge was not read', csv: [flows((k) => ({ ...F03(k), ...(evening(k) ? { bdis: '' as const } : {}) }))], truth: F03_TRUTH },
  // The export never exceeds the generation of its quarter: only the discharge shows whose energy it is.
  { name: 'grid energy from the battery is sold during the day, behind the sun', csv: [flows((k) => (night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1, ...(k >= 28 && k < 60 ? { bdis: 0.5, exp: 0.5 } : {}) } : {}))], truth: F03_TRUTH },
  // In the period of the report nothing charges the battery. What the bill of this day alone says is 48 + 16 × 0.40.
  { name: 'the battery was charged from the grid on the day before the period', csv: [DAY_BEFORE, flows((k) => (night(k) ? {} : F03(k)))], truth: { ...F03_TRUTH, savings: [48, 54.4] } },
  // 48 kWh go into the battery and 43.2 come out: 4.8 kWh saved nobody anything.
  { name: 'the sun charges the battery for the evening, with its losses', csv: [flows((k) => (sun(k) ? { pv: 2, load: 1, bch: 1 } : k >= 72 ? { load: 1.8, bdis: 1.8 } : {}))], truth: { 'self-consumption': [{ from: 95, to: 100 }], savings: [91.2], 'self-sufficiency': [100] } },
  // Export at night, but it is solar: a rule "at night nothing is solar" would say 100 % and EC$48.
  { name: 'the sun charges the battery, and that is sold in the evening', csv: [flows((k) => (sun(k) ? { pv: 1, load: 0.5, bch: 0.5 } : evening(k) ? { bdis: 6, exp: 6 } : {}))], truth: { 'self-consumption': [50], savings: [33.6], 'self-sufficiency': [100] } },
  // 10 kWh from the grid and 10 from the sun go in, 16 are sold: between 6 and 10 of them are solar, and nobody can say how many.
  { name: 'grid and sun charge the same battery, and it is sold', csv: [flows((k) => (k < 2 ? { imp: 5, bch: 5 } : k >= 28 && k < 38 ? { pv: 1, bch: 1 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {}))], truth: { 'self-consumption': [{ from: 100 * 38 / 48, to: 100 * 42 / 48 }], savings: [34.4, { from: 40.4, to: 42 }], 'self-sufficiency': [100] } },
  { name: 'F04: only the export of the one quarter that carries the energy was not read', csv: [flows(F04)], truth: F04_TRUTH },
  { name: 'F04 with only generation and export', csv: [flows(F04, ['pv', 'exp'])], truth: F04_TRUTH },
  { name: 'F04 the other way round: the generation of that quarter was not read', csv: [flows((k) => (k === 48 ? { pv: '', load: 10 } : {}))], truth: { 'self-consumption': [100], savings: [10], 'self-sufficiency': [100] } },
  { name: 'the quarter that carries the energy is not in the file at all', csv: [flows(() => ({}), ALL6, (k) => k === 48)], truth: { 'self-consumption': [], savings: [], 'self-sufficiency': [] } },
  // 46 of 48 daylight quarters are complete. The other two hold two thirds of the energy, and 20 kWh of it were sold: EC$23.50, not 11.50.
  { name: 'two quarters without an export reading carry two thirds of the energy', csv: [flows((k) => (k === 48 || k === 49 ? { pv: 12, exp: '' } : sun(k) ? { pv: 0.25 } : {}), ['pv', 'exp'])], truth: F04_TRUTH },
  { name: 'control: an ordinary day without a battery', csv: [flows(ORDINARY, ['pv', 'load', 'imp', 'exp'])], truth: ORDINARY_TRUTH, known: true },
  { name: 'control: an ordinary day, battery columns full of zeros', csv: [flows(ORDINARY)], truth: ORDINARY_TRUTH, known: true },
  { name: 'control: F04 with a measured zero', csv: [flows((k) => (k === 48 ? { pv: 10, load: 10, exp: 0 } : {}))], truth: { 'self-consumption': [100], savings: [10], 'self-sufficiency': [100] }, known: true },
  { name: 'control: the sun covers the load and nothing else happens', csv: [flows((k) => (sun(k) ? { pv: 1, load: 1 } : {}))], truth: { 'self-consumption': [100], savings: [48], 'self-sufficiency': [100] }, known: true },
];
/** Each surface once: what it says about the three figures. */
async function surfaces(id: string) {
  const get = async (p: string) => must(await h.req('GET', p, { as: U.energyMgr }), 200), doc = async (kind: string, format: string) => { const r = await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/report?${PERIOD}&kind=${kind}&format=${format}`); expect(r.status).toBe(200); return r.text; };
  const list = await get(`/v1/energy/sites?${PERIOD}`), perf = await get(`/v1/energy/sites/${id}/performance?${PERIOD}`), html = await doc('performance', 'html'), csv = await doc('performance', 'csv');
  return { list, perf, html, csv, said: { 'GET performance': fromPerformance(perf), 'page of the facility': fromSummary(await get(`/v1/energy/sites/${id}?${PERIOD}`)), 'list of facilities': fromSummary(list.data.find((x: any) => x.id === id)), 'report preview, HTML': fromHtml(html), 'report preview, CSV': fromCsv(csv), 'annual report preview, HTML': fromHtml(await doc('annual', 'html')) } };
}
type Said = Awaited<ReturnType<typeof surfaces>>;
const WHERE = ['GET performance', 'page of the facility', 'list of facilities', 'report preview, HTML', 'report preview, CSV', 'annual report preview, HTML'] as const;
const expected = (s: Scenario) => (['self-consumption', 'savings', 'self-sufficiency'] as const).map((w) => `${w} ${s.truth[w].length ? s.truth[w].map((m) => (typeof m === 'number' ? Math.round(m * 100) / 100 : `${Math.round(m.from * 10) / 10} to ${Math.round(m.to * 10) / 10}`)).join(' or ') : 'not known'}`).join('; ') + (s.known ? ' (must be shown)' : ', or withheld');

for (const s of SCENARIOS) describe(s.name, () => {
  let x: Said;
  beforeAll(async () => { const id = await facility(true); for (const csv of s.csv) { const r = await attempt(id, csv); expect(r.refused, r.said).toBe(false); } x = await surfaces(id); });
  it.each(WHERE)('%s: no wrong figure', (where) => {
    const f = x.said[where]; record(expected(s), show(f)); expect(new Set(f.map((y) => y.what)).has('self-consumption') && f.some((y) => y.what === 'savings'), 'the figures are on this surface').toBe(true);
    expect(wrong(f, s.truth)).toEqual([]); if (s.known) for (const w of ['self-consumption', 'savings'] as const) expect(f.filter((y) => y.what === w).every((y) => y.value != null), `${w} is known and must be shown`).toBe(true);
  });
  it.each(['GET performance', 'report preview, HTML', 'report preview, CSV'] as const)('%s: what is withheld has a reason', (where) => { record('a reason for every withheld figure', show(x.said[where])); expect(silent(x.said[where])).toEqual([]); });
  it('the page and the list give a reason for what they withhold', () => { const f = [...x.said['page of the facility'], ...x.said['list of facilities']]; record('a reason for every withheld figure', show(f)); expect(silent(f)).toEqual([]); });
});

describe('F04: "complete" is not said about a day whose energy is missing', () => {
  let x: Said, c: Said;
  beforeAll(async () => { const a = await facility(true), b = await facility(true); await attempt(a, flows(F04)); await attempt(b, flows((k) => (k === 48 ? { pv: 10, load: 10, exp: 0 } : {}))); x = await surfaces(a); c = await surfaces(b); });
  const names = (doc: string) => sentences(doc).filter((s) => /export/i.test(s) && /missing|blank|not (read|known|reported|received|recorded|available|complete)|incomplete|without|unknown|\bgaps?\b|no reading|\d+ of \d+|covers/i.test(s));
  const complete = (doc: string) => sentences(doc).filter((s) => /\bcomplete\b/i.test(s) && !/^day_local|incomplete|sum of the complete|complete 15-minute|not complete/i.test(s) || /^2026-10-31,.*,yes$/.test(s) || /^100(\.0)?\s?%$/.test(s) || /data_completeness,1(\.0+)?$|data_completeness,100,/.test(s));
  it.each(['html', 'csv'] as const)('the report (%s) says that the export is missing, or does not say complete', (f) => {
    const full = complete(x[f]), said = names(x[f]).filter((s) => !names(c[f]).includes(s)); record('names the missing export', `says ${JSON.stringify(full.slice(0, 4))}; about the export: ${JSON.stringify(said.slice(0, 2))}`); expect(full.length === 0 || said.length > 0).toBe(true);
  });
  it('the total of the export is not an unqualified zero', () => {
    const k = x.perf.kpis.find((y: any) => y.id === 'grid_export'); record('withheld, or with a note', `${k.value} ${k.unit}, note ${JSON.stringify(k.note ?? '')}`); expect(k.value == null || REASON.test(k.note ?? '')).toBe(true);
  });
  it('the page does not call the hour of 12:00 complete with an export of zero', async () => {
    const page = must(await h.req('GET', `/v1/energy/sites/${x.perf.energySiteId}?${PERIOD}&bucket=hour`, { as: U.energyMgr }), 200), noon = page.series.find((y: any) => String(y.t).includes('T12:')); record('export not known, or the hour incomplete', `export ${noon?.gridExportKwh}, complete ${noon?.complete}`);
    expect(noon.gridExportKwh === null || noon.complete === false).toBe(true);
  });
  it('the check of the file says that an energy-carrying cell is empty', async () => {
    const id = await facility(), r = await attempt(id, flows(F04)), w = r.check.report.warnings.map((y: any) => y.message).join(' '); record('a warning, or missingCells counts it', `missingCells ${r.check.report.missingCells}, warnings ${JSON.stringify(w)}`); expect(r.check.report.missingCells > 0 || w.length > 0).toBe(true);
  });
});

describe('the same over a longer time', () => {
  const day = (n: number) => `2026-10-${String(n).padStart(2, '0')}`, file = (head: string, days: number[], row: (n: number, k: number) => (string | number)[]) => [head, ...days.flatMap((n) => Q.map((k) => [clock(k, day(n)), ...row(n, k)].join(',')))].join('\n') + '\n';
  const kpi = (p: any, id: string) => p.kpis.find((k: any) => k.id === id);
  // 31 days, 1,728 kWh. On the 15th, the best day, the export meter was silent while the sun shone: 48 of 2,976 rows, one sixth of the energy.
  // Whatever it did, self-consumption is between 83.3 and 100 % and the savings between EC$1,555.20 and EC$1,728.
  it('one silent day of the export meter in a month: withheld, or within what is possible and with a note', async () => {
    const id = await facility(true), r = await attempt(id, file('timestamp,generation,grid_export', Array.from({ length: 31 }, (_, i) => i + 1), (n, k) => [sun(k) ? (n === 15 ? 6 : 1) : 0, n === 15 && sun(k) ? '' : 0])); expect(r.refused, r.said).toBe(false);
    const p = must(await h.req('GET', `/v1/energy/sites/${id}/performance?from=2026-10-01&to=2026-11-01`, { as: U.energyMgr }), 200), sc = kpi(p, 'self_consumption'), sv = kpi(p, 'estimated_savings');
    record('self-consumption 83.3 to 100 %, savings EC$1,555.20 to 1,728, each with a note, or withheld', `self-consumption ${sc.value} ("${sc.note ?? ''}"), savings ${sv.value == null ? null : sv.value / 100} ("${sv.note ?? ''}"), completeness ${kpi(p, 'data_completeness').value}`);
    for (const k of [sc, sv]) expect.soft(REASON.test(k.note ?? ''), `${k.id} says what is missing`).toBe(true);
    if (sc.value != null) expect.soft(allowed(sc.value, [{ from: 100 * 5 / 6, to: 100 }]), `${sc.value} %`).toBe(true);
    if (sv.value != null) expect.soft(allowed(sv.value / 100, [{ from: 1555.2, to: 1728 }]), `EC$${sv.value / 100}`).toBe(true);
  });
  // Eight days: 20 kWh in, 16 out, every day. The first quarter of every charge was not read. The truth is 80 %.
  it('a battery does not give back more than it took', async () => {
    const id = await facility(true), r = await attempt(id, file('timestamp,generation,battery_charge,battery_discharge', [24, 25, 26, 27, 28, 29, 30, 31], (_n, k) => [sun(k) ? 1 : 0, k === 0 ? '' : night(k) ? 5 : 0, evening(k) ? 4 : 0])); expect(r.refused, r.said).toBe(false);
    const b = kpi(must(await h.req('GET', `/v1/energy/sites/${id}/performance?from=2026-10-24&to=2026-11-01`, { as: U.energyMgr }), 200), 'battery_round_trip'); record('80 %, or withheld with a reason', `${b.value} % ("${b.note ?? ''}")`);
    expect(b.value == null ? REASON.test(b.note ?? '') : allowed(b.value, [80]), `${b.value} %`).toBe(true);
  });
});

describe('beyond the surfaces that the brief names', () => {
  it.each([['F03', F03, F03_TRUTH], ['F04', F04, F04_TRUTH]] as const)('the evidence that the assistant answers from: %s', async (_n, f, truth) => {
    const id = await facility(true); await attempt(id, flows(f)); const c = must(await h.req('POST', `/v1/energy/sites/${id}/copilot`, { as: U.energyMgr, body: { question: 'How much was saved, and how much of the solar energy was used on site?' } }), 200);
    const said: Figure[] = c.evidence.flatMap((e: any) => { const what = kindOf(String(e.ref)); return what ? [{ what, value: e.value == null ? null : what === 'savings' && e.unit === 'currency' ? e.value / 100 : Number(e.value), why: e.note ?? '' }] : []; });
    record('no wrong figure', show(said) || 'not among the evidence'); expect(wrong(said, truth)).toEqual([]);
  });
});

describe('the total of the list', () => {
  it('is the sum of what its facilities show, or withheld', async () => {
    const list = must(await h.req('GET', `/v1/energy/sites?${PERIOD}`, { as: U.energyMgr }), 200), t = list.portfolio.estimatedSavings, sum = list.data.reduce((a: number, s: any) => a + (s.estimatedSavings?.amountMinor ?? 0), 0);
    record('withheld, or the sum', `${t ? t.amountMinor : 'withheld'}, sum ${sum}`); if (t) expect(Math.abs(t.amountMinor - sum)).toBeLessThanOrEqual(list.data.length);
  });
});
