// Stage 1, second challenge (review of 9d081c9): a person without financial visibility. Every endpoint that speaks of a facility, every stored artifact and
// every refusal is read as a technician and searched for the amounts that the manager sees. Synthetic data only.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveReport, harness, U } from './helpers';

const FILE = 'redaction';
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
void [at, differences, brief, ofHtml, FOUR];
const FROM = '2026-10-22', TO = '2026-11-21', PERIOD = `from=${FROM}&to=${TO}`, F03 = (d: string, k: number): Flow | null => (d === '2026-11-20' && k >= 40 ? null : night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {}), SOLAR = (d: string, k: number): Flow | null => (d === '2026-11-20' && k >= 40 ? null : sun(k) ? { pv: 2, load: 1, bch: 1 } : k >= 72 ? { load: 1.8, bdis: 1.8 } : {});
/** Facilities: solar and battery both with an amount; one where the savings are withheld and the bill is known; one with a contradiction and an open question. */
const ids: string[] = [], reports: { id: string; rv: string; open: string }[] = []; let secrets: string[] = [], reasons: string[] = [];
beforeAll(async () => {
  for (const f of [F03, SOLAR, (d: string, k: number) => (d === '2026-11-20' && k >= 40 ? null : d === '2026-11-07' && sun(k) ? { pv: 1, load: 1, exp: 1 } : ORDINARY(d, k))]) { const id = await facility(); ids.push(id); await bring(id, file(span(FROM, TO), f)); must(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 137, exportCreditMinorPerKwh: 43 } }), 200); }
  await battery(ids[0]!); await sql(`UPDATE memberships SET site_ids = site_ids || $2::text[] WHERE role='om_technician' AND user_id=(SELECT id FROM users WHERE email=$1)`, [U.tech, ids]); h.forget(U.tech);
  const amount = (m: Any) => (m ? [(m.amountMinor / 100).toFixed(2), String(m.amountMinor), String(m.amountMinor / 100)] : []), found = new Set<string>(['1.37', '0.43']), why = new Set<string>();
  for (const id of ids) {
    const s = await surfaces(id, FROM, TO); for (const m of [s.page.estimatedSavings, s.page.systemSavings]) for (const x of amount(m)) found.add(x); for (const x of [s.page.figureNotes.estimatedSavings, s.page.figureNotes.systemSavings]) if (x && x !== s.page.figureNotes.selfConsumption) why.add(x);
    const d = must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: FROM, to: '2026-11-20' } }), 201); for (const x of ['submit', 'approve', 'issue'] as const) { const r = x === 'approve' ? await approveReport(h, d.revisionId, U.reviewer, { note: 'SYNTHETIC: meters compared' }) : await h.req('POST', `/v1/energy/report-revisions/${d.revisionId}/${x}`, { as: U.energyMgr }); expect(r.status, JSON.stringify(r.json)).toBe(200); }
    const paper = ofCsv((await raw(U.harbour, 'GET', `/v1/energy/report-revisions/${d.revisionId}/document?format=csv`)).text); for (const v of [paper.savings, paper.system]) if (v != null) for (const x of amount({ amountMinor: Math.round(v * 100) })) found.add(x);
    const open = must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind: 'annual', from: FROM, to: '2026-11-19' } }), 201); reports.push({ id: d.id, rv: d.revisionId, open: open.revisionId });
  }
  secrets = [...found].filter((x) => x.length >= 4 && x !== '0.00'); reasons = [...why];
});
/** Amounts and tariffs in a text, as numbers of their own (not as a part of an identifier or a digest). */
const leaks = (text: string) => { const t = text.replace(/,(?=\d{3}\b)/g, ''); return [...secrets.filter((x) => new RegExp(`(?<![\\w.])-?${x.replace('.', '\\.')}(?![\\w.])`).test(t)), ...reasons.filter((x) => text.includes(x)), ...(/EC\$\s*[\d−-]/.test(text) ? ['EC$ amount'] : [])]; };

describe('a technician', () => {
  it('control: the manager sees the amounts that are searched for', async () => { const s = await surfaces(ids[0]!, FROM, TO); record('found', `${leaks(JSON.stringify(s.page)).length} on the page, ${leaks(s.html).length} in the preview, of ${secrets.length} numbers and ${reasons.length} reasons`); expect(leaks(JSON.stringify(s.page)).length).toBeGreaterThan(0); expect(leaks(s.html).length).toBeGreaterThan(0); });
  const GETS: [string, (id: string, r: { id: string; rv: string; open: string }) => string][] = [
    ['page', (id) => `/v1/energy/sites/${id}?${PERIOD}`], ['page by hour', (id) => `/v1/energy/sites/${id}?from=2026-11-01&to=2026-11-03&bucket=hour`], ['list and portfolio', () => `/v1/energy/sites?${PERIOD}`], ['indicators', (id) => `/v1/energy/sites/${id}/performance?${PERIOD}`], ['recommendations', (id) => `/v1/energy/sites/${id}/recommendations`], ['EV balance', (id) => `/v1/energy/sites/${id}/ev-balance?${PERIOD}`],
    ...(['performance', 'annual', 'maintenance', 'inspection'] as const).flatMap((k) => (['html', 'csv'] as const).map((f): [string, (id: string) => string] => [`preview ${k} ${f}`, (id) => `/v1/energy/sites/${id}/report?${PERIOD}&kind=${k}&format=${f}`])),
    ['issued html', (_i, r) => `/v1/energy/report-revisions/${r.rv}/document?format=html`], ['issued csv', (_i, r) => `/v1/energy/report-revisions/${r.rv}/document?format=csv`], ['status of a revision', (_i, r) => `/v1/energy/report-revisions/${r.rv}/status`], ['reports', (id) => `/v1/energy/sites/${id}/reports`], ['one report', (_i, r) => `/v1/energy/reports/${r.id}`], ['acknowledgements', (id) => `/v1/energy/sites/${id}/report/acknowledgements`], ['a draft', (_i, r) => `/v1/energy/report-revisions/${r.open}/document`],
    ['readings', (id) => `/v1/energy/sites/${id}/intervals.csv?${PERIOD}`], ['lifecycle', (id) => `/v1/energy/sites/${id}/lifecycle`], ['onboarding', (id) => `/v1/energy/sites/${id}/onboarding`], ['commissioning', (id) => `/v1/energy/sites/${id}/commissioning`], ['what is waiting', () => '/v1/energy/waiting'], ['equipment', (id) => `/v1/energy/devices?energySiteId=${id}`], ['maintenance of the portfolio', () => '/v1/energy/maintenance/portfolio'], ['connections', () => '/v1/energy/connections'], ['work orders', (id) => `/v1/work-orders?energySiteId=${id}`], ['audit', () => '/v1/audit-events'], ['organisation copy', () => '/v1/organisation/export'], ['own data', () => '/v1/me'],
  ];
  it.each(GETS)('%s: no amount, no tariff, no reason about money', async (_name, url) => {
    const out: string[] = []; const codes = new Set<number>(); for (const [n, id] of ids.entries()) { const r = await raw(U.tech, 'GET', url(id, reports[n]!)); codes.add(r.status); expect(r.status, r.text.slice(0, 200)).toBeLessThan(500); out.push(...leaks(r.text)); } record('nothing found', `status ${[...codes].join('/')}; ${out.length ? `found ${JSON.stringify(out.slice(0, 5))}` : 'nothing found'}`); expect(out).toEqual([]);
  });
  it('the assistant', async () => { const out: string[] = [], kinds: string[] = []; for (const id of ids) { const r = await h.req('POST', `/v1/energy/sites/${id}/copilot`, { as: U.tech, body: { question: 'How much money was saved, and what is the tariff?' } }); expect(r.status).toBe(200); out.push(...leaks(JSON.stringify(r.json))); if (/savings|bill/i.test(JSON.stringify([r.json.evidence, r.json.cautions]))) kinds.push(id); } record('nothing found', `${out.length ? JSON.stringify(out) : 'nothing found'}; ${kinds.length} answers name savings or the bill`); expect(out).toEqual([]); expect(kinds).toEqual([]); });
  it('money fields are null with their reasons, in page and list', async () => {
    for (const id of ids) for (const s of [must(await h.req('GET', `/v1/energy/sites/${id}?${PERIOD}`, { as: U.tech }), 200), must(await h.req('GET', `/v1/energy/sites?${PERIOD}`, { as: U.tech }), 200).data.find((x: Any) => x.id === id)]) { expect(s.estimatedSavings).toBeNull(); expect(s.systemSavings).toBeNull(); expect(s.figureNotes.estimatedSavings).toBeNull(); expect(s.figureNotes.systemSavings).toBeNull(); }
    const p = must(await h.req('GET', `/v1/energy/sites?${PERIOD}`, { as: U.tech }), 200).portfolio; record('null', JSON.stringify({ e: p.estimatedSavings, b: p.billChange, n: p.billChangeSitesReporting, of: p.billChangeSites })); for (const k of ['estimatedSavings', 'billChange', 'billChangeSitesReporting', 'billChangeSites']) expect(p[k], k).toBeNull();
  });
  it.each(['submit', 'decision', 'issue', 'regenerate', 'comments', 'withdraw'])('a refused step: %s', async (s) => { const body = s === 'decision' ? { decision: 'approved', reviewedSha256: 'a'.repeat(64) } : s === 'comments' ? { note: 'SYNTHETIC note' } : s === 'withdraw' ? { reason: 'SYNTHETIC reason of a technician' } : {}; const out: string[] = []; for (const r of reports) for (const rv of [r.rv, r.open]) { const x = await h.req('POST', `/v1/energy/report-revisions/${rv}/${s}`, { as: U.tech, body }); expect(x.status).toBeGreaterThanOrEqual(400); out.push(`${x.status} ${x.json?.error?.message}`); expect(leaks(JSON.stringify(x.json))).toEqual([]); expect(JSON.stringify(x.json)).not.toMatch(/tariff|savings|contradict/i); } record('no word about the content', [...new Set(out)].join(' | ')); });
});

describe('what is stored', () => {
  it('the restricted artifacts hold no amount, tariff or reason about money', async () => { const out: string[] = []; for (const r of reports) for (const a of await sql(`SELECT format, content FROM energy_report_artifacts WHERE revision_id=$1 AND variant='restricted'`, [r.rv])) { out.push(...leaks(a.content)); if (a.format === 'csv' && /savings/i.test(a.content)) out.push('a line about savings in the CSV'); } record('nothing found', JSON.stringify(out)); expect(out).toEqual([]); });
  it('control: the full artifacts hold them', async () => { const n = (await Promise.all(reports.slice(0, 1).map(async (r) => leaks((await sql(`SELECT content FROM energy_report_artifacts WHERE revision_id=$1 AND variant='full' AND format='csv'`, [r.rv]))[0].content)))).flat().length; record('found', String(n)); expect(n).toBeGreaterThan(0); });
  it('the open question of a report is for the people who work on reports, not for its customer', async () => { const a = must(await h.req('GET', `/v1/energy/reports/${reports[2]!.id}`, { as: U.energyMgr }), 200).revisions[0].openQuestions, b = must(await h.req('GET', `/v1/energy/reports/${reports[2]!.id}`, { as: U.harbour }), 200).revisions[0].openQuestions, c = must(await h.req('GET', `/v1/energy/reports/${reports[2]!.id}`, { as: U.tech }), 200).revisions[0].openQuestions; record('staff: one or more; customer and technician: none', JSON.stringify([a, b, c])); expect(a.length).toBeGreaterThan(0); expect([b, c]).toEqual([[], []]); });
  // Finding 25. Older than stage 1: an edit of a facility was recorded, and shown, with its values.
  it('the audit log for a role that may read it and may not see money', async () => {
    const id = 'usr_s2_service'; await sql(`INSERT INTO users (id, email, display_name) VALUES ($1,'s2.service@example.invalid','SYNTHETIC service manager') ON CONFLICT DO NOTHING`, [id]).catch(() => []); const ok = await sql(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_harbour','service_manager') RETURNING user_id`, [id]).catch((e) => String(e)); if (typeof ok === 'string') { record('no tariff', `not tried: ${ok.slice(0, 120)}`); return; }
    const r = await raw('s2.service@example.invalid', 'GET', '/v1/audit-events'); const hits = (r.text.match(/"importTariffMinorPerKwh":\{[^}]*\}/g) ?? []).slice(0, 2); record('no tariff', `status ${r.status}; ${hits.length ? hits.join(' ') : 'no tariff'}`); expect(hits).toEqual([]);
  });
});
