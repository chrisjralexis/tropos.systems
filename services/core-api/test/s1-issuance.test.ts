// Stage 1: what is printed in an issued document, read from the stored artifact and compared with values worked out by hand, and which revisions may
// become one. The earlier suites checked that a figure was there; halving every percentage and dividing kilograms by 100 instead of 1,000 went
// unnoticed. Here every number of the table is compared, in the web page and in the CSV.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canonical, restrictSnapshot } from '../src/modules/energy-reports';
import { runScheduledReports } from '../src/modules/maintenance';
import { U } from './helpers';
import { ALL, bench, cell, day, daylight, plain, printed, type Channels } from './s1-site';

let b: Awaited<ReturnType<typeof bench>>;
beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const FOUR = ['generation', 'consumption', 'grid_import', 'grid_export'] as const;
/** By day 20 kWh generated in a quarter hour, 13 used, 7 exported; by night 2 used and bought. Worked by hand:
 *  generation 960, export 336, used on site 624 (65 %), consumption 624 + 96 = 720, import 96; savings 624 × 1.00 + 336 × 0.40 = EC$ 758.40. */
const ordinary = (h: number): Channels => (daylight(h) ? { generation: 20, consumption: 13, grid_export: 7 } : { consumption: 2, grid_import: 2 });
const ORDINARY = day([...FOUR], ordinary);
/** F03: the grid charges the battery at night, the sun serves the building, the battery is exported in the evening. */
const F03 = day([...ALL], (h) => (h < 1 ? { grid_import: 5, battery_charge: 5 } : daylight(h) ? { generation: 1, consumption: 1 } : h >= 19 && h < 20 ? { battery_discharge: 4, grid_export: 4 } : {}));
/** F04: the only energy of the day is at 12:00, and its export was not read. */
const F04 = (exp: number | null) => day([...FOUR], (h) => (h === 12 ? { generation: 10, consumption: 10, grid_export: exp } : {}));
const withFile = async (csv: string, o: Parameters<typeof b.site>[0] = { confirmed: true }) => { const id = await b.site(o); expect((await b.send(id, csv)).status).toBe(200); return id; };
const artifacts = async (rv: string) => Object.fromEntries((await b.sys('SELECT variant, format, content, sha256 FROM energy_report_artifacts WHERE revision_id=$1', [rv])).map((a) => [`${a.variant}.${a.format}`, a])) as Record<'full.html' | 'full.csv' | 'restricted.html' | 'restricted.csv', { content: string; sha256: string }>;
const problem = (r: { status: number; json: any }) => `${r.status}: ${r.json?.error?.message ?? ''}`;

describe('the numbers of an issued document', () => {
  let html: string, csv: string, rv: string, factor: number;
  beforeAll(async () => { const id = await withFile(ORDINARY); ({ html, csv, rv } = await b.issue(id)); factor = (await b.kpis(id)).$.emissionFactor.kgPerKwh; });
  it('energy, percentages and money are those worked out by hand, at their scale', () => {
    const value = (name: string) => printed(html, name)?.value;
    expect(value('Generation')).toBe('960 kWh'); expect(value('Specific yield')).toBe('19.2 kWh/kWp'); expect(value('Grid export')).toBe('336 kWh'); expect(value('Grid import')).toBe('96 kWh');
    expect(value('Self-consumption')).toBe('65.0%'); expect(value('Readings received')).toBe('100.0%'); expect(value('Plant availability (data-based)')).toBe('100.0%');
    expect(value('Estimated savings from solar energy')).toMatch(/^EC\$\s?758\.40$/); expect(value('Peak demand (15-min average)')).toBe('52 kW');
    expect(cell(csv, 'self_consumption')?.[0]).toBe('0.6500'); expect(cell(csv, 'generation_kwh')?.[0]).toBe('960.000');
    const kpi = (id: string) => csv.split('\r\n').map((l) => l.split(',')).filter((l) => l[0] === id && l.length > 4).at(-1)!; // the table of indicators
    expect(kpi('self_consumption').slice(1, 4)).toEqual(['65', '%', 'calculated']); expect(kpi('estimated_savings').slice(1, 4)).toEqual(['75840', 'currency', 'estimated']); expect(kpi('generation').slice(1, 4)).toEqual(['960', 'kWh', 'reported']);
  });
  it('avoided emissions are kilograms in the CSV and tonnes on the page', () => {
    const kg = Math.round(960 * factor), t = (kg / 1000).toFixed(2); expect(kg).toBeGreaterThan(100);
    expect(printed(html, 'Avoided emissions')?.value).toBe(`${t} t CO₂`); expect(plain(html)).toContain(`Avoided CO₂ (est.) ${t} t`); expect(plain(html)).toContain(`Estimated avoided emissions: ${t} t CO₂`);
    expect(csv.split('\r\n').map((l) => l.split(',')).find((l) => l[0] === 'avoided_emissions')?.slice(1, 4)).toEqual([String(kg), 'kg CO₂', 'estimated']);
    expect(plain(html)).toMatch(/factor is versioned and under verification.*not a certified emission reduction/);
  });
  it('the dates are the local days, the source of each figure is named, and what is not known is a dash with its reason', () => {
    const text = plain(html); expect(text).toContain('Reporting period 31 Oct 2026 to 31 Oct 2026 inclusive (America/Grenada)'); expect(cell(csv, 'period_first_day')).toEqual(['2026-10-31']); expect(cell(csv, 'period_last_day')).toEqual(['2026-10-31']);
    expect(printed(html, 'Generation')?.source).toBe('Reported'); expect(printed(html, 'Self-consumption')?.source).toBe('Calculated'); expect(printed(html, 'Estimated savings from solar energy')?.source).toBe('Estimated');
    expect(printed(html, 'Performance ratio')).toEqual({ value: '—', source: 'Not available', method: 'Not shown: needs measured plane-of-array irradiance for the whole period.' });
    expect(printed(html, 'Inverter availability')?.value).toBe('—'); expect(printed(html, 'Faults')?.value).toBe('—'); expect(text).toContain('Alarms by severity: not known'); expect(text).not.toMatch(/Critical 0 · Major 0/);
    expect(text).toContain('methodology tropos.energy.v2'); expect(cell(csv, 'methodology')).toEqual(['tropos.energy.v2']); expect(text).toContain('A reading was received for every quarter hour of the day.');
  });
  it('the variant for people who may not see money has no amount, no tariff and no remark about either; every other figure is the same', async () => {
    const a = await artifacts(rv);
    for (const f of ['restricted.html', 'restricted.csv'] as const) { expect(a[f].content).not.toMatch(/EC\$|758[.,]?40|75840|per kWh|placeholders|Financial assumptions|minor currency/i); expect(a[f].sha256).toBe(createHash('sha256').update(a[f].content).digest('hex')); }
    expect(printed(a['restricted.html'].content, 'Estimated savings from solar energy')).toMatchObject({ value: '—', source: 'Not shared with your role' });
    for (const name of ['Generation', 'Self-consumption', 'Avoided emissions', 'Readings received']) expect(printed(a['restricted.html'].content, name)).toEqual(printed(a['full.html'].content, name));
  });
});

describe('F03 and F04 in an issued document', () => {
  it('F03: 100 %, EC$ 48.00 from the sun, EC$ 34.40 on the bill, each with its name; the restricted variant has neither', async () => {
    const { html, csv, rv } = await b.issue(await withFile(F03, { battery: true, confirmed: true }));
    expect(printed(html, 'Self-consumption')?.value).toBe('100.0%'); expect(printed(html, 'Estimated savings from solar energy')?.value).toMatch(/48\.00$/); expect(printed(html, 'Estimated change of the bill, solar and battery')?.value).toMatch(/34\.40$/);
    expect(plain(html)).toContain('The two are different figures and are not added.'); expect(cell(csv, 'self_sufficiency')?.[0]).toBe('1.0000'); expect(html + csv).not.toMatch(/66\.7|66\.67|58\.33|38\.40/);
    const a = await artifacts(rv); for (const f of ['restricted.html', 'restricted.csv'] as const) expect(a[f].content).not.toMatch(/48\.00(?!0)|34\.40|,4800,|,3440,|EC\$/); expect(a['restricted.csv'].content).not.toContain('system_savings');
  });
  it('F04: no amount and no share, with what is missing and of how much; 100 % received is not called complete', async () => {
    const { html, csv } = await b.issue(await withFile(F04(null)));
    for (const name of ['Self-consumption', 'Estimated savings from solar energy']) { const x = printed(html, name)!; expect(x.value).toBe('—'); expect(x.source).toBe('Not available'); expect(x.method).toMatch(/^Not shown: needs grid export .*read for 0% of the solar energy \(needs 95%\)/); }
    expect(html).not.toMatch(/EC\$\s?0\.00/); expect(plain(html)).toMatch(/Solar energy with a reading of the export beside it 0 kWh 10 kWh 0%/); expect(plain(html)).toMatch(/Grid export 95 96 98\.9%/); expect(plain(html)).toContain('0 of 1 days were complete; 1 had gaps or was partial');
    expect(printed(html, 'Grid export')?.method).toMatch(/Not read in quarter hours with 100% of the energy that could have been exported/); expect(printed(html, 'Readings received')?.value).toBe('100.0%');
    expect(csv).toContain('estimated_savings,,currency,unavailable,'); expect(csv).toMatch(/estimated_savings,.*,energy_not_supported/); expect(csv).toContain('supported_solar_energy,0.000,10.000,kWh'); expect(csv).toContain('2026-10-31,10.000,10.000,no');
  });
  it('F04 with a measured zero: EC$ 10.00', async () => { const { html } = await b.issue(await withFile(F04(0))); expect(printed(html, 'Estimated savings from solar energy')?.value).toMatch(/^EC\$\s?10\.00$/); expect(printed(html, 'Self-consumption')?.value).toBe('100.0%'); });
  it('a partial amount is called partial and says what it covers', async () => {
    const { html, csv } = await b.issue(await withFile(day([...FOUR], (h) => (h >= 12 && h < 13.5 ? { ...ordinary(h), generation: null } : ordinary(h)))));
    expect(printed(html, 'Estimated savings from solar energy')?.method).toContain('Covers 42 of the 48 quarter hours between 06:00 and 18:00. What is missing is not in this figure.'); expect(csv).toMatch(/estimated_savings,\d+,.*,partial/); expect(printed(html, 'Self-consumption')?.value).toBe('—');
  });
});

describe('only what the evidence still supports goes to a customer', () => {
  const HALF = day([...FOUR], (h) => (daylight(h) ? { generation: 10, consumption: 3, grid_export: 7 } : { consumption: 2, grid_import: 2 }));
  it.each(['submit', 'approve', 'issue'] as const)('readings that were corrected before "%s" stop it, say what is different, and leave no half step behind', async (at) => {
    const id = await withFile(ORDINARY), rv = await b.draft(id), state = async () => (await b.sys('SELECT state FROM energy_report_revisions WHERE id=$1', [rv]))[0].state;
    if (at !== 'submit') b.ok(await b.step(rv, 'submit')); if (at === 'issue') b.ok(await b.approve(rv));
    const before = await state(); expect((await b.send(id, HALF)).json.corrected).toBe(48);
    const r = at === 'approve' ? await b.approve(rv) : await b.step(rv, at); expect(r.status, problem(r)).toBe(409);
    expect(r.json.error.message).toMatch(/readings or the settings behind it have changed since\. Different now: Generation, /); expect(r.json.error.message).toMatch(at === 'submit' ? /Regenerate the draft/ : at === 'approve' ? /Return it to the preparer/ : /Withdraw this revision and start a corrected one/);
    expect(await state()).toBe(before); expect(await b.sys('SELECT 1 FROM energy_report_artifacts WHERE revision_id=$1', [rv])).toHaveLength(0);
    // The way on works: a draft is made again, and the new figures are issued.
    if (at === 'approve') b.ok(await b.step(rv, 'decision', U.reviewer, { decision: 'changes_requested', note: 'New readings.' }));
    if (at !== 'issue') { b.ok(await b.step(rv, 'regenerate')); b.ok(await b.step(rv, 'submit')); b.ok(await b.approve(rv)); b.ok(await b.step(rv, 'issue')); expect(printed(await b.document(rv, 'html'), 'Generation')?.value).toBe('480 kWh'); }
  });
  it('the same file once more, or readings of another day, do not stop a report', async () => {
    const id = await withFile(ORDINARY), rv = await b.draft(id); b.ok(await b.step(rv, 'submit')); b.ok(await b.approve(rv));
    expect((await b.send(id, ORDINARY)).json.unchanged).toBe(96); expect((await b.send(id, ORDINARY.replaceAll('2026-10-31', '2026-10-15'))).status).toBe(200); b.ok(await b.step(rv, 'issue'));
  });
  it('a changed tariff stops it: the amount is no longer that of the facility', async () => {
    const id = await withFile(ORDINARY), rv = await b.draft(id); b.ok(await b.step(rv, 'submit')); b.ok(await b.h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 90 } }));
    const r = await b.approve(rv); expect(r.status, problem(r)).toBe(409); expect(r.json.error.message).toMatch(/Tariffs/);
  });
  it('an approved revision of the earlier method is not issued, and the message names the method', async () => {
    const id = await withFile(ORDINARY), rv = await b.draft(id), s = (await b.sys('SELECT snapshot FROM energy_report_revisions WHERE id=$1', [rv]))[0].snapshot, old = { ...s, methodology: 'tropos.energy.v1' }, sha = (x: unknown) => createHash('sha256').update(canonical(x)).digest('hex');
    await b.sys('UPDATE energy_report_revisions SET snapshot=$2::jsonb, content_sha256=$3, content_sha256_restricted=$4 WHERE id=$1', [rv, JSON.stringify(old), sha(old), sha(restrictSnapshot(old))]);
    const r = await b.step(rv, 'submit'); expect(r.status).toBe(409); expect(r.json.error.message).toMatch(/earlier method of calculation \(tropos\.energy\.v1; now tropos\.energy\.v2\).*Regenerate the draft/); b.ok(await b.step(rv, 'regenerate')); b.ok(await b.step(rv, 'submit'));
  });
  it('a draft that a schedule prepared goes the same way', async () => {
    const id = await withFile(ORDINARY);
    const plan = b.ok(await b.h.req('POST', '/v1/reports/schedules', { as: U.energyMgr, body: { energySiteId: id, cadence: 'monthly' } })); await b.sys(`UPDATE report_schedules SET next_run_on='2026-11-01' WHERE id=$1`, [plan.id]);
    expect(await runScheduledReports(b.h.deps)).toBeGreaterThan(0);
    const rv = (await b.sys(`SELECT v.id FROM energy_report_revisions v JOIN energy_reports e ON e.id=v.report_id WHERE e.energy_site_id=$1 AND e.period_from='2026-10-01'`, [id]))[0].id; expect((await b.send(id, HALF)).status).toBe(200);
    const r = await b.step(rv, 'submit'); expect(r.status, problem(r)).toBe(409); expect(r.json.error.message).toMatch(/have changed since/);
  });
  it('an issued document stays what it was, byte for byte, when its readings change; the correction is a new revision', async () => {
    const id = await withFile(ORDINARY), { rv, html, csv } = await b.issue(id), before = await artifacts(rv); expect((await b.send(id, HALF)).status).toBe(200);
    expect(await b.document(rv, 'html')).toBe(html); expect(await b.document(rv, 'csv')).toBe(csv); expect(await artifacts(rv)).toEqual(before);
    const rep = (await b.sys('SELECT report_id FROM energy_report_revisions WHERE id=$1', [rv]))[0].report_id, next = b.ok(await b.h.req('POST', `/v1/energy/reports/${rep}/revisions`, { as: U.energyMgr, body: { reason: 'Corrected readings of the installer.' } })).id;
    b.ok(await b.step(next, 'submit')); b.ok(await b.approve(next)); b.ok(await b.step(next, 'issue')); expect(printed(await b.document(next, 'html'), 'Generation')?.value).toBe('480 kWh'); expect(await artifacts(rv)).toEqual(before);
  });
  it('readings that contradict each other are approved only with a note of what was checked', async () => {
    const id = await withFile(day([...FOUR], (h) => (daylight(h) ? { generation: 1, consumption: 1, grid_export: 1 } : {}))), rv = await b.draft(id); b.ok(await b.step(rv, 'submit'));
    const refused = await b.approve(rv); expect(refused.status, problem(refused)).toBe(422); expect(refused.json.error.message).toMatch(/open question: the readings contradict each other.*Say in a note what was checked/);
    const detail = b.ok(await b.h.req('GET', `/v1/energy/reports/${(await b.sys('SELECT report_id FROM energy_report_revisions WHERE id=$1', [rv]))[0].report_id}`, { as: U.reviewer })); expect(detail.revisions[0].openQuestions).toHaveLength(1);
    const seen = await b.raw('GET', `/v1/energy/report-revisions/${rv}/document`, U.reviewer), sha = seen.headers.get('x-report-material-sha256');
    b.ok(await b.step(rv, 'decision', U.reviewer, { decision: 'approved', reviewedSha256: sha, note: 'Export meter counts both directions; exchange ordered. The amounts stay out.' })); b.ok(await b.step(rv, 'issue'));
    const html = await b.document(rv, 'html'); expect(printed(html, 'Self-consumption')).toMatchObject({ value: '—' }); expect(printed(html, 'Estimated savings from solar energy')).toMatchObject({ value: '—' }); expect(printed(html, 'Generation')?.value).toBe('48 kWh');
  });
  it('another organisation finds neither the revision nor its reasons', async () => { const id = await withFile(ORDINARY), rv = await b.draft(id); for (const what of ['submit', 'issue']) expect((await b.step(rv, what, U.greenOp)).status).toBe(404); expect((await b.raw('GET', `/v1/energy/report-revisions/${rv}/document`, U.greenOp)).status).toBe(404); });
});
