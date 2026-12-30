// Stage 1, second challenge (review of 9d081c9): figures that are materially wrong and shown all the same, and figures that were proven and are
// taken away. Synthetic data only. The truth is computed by hand beside each case; tariffs: import EC$1.00, export credit EC$0.40 per kWh.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const FILE = 'figures';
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
void [at, night, evening];
const OCT = span('2026-10-01', '2026-11-01'), FROM = '2026-10-01', TO = '2026-11-01';
const page = async (id: string, from = FROM, to = TO) => must(await h.req('GET', `/v1/energy/sites/${id}?from=${from}&to=${to}`, { as: U.energyMgr }), 200);
const kpis = async (id: string, from = FROM, to = TO) => must(await h.req('GET', `/v1/energy/sites/${id}/performance?from=${from}&to=${to}`, { as: U.energyMgr }), 200).kpis as Any[];
const says = (s: Any) => `self-consumption ${s.selfConsumption == null ? `— (${s.figureNotes.selfConsumption})` : `${(s.selfConsumption * 100).toFixed(1)} %`}${s.selfConsumption != null && s.figureNotes.selfConsumption ? ` (${s.figureNotes.selfConsumption})` : ''}, savings ${s.estimatedSavings ? `EC$${s.estimatedSavings.amountMinor / 100}` : `— (${s.figureNotes.estimatedSavings})`}`;
/** Not shown, or at most 5 points and 5 % from the truth: far more than any meter needs, so what fails here is materially wrong. */
async function near(id: string, share: number, savings: number, from = FROM, to = TO) {
  const s = await page(id, from, to); record(`${share} % and EC$${savings}, or not shown`, says(s));
  if (s.selfConsumption != null) expect.soft(Math.abs(s.selfConsumption * 100 - share), `self-consumption ${(s.selfConsumption * 100).toFixed(2)} %, in truth ${share} %`).toBeLessThanOrEqual(5);
  if (s.estimatedSavings) expect.soft(Math.abs(s.estimatedSavings.amountMinor / 100 / savings - 1), `savings EC$${s.estimatedSavings.amountMinor / 100}, in truth EC$${savings}`).toBeLessThanOrEqual(0.05);
}

describe('the balance of a day is judged by the energy of the site, not by that of the sun', () => {
  // F03 behind the sun, as in the first round, in a building that uses 12 kWh in every quarter hour: 1,152 kWh a day, of which 3 % are 34.6 kWh. An
  // unknown battery takes 20 kWh at night and sells 16 by day. All 48 kWh of the sun are used on site.
  it('a hotel with a battery that nobody recorded: 16 of 48 kWh are called solar export', async () => {
    const id = await facility(); await bring(id, file(OCT, (_d, k) => (night(k) ? { load: 12, imp: 17 } : sun(k) ? { pv: 1, load: 12, imp: 11, exp: k >= 28 && k < 60 ? 0.5 : 0 } : { load: 12, imp: 12 }), FOUR)); await near(id, 100, 1488);
  });
  // The other way round: the export meter is dead and says 0, while a third of the solar energy is sold.
  it('a hotel whose export meter says zero while 16 of 48 kWh are sold', async () => {
    const id = await facility(); await bring(id, file(OCT, (_d, k) => (sun(k) ? { pv: 1, load: 12, imp: k >= 28 && k < 60 ? 11.5 : 11, exp: 0 } : { load: 12, imp: 12 }), FOUR)); await near(id, 66.67, 1190.4);
  });
  it('control: the same export meter in a building without a large load is found', async () => {
    const id = await facility(); await bring(id, file(OCT, (_d, k) => (sun(k) ? { pv: 1, load: 1, imp: k >= 28 && k < 60 ? 0.5 : 0, exp: 0 } : {}), FOUR)); await near(id, 66.67, 1190.4);
  });
  // 1.5 kWp: 4.8 kWh a day. The fixed 1.5 kWh of a day are a third of it. The battery takes 1.08 kWh at night and sells 0.96 in the evening.
  it('a small house with a battery that nobody recorded: 0.96 of 4.8 kWh are called solar export', async () => {
    const id = await facility({ dcKwp: 1.5 }); await bring(id, file(OCT, (_d, k) => (night(k) ? { imp: 0.27 } : sun(k) ? { pv: 0.1, load: 0.1 } : evening(k) ? { exp: 0.24 } : {}), FOUR)); await near(id, 100, 148.8);
  });
  // Without a consumption meter nothing can be compared. Most installations have only these three channels.
  it('judgement: only generation, import and export, the battery sells by day: no word that nothing could be checked', async () => {
    const id = await facility(); await bring(id, file(OCT, (_d, k) => (night(k) ? { imp: 5 } : sun(k) ? { pv: 1, exp: k >= 28 && k < 60 ? 0.5 : 0 } : {}), ['pv', 'imp', 'exp'])); const s = await page(id); record('100 %, not shown, or shown with a remark that consumption is missing for a check', says(s));
    expect(s.selfConsumption == null || /consumption|check|compare/.test(s.figureNotes.selfConsumption ?? '')).toBe(true);
  });
});

describe('energy that one meter shows and the other has lost', () => {
  // Two quarter hours at noon: 10 kWh each, 9 of them sold. The generation was not read there, the export was. In truth 66 kWh and 18 sold.
  it.each([[2, 100 * 48 / 66], [4, 100 * 48 / 84]])('%i quarter hours a day without a generation reading, in which the export meter counted 9 kWh each', async (n, share) => {
    const id = await facility(), gap = (k: number) => k >= 48 && k < 48 + n; await bring(id, file(OCT, (_d, k) => (gap(k) ? { pv: '', exp: 9 } : sun(k) ? { pv: 1, exp: 0 } : {}), ['pv', 'exp']));
    const s = await page(id); record(`${share.toFixed(1)} %, or not shown`, `${says(s)}; export on the same page ${s.gridExportKwh} kWh of ${s.generationKwh} generated`); if (s.selfConsumption != null) expect(Math.abs(s.selfConsumption * 100 - share)).toBeLessThanOrEqual(5);
  });
  // 20 kWh into the battery every night and 16 out: 80 %. On every second day the first quarter hour of the charge was not read.
  it('the efficiency of a battery with 4 of 32 charging quarter hours missing', async () => {
    const id = await facility(); await battery(id); await bring(id, file(span('2026-10-24', '2026-11-01'), (d, k) => (night(k) ? { imp: 5, bch: k === 0 && Number(d.slice(-2)) % 2 ? '' : 5 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {})));
    const b = (await kpis(id, '2026-10-24')).find((k) => k.id === 'battery_round_trip'); record('80 %, or not shown', `${b.value} % ("${b.note ?? ''}")`); if (b.value != null) expect(Math.abs(b.value - 80)).toBeLessThanOrEqual(5);
  });
});

describe('a battery comes, and goes', () => {
  const proven = async (id: string, from = FROM, to = TO) => { const s = await page(id, from, to); record('65 % and EC$2351.04, as before the battery', says(s)); expect(s.selfConsumption).toBeCloseTo(0.65, 3); expect(s.estimatedSavings?.amountMinor).toBe(235_104); };
  it('control: October without a battery', async () => { const id = await facility(); await bring(id, file(OCT, ORDINARY, FOUR)); await proven(id); });
  it('a battery that is installed on 15 November takes nothing from October', async () => { const id = await facility(); await bring(id, file(OCT, ORDINARY, FOUR)); await battery(id, { installedOn: '2026-11-15' }); await proven(id); });
  it('control: a battery that was taken out on 20 September takes nothing from October', async () => { const id = await facility(); await bring(id, file(OCT, ORDINARY, FOUR)); const b = await battery(id, { installedOn: '2025-01-01' }); await sql(`UPDATE energy_devices SET decommissioned_on='2026-09-20', status='decommissioned' WHERE id=$1`, [b]); await proven(id); });
  // 20 days without a battery (65 %), 11 with one that the grid charges, every channel read (100 %): 1,776 of 2,448 kWh, EC$2,044.80.
  it('judgement: a battery installed on 21 October and read from then on: everything is known, and nothing is shown', async () => {
    const id = await facility(); await bring(id, file(OCT.slice(0, 20), ORDINARY, FOUR)); await bring(id, file(OCT.slice(20), (_d, k) => (night(k) ? { imp: 5, bch: 5 } : sun(k) ? { pv: 1, load: 1 } : evening(k) ? { exp: 4, bdis: 4 } : {}))); await battery(id, { installedOn: '2026-10-21' });
    const s = await page(id); record('72.5 % and EC$2044.80, or a reason that names the day of the installation', says(s)); expect(s.selfConsumption != null ? Math.abs(s.selfConsumption - 1776 / 2448) < 0.005 : /install|21 Oct|before the battery/.test(s.figureNotes.selfConsumption)).toBe(true);
  });
});

describe('sums and nights', () => {
  it('the bill of a portfolio does not take in a part of a facility without a word', async () => {
    const id = await facility(); await bring(id, file(OCT.slice(14), ORDINARY, FOUR)); // 17 of 31 days: a partial amount, EC$1,289.28
    const list = must(await h.req('GET', `/v1/energy/sites?from=${FROM}&to=${TO}`, { as: U.energyMgr }), 200), s = list.data.find((x: Any) => x.id === id), sum = (skip: string | null) => list.data.filter((x: Any) => x.id !== skip && x.lifecycle !== 'planned' && !x.partialFigures.includes(x.solarEvidence?.battery ? 'systemSavings' : 'estimatedSavings')).reduce((a: number, x: Any) => a + ((x.solarEvidence?.battery ? x.systemSavings : x.estimatedSavings)?.amountMinor ?? 0), 0);
    record('left out of the sum, or the sum is called partial', `facility: ${says(s)}; portfolio ${JSON.stringify({ billChange: list.portfolio.billChange?.amountMinor, reporting: list.portfolio.billChangeSitesReporting, sites: list.portfolio.billChangeSites })}, sum with it ${sum(null)}, without ${sum(id)}`);
    expect(s.figureNotes.estimatedSavings).toMatch(/covers 17 of 31 days/); // The demonstration has a second facility with a part of the period only (the cold store, 748 of 1,488 quarter hours): it is left out for the same reason.
    expect(s.partialFigures).toEqual(['estimatedSavings']); expect(list.portfolio.billChange?.amountMinor ?? 0).toBe(sum(id)); expect(sum(null)).toBe(sum(id)); expect(list.portfolio.billChangeSitesReporting).toBeLessThan(list.portfolio.billChangeSites);
  });
  // New York in June: the sun sets at 20:30 on the clock. 56 kWh, of which the last two hours were not read. The import shows that the panels worked.
  it('generation after 18:00 that was not read is not counted as zero (America/New_York, June)', async () => {
    const id = await facility(); await sql(`UPDATE energy_sites SET timezone='America/New_York' WHERE id=$1`, [id]); await bring(id, file(span('2026-06-01', '2026-06-08'), (_d, k) => (sun(k) ? { pv: 1, load: 1 } : k >= 72 && k < 80 ? { pv: '', load: 1, imp: 0 } : {}), FOUR));
    const g = (await kpis(id, '2026-06-01', '2026-06-08')).find((k) => k.id === 'generation'); record('392 kWh, or 336 kWh with a remark', `${g.value} kWh ("${g.note ?? ''}")`); expect(g.value === 392 || !!g.note).toBe(true);
  });
  // The generation is read before the inverter (4 % more than arrives), the rest behind it. The three meters are right.
  it('judgement: a plant whose generation is read on the DC side is told that its meters contradict each other', async () => {
    const id = await facility(); await bring(id, file(OCT, (_d, k) => (sun(k) ? { pv: 2.09, load: 1.5, exp: 0.7, imp: 0.2 } : { load: 0.25, imp: 0.25 }), FOUR)); const s = await page(id); record('about 65 %', says(s)); expect(s.selfConsumption).not.toBeNull();
  });
});
