// C.10.8 (§8): the first pilot, rehearsed from the contract to the closed report with SYNTHETIC customers, people, facilities and readings.
// It proves that the software carries the procedure of docs/qa/c9r-energy-pilot-pack.md. It is not a pilot and validates no installation.
//
// Two customers and a service provider, entitlements enforced as in staging. Customer A: a roof commissioned in Tropos, an older one with an
// outage and a late file, a planned one. Customer B: a meter that was reset, an inverter that was exchanged, a technician of another
// company, a disputed report. Two reporting months (November and December 2026) and fourteen days against an independent reference.
// PILOT_OUT=<dir> writes the exports, the comparison and a summary.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { COMMISSIONING_ITEMS } from '../src/modules/energy-commissioning';
import { ackReport, approveReport, harness, U } from './helpers';
// @ts-expect-error a plain script without types
import { parseCsv, reconcile, record, sentence } from '../../../scripts/pilot-reconcile.mjs';

let h: Awaited<ReturnType<typeof harness>>, app: ReturnType<typeof createApp>;
const A = 'ten_c108_a', B = 'ten_c108_b', P = 'ten_c108_provider', A1 = 'esite_c108_a1', A2 = 'esite_c108_a2', A3 = 'esite_c108_a3', B1 = 'esite_c108_b1', ZONE = 'America/Grenada';
const mail = (w: string) => `c108.${w}@example.invalid`, facts: Record<string, unknown> = {};
const post = (as: string, p: string, body: unknown = {}) => h.req('POST', p, { as, body }), get = async (as: string, p: string) => (await h.req('GET', p, { as })).json;
const ok = <T extends { status: number; json: any }>(r: T, status = 200) => { expect(r.status, JSON.stringify(r.json)).toBe(status); return r.json; };
const raw = async (as: string, method: string, p: string, body?: string, type = 'text/csv', headers: Record<string, string> = {}) => { const r = await app.request(p, { method, headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': type, ...headers }, body }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const at = (iso: string) => h.advance(Date.parse(iso) - h.deps.now().getTime());

// ── the synthetic weather: every day its own total, the same for whoever measures it ──
const days = (from: string, to: string) => { const out: string[] = []; for (let t = Date.parse(from); t < Date.parse(to); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
const sun = (d: string) => 0.62 + 0.38 * Math.abs(Math.sin(Date.parse(d) / 86_400_000 * 1.7)); // 62 to 100 % of a clear day
const shape = (i: number) => (i < 24 || i >= 72 ? 0 : Math.sin(((i - 24 + 0.5) / 48) * Math.PI)), SHAPE = Array.from({ length: 96 }, (_, i) => shape(i)).reduce((a, x) => a + x, 0);
const kwh = (kwp: number, d: string, i: number) => Math.round((kwp * 4.6 * sun(d) * shape(i) / SHAPE) * 1000) / 1000, total = (kwp: number, d: string) => Array.from({ length: 96 }, (_, i) => kwh(kwp, d, i)).reduce((a, x) => a + x, 0);
const clock = (i: number) => `${String(i >> 2).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`;
const csv = (kwp: number, list: string[], skip: (d: string, i: number) => boolean = () => false) => ['Timestamp,Generation (kWh)', ...list.flatMap((d) => Array.from({ length: 96 }, (_, i) => (skip(d, i) ? null : `${d} ${clock(i)},${kwh(kwp, d, i)}`))).filter(Boolean)].join('\n') + '\n';
/** As the app does it: check the file, read what it says, import exactly this file. */
async function bring(as: string, site: string, text: string, q = '') {
  const dry = JSON.parse((await raw(as, 'POST', `/v1/energy/sites/${site}/import?dryRun=1${q}`, text)).text); expect(dry.report.errors, JSON.stringify(dry.report.errors)).toEqual([]);
  const r = JSON.parse((await raw(as, 'POST', `/v1/energy/sites/${site}/import?confirm=${dry.validationToken}${q}`, text)).text); return { ...r, warnings: dry.report.warnings.map((w: any) => w.code) };
}
async function join(admin: string, tenantId: string, who: string, role: string) { const inv = ok(await post(admin, '/v1/invitations', { tenantId, email: mail(who), role }), 201); ok(await h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: `SYNTHETIC ${who}` } }), 201); return mail(who); }
async function customer(id: string, name: string, who: string, products = ['energy']) {
  const org = ok(await post(U.admin, '/v1/tenants', { id, name: `SYNTHETIC ${name}`, kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products, adminEmail: mail(who) }), 201);
  ok(await h.req('POST', '/v1/invitations/accept', { body: { token: org.adminInvitation.token, displayName: `SYNTHETIC ${who}` } }), 201);
  ok(await post(U.admin, '/v1/platform/subscriptions', { tenantId: id, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 3, asset: 10, user: 10 }, reason: 'SYNTHETIC pilot rehearsal' }), 201); return mail(who);
}
const site = (as: string, tenantId: string, id: string, name: string, dcKwp: number) => post(as, '/v1/energy/sites', { tenantId, portfolio: 'Pilot', id, name: `SYNTHETIC ${name}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp, acKw: dcKwp * 0.9 });
const checklist = () => COMMISSIONING_ITEMS.map((i) => ({ key: i.key, result: i.key === 'battery_safety' ? 'not_applicable' : 'pass' }));
/** A date of service from before Tropos: one person states it, another confirms it. */
async function inServiceSince(manager: string, second: string, id: string, date: string) { const l = ok(await post(manager, `/v1/energy/sites/${id}/legacy-commissioning`, { inServiceOn: date, statement: 'SYNTHETIC: in operation before Tropos, shown by the utility connection letter.' }), 201); expect((await post(manager, `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' })).status).toBeGreaterThanOrEqual(400); ok(await post(second, `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' })); }
/** Draft, submission, approval by a second person, issue. Returns the revision. */
async function issue(manager: string, reviewer: string, id: string, from: string, to: string) { const d = ok(await post(manager, `/v1/energy/sites/${id}/reports`, { kind: 'performance', from, to }), 201); await release(manager, reviewer, d.revisionId); return d; }
async function release(manager: string, reviewer: string, rv: string) { ok(await post(manager, `/v1/energy/report-revisions/${rv}/submit`)); expect((await approveReport(h, rv, manager)).status).toBe(403); ok(await approveReport(h, rv, reviewer)); ok(await post(manager, `/v1/energy/report-revisions/${rv}/issue`)); }
const paper = async (as: string, rv: string) => { const r = await raw(as, 'GET', `/v1/energy/report-revisions/${rv}/document?format=csv`); expect(r.status).toBe(200); return r.text; };
const generation = async (as: string, id: string, from: string, to: string) => (await get(as, `/v1/energy/sites/${id}/performance?from=${from}&to=${to}`)).kpis.find((k: any) => k.id === 'generation')?.value;

let a: Record<'admin' | 'manager' | 'reviewer' | 'owner', string>, b: typeof a, p: Record<'service' | 'supervisor' | 'tech', string>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce', AUTH_RATE_LIMIT_PER_MIN: '500' }); app = createApp(h.deps, h.svc); at('2027-01-05T14:00:00Z'); });
afterAll(async () => {
  if (process.env.PILOT_OUT) { mkdirSync(process.env.PILOT_OUT, { recursive: true }); writeFileSync(path.join(process.env.PILOT_OUT, 'summary.json'), JSON.stringify(facts, null, 1)); }
  await h.close();
});
const keep = (name: string, text: string) => { if (process.env.PILOT_OUT) { mkdirSync(process.env.PILOT_OUT, { recursive: true }); writeFileSync(path.join(process.env.PILOT_OUT, name), text); } };

describe('the first pilot, rehearsed (synthetic)', () => {
  it('1 · two customers and a service provider, each with its own people', async () => {
    const people = async (id: string, name: string, k: string) => { const admin = await customer(id, name, `${k}.admin`); return { admin, manager: await join(admin, id, `${k}.manager`, 'energy_manager'), reviewer: await join(admin, id, `${k}.reviewer`, 'energy_manager'), owner: await join(admin, id, `${k}.owner`, 'energy_owner') }; };
    a = await people(A, 'cooperative', 'a'); b = await people(B, 'hotel', 'b');
    const admin = await customer(P, 'service provider', 'p.admin', ['energy', 'operations']); p = { service: await join(admin, P, 'p.service', 'service_manager'), supervisor: await join(admin, P, 'p.supervisor', 'field_supervisor'), tech: await join(admin, P, 'p.tech', 'field_technician') };
    for (const [t, id, name, kwp] of [[a, A1, 'market roof', 60], [a, A2, 'cold store roof', 40], [a, A3, 'school roof', 30], [b, B1, 'hotel roof', 80]] as const) ok(await site(t.manager, t === a ? A : B, id, name, kwp), 201);
    expect((await site(a.manager, A, 'esite_c108_a4', 'one too many', 10)).status).toBeGreaterThanOrEqual(400); // three facilities are licensed
  });

  it('2 · service: commissioned with a checklist by two people, stated for an older roof, and nothing for a planned one', async () => {
    const rec = ok(await post(a.manager, `/v1/energy/sites/${A1}/commissioning`, { items: checklist() }), 201); ok(await post(a.manager, `/v1/energy/commissioning/${rec.id}/submit`));
    expect(ok(await post(a.owner, `/v1/energy/commissioning/${rec.id}/decision`, { decision: 'accepted', operationalAcceptanceDate: '2026-10-15' })).commissioningDateSet).toBe(true);
    await inServiceSince(a.manager, a.owner, A2, '2025-03-01'); await inServiceSince(b.manager, b.owner, B1, '2024-08-01');
    const life = (await get(a.manager, '/v1/energy/sites')).data; expect(Object.fromEntries(life.map((s: any) => [s.id, s.lifecycle]))).toEqual({ [A1]: 'operating', [A2]: 'operating', [A3]: 'planned' });
  });

  it('3 · readings: monthly files, a gap, hourly values, a file sent twice, a planned roof', async () => {
    const nov = days('2026-11-01', '2026-12-01'), dec = days('2026-12-01', '2027-01-01'), gap = (d: string) => d >= '2026-11-11' && d <= '2026-11-13';
    // A1 misses two hours on 9 December, and its portal was away on the 15th: see step 6.
    const lost = (d: string, i: number) => d === '2026-12-09' && i >= 44 && i < 52;
    expect((await bring(a.manager, A1, csv(60, nov))).written).toBe(30 * 96); expect((await bring(a.manager, A1, csv(60, dec, lost))).written).toBe(31 * 96 - 8);
    const before = await generation(a.manager, A1, '2026-11-01', '2026-12-01'), again = await bring(a.manager, A1, csv(60, nov)); expect([again.written, again.corrected, again.unchanged]).toEqual([0, 0, 30 * 96]); expect(await generation(a.manager, A1, '2026-11-01', '2026-12-01')).toBe(before);
    expect(before).toBeCloseTo(nov.reduce((x, d) => x + total(60, d), 0), 0);
    // A bill does not follow the calendar: 18 November to 17 December, across two files and with the two lost hours.
    const bill = days('2026-11-18', '2026-12-18'); expect(await generation(a.manager, A1, '2026-11-18', '2026-12-18')).toBeCloseTo(bill.reduce((x, d) => x + Array.from({ length: 96 }, (_, i) => (lost(d, i) ? 0 : kwh(60, d, i))).reduce((y, v) => y + v, 0), 0), 0);
    // A2 sends hourly values; three days in November do not exist, and the last ten days of December come later (step 7).
    const hourly = (list: string[]) => ['timestamp,generation_kwh', ...list.flatMap((d) => Array.from({ length: 24 }, (_, x) => `${d} ${String(x).padStart(2, '0')}:00,${(Math.round([0, 1, 2, 3].reduce((s, k) => s + kwh(40, d, x * 4 + k), 0) * 1000) / 1000)}`))].join('\n') + '\n';
    await bring(a.manager, A2, hourly(nov.filter((d) => !gap(d))), '&interval=60'); await bring(a.manager, A2, hourly(dec.filter((d) => d < '2026-12-22')), '&interval=60');
    const s = (await get(a.manager, '/v1/energy/sites?from=2026-11-01&to=2026-12-01')).data.find((x: any) => x.id === A2); expect(s.dataCompleteness).toBeCloseTo(27 / 30, 3); expect(s.provenance.generation).toBe('calculated'); // hours, cut into quarters
    // A3 is planned: somebody imports the readings of a neighbour by mistake.
    const wrong = await bring(a.manager, A3, csv(30, ['2026-12-01'])); expect(wrong.warnings).toEqual(['not_in_service']);
    const after = await get(a.owner, '/v1/energy/sites?from=2026-12-01&to=2027-01-01'); expect(after.data.find((x: any) => x.id === A3)).toMatchObject({ lifecycle: 'planned', generationKwh: null, avoidedKgCo2: null }); expect(after.portfolio.generationSitesReporting).toBe(2);
    facts.readings = { A1: { november: before, december: await generation(a.manager, A1, '2026-12-01', '2027-01-01') }, A2completenessNovember: s.dataCompleteness, sameFileTwice: { written: again.written, corrected: again.corrected, unchanged: again.unchanged } };
  });

  it('4 · customer B: a meter register that starts again at zero, and an inverter that is exchanged', async () => {
    const list = days('2026-11-01', '2027-01-01'); let register = 48_000, lines = ['timestamp,generation_kwh'];
    for (const d of list) for (let i = 0; i < 96; i++) { if (d === '2026-11-20' && i === 40) register = 0; lines.push(`${d} ${clock(i)},${register.toFixed(3)}`); register += kwh(80, d, i); }
    const r = await bring(b.manager, B1, lines.join('\n') + '\n', '&mode=cumulative'); expect(r.report.resets).toBe(1);
    const inverter = ok(await post(b.manager, `/v1/energy/sites/${B1}/devices`, { kind: 'inverter', manufacturer: 'SYNTHETIC', model: 'INV-80', serial: 'C108-B-1', ratedKw: 72, warrantyUntil: '2034-08-01', installedOn: '2024-08-01' }), 201).id;
    // The figure of November, before anything is exchanged.
    const november = await generation(b.manager, B1, '2026-11-01', '2026-12-01'); expect(november).toBeGreaterThan(0.99 * days('2026-11-01', '2026-12-01').reduce((x, d) => x + total(80, d), 0));
    const insp = ok(await post(b.manager, '/v1/inspections', { energySiteId: B1, kind: 'electrical', title: 'SYNTHETIC inspection after the fault', performedOn: '2026-12-03', standard: 'IEC 62446-1' }), 201);
    ok(await post(b.manager, `/v1/inspections/${insp.id}/findings`, { defectClass: 'inverter_fault', severity: 'major', observation: 'SYNTHETIC insulation fault of the inverter', recommendation: 'Exchange under warranty' }), 201);
    const claim = ok(await post(b.manager, '/v1/warranty-claims', { deviceId: inverter, faultDescription: 'SYNTHETIC insulation fault' }), 201).id; let last: any; for (const status of ['submitted', 'approved', 'replaced']) last = ok(await post(b.manager, `/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC step', ...(status === 'replaced' ? { replacement: { manufacturer: 'SYNTHETIC', model: 'INV-80B', serial: 'C108-B-2' } } : {}) }));
    const rec = ok(await post(b.manager, `/v1/energy/devices/${last.replacementDeviceId}/recommissioning`, { items: checklist() }), 201); ok(await post(b.manager, `/v1/energy/recommissioning/${rec.id}/submit`)); ok(await post(b.owner, `/v1/energy/recommissioning/${rec.id}/decision`, { decision: 'accepted', acceptedOn: '2027-01-05' }));
    expect(await generation(b.manager, B1, '2026-11-01', '2026-12-01')).toBe(november); facts.B = { november, resets: r.report.resets, replacement: 'accepted' };
  });

  it('5 · the technician of another company works at customer B, as far as B allows it', async () => {
    const now = h.deps.now().getTime(), wo = ok(await post(b.manager, '/v1/work-orders', { energySiteId: B1, kind: 'corrective', title: 'SYNTHETIC check of the new inverter' }), 201), tech = (await get(p.tech, '/v1/me')).user.id;
    const visit = { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: P, assigneeUserId: tech };
    expect((await post(p.service, '/v1/field/visits', visit)).status).toBe(404); // nothing is agreed yet
    const d = ok(await post(p.service, '/v1/service-delegations', { providerTenantId: P, customerTenantId: B, energySiteIds: [B1], activities: ['corrective_maintenance'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 30 * 86_400_000).toISOString() }), 201);
    expect((await post(p.service, `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' })).status).toBeGreaterThanOrEqual(400); ok(await post(b.manager, `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' }));
    const v = ok(await post(p.service, '/v1/field/visits', visit), 201).id; ok(await post(p.tech, `/v1/field/visits/${v}/transition`, { action: 'accept' }));
    const pkg = await get(p.tech, `/v1/field/work-packages/${v}`), op = (n: number, kind: string, payload: object, baseVersion?: number) => ({ opId: `op_c108_${String(n).padStart(4, '0')}`, kind, visitId: v, payload, baseVersion, createdAt: new Date(now).toISOString() });
    const work = [op(1, 'visit.transition', { action: 'start' }, pkg.visit.version), op(2, 'observation.create', { kind: 'defect', severity: 'low', text: 'SYNTHETIC cover screw loose', recordedAt: new Date(now).toISOString() }), op(3, 'measurement.create', { parameter: 'dc_string_voltage', value: 640.2, unit: 'V', provenance: 'manual', observedAt: new Date(now).toISOString() })];
    const send = async (operations: object[]) => (ok(await post(p.tech, '/v1/field/sync', { protocol: 1, operations })).results as any[]).map((x) => x.result);
    expect(await send(work)).toEqual(['applied', 'applied', 'applied']); expect(await send(work)).toEqual(['duplicate', 'duplicate', 'duplicate']); // the connection was lost after sending
    const ver = (await get(p.tech, `/v1/field/visits/${v}`)).visit.version; expect(await send([op(4, 'visit.transition', { action: 'submit' }, ver)])).toEqual(['applied']);
    expect((await post(p.tech, `/v1/field/visits/${v}/transition`, { action: 'verify' })).status).toBe(403); ok(await post(p.supervisor, `/v1/field/visits/${v}/transition`, { action: 'verify', note: 'SYNTHETIC checked' }));
    // The technician sees this one visit, and nothing of the customer's energy, reports or other facilities.
    for (const q of [`/v1/energy/sites/${B1}/reports`, `/v1/energy/sites/${A1}`, `/v1/energy/sites/${A1}/performance`]) expect((await h.req('GET', q, { as: p.tech })).status, q).toBeGreaterThanOrEqual(403);
    facts.field = { visit: 'verified by the supervisor', sentTwice: 'applied once' };
  });

  it('6 · fourteen days against an independent reference: twelve within 2 %, two explained by a person', async () => {
    const list = days('2026-12-07', '2026-12-21'), exported = (await raw(a.manager, 'GET', `/v1/energy/sites/${A1}/intervals.csv?from=2026-12-07&to=2026-12-21`)).text;
    // The reference is made from the same weather by another meter (up to 0.8 % off), not from what Tropos holds.
    const reference = ['local_date,kwh', ...list.map((d, i) => `${d},${d === '2026-12-15' ? '' : (total(60, d) * (1 + 0.008 * Math.sin(i * 2.3))).toFixed(2)}`)].join('\n') + '\n';
    const input = { tropos: parseCsv(exported), reference: parseCsv(reference), zone: ZONE, from: '2026-12-07' }, open = reconcile(input);
    expect([open.within, open.open, open.met]).toEqual([12, 2, false]); expect(open.rows[2].notes).toEqual(['8 of 96 intervals missing in Tropos']); expect(open.rows[8].notes).toEqual(['no value in the reference']);
    const explained = reconcile({ ...input, explanations: [{ local_date: '2026-12-09', explanation: 'SYNTHETIC: two hours missing in the file of the portal', reviewer: 'engineer A' }, { local_date: '2026-12-15', explanation: 'SYNTHETIC: the portal was not available; its meter shows 99 % of Tropos', reviewer: 'engineer A' }] });
    expect(explained.met).toBe(true); expect(sentence(explained)).toBe('12 of 14 days within 2 % (12 needed), 2 explained, 0 open: the criterion is met; people decide on acceptance.');
    const text = record(explained, { site: A1, name: 'SYNTHETIC market roof', source: 'SYNTHETIC reference meter', zone: ZONE }); keep('reconciliation-a1.csv', `# SYNTHETIC rehearsal (C.10.8). Not a real installation.\n${text}`); keep('intervals-a1.csv', exported); keep('reference-a1.csv', reference);
    facts.comparison = { result: sentence(explained), largest: Math.max(...explained.rows.filter((r: any) => r.within).map((r: any) => Math.abs(r.pct))).toFixed(2) + ' %' };
  });

  it('7 · two monthly reports for each customer: accepted, disputed and corrected, and a late file that rewrites nothing', async () => {
    const months = [['2026-11-01', '2026-12-01'], ['2026-12-01', '2027-01-01']] as const, first: Record<string, string> = {};
    for (const [from, to] of months) { const r = await issue(a.manager, a.reviewer, A1, from, to); first[from] = r.revisionId; ok(await ackReport(h, r.revisionId, a.owner, 'accepted'), 201); }
    // A2: December is issued with 21 days. The missing file arrives afterwards.
    h.advance(60_000);
    const dec = await issue(a.manager, a.reviewer, A2, ...months[1]), was = await paper(a.owner, dec.revisionId), shown = await generation(a.owner, A2, ...months[1]);
    h.advance(60_000); await bring(a.manager, A2, ['timestamp,generation_kwh', ...days('2026-12-22', '2027-01-01').flatMap((d) => Array.from({ length: 24 }, (_, x) => `${d} ${String(x).padStart(2, '0')}:00,${(Math.round([0, 1, 2, 3].reduce((s, k) => s + kwh(40, d, x * 4 + k), 0) * 1000) / 1000)}`))].join('\n') + '\n', '&interval=60');
    expect(await generation(a.owner, A2, ...months[1])).toBeGreaterThan(shown); expect(await paper(a.owner, dec.revisionId)).toBe(was); // the page is current, the issued report is what was issued
    // The people who prepare reports are told, the customer is not worried with it, and the new revision settles it.
    const told = async (as: string) => (await get(as, `/v1/energy/sites/${A2}/reports`)).data[0].readingsChangedAt; expect(await told(a.manager)).toBeTruthy(); expect(await told(a.owner)).toBeNull(); expect((await get(a.manager, `/v1/energy/reports/${dec.id}`)).readingsChangedAt).toBeTruthy(); h.advance(60_000);
    const rev = ok(await post(a.manager, `/v1/energy/reports/${dec.id}/revisions`, { reason: 'SYNTHETIC: the readings of the last ten days arrived after the issue.' }), 201); await release(a.manager, a.reviewer, rev.revisionId ?? rev.id); ok(await ackReport(h, rev.revisionId ?? rev.id, a.owner, 'accepted'), 201); expect(await told(a.manager)).toBeNull();
    // B disputes November, says why, and accepts the corrected revision.
    const nov = await issue(b.manager, b.reviewer, B1, ...months[0]); ok(await ackReport(h, nov.revisionId, b.owner, 'disputed', 'SYNTHETIC: 20 November is missing a quarter of an hour; please say why.'), 201);
    const fix = ok(await post(b.manager, `/v1/energy/reports/${nov.id}/revisions`, { reason: 'SYNTHETIC: the reset of the meter on 20 November is explained.' }), 201); await release(b.manager, b.reviewer, fix.revisionId ?? fix.id); ok(await ackReport(h, fix.revisionId ?? fix.id, b.owner, 'accepted'), 201);
    const bdec = await issue(b.manager, b.reviewer, B1, ...months[1]); ok(await ackReport(h, bdec.revisionId, b.owner, 'accepted'), 201);
    for (const id of [A1, A2, B1]) { const own = id === B1 ? b : a; facts[`reports ${id}`] = (await get(own.owner, `/v1/energy/sites/${id}/reports`)).data.map((r: any) => ({ period: r.periodFrom ?? r.from, state: r.state ?? r.status, revisions: r.revisions?.length ?? r.revisionCount })); }
    keep('report-a1-november.csv', await paper(a.owner, first['2026-11-01']!));
  });

  it('8 · neither customer ever sees the other, and the end of the pilot leaves everything readable', async () => {
    const paths = (id: string) => [`/v1/energy/sites/${id}`, `/v1/energy/sites/${id}/performance`, `/v1/energy/sites/${id}/reports`, `/v1/energy/sites/${id}/intervals.csv?from=2026-11-01&to=2026-11-02`, `/v1/energy/sites/${id}/lifecycle`]; let refused = 0;
    for (const [who, id] of [[b, A1], [b, A2], [a, B1]] as const) for (const as of [who.manager, who.owner]) for (const q of paths(id)) { expect((await h.req('GET', q, { as })).status, `${as} ${q}`).toBe(404); refused++; }
    expect((await post(b.manager, `/v1/energy/sites/${A1}/reports`, { kind: 'performance', from: '2026-11-01', to: '2026-12-01' })).status).toBe(404); expect((await raw(b.manager, 'POST', `/v1/energy/sites/${A1}/import`, csv(60, ['2026-12-01']))).status).toBe(404);
    // Off-boarding: the customer takes the readings along, in a form that Tropos itself would accept again.
    const own = await raw(a.owner, 'GET', `/v1/energy/sites/${A1}/intervals.csv?from=2026-11-01&to=2027-01-01`); expect(own.status).toBe(200); expect(parseCsv(own.text)).toHaveLength(61 * 96 - 8);
    const round = JSON.parse((await raw(a.manager, 'POST', `/v1/energy/sites/${A1}/import?dryRun=1`, own.text)).text).report; expect([round.errors, round.intervals]).toEqual([[], 61 * 96 - 8]); // and Tropos reads its own export
    facts.separation = `${refused} requests of one customer for the other: 404`; facts.exported = `${61 * 96 - 8} intervals with their origin`;
  });
});
