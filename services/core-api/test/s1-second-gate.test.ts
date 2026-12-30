// Stage 1, second challenge (review of 9d081c9): the gate before a report goes out. What still gets through although Tropos holds something else, and what
// is stopped although nothing is wrong. Synthetic data only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computePerformance, type PerformanceInput } from '@tropos/shared';
import { runScheduledReports } from '../src/modules/maintenance';
import { approveReport, harness, U } from './helpers';

const FILE = 'gate';
// ── driving the API (the same block in every s1-second file, so that each file stands alone) ──
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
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
// ── what each surface says about one facility and period, in one form: kWh, %, EC$; null: not shown ──
type Says = { generation: number | null; consumption: number | null; imp: number | null; exp: number | null; sc: number | null; ss?: number | null; savings: number | null; system: number | null; received?: number | null; why: Record<string, string> };
const plain = (s: string) => s.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const cells = (line: string) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, '').replace(/""/g, '"')).slice(0, -1).concat([]);
const bare = (s: string | null | undefined) => (s ?? '').replace(/^minor currency units(; )?/, '').replace(/(; )?site tariffs are placeholders until confirmed$/, '');
const share = (x: number | null | undefined) => (x == null ? null : x * 100), cents = (m: { amountMinor: number } | null | undefined) => (m == null ? null : m.amountMinor / 100);
const ofSummary = (s: Any): Says => ({ generation: s.generationKwh, consumption: s.consumptionKwh, imp: s.gridImportKwh, exp: s.gridExportKwh, sc: share(s.selfConsumption), ss: share(s.selfSufficiency), savings: cents(s.estimatedSavings), system: cents(s.systemSavings), received: share(s.dataCompleteness),
  why: { sc: s.figureNotes?.selfConsumption ?? '', ss: s.figureNotes?.selfSufficiency ?? '', savings: s.figureNotes?.estimatedSavings ?? '', system: s.figureNotes?.systemSavings ?? '' } });
const ofKpis = (kpis: Any[], money: (v: number) => number = (v) => v / 100): Says => { const k = (id: string) => kpis.find((x) => x.id === id), v = (id: string) => k(id)?.value ?? null, m = (id: string) => (v(id) == null ? null : money(v(id)));
  return { generation: v('generation'), consumption: null, imp: v('grid_import'), exp: v('grid_export'), sc: v('self_consumption'), savings: m('estimated_savings'), system: m('system_savings'), received: v('data_completeness'), why: { sc: bare(k('self_consumption')?.note), savings: bare(k('estimated_savings')?.note), system: bare(k('system_savings')?.note) } }; };
function ofCsv(text: string): Says & { top: Record<string, string>; note: Record<string, string> } {
  const top: Record<string, string> = {}, kpis: Any[] = []; let inKpis = false;
  for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/)) { const c = cells(line); if (c[0] === 'kpi') { inKpis = true; continue; } if (!line) { inKpis = false; continue; } if (inKpis) kpis.push({ id: c[0], value: c[1] === '' ? null : Number(c[1]), note: c[4] }); else if (!(c[0]! in top)) top[c[0]!] = c[1] ?? ''; }
  const n = (k: string) => (top[k] == null || top[k] === '' ? null : Number(top[k])), a = ofKpis(kpis);
  return { ...a, generation: n('generation_kwh'), consumption: n('consumption_kwh'), imp: n('grid_import_kwh'), exp: n('grid_export_kwh'), ss: share(n('self_sufficiency')), received: share(n('data_completeness')), top, note: Object.fromEntries(kpis.map((k) => [k.id, k.note ?? ''])) };
}
function ofHtml(html: string): Says {
  const rows = new Map<string, string[]>(); for (const tr of html.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? []) { const c = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => plain(m[1]!)); if (c.length === 4 && !rows.has(c[0]!)) rows.set(c[0]!, c); }
  const num = (label: string) => { const v = rows.get(label)?.[1]; const m = v == null ? null : /(-?[\d,]+(?:\.\d+)?)/.exec(v.replace(/−/g, '-')); return m ? Number(m[1]!.replace(/,/g, '')) * (/MWh/.test(v!) ? 1000 : 1) * (/^-|^−/.test(v!) && !m[1]!.startsWith('-') ? -1 : 1) : null; }, why = (label: string) => rows.get(label)?.[3] ?? '';
  return { generation: num('Generation'), consumption: null, imp: num('Grid import'), exp: num('Grid export'), sc: num('Self-consumption'), savings: num('Estimated savings from solar energy'), system: num('Estimated change of the bill, solar and battery'), received: num('Readings received'), why: { sc: why('Self-consumption'), savings: why('Estimated savings from solar energy'), system: why('Estimated change of the bill, solar and battery') } };
}
async function surfaces(id: string, from: string, to: string, as: string = U.energyMgr) {
  const get = async (p: string) => must(await h.req('GET', p, { as }), 200), q = `from=${from}&to=${to}`, doc = async (kind: string, format: string) => { const r = await raw(as, 'GET', `/v1/energy/sites/${id}/report?${q}&kind=${kind}&format=${format}`); expect(r.status, r.text.slice(0, 200)).toBe(200); return r.text; };
  const perf = await get(`/v1/energy/sites/${id}/performance?${q}`), page = await get(`/v1/energy/sites/${id}?${q}`), list = (await get(`/v1/energy/sites?${q}`)).data.find((x: Any) => x.id === id), html = await doc('performance', 'html'), csv = await doc('performance', 'csv');
  return { perf, page, list, html, csv, says: { page: ofSummary(page), list: ofSummary(list), performance: ofKpis(perf.kpis), html: ofHtml(html), csv: ofCsv(csv) as Says, annual: ofHtml(await doc('annual', 'html')), 'annual csv': ofCsv(await doc('annual', 'csv')) as Says } };
}
/** Where two surfaces do not say the same. Each is compared with the page, to the last digit that it prints. */
function differences(says: Record<string, Says>, base = 'page'): string[] {
  const out: string[] = [], a = says[base]!, tol: Record<string, (v: number) => number> = { sc: () => 0.051, ss: () => 0.0051, savings: () => 0.0051, system: () => 0.0051, received: () => 0.101, generation: (v) => (v >= 10_000 ? 51 : 0.51), imp: (v) => (v >= 10_000 ? 51 : 0.51), exp: (v) => (v >= 10_000 ? 51 : 0.51), consumption: () => 0.0006 };
  for (const [name, b] of Object.entries(says)) if (name !== base) {
    for (const k of Object.keys(tol) as (keyof Says)[]) { if (!(k in b) || (k === 'consumption' && b.consumption == null)) continue; const x = a[k] as number | null | undefined, y = b[k] as number | null | undefined; if (x == null && y == null) continue; if (x == null || y == null || Math.abs(x - y) > tol[k]!(Math.abs(x))) out.push(`${k}: ${base} ${x ?? 'none'}, ${name} ${y ?? 'none'}`); }
    for (const k of ['sc', 'savings', 'system']) { const w = (t: string | undefined) => (t ?? '').toLowerCase().replace(/ %/g, '%').replace(/[;:.]/g, '').replace(/\s+/g, ' ').trim(), x = w(a.why[k]), y = w(b.why[k]); if (x && !y.includes(x.slice(0, 60)) && !(y && x.includes(y))) out.push(`reason ${k}: ${base} "${x.slice(0, 90)}", ${name} "${y.slice(0, 90)}"`); if (!x && y && name === 'performance') out.push(`reason ${k}: ${base} none, ${name} "${y.slice(0, 90)}"`); }
  }
  return out;
}
const brief = (s: Says) => `gen ${s.generation} imp ${s.imp} exp ${s.exp} | sc ${s.sc ?? `— (${s.why.sc?.slice(0, 110)})`} ss ${s.ss ?? `— (${s.why.ss?.slice(0, 60)})`} | EC$ ${s.savings ?? `— (${s.why.savings?.slice(0, 60)})`} system ${s.system ?? `— (${s.why.system?.slice(0, 60)})`} | received ${s.received} | notes: ${s.sc != null ? s.why.sc : ''} / ${s.savings != null ? s.why.savings : ''}`;
void [surfaces, differences, brief, night, evening];
type Step = 'submit' | 'approve' | 'issue'; const STEPS = ['submit', 'approve', 'issue'] as const, OCT = span('2026-10-01', '2026-11-01'), NOTE = { note: 'SYNTHETIC: meters compared on site' };
const draft = async (id: string, from = '2026-10-01', to = '2026-11-01', kind = 'performance') => must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind, from, to } }), 201) as { id: string; revisionId: string };
const step = (rv: string, s: Step) => (s === 'approve' ? approveReport(h, rv, U.reviewer, NOTE) : h.req('POST', `/v1/energy/report-revisions/${rv}/${s}`, { as: U.energyMgr }));
/** Submits, approves and issues; `before` runs something ahead of a step. Ends at the first refusal. */
async function release(rv: string, before: Partial<Record<Step, () => Promise<unknown>>> = {}, steps: readonly Step[] = STEPS) { let way = '', no = ''; for (const s of steps) { await before[s]?.(); const r = await step(rv, s); way += `${way ? ', ' : ''}${s} ${r.status}`; expect(r.status, JSON.stringify(r.json)).toBeLessThan(500); if (r.status !== 200) { no = String(r.json?.error?.message ?? ''); break; } } return { issued: !no, no, way: no ? `${way}: ${no.slice(0, 260)}` : way }; }
const update = async (id: string, body: Record<string, unknown>) => must(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body }), 200);
const issued = async (rv: string) => (await raw(U.harbour, 'GET', `/v1/energy/report-revisions/${rv}/document?format=csv`)).text;
const october = async () => { const id = await facility(); await bring(id, file(OCT, ORDINARY, FOUR)); return id; };
/** 1 to 20 November, 11:00 local time: the harness stands at 20 November 2026, 15:00 UTC. */
const november = async () => { const id = await facility(); await bring(id, file(span('2026-11-01', '2026-11-21'), (d, k) => (d === '2026-11-20' && k >= 40 ? null : ORDINARY(d, k)), FOUR)); return id; };
/** Runs `now` just before the transaction of the next step begins: after the comparison, before anything is kept. */
const between = (now: () => Promise<unknown>) => { const db = h.deps.db as Any, own = Object.prototype.hasOwnProperty.call(db, 'tx'), tx = db.tx; let once = true; db.tx = async (...a: Any[]) => { if (once) { once = false; if (own) db.tx = tx; else delete db.tx; await now(); } return tx.apply(db, a); }; };

describe('a report of a month that is still running', () => {
  it('control: it goes out while the readings of today keep arriving', async () => { const id = await november(), d = await draft(id, '2026-11-01', '2026-12-01'), r = await release(d.revisionId, { issue: () => bring(id, file(['2026-11-20'], (dd, k) => (k >= 40 && k < 43 ? ORDINARY(dd, k) : null), FOUR)) }); record('issued', r.way); expect(r.issued, r.way).toBe(true); });
  it.each([['the import tariff', { importTariffMinorPerKwh: 50 }], ['the capacity', { dcKwp: 80 }]] as const)('%s is corrected after the approval', async (_n, body) => {
    const id = await november(), d = await draft(id, '2026-11-01', '2026-12-01'), r = await release(d.revisionId, { issue: () => update(id, body) }); const now = ofSummary(must(await h.req('GET', `/v1/energy/sites/${id}?from=2026-11-01&to=2026-12-01`, { as: U.energyMgr }), 200)), said = r.issued ? ofCsv(await issued(d.revisionId)) : null;
    record('refused, as docs/53 §4 says ("a figure, a tariff ... has changed")', `${r.way}${said ? `; issued: savings EC$${said.savings}, ${said.top.dc_kwp} kWp; Tropos says now EC$${now.savings}` : ''}`); expect(r.issued, r.way).toBe(false);
  });
  it('the draft of 20 November is issued on 5 December, when the whole month is there', async () => {
    const id = await november(), d = await draft(id, '2026-11-01', '2026-12-01'); const real = h.deps.now(); at('2026-12-05T15:00:00Z');
    try {
      await bring(id, file(span('2026-11-20', '2026-12-01'), (dd, k) => (dd === '2026-11-20' && k < 40 ? null : ORDINARY(dd, k)), FOUR)); const r = await release(d.revisionId), said = r.issued ? ofCsv(await issued(d.revisionId)) : null, now = ofSummary(must(await h.req('GET', `/v1/energy/sites/${id}?from=2026-11-01&to=2026-12-01`, { as: U.energyMgr }), 200));
      record('refused, or every amount says that it ends on 20 November', `${r.way}${said ? `; the report of November says EC$${said.savings} ("${said.note.estimated_savings}"), self-consumption ${said.sc} ("${said.note.self_consumption}"); Tropos holds EC$${now.savings}` : ''}`);
      expect(!r.issued || /covers|partial/.test(said!.note.estimated_savings ?? '')).toBe(true);
    } finally { at(real.toISOString()); }
  });
  // energy-connectors.ts asks again from one hour before its cursor, and its upsert sets received_at also when the value is the same.
  it('a connection that delivers the same values of yesterday once more does not stop it', async () => {
    const id = await november(), d = await draft(id, '2026-11-01', '2026-12-01'); h.advance(3_600_000);
    const r = await release(d.revisionId, { issue: () => sql(`UPDATE energy_intervals SET generation_kwh=generation_kwh, received_at=$2 WHERE energy_site_id=$1 AND interval_start >= '2026-11-20T03:00:00Z' AND interval_start < '2026-11-20T04:00:00Z'`, [id, h.deps.now()]) }); record('issued', r.way); expect(r.issued, r.way).toBe(true);
  });
});

describe('between the comparison and the step', () => {
  it('readings that arrive in that moment are noticed', async () => { const id = await october(), d = await draft(id), r = await release(d.revisionId, { issue: async () => between(async () => { h.advance(1000); await bring(id, file(['2026-10-31'], () => ({ pv: 0, load: 1, imp: 1, exp: 0 }), FOUR)); }) }); record('refused', r.way); expect(r.issued, r.way).toBe(false); });
  // An import notes its time when it begins and writes when it has read the file; a year of readings takes a while. Here it began before the draft and
  // wrote after it. In a finished month the figures are compared; in a running one only that time is.
  it('a correction whose import had begun before the draft was made is noticed in a running month', async () => {
    const id = await november(), began = h.deps.now(); h.advance(30_000); const d = await draft(id, '2026-11-01', '2026-12-01'); await sql(`UPDATE energy_intervals SET generation_kwh=0.5, received_at=$2 WHERE energy_site_id=$1 AND interval_start >= '2026-11-10T04:00:00Z' AND interval_start < '2026-11-11T04:00:00Z' AND generation_kwh > 0`, [id, began]);
    const r = await release(d.revisionId), said = r.issued ? ofCsv(await issued(d.revisionId)) : null; record('refused', `${r.way}${said ? `; issued ${said.generation} kWh, Tropos holds ${(await sql('SELECT sum(generation_kwh)::float8 g FROM energy_intervals WHERE energy_site_id=$1', [id]))[0].g} kWh` : ''}`); expect(r.issued, r.way).toBe(false);
  });
});

describe('a report of October, and what happens in November', () => {
  it('a battery that is installed on 15 November does not stop it', async () => { const id = await october(), d = await draft(id), r = await release(d.revisionId, { issue: () => battery(id, { installedOn: '2026-11-15' }) }); record('issued', r.way); expect(r.issued, r.way).toBe(true); });
  // There is one tariff for a facility, without a date. The way out that the message names makes the report wrong.
  // Finding 12. A tariff has no date in Tropos (backlog); the refusal says so, before somebody regenerates October with the tariff of November.
  it('a new tariff from today on stops October, and the message says that a corrected report would use it for the whole period', async () => {
    const id = await october(), d = await draft(id), r = await release(d.revisionId, { approve: () => update(id, { importTariffMinorPerKwh: 150 }) }); record('refused, with the consequence', r.way); expect(r.issued, r.way).toBe(false); expect(r.no).toMatch(/A tariff has no date in Tropos: a corrected report uses the tariff of today for the whole period/);
  });
  it('an alarm of October that is recorded later is noticed; one of November is not', async () => {
    const alarm = (id: string, when: string) => sql(`INSERT INTO alarms (id, tenant_id, energy_site_id, vendor_code, severity, message, source, raised_at, cleared_at) VALUES ($1,'ten_harbour',$2,'S2','major','SYNTHETIC','reported',$3::timestamptz,$3::timestamptz + interval '2 hours')`, [`alm_s2_${++made}`, id, when]);
    const a = await october(), b = await october(), ra = await release((await draft(a)).revisionId, { issue: () => alarm(a, '2026-10-12T14:00:00Z') }), rb = await release((await draft(b)).revisionId, { issue: () => alarm(b, '2026-11-12T14:00:00Z') }); record('refused; issued', `${ra.way} | ${rb.way}`); expect([ra.issued, rb.issued]).toEqual([false, true]);
  });
  it('a correction that is taken back again leaves the report as it was', async () => { const id = await october(), d = await draft(id), r = await release(d.revisionId, { approve: () => bring(id, file(['2026-10-11'], (x, k) => ({ ...ORDINARY(x, k), pv: 1, exp: 0 }), FOUR)).then(() => bring(id, file(['2026-10-11'], ORDINARY, FOUR))) }); record('issued', r.way); expect(r.issued, r.way).toBe(true); });
  // Readings in steps of 0.05 kWh. Rows that are written again move to another place in the table; their values are the same as before.
  it('rows that were corrected and corrected back do not stop a report', async () => {
    const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; }, r = dice(5); const stopped: string[] = [], n = 16;
    for (let i = 0; i < n; i++) { const id = await facility(), v = Q.map((k) => (sun(k) ? Math.round(r() * 60) / 20 : 0)), f = (x: number) => (_d: string, k: number): Flow | null => (k % 2 && x ? null : { pv: v[k]! + (sun(k) ? x : 0), exp: 0 }); await bring(id, file(['2026-10-31'], f(0), ['pv', 'exp'])); const d = await draft(id, '2026-10-31', '2026-11-01'); await bring(id, file(['2026-10-31'], f(1), ['pv', 'exp'])); await bring(id, file(['2026-10-31'], f(0), ['pv', 'exp'])); const x = await release(d.revisionId, {}, ['submit']); if (!x.issued) stopped.push(x.no.slice(0, 170)); }
    record('0 stopped', `${stopped.length} of ${n} stopped${stopped[0] ? `: ${stopped[0]}` : ''}`); expect(stopped).toEqual([]);
  });
  it('the same readings in another order are the same figures', () => {
    const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; }, r = dice(11); let changed = 0; const cases = 400;
    for (let n = 0; n < cases; n++) {
      const intervals = Q.map((k) => ({ t: Date.parse('2026-10-31T04:00:00Z') + k * 900_000, gen: sun(k) ? Math.round(r() * 60) / 20 : 0, cons: null, imp: null, exp: sun(k) ? Math.round(r() * 2) / 20 : 0, bch: null, bdis: null, poa: null, missing: false, source: 'reported' as const }));
      const of = (iv: typeof intervals) => JSON.stringify(computePerformance({ dcKwp: 50, days: 1, refYieldPerDay: 4.4, timeZone: 'America/Grenada', intervals: iv, inverterCount: 0, batteryUsableKwh: null, inverterFaults: [], alarms: [], faultsWatched: false, periodEnd: Date.parse('2026-11-01T04:00:00Z'), emissionFactorKgPerKwh: 0.634, tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 40, confirmed: true } } as PerformanceInput).map((k) => [k.id, k.value]));
      if (of(intervals) !== of([...intervals].sort(() => r() - 0.5))) changed++;
    }
    record('0 changes', `${changed} of ${cases} days gave another figure when the database returned the same rows in another order`); expect(changed).toBe(0);
  });
});

describe('reports about work', () => {
  // Finding 8 was that a new tariff stops them although they print none. They do: "Financial assumptions" in the document, estimated_savings in the CSV.
  it.each(['maintenance', 'inspection'])('the %s report prints the tariff and the savings, so a new tariff stops it', async (kind) => { const id = await october(), d = await draft(id, '2026-10-01', '2026-11-01', kind);
    const html = plain((await raw(U.energyMgr, 'GET', `/v1/energy/report-revisions/${d.revisionId}/document?format=html`)).text), csv = (await raw(U.energyMgr, 'GET', `/v1/energy/report-revisions/${d.revisionId}/document?format=csv`)).text; expect(html).toMatch(/Financial assumptions Estimated savings use the tariffs recorded for this facility: import 1\.00/); expect(csv).toMatch(/^estimated_savings,\d/m);
    const r = await release(d.revisionId, { issue: () => update(id, { importTariffMinorPerKwh: 130 }) }); record('refused', r.way); expect(r.issued, r.way).toBe(false); });
  // Finding 23. What such a report is about is not to be out of date when it goes out.
  it('a maintenance report does not go out with "open" for a work order that is completed', async () => {
    const id = await october(), w = must(await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: id, kind: 'corrective', title: 'SYNTHETIC replace the DC isolator', dueOn: '2026-10-30' } }), 201); await sql(`UPDATE work_orders SET created_at='2026-10-20T12:00:00Z' WHERE id=$1`, [w.id]);
    const d = await draft(id, '2026-10-01', '2026-11-01', 'maintenance'), r = await release(d.revisionId, { issue: () => sql(`UPDATE work_orders SET state='done', completed_at='2026-10-29T12:00:00Z', findings='SYNTHETIC isolator burnt' WHERE id=$1`, [w.id]) }); record('refused', r.way); expect(r.issued, r.way).toBe(false); expect(r.no).toMatch(/Different now: Work orders/);
  });
});

describe('ordinary work goes on', () => {
  it('a facility without readings', async () => { const id = await facility(), r = await release((await draft(id)).revisionId); record('issued', r.way); expect(r.issued, r.way).toBe(true); });
  it('a corrected file: returned, regenerated, approved and issued', async () => {
    const id = await october(), d = await draft(id), r = await release(d.revisionId, { approve: () => bring(id, file(['2026-10-11'], (x, k) => ({ ...ORDINARY(x, k), pv: sun(k) ? 1.5 : 0, exp: sun(k) ? 0.2 : 0 }), FOUR)) }); expect(r.issued).toBe(false); expect(r.no).toMatch(/Return it to the preparer/);
    must(await h.req('POST', `/v1/energy/report-revisions/${d.revisionId}/decision`, { as: U.reviewer, body: { decision: 'changes_requested', note: 'SYNTHETIC: regenerate' } }), 200); const blocked = await step(d.revisionId, 'submit'); expect(blocked.status).toBe(409); must(await h.req('POST', `/v1/energy/report-revisions/${d.revisionId}/regenerate`, { as: U.energyMgr }), 200); const again = await release(d.revisionId); record('refused, then issued', `${r.way}; ${again.way}`); expect(again.issued, again.way).toBe(true);
  });
  it('a corrected file after the approval: withdrawn, a new revision, issued', async () => {
    const id = await october(), d = await draft(id), r = await release(d.revisionId, { issue: () => bring(id, file(['2026-10-11'], (x, k) => ({ ...ORDINARY(x, k), pv: sun(k) ? 1.5 : 0, exp: sun(k) ? 0.2 : 0 }), FOUR)) }); expect(r.issued).toBe(false); expect(r.no).toMatch(/Withdraw this revision/);
    must(await h.req('POST', `/v1/energy/report-revisions/${d.revisionId}/withdraw`, { as: U.energyMgr, body: { reason: 'SYNTHETIC: readings corrected' } }), 200); const n = must(await h.req('POST', `/v1/energy/reports/${d.id}/revisions`, { as: U.energyMgr, body: { reason: 'SYNTHETIC: readings corrected' } }), 201), again = await release(n.id); record('refused, then issued', `${r.way}; ${again.way}`); expect(again.issued, again.way).toBe(true);
  });
  it('a scheduled draft: the file of the month comes after it, and is noticed', async () => {
    const id = await facility(), real = h.deps.now(); await bring(id, file(span('2026-11-01', '2026-11-11'), ORDINARY, FOUR)); await sql(`INSERT INTO report_schedules (id, tenant_id, energy_site_id, cadence, next_run_on, created_by) VALUES ('rsch_s2_gate','ten_harbour',$1,'monthly','2026-12-01','usr_energymgr')`, [id]); at('2026-12-01T04:20:00Z');
    try {
      await runScheduledReports(h.deps); const v = (await sql(`SELECT v.id FROM energy_report_revisions v JOIN energy_reports e ON e.id=v.report_id WHERE e.energy_site_id=$1`, [id]))[0]; at('2026-12-03T15:00:00Z'); await bring(id, file(span('2026-11-11', '2026-12-01'), ORDINARY, FOUR)); const r = await release(v.id); expect(r.issued).toBe(false);
      must(await h.req('POST', `/v1/energy/report-revisions/${v.id}/regenerate`, { as: U.energyMgr }), 200); const again = await release(v.id); record('refused, then issued', `${r.way}; ${again.way}`); expect(again.issued, again.way).toBe(true);
    } finally { at(real.toISOString()); }
  });
  it('readings that contradict each other: a note is needed; what it says is not judged', async () => {
    const id = await facility(); await bring(id, file(OCT, (d, k) => (sun(k) ? { pv: 1, load: 1, exp: 1 } : ORDINARY(d, k)), FOUR)); const d = await draft(id); expect((await step(d.revisionId, 'submit')).status).toBe(200); const none = await approveReport(h, d.revisionId, U.reviewer), dots = await approveReport(h, d.revisionId, U.reviewer, { note: '..........' });
    record('422; judgement: ten points are a note', `without ${none.status}, with ten points ${dots.status}`); expect(none.status).toBe(422);
  });
});
