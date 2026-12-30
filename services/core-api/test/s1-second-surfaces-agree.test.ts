// Stage 1, second challenge (review of 9d081c9): one facility, one period, one answer. Page, list, indicators, previews (HTML, CSV, annual), the issued
// documents and the evidence of the assistant are compared with each other, figures and reasons, over months. Synthetic data only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { worth } from '../../../apps/energy/src/savings';
import { approveReport, harness, U } from './helpers';
// @ts-expect-error a plain script without types
import { checkCopy } from '../../../scripts/check-organisation-copy.mjs';

const FILE = 'surfaces-agree';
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
void at;
type Prepared = { id: string; from?: string; to?: string };
const OCT = span('2026-10-01', '2026-11-01'), blank = (f: Flow, ...c: (keyof Flow)[]): Flow => ({ ...f, ...Object.fromEntries(c.map((x) => [x, ''])) });
const GRID = (_d: string, k: number): Flow => (night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {}), SOLAR = (_d: string, k: number): Flow => (sun(k) ? { pv: 2, load: 1, bch: 1 } : k >= 72 ? { load: 1.8, bdis: 1.8 } : {});
const having = async (csv: string, o: Parameters<typeof facility>[0] = {}) => { const id = await facility(o); await bring(id, csv); return id; };
const close = async (id: string, last: string) => { const c = must(await h.req('POST', `/v1/energy/sites/${id}/closures`, { as: U.energyMgr, body: { kind: 'close', closedOn: last, reason: 'SYNTHETIC: the roof is being replaced by its owner' } }), 201); must(await h.req('POST', `/v1/energy/closures/${c.id}/decision`, { as: U.reviewer, body: { decision: 'applied' } }), 200); };
const SCENARIOS: [string, () => Promise<Prepared>][] = [
  ['an ordinary month', async () => ({ id: await having(file(OCT, ORDINARY, FOUR)) })],
  ['a battery that the grid charges', async () => ({ id: await having(file(OCT, GRID)) })],
  ['a battery that the sun charges', async () => ({ id: await having(file(OCT, SOLAR)) })],
  ['a battery in the register without readings', async () => { const id = await having(file(OCT, ORDINARY, FOUR)); await battery(id); return { id }; }],
  ['a battery exchanged on 15 October, one day without its readings', async () => { const id = await having(file(OCT, (d, k) => (d === '2026-10-15' ? blank(GRID(d, k), 'bch', 'bdis') : GRID(d, k)))); const a = await battery(id), b = await battery(id); await sql(`UPDATE energy_devices SET decommissioned_on='2026-10-15', status='decommissioned', replaced_by=$2 WHERE id=$1`, [a, b]); return { id }; }],
  ['a battery added on 21 October', async () => { const id = await having(file(OCT.slice(0, 20), ORDINARY, FOUR)); await bring(id, file(OCT.slice(20), GRID)); await battery(id, { installedOn: '2026-10-21' }); return { id }; }],
  ['in service from 12 October on', async () => ({ id: await having(file(OCT, ORDINARY, FOUR), { since: '2026-10-12' }) })],
  ['a month that is still running', async () => ({ id: await having(file(span('2026-11-01', '2026-11-21'), (d, k) => (d === '2026-11-20' && k >= 40 ? null : ORDINARY(d, k)), FOUR)), from: '2026-11-01', to: '2026-12-01' })],
  ['a file that ended ten days ago', async () => ({ id: await having(file(span('2026-11-01', '2026-11-11'), ORDINARY, FOUR)), from: '2026-11-01', to: '2026-12-01' })],
  ['one day without readings', async () => ({ id: await having(file(OCT.filter((d) => d !== '2026-10-09'), ORDINARY, FOUR)) })],
  ['one day whose meters contradict each other', async () => ({ id: await having(file(OCT, (d, k) => (d === '2026-10-07' && sun(k) ? { pv: 1, load: 1, exp: 1 } : ORDINARY(d, k)), FOUR)) })],
  ['the export silent for one day', async () => ({ id: await having(file(OCT, (d, k) => (d === '2026-10-07' ? blank(ORDINARY(d, k), 'exp') : ORDINARY(d, k)), FOUR)) })],
  ['two thirds of the month', async () => ({ id: await having(file(OCT.slice(0, 20), ORDINARY, FOUR)) })],
  ['only generation', async () => ({ id: await having(file(OCT, ORDINARY, ['pv'])) })],
  ['generation, consumption and import', async () => ({ id: await having(file(OCT, ORDINARY, ['pv', 'load', 'imp'])) })],
  ['no readings at night', async () => ({ id: await having(file(OCT, (d, k) => (sun(k) ? ORDINARY(d, k) : null), FOUR)) })],
  ['four doubtful days', async () => { const id = await having(file(OCT, ORDINARY, FOUR)); await sql(`UPDATE energy_intervals SET quality='suspect' WHERE energy_site_id=$1 AND interval_start < '2026-10-05T04:00:00Z'`, [id]); return { id }; }],
  ['New York, the clock goes forward on 8 March', async () => { const id = await facility(); await sql(`UPDATE energy_sites SET timezone='America/New_York' WHERE id=$1`, [id]); await bring(id, file(span('2026-03-01', '2026-03-15'), (d, k) => (d === '2026-03-08' && k >= 8 && k < 12 ? null : ORDINARY(d, k)), FOUR)); return { id, from: '2026-03-01', to: '2026-03-15' }; }],
  ['New York, the clock goes back on 1 November', async () => { const id = await facility(); await sql(`UPDATE energy_sites SET timezone='America/New_York' WHERE id=$1`, [id]); const iso = (d: string, k: number) => `${clock(d, k).replace(' ', 'T')}:00`; const lines = span('2026-10-25', '2026-11-08').flatMap((d) => Q.flatMap((k) => { const f = ORDINARY(d, k), row = (z: string) => `${iso(d, k)}${z},${FOUR.map((c) => f[c] ?? 0).join(',')}`; return d < '2026-11-01' || (d === '2026-11-01' && k < 4) ? [row('-04:00')] : d === '2026-11-01' && k < 8 ? [row('-04:00'), row('-05:00')] : [row('-05:00')]; })); await bring(id, [['timestamp', ...FOUR.map((c) => HEAD[c])].join(','), ...lines].join('\n') + '\n'); return { id, from: '2026-10-25', to: '2026-11-08' }; }],
  ['closed on 20 October', async () => { const id = await having(file(OCT.slice(0, 20), ORDINARY, FOUR)); await close(id, '2026-10-20'); return { id }; }],
  ['no reading at all', async () => ({ id: await facility() })],
];
/** Deterministic noise. */
const dice = (seed: number) => () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };

describe('every surface says the same', () => {
  it.each(SCENARIOS)('%s', async (_name, make) => {
    const { id, from = '2026-10-01', to = '2026-11-01' } = await make(), x = await surfaces(id, from, to), says: Record<string, Says> = { ...x.says };
    const d = must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'performance', from, to } }), 201), rv = d.revisionId as string; let r = await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr }), way = `submit ${r.status}`;
    if (r.status === 200) { r = await approveReport(h, rv, U.reviewer, { note: 'SYNTHETIC: meters compared on site' }); way += `, approve ${r.status}`; } if (r.status === 200) { r = await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr }); way += `, issue ${r.status}`; }
    if (r.status === 200) { says['issued html'] = ofHtml((await raw(U.harbour, 'GET', `/v1/energy/report-revisions/${rv}/document?format=html`)).text); says['issued csv'] = ofCsv((await raw(U.harbour, 'GET', `/v1/energy/report-revisions/${rv}/document?format=csv`)).text); } else way += `: ${r.json?.error?.message?.slice(0, 160)}`;
    const diff = differences(says); record('no difference, and issued', `${way}; ${diff.length ? diff.slice(0, 4).join(' ;; ') : 'no difference'}; ${brief(says.page!).slice(0, 260)}`); expect.soft(diff).toEqual([]); expect(r.status, way).toBe(200);
  });
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('random readings with gaps, %i', async (seed) => {
    const r = dice(seed * 7919), id = await facility(), has = r() < 0.5, hole = r() * 0.12, cols = has ? ALL6 : FOUR, n = (x: number) => Math.round(x * 100) / 100; if (r() < 0.3) await battery(id);
    await bring(id, file(span('2026-10-20', '2026-10-30'), (_d, k) => { if (r() < hole / 4) return null; const pv = sun(k) ? n(3 * Math.sin((Math.PI * (k - 23.5)) / 48) * r()) : 0, load = n(0.2 + r()), bch = has && pv > load && r() < 0.5 ? n((pv - load) * r()) : 0, bdis = has && !bch && k > 72 ? n(load * r()) : 0, left = n(pv + bdis - load - bch); const f: Flow = { pv, load, imp: left < 0 ? -left : 0, exp: left > 0 ? left : 0, bch, bdis }; for (const c of cols) if (r() < hole) f[c] = ''; return f; }, cols));
    await sql(`UPDATE energy_intervals SET quality='suspect' WHERE energy_site_id=$1 AND extract(epoch FROM interval_start)::bigint / 900 % 97 = $2`, [id, seed]);
    const x = await surfaces(id, '2026-10-20', '2026-10-30'), diff = differences(x.says); record('no difference', `${diff.slice(0, 4).join(' ;; ') || 'no difference'}; ${brief(x.says.page!).slice(0, 220)}`); expect(diff).toEqual([]);
  });
});

describe('one document, one number', () => {
  // 23 of 480 quarter hours are missing: 95.208 %; 37 of 960: 96.146 %.
  it('the share of the readings received is the same in the box at the top and in the table', async () => {
    const id = await having(file(span('2026-10-20', '2026-10-30'), (d, k) => (d === '2026-10-24' && k < 37 ? null : ORDINARY(d, k)), FOUR)), html = (await surfaces(id, '2026-10-20', '2026-10-30')).html, box = /<span>Readings received<\/span><b>([^<]*)/.exec(html)?.[1], row = /<td>Readings received<\/td><td class="n">([^<]*)/.exec(html)?.[1];
    record('the same', `box ${box}, table ${row}; in truth ${((923 / 960) * 100).toFixed(3)} %`); expect(row).toBe(box);
  });
  it('the copy of the organisation holds the issued report as it was issued, and the readings behind it', async () => {
    const id = await having(file(OCT, GRID)), d = must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: '2026-10-01', to: '2026-11-01' } }), 201), rv = d.revisionId as string; for (const s of ['submit', 'approve', 'issue']) { const r = s === 'approve' ? await approveReport(h, rv, U.reviewer) : await h.req('POST', `/v1/energy/report-revisions/${rv}/${s}`, { as: U.energyMgr }); expect(r.status).toBe(200); }
    const r = await h.app.request('/v1/organisation/export', { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.harbour)}`, 'content-type': 'application/json' }, body: JSON.stringify({ organisationId: 'ten_harbour' }) }); expect(r.status).toBe(200); const c = checkCopy(Buffer.from(await r.arrayBuffer())) as { files: Map<string, Buffer>; wrong: string[] };
    const csv = (await raw(U.harbour, 'GET', `/v1/energy/report-revisions/${rv}/document?format=csv`)).text.replace(/^\ufeff/, ''), same = [...c.files].filter(([, b]) => b.toString('utf8').replace(/^\ufeff/, '') === csv).map(([n]) => n), energy = [...c.files].filter(([n]) => /energy/.test(n)).map(([, b]) => b.toString('utf8')).join('\n'), rows = energy.split(/\r?\n/).filter((l) => l.includes(`${id},`));
    record('the same document and 2976 rows', `wrong ${c.wrong.length}, the same CSV ${same.length} times (${same[0]}), rows ${rows.length}`); expect(c.wrong).toEqual([]); expect(same.length).toBe(1); expect(rows.length).toBe(2976);
  });
});

describe('what is not known is said', () => {
  it('the page and the list give a reason where there is no reading, as the indicators do', async () => {
    const id = await facility(), x = await surfaces(id, '2026-10-01', '2026-11-01'), k = x.perf.kpis.find((y: Any) => y.id === 'self_consumption'); record('the reason of the indicators', `indicators "${k.note}"; page ${JSON.stringify(x.page.figureNotes)}`);
    expect(k.note).toBeTruthy(); expect.soft(x.page.figureNotes.selfConsumption).toBeTruthy(); expect.soft(x.list.figureNotes.estimatedSavings).toBeTruthy();
  });
  it('the app does not tell the manager of a facility without readings that the savings are not shared with the role', async () => { const id = await facility(), x = await surfaces(id, '2026-10-01', '2026-11-01'), w = worth(x.page); record('that there are no readings', w.detail); expect(w.detail).not.toMatch(/Not shared with your role/); });
  it.each([
    ['a day left out because its meters contradict each other', (d: string, k: number): Flow => (d === '2026-11-07' && sun(k) ? { pv: 1, load: 1, exp: 1 } : ORDINARY(d, k)), /contradict/],
    ['an export that was not read for four hours of sun', (d: string, k: number): Flow => (d === '2026-11-07' && k >= 40 && k < 56 ? blank(ORDINARY(d, k), 'exp') : ORDINARY(d, k)), /Grid export: not read/],
  ] as const)('the assistant is cautious about %s', async (_n, f, words) => {
    const id = await having(file(span('2026-10-22', '2026-11-21'), (d, k) => (d === '2026-11-20' && k >= 40 ? null : f(d, k)), FOUR)); await sql('UPDATE energy_sites SET tariffs_confirmed=true WHERE id=$1', [id]); const a = must(await h.req('POST', `/v1/energy/sites/${id}/copilot`, { as: U.energyMgr, body: { question: 'How much was saved?' } }), 200), evidence = a.evidence.filter((e: Any) => /self_consumption|estimated_savings|grid_export/.test(e.ref)).map((e: Any) => `${e.ref} ${e.value} "${e.note ?? ''}"`);
    record('a caution that names it', `cautions ${JSON.stringify(a.cautions.map((c: Any) => `${c.kind}: ${c.text}`.slice(0, 170)))}; evidence ${JSON.stringify(evidence)}`); expect(a.cautions.some((c: Any) => words.test(c.text))).toBe(true);
  });
  it('the assistant has the figures of the indicators', async () => {
    const id = await having(file(span('2026-10-22', '2026-11-21'), (d, k) => (d === '2026-11-20' && k >= 40 ? null : GRID(d, k)))), a = must(await h.req('POST', `/v1/energy/sites/${id}/copilot`, { as: U.energyMgr, body: { question: 'How much was saved?' } }), 200), p = must(await h.req('GET', `/v1/energy/sites/${id}/performance?from=2026-10-22&to=2026-11-21`, { as: U.energyMgr }), 200);
    const diff = p.kpis.filter((k: Any) => { const e = a.evidence.find((y: Any) => y.ref === `kpi:${k.id}`), money = k.unit === 'currency'; return !e || (e.value ?? null) !== (k.value == null ? null : money ? k.value / 100 : k.value); }).map((k: Any) => k.id); record('no difference', diff.join(', ') || 'no difference'); expect(diff).toEqual([]);
  });
});
