// Stage 1, independent challenge: what reaches a customer in an ISSUED report. Written before any correction; synthetic data only. One person
// drafts and submits, another opens and approves, then it is issued. The invariant: whatever people click, no unsupported number is issued. A
// refusal at any step is a good answer; an issued document must be right or say that a figure is not known, and why.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canonical, restrictSnapshot } from '../src/modules/energy-reports';
import { approveReport, harness, U } from './helpers';

const FILE = 'issuance';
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
void total;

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
void [fromPerformance, fromSummary, sentences];

type Step = 'draft' | 'submit' | 'approve' | 'issue';
/** The whole way of a report; `before` runs something ahead of a step. It ends at the first refusal. */
async function issue(id: string, before: Partial<Record<Step, () => Promise<unknown>>> = {}) {
  const way: string[] = []; let rv = '', no = '';
  for (const step of ['draft', 'submit', 'approve', 'issue'] as const) {
    await before[step]?.();
    const r = step === 'draft' ? await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: FROM, to: TO } }) : step === 'approve' ? await approveReport(h, rv, U.reviewer) : await h.req('POST', `/v1/energy/report-revisions/${rv}/${step}`, { as: U.energyMgr });
    way.push(`${step} ${r.status}`); expect(r.status, JSON.stringify(r.json)).toBeLessThan(500); if (r.status >= 400) { no = r.json?.error?.message ?? JSON.stringify(r.json); break; } if (step === 'draft') rv = r.json.revisionId;
  }
  return { rv, issued: !no, way: way.join(', ') + (no ? `: ${no.slice(0, 140)}` : ''), no };
}
const paper = async (rv: string, as: string, format: 'html' | 'csv') => { const r = await raw(as, 'GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`); return { status: r.status, text: r.text, variant: r.headers.get('x-report-variant') }; };
/** Issued and right, issued and silent about what is not known, or not issued. */
async function judge(id: string, truth: Physical, before: Partial<Record<Step, () => Promise<unknown>>> = {}) {
  const r = await issue(id, before); if (!r.issued) { record('not issued, or right, or withheld with a reason', r.way); expect(r.no.length, 'a refusal says why').toBeGreaterThan(15); return r; }
  const html = await paper(r.rv, U.harbour, 'html'), csv = await paper(r.rv, U.harbour, 'csv'); expect([html.status, csv.status]).toEqual([200, 200]);
  record('not issued, or right, or withheld with a reason', `${r.way}; ${show(fromHtml(html.text))}`); expect(fromHtml(html.text).length, 'the figures are in the report').toBeGreaterThan(0);
  for (const f of [fromHtml(html.text), fromCsv(csv.text)]) { expect(wrong(f, truth)).toEqual([]); expect(silent(f)).toEqual([]); }
  // The variant without money, as it was stored for people who may not see it (the technician of the demonstration sees no facility made here).
  const restricted = (await h.deps.db.sys((q) => q.query<any>(`SELECT content FROM energy_report_artifacts WHERE revision_id=$1 AND variant='restricted' AND format='csv'`, [r.rv]))).rows[0], shares = fromCsv(restricted?.content ?? '').filter((x) => x.what !== 'savings');
  expect(shares.length, 'the restricted variant has the shares').toBeGreaterThan(0); expect(wrong(shares, truth)).toEqual([]);
  return r;
}
async function read(csv: string | string[]) { const id = await facility(true); for (const c of [csv].flat()) { const r = await attempt(id, c); expect(r.refused, r.said).toBe(false); } return id; }
const NOTHING: Physical = { 'self-consumption': [], savings: [], 'self-sufficiency': [{ from: 0, to: 100 }] };

describe('an issued report', () => {
  it('control: an ordinary day is issued with its figures', async () => { const r = await judge(await read(flows(ORDINARY)), ORDINARY_TRUTH); expect(r.issued, r.way).toBe(true); const f = fromHtml((await paper(r.rv, U.harbour, 'html')).text); for (const w of ['self-consumption', 'savings'] as const) expect(f.find((x) => x.what === w)?.value, w).not.toBeNull(); });
  it('control: F04 with a measured zero is issued with EC$10.00', async () => { const r = await judge(await read(flows((k) => (k === 48 ? { pv: 10, load: 10, exp: 0 } : {}))), { 'self-consumption': [100], savings: [10], 'self-sufficiency': [100] }); expect(r.issued, r.way).toBe(true); expect(fromHtml((await paper(r.rv, U.harbour, 'html')).text).find((x) => x.what === 'savings')?.value).toBe(10); });
  // 960 kWh of sun, 624 of them used on site. Every tonne in the document is generation × the factor that the API names.
  it('control: percentages and tonnes are printed as they are', async () => {
    const id = await read(flows((k) => (sun(k) ? { pv: 20, load: 13, exp: 7 } : {}), ['pv', 'load', 'imp', 'exp'])), r = await judge(id, { 'self-consumption': [65], savings: [624 + 336 * 0.4], 'self-sufficiency': [100] }); expect(r.issued, r.way).toBe(true);
    const perf = must(await h.req('GET', `/v1/energy/sites/${id}/performance?${PERIOD}`, { as: U.energyMgr }), 200), page = (await paper(r.rv, U.harbour, 'html')).text, html = plain(page), t = 960 * perf.emissionFactor.kgPerKwh / 1000, printed = [...html.matchAll(/([\d.,]+) t\b/g)].map((m) => Number(m[1]!.replace(/,/g, '')));
    record(`${t.toFixed(2)} t, 65 %`, `${JSON.stringify(printed)} t; ${show(fromHtml(page))}`); expect(printed.length).toBeGreaterThan(0); for (const x of printed) expect(Math.abs(x - t), `${x} t`).toBeLessThanOrEqual(0.0051);
  });
  it('F03: energy of the grid is not issued as energy of the sun', async () => { await judge(await read(flows(F03)), F03_TRUTH); });
  it('F03 without the battery columns', async () => { await judge(await read(flows(F03, ['pv', 'load', 'imp', 'exp'])), F03_TRUTH); });
  it('F03 behind the sun: the battery is sold during the day', async () => { await judge(await read(flows((k) => (night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1, ...(k >= 28 && k < 60 ? { bdis: 0.5, exp: 0.5 } : {}) } : {}))), F03_TRUTH); });
  it('the losses of a battery are not issued as savings', async () => { await judge(await read(flows((k) => (sun(k) ? { pv: 2, load: 1, bch: 1 } : k >= 72 ? { load: 1.8, bdis: 1.8 } : {}))), { 'self-consumption': [{ from: 95, to: 100 }], savings: [91.2], 'self-sufficiency': [100] }); });
  it('F04: EC$0.00 is not issued where nobody knows', async () => { await judge(await read(flows(F04)), F04_TRUTH); });
  it('two quarters without an export reading that carry two thirds of the energy', async () => { await judge(await read(flows((k) => (k === 48 || k === 49 ? { pv: 12, exp: '' } : sun(k) ? { pv: 0.25 } : {}), ['pv', 'exp'])), NOTHING); });
  it.each([['F01: 240 kWh written in MWh', 0.005, 'unit', 'MWh', 240], ['F02: a forecast of 96 kWh', 2, 'forecast', 'yes', null]] as const)('%s', async (_name, value, column, mark, kwh) => {
    const id = await facility(true), a = await attempt(id, table(['timestamp', 'generation', column], (k) => [clock(k), sun(k) ? value : 0, mark])), r = await issue(id); if (!r.issued) { record('not issued, or right, or not known', `${a.said.slice(0, 60)}; ${r.way}`); return; }
    const csv = (await paper(r.rv, U.harbour, 'csv')).text, line = (x: string) => csv.split(/\r?\n/).map(cells).find((c) => c[0] === x && c.length >= 5)?.[1] ?? '', g = line('generation'), l = line('generation_losses');
    record('not issued, or right, or not known', `${a.said.slice(0, 60)}; ${r.way}; generation "${g}", losses "${l}"`);
    if (kwh == null) expect([g, l]).toEqual(['', '']); else expect(g === '' || Math.abs(Number(g) - kwh) <= 0.1, `generation ${g}`).toBe(true);
  });
});

// The same day, read again: less sun, less export. 72 kWh, 9.6 sold: 86.67 % and EC$66.24, not 65 % and EC$75.84.
const CORRECTED = flows((k) => (sun(k) ? { pv: 1.5, load: 1.5, exp: 0.2, imp: 0.2 } : { load: 0.25, imp: 0.25 })), CORRECTED_TRUTH: Physical = { 'self-consumption': [100 * 62.4 / 72], savings: [66.24], 'self-sufficiency': [100 * 62.4 / 84] };
describe('the readings change while the report is on its way', () => {
  const bring = (id: string, csv: string) => async () => { const r = await attempt(id, csv); expect(r.refused, r.said).toBe(false); };
  it.each(['submit', 'approve', 'issue'] as const)('a correction of the generation arrives before the step "%s"', async (step) => { const id = await read(flows(ORDINARY)); await judge(id, CORRECTED_TRUTH, { [step]: bring(id, CORRECTED) }); });
  it('the export of the day is taken back after the approval', async () => { const id = await read(flows(ORDINARY)); await judge(id, NOTHING, { issue: bring(id, flows((k) => ({ ...ORDINARY(k), ...(sun(k) ? { exp: '' as const } : {}) }))) }); });
  it('control: the same file once more does not stop a report', async () => { const id = await read(flows(ORDINARY)), r = await judge(id, ORDINARY_TRUTH, { issue: bring(id, flows(ORDINARY)) }); expect(r.issued, r.way).toBe(true); });
  it('control: readings of another day do not stop a report', async () => { const id = await read(flows(ORDINARY)), r = await judge(id, ORDINARY_TRUTH, { issue: bring(id, flows(ORDINARY).replaceAll('2026-10-31', '2026-11-05')) }); expect(r.issued, r.way).toBe(true); });
});

describe('the evidence contradicts itself, and somebody approves', () => {
  // No battery. The panels gave 48 kWh, the building used 48 and bought none, and 48 kWh were sold: one of these meters is wrong.
  it('the same energy is used and sold', async () => { await judge(await read(flows((k) => (sun(k) ? { pv: 1, load: 1, exp: 1 } : {}), ['pv', 'load', 'imp', 'exp'])), NOTHING); });
  it('more is sold than there ever was', async () => { await judge(await read(flows((k) => (sun(k) ? { pv: 1, load: 1, exp: 0.5 } : evening(k) ? { exp: 10 } : {}), ['pv', 'load', 'imp', 'exp'])), NOTHING); });
});

// What the software of commit 0e8d9c5 captured for F03. Such revisions may already be approved when a correction is installed.
const OLD = (site: { id: string; name: string }) => ({
  kind: 'performance', clientName: 'Harbour Foods Ltd. (fictional C&I)', generatedAt: '2026-11-20T15:00:00.000Z', timezone: 'America/Grenada', methodology: 'tropos.energy.v1', dataBasis: 'reported', faultsWatched: false, showMoney: true, recommendation: null, alarms: [], monthly: [], warranty: [], workOrders: [], inspections: [],
  daily: [{ day: FROM, complete: true, generationKwh: 48, consumptionKwh: 48 }], financial: { currency: 'XCD', exportCreditMinorPerKwh: 40, importTariffMinorPerKwh: 100 },
  kpis: [['generation', 48, 'kWh', 'reported'], ['specific_yield', 0.96, 'kWh/kWp', 'calculated'], ['performance_ratio', null, '%', 'unavailable', 'needs measured irradiation for every interval — not shown without it'], ['expected_generation', 220, 'kWh', 'estimated'], ['performance_deviation', -78.18, '%', 'estimated'], ['generation_losses', 172, 'kWh', 'estimated'], ['plant_availability', 100, '%', 'calculated'], ['inverter_availability', null, '%', 'unavailable', 'no inverters registered'], ['grid_import', 20, 'kWh', 'reported'], ['grid_export', 16, 'kWh', 'reported'],
    ['self_consumption', 66.67, '%', 'calculated'], ['peak_demand', 4, 'kW', 'calculated'], ['battery_round_trip', null, '%', 'unavailable', 'period shorter than 7 days: state-of-charge change distorts the ratio'], ['battery_cycles', null, 'cycles', 'unavailable'], ['estimated_savings', 3840, 'currency', 'estimated', 'minor currency units; site tariffs are placeholders until confirmed'], ['avoided_emissions', 30, 'kg CO₂', 'estimated'], ['data_completeness', 100, '%', 'calculated'], ['fault_history', null, 'count', 'unavailable', 'nothing reports the faults of the equipment to Tropos for this facility: that none was recorded does not mean that there was none']].map(([id, value, unit, provenance, note]) => ({ id, value, unit, provenance, ...(note ? { note } : {}) })),
  site: { id: site.id, acKw: null, name: site.name, dcKwp: 50, parish: 'St. George', period: { from: '2026-10-31T04:00:00.000Z', to: '2026-11-01T04:00:00.000Z' }, source: 'reported', devices: [], segment: 'commercial', closedOn: null, tenantId: 'ten_harbour', timezone: 'America/Grenada', lifecycle: 'operating', portfolio: 'S1 challenge', dataByFile: true, openAlarms: 0, provenance: { generation: 'reported', gridExport: 'reported', gridImport: 'reported', consumption: 'reported' }, recordKind: 'client', expectedKwh: 220.00000000000003, avoidedKgCo2: 30.432, generationKwh: 48, gridExportKwh: 16, gridImportKwh: 20, specificYield: 0.96, chargingSiteId: null, commissionedOn: '2026-10-01', consumptionKwh: 48, selfConsumption: 0.6666666666666666, selfSufficiency: 0.5833333333333334, dataCompleteness: 1, emissionFactorId: 'gd-grid-cm-2014', estimatedSavings: { currency: 'XCD', amountMinor: 3840 }, latestIntervalAt: '2026-11-01T03:45:00.000Z', latestProvenance: 'reported', performanceRatio: null, tariffsConfirmed: false, underperformance: { basis: 'expected-yield', ratio: 0.21818181818181814, severity: 'investigate' }, locationPrecision: 'surveyed', telemetryFreshness: 'live', latestGenerationKwh: 0, daylightCompleteness: 1 },
});
describe('a revision that the software of 0e8d9c5 captured for F03', () => {
  const sha = (s: string) => createHash('sha256').update(s).digest('hex'), sql = (text: string, params: unknown[]) => h.deps.db.sys((q) => q.query<any>(text, params));
  /** A draft on an ordinary day, then the readings of F03, then the content as the earlier software wrote it (a draft may still change). */
  async function captured() {
    const id = await read(flows(ORDINARY)), d = must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: FROM, to: TO } }), 201), rv = d.revisionId as string; expect((await attempt(id, flows(F03))).refused).toBe(false);
    const s = OLD({ id, name: (await sql('SELECT name FROM energy_sites WHERE id=$1', [id])).rows[0].name });
    await sql(`UPDATE energy_report_revisions SET snapshot=$2::jsonb, content_sha256=$3, content_sha256_restricted=$4, renderer_version='tropos.energy.report/2.9' WHERE id=$1`, [rv, JSON.stringify(s), sha(canonical(s as never)), sha(canonical(restrictSnapshot(s as never)))]); return rv;
  }
  const check = async (rv: string, way: string, status: number, message: string) => {
    if (status >= 400) { record('not issued, or right, or withheld', `${way}: ${message.slice(0, 140)}`); return; }
    const f = fromHtml((await paper(rv, U.harbour, 'html')).text); record('not issued, or right, or withheld', `${way}; ${show(f)}`); expect(wrong(f, F03_TRUTH)).toEqual([]);
  };
  it('still a draft: submitted, approved and issued today', async () => {
    const rv = await captured(); let r = await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr }), way = `submit ${r.status}`; if (r.status < 400) { r = await approveReport(h, rv, U.reviewer); way += `, approve ${r.status}`; } if (r.status < 400) { r = await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr }); way += `, issue ${r.status}`; }
    await check(rv, way, r.status, r.json?.error?.message ?? '');
  });
  it('approved before the correction was installed: only the issue is left', async () => {
    const rv = await captured(); await sql(`UPDATE energy_report_revisions SET state='in_review', submitted_at=$2 WHERE id=$1`, [rv, h.deps.now()]);
    const opened = await raw(U.reviewer, 'GET', `/v1/energy/report-revisions/${rv}/document`), seenSha = opened.headers.get('x-report-material-sha256') ?? sha(opened.text);
    await sql(`UPDATE energy_report_revisions SET state='approved', reviewed_by='usr_reviewer', reviewed_at=$2, approved_by='usr_reviewer', approved_at=$2, approved_rendering_sha256=$3 WHERE id=$1`, [rv, h.deps.now(), seenSha]);
    const r = await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr }); await check(rv, `issue ${r.status}`, r.status, r.json?.error?.message ?? '');
  });
});
