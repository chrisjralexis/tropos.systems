// Records the answers of the public Energy demonstration (C.11D, docs/115). Run by `npm run build:public-demo`; nothing of it is published.
//
// The REAL Tropos Core runs here, on this computer, in memory: it migrates an empty database, takes the invented portfolio, and is then used as
// people use it: an alarm becomes a job, a technician visits, a supervisor checks, one person prepares a report and another approves it, the
// customer confirms. Every figure is calculated by Tropos. Then the questions that the Energy application asks as the owner are asked, and the
// answers are written to one file. The published demonstration has this file and no server: it can show, and it cannot change anything.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../../services/core-api/src/http/app';
import { createChargingService } from '../../services/core-api/src/services/charging';
import { buildDeps } from '../../services/core-api/src/server';
import { migrate } from '../../services/core-api/src/db/migrate';
import { generateIntervals } from '../../services/core-api/src/integrations/energy/synthetic';
import { COPILOT_QUESTIONS, OUTPUT_QUESTIONS } from '@tropos/shared';
import { narrowWork } from '../../apps/energy/demo/answers';
import { DAYS, EVENTS, NOW, SITES, TARIFFS, TENANT } from './portfolio';

const out = process.argv[2]; if (!out) throw new Error('usage: record.ts <file>');
let now = new Date(NOW);
const at = (iso: string) => { now = new Date(iso); };
const deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on', AI_PROVIDER: 'mock', AI_RATE_PER_TENANT_MIN: '500', RATE_LIMIT_PER_MIN: '100000', RATE_LIMIT_PER_USER_PER_MIN: '100000', AUTH_RATE_LIMIT_PER_MIN: '10000',
  OBJECT_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'tropos-public-demo-')) } as NodeJS.ProcessEnv, { now: () => now });
await migrate(deps.db);
const app = createApp(deps, createChargingService(deps));
const sql = (text: string, params: unknown[] = []) => deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const put = async (table: string, cols: string[], rows: unknown[][]) => {
  for (let i = 0; i < rows.length; i += 400) { const part = rows.slice(i, i + 400); await sql(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${part.map((_, r) => `(${cols.map((__, c) => `$${r * cols.length + c + 1}`).join(',')})`).join(',')}`, part.flat()); }
};

// ── People and facilities: all invented ──
await put('tenants', ['id', 'slug', 'name', 'kind', 'territory', 'plan_id', 'products'], [[TENANT.id, TENANT.slug, TENANT.name, 'energy_client', 'GD', 'internal', ['energy']]]);
const PEOPLE = { owner: ['Facility owner (invented)', 'energy_owner'], manager: ['Asset manager (invented)', 'energy_manager'], reviewer: ['Reviewing engineer (invented)', 'energy_manager'], supervisor: ['Field supervisor (invented)', 'field_supervisor'], technician: ['Technician (invented)', 'field_technician'] } as const;
type Who = keyof typeof PEOPLE; const mail = (w: Who) => `demo.${w}@example.invalid`;
for (const [w, [name, role]] of Object.entries(PEOPLE)) { await put('users', ['id', 'email', 'display_name', 'mfa_enrolled'], [[`usr_demo_${w}`, mail(w as Who), name, false]]); await put('memberships', ['tenant_id', 'user_id', 'role'], [[TENANT.id, `usr_demo_${w}`, role]]); }
await put('portfolios', ['id', 'tenant_id', 'name'], [['pf_demo', TENANT.id, 'Spice Harbour']]);
await put('energy_sites', ['id', 'tenant_id', 'portfolio_id', 'name', 'segment', 'parish', 'lat', 'lng', 'dc_kwp', 'commissioned_on', 'commissioning_basis', 'ref_yield_kwh_per_kwp_day', 'record_kind', 'ac_kw', 'location_precision'],
  SITES.map((s) => [s.id, TENANT.id, 'pf_demo', s.name, s.segment, s.parish, s.lat, s.lng, s.dcKwp, s.commissionedOn, s.commissionedOn ? 'legacy_unverified' : null, s.refYieldPerDay, 'synthetic', s.acKw ?? null, 'approximate']));
await put('energy_devices', ['id', 'tenant_id', 'energy_site_id', 'kind', 'manufacturer', 'model', 'serial', 'rated_kw', 'capacity_kwh', 'dc_kwp', 'adapter', 'warranty_until', 'status'],
  SITES.flatMap((s) => s.devices.map((d) => [d.id, TENANT.id, s.id, d.kind, d.manufacturer, d.model, d.serial, d.ratedKw ?? null, d.capacityKwh ?? null, d.dcKwp ?? null, d.adapter, d.warrantyUntil ?? null, 'in_service'])));

// ── Readings: a simulator, with the three events put into them before anything is calculated ──
const within = (e: { site: string; from: string; to: string | null }, id: string, t: string) => id === e.site && t >= new Date(e.from).toISOString() && (!e.to || t < new Date(e.to).toISOString());
for (const s of SITES.filter((x) => x.lifecycle !== 'planned')) {
  const rows = generateIntervals(s, { days: DAYS, end: new Date(NOW), scenarios: false }).filter((r) => r.interval_start >= `${s.commissionedOn}T04:00:00.000Z`).map((r) => {
    if (within(EVENTS.silent, s.id, r.interval_start)) return { ...r, generation_kwh: null, consumption_kwh: null, grid_import_kwh: null, grid_export_kwh: null, poa_irradiation_kwh_m2: null, quality: 'missing' };
    const e = [EVENTS.repaired, EVENTS.open].find((x) => within(x, s.id, r.interval_start)); if (!e) return r;
    const gen = r.generation_kwh! * e.keeps, net = gen - r.consumption_kwh!, r4 = (x: number) => Math.round(x * 1e4) / 1e4;
    return { ...r, generation_kwh: r4(gen), grid_import_kwh: r4(Math.max(0, -net)), grid_export_kwh: r4(Math.max(0, net)) };
  });
  await put('energy_intervals', ['tenant_id', 'energy_site_id', 'interval_start', 'generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'battery_soc_pct', 'poa_irradiation_kwh_m2', 'source', 'quality', 'provider'],
    rows.map((r) => [TENANT.id, s.id, r.interval_start, r.generation_kwh, r.consumption_kwh, r.grid_import_kwh, r.grid_export_kwh, r.battery_charge_kwh, r.battery_discharge_kwh, r.battery_soc_pct, r.poa_irradiation_kwh_m2, 'measured', r.quality, 'sim.demonstration']));
}
await put('alarms', ['id', 'tenant_id', 'energy_site_id', 'device_id', 'vendor_code', 'severity', 'message', 'source', 'raised_at', 'cleared_at'], [
  ['alm_demo_1', TENANT.id, EVENTS.repaired.site, EVENTS.repaired.device, 'DEMO-FAN', 'major', 'Inverter 2 stopped: too hot (simulated)', 'reported', '2026-11-10T13:05:00Z', '2026-11-19T18:10:00Z'],
  ['alm_demo_2', TENANT.id, EVENTS.open.site, EVENTS.open.device, 'DEMO-LOW', 'major', 'Inverter 2 delivers less than inverter 1 since 28 November (simulated)', 'calculated', '2026-11-28T18:00:00Z', null],
  ['alm_demo_3', TENANT.id, EVENTS.silent.site, 'edev_fortview_inv1', 'DEMO-COMMS', 'minor', 'No readings received for two days (simulated)', 'calculated', '2026-12-09T16:00:00Z', '2026-12-11T22:15:00Z'],
]);

// ── Work, through the same doors as everybody ──
const tokens = new Map<Who, string>();
async function call(who: Who, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  if (!tokens.has(who)) { const r = await app.request('/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail(who) }) }); if (r.status !== 200) throw new Error(`sign-in of ${who}: ${r.status}`); tokens.set(who, (await r.json() as { token: string }).token); }
  return app.request(url, { method, headers: { authorization: `Bearer ${tokens.get(who)}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
async function done(who: Who, method: string, url: string, body?: unknown) { const r = await call(who, method, url, body), t = await r.text(); if (!r.ok) throw new Error(`${who} ${method} ${url}: ${r.status} ${t.slice(0, 300)}`); return t ? JSON.parse(t) : null; }

/** A work order bears the date of the database, which knows only the real clock. */
async function order(body: Record<string, unknown>) { const r = await done('manager', 'POST', '/v1/work-orders', body); await sql('UPDATE work_orders SET created_at=$2 WHERE id=$1', [r.id, now]); return r; }
at('2026-11-02T14:00:00Z');
for (const x of SITES) await done('manager', 'POST', `/v1/energy/sites/${x.id}/update`, TARIFFS);
await sql('UPDATE energy_sites SET tariffs_confirmed=true');
// Three days after the inverter stopped, the seven days before are below the mark. The job is ordered for that finding; Tropos calculates it again and keeps it.
at('2026-11-13T14:00:00Z'); tokens.clear();
const fan = await order({ energySiteId: 'esite_old_mill', alarmId: 'alm_demo_1', deviceId: EVENTS.repaired.device, kind: 'corrective', title: 'Inverter 2 stopped: find the cause and bring it back', dueOn: '2026-11-20', outputFinding: { lastDay: '2026-11-12', shareWith: null } });
const visit = await done('supervisor', 'POST', '/v1/field/visits', { workOrderId: fan.id, activity: 'corrective_maintenance', assigneeUserId: 'usr_demo_technician', idempotencyKey: `visit-${fan.id}` });
const step = (who: Who, action: string, note?: string) => done(who, 'POST', `/v1/field/visits/${visit.id}/transition`, { action, ...(note ? { note } : {}) });
at('2026-11-19T12:30:00Z'); tokens.clear(); await step('technician', 'accept'); at('2026-11-19T13:10:00Z'); await step('technician', 'start');
let n = 0; const record = (kind: string, payload: Record<string, unknown>) => done('technician', 'POST', '/v1/field/sync', { protocol: 1, operations: [{ opId: `op_demo_${String(++n).padStart(4, '0')}`, kind, visitId: visit.id, payload, createdAt: now.toISOString() }] })
  .then((r) => { if (r.results[0].result !== 'applied') throw new Error(JSON.stringify(r.results[0])); });
at('2026-11-19T13:35:00Z'); await record('observation.create', { kind: 'defect', severity: 'high', text: 'Fan of inverter 2 blocked by dust and one blade broken. Air outlet hot. Inverter 1 beside it runs normally.', recordedAt: now.toISOString() });
at('2026-11-19T16:50:00Z'); await record('observation.create', { kind: 'check', text: 'Fan replaced, filter cleaned, inverter 2 started. After 30 minutes both inverters deliver the same power.', recordedAt: now.toISOString() });
at('2026-11-19T17:20:00Z'); await record('time.record', { kind: 'work', startedAt: '2026-11-19T13:10:00.000Z', endedAt: '2026-11-19T17:15:00.000Z' }); await step('technician', 'submit');
at('2026-11-20T13:00:00Z'); tokens.clear(); await step('supervisor', 'verify', 'Cause, repair and the check afterwards are recorded.');
await done('manager', 'POST', `/v1/work-orders/${fan.id}/state`, { state: 'done', findings: 'The fan of inverter 2 was blocked by dust and one blade was broken. Fan replaced, filter cleaned. Both inverters deliver the same power since 19 November.' });
await done('owner', 'POST', `/v1/work-orders/${fan.id}/customer-acknowledgement`, { status: 'accepted' });

at('2026-12-01T14:00:00Z'); tokens.clear();
await order({ energySiteId: 'esite_cinnamon_hill', alarmId: 'alm_demo_2', deviceId: EVENTS.open.device, kind: 'corrective', title: 'Inverter 2 delivers less: measure the strings and compare them', dueOn: '2026-12-18', outputFinding: { lastDay: '2026-11-30', shareWith: null } });
await order({ energySiteId: 'esite_nutmeg_bay', kind: 'preventive', title: 'Yearly look at the roof, the battery room and the fire extinguisher', dueOn: '2027-01-15' });
at('2026-12-02T14:00:00Z'); tokens.clear();
const report = await done('manager', 'POST', '/v1/energy/sites/esite_old_mill/reports', { kind: 'performance', from: '2026-11-01', to: '2026-12-01' });
const list = await done('manager', 'GET', '/v1/energy/sites/esite_old_mill/reports'), rev = JSON.stringify(report).match(/erv_[a-z0-9_]+/)?.[0] ?? JSON.stringify(list).match(/"id":"([^"]+)","revision":1/)?.[1]; if (!rev) throw new Error(`no revision in ${JSON.stringify(report).slice(0, 400)}`);
await done('manager', 'POST', `/v1/energy/report-revisions/${rev}/submit`, {});
at('2026-12-03T15:00:00Z'); tokens.clear(); const seen = await call('reviewer', 'GET', `/v1/energy/report-revisions/${rev}/document`);
await done('reviewer', 'POST', `/v1/energy/report-revisions/${rev}/decision`, { decision: 'approved', reviewedSha256: seen.headers.get('x-report-material-sha256') });
await done('reviewer', 'POST', `/v1/energy/report-revisions/${rev}/issue`, {});
at('2026-12-04T13:00:00Z'); tokens.clear(); const doc = await call('owner', 'GET', `/v1/energy/report-revisions/${rev}/document?format=html`);
await done('owner', 'POST', `/v1/energy/report-revisions/${rev}/acknowledgements`, { status: 'accepted', format: 'html', artifactSha256: doc.headers.get('x-report-artifact-sha256') });

// ── What the application asks as the owner ──
at(NOW); tokens.clear();
for (const b of [{ scope: 'platform', product: null }, { scope: 'product', product: 'energy' }, { scope: 'tenant', product: 'energy', tenant: TENANT.id }] as { scope: string; product: string | null; tenant?: string }[])
  await sql(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, max_output_tokens, updated_by, updated_at) VALUES ($1,$2,$3,$4,5000000,1024,'usr_demo_manager',$5)`, [`aib_demo_${b.scope}`, b.scope, b.product, b.tenant ?? null, NOW]);

const bodies: string[] = [], index = new Map<string, number>(), answers: Record<string, [status: number, type: string, body: number, headers?: Record<string, string>]> = {};
const keep = async (key: string, r: Response) => {
  const text = await r.text(); if (!index.has(text)) { index.set(text, bodies.length); bodies.push(text); }
  const h = Object.fromEntries(['x-report-artifact-sha256', 'x-report-material-sha256', 'x-report-stored', 'content-disposition'].flatMap((k) => (r.headers.get(k) ? [[k, r.headers.get(k)!]] : [])));
  answers[key] = [r.status, r.headers.get('content-type') ?? 'application/json', index.get(text)!, ...(Object.keys(h).length ? [h] : []) as [Record<string, string>]]; return text;
};
const get = async (url: string) => keep(`GET ${url}`, await call('owner', 'GET', url));
await keep('GET /v1/meta', await app.request('/v1/meta'));
await keep('GET /v1/capabilities', await app.request('/v1/capabilities'));
// The owner of the demonstration only looks. What an owner could also do (confirm a report, approve a service provider, take the records along) is
// not offered, because nothing could come of it here.
const me = await (await call('owner', 'GET', '/v1/me')).json() as { permissions: string[] }; me.permissions = me.permissions.filter((p) => ['energy.read', 'workorders.read', 'reports.tenant'].includes(p));
await keep('GET /v1/me', new Response(JSON.stringify(me), { headers: { 'content-type': 'application/json' } }));
for (const u of ['/v1/energy/sites', '/v1/energy/maintenance/portfolio?pageSize=5', '/v1/energy/waiting', '/v1/edge/gateways', '/v1/public-data/solar-resource?point=gd-st-georges']) await get(u);
const adapters = await (await call('owner', 'GET', '/v1/integrations/adapters')).json() as { data: { key: string }[] };
await keep('GET /v1/integrations/adapters', new Response(JSON.stringify({ ...adapters, data: adapters.data.filter((a) => a.key === 'modbus.sunspec') }), { headers: { 'content-type': 'application/json' } }));
const local = (back: number) => new Date(Date.parse(NOW) - 4 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
// The list of work: whole, for each facility and order. The browser narrows it (answers.ts); here that is compared with Tropos Core itself.
const FILTERS: Record<string, string[]> = { state: ['active', 'open', 'scheduled', 'in_progress', 'done', 'cancelled'], kind: ['corrective', 'preventive', 'inspection'], due: ['overdue', 'due_soon', 'no_due_date', 'completed_on_time', 'completed_late'], severity: ['critical', 'major', 'minor'], assignee: ['me', 'none'], tenantId: [TENANT.id] };
const singles = Object.entries(FILTERS).flatMap(([k, vs]) => vs.map((v) => ({ [k]: v }))), pairs = ['open', 'done', 'active'].flatMap((state) => [{ state, kind: 'corrective' }, { state, due: 'due_soon', severity: 'major' }, { state, assignee: 'none' }]);
for (const sort of ['due', 'age', 'site', 'severity']) for (const site of ['', ...SITES.map((s) => s.id)]) {
  const q = { sort, page: '0', pageSize: '25', ...(site ? { siteId: site } : {}) }, whole = await get(`/v1/energy/maintenance/portfolio?${new URLSearchParams(q)}`);
  if (sort === 'due') for (const f of [...singles, ...pairs]) {
    const asked = new URLSearchParams({ ...q, ...f }), core = await (await call('owner', 'GET', `/v1/energy/maintenance/portfolio?${asked}`)).text();
    if (narrowWork(whole, asked) !== JSON.stringify(JSON.parse(core))) throw new Error(`the demonstration would answer ?${asked} differently from Tropos Core`);
  }
}
for (const s of SITES) {
  const p = `/v1/energy/sites/${s.id}`;
  for (const q of ['?bucket=day', `?from=${local(1)}&bucket=hour`, `?bucket=hour&from=${local(1)}`, `?bucket=month&from=${local(365)}`, `?bucket=year&from=${local(3 * 365)}`]) await get(`${p}${q}`);
  for (const u of ['/recommendations', '/onboarding', '/commissioning', '/lifecycle', '/reports', '/report?format=html', '/report?format=csv', '/report?kind=maintenance', '/report?kind=performance']) await get(`${p}${u}`);
  for (const u of [`/v1/energy/devices?energySiteId=${s.id}`, `/v1/documents?ownerType=energy_site&ownerId=${s.id}`, `/v1/inspections?energySiteId=${s.id}`, `/v1/warranty-claims?energySiteId=${s.id}`, `/v1/maintenance/plans?energySiteId=${s.id}`, `/v1/field/visits?scope=team&energySiteId=${s.id}`]) await get(u);
  if (s.lifecycle !== 'planned') for (const question of COPILOT_QUESTIONS) await keep(`POST ${p}/copilot ${JSON.stringify({ question })}`, await call('owner', 'POST', `${p}/copilot`, { question }));
  // The output check (docs/119), and the questions that its card offers: two about a low output, one about each job that was ordered for it.
  if (s.lifecycle !== 'planned') {
    const check = JSON.parse(await get(`${p}/output-check`)) as { status: string; jobs: { findingId: string }[] };
    for (const body of [...(check.status === 'normal' ? [] : OUTPUT_QUESTIONS.slice(1, 3).map((question) => ({ question }))), ...check.jobs.map((x) => ({ question: OUTPUT_QUESTIONS[3], findingId: x.findingId }))]) await keep(`POST ${p}/output-check/ask ${JSON.stringify(body)}`, await call('owner', 'POST', `${p}/output-check/ask`, body));
  }
  for (const d of s.devices) await get(`/v1/energy/devices/${d.id}/history`);
}
// The guided journey tells one story (apps/energy/demo/journeys.ts). If Tropos Core does not say it, there is no build.
const story = (site: string) => { const c = JSON.parse(bodies[answers[`GET /v1/energy/sites/${site}/output-check`]![2]]!) as { status: string; jobs: { work: { state: string }; recovery: { state: string } }[] }; return [c.status, ...c.jobs.flatMap((j) => [j.work.state, j.recovery.state])].join(' '); };
for (const [site, told] of [['esite_old_mill', 'normal completed restored'], ['esite_cinnamon_hill', 'below ordered unknown'], ['esite_nutmeg_bay', 'normal'], ['esite_fort_view', 'unknown']] as const) if (story(site) !== told) throw new Error(`the output check of ${site} says "${story(site)}", and the journeys say "${told}"`);
await get(`/v1/energy/reports/${JSON.parse(bodies[answers['GET /v1/energy/sites/esite_old_mill/reports']![2]]!).data[0].id}`);
for (const f of ['html', 'csv']) await get(`/v1/energy/report-revisions/${rev}/document?format=${f}`);
await get(`/v1/field/visits/${visit.id}`); await get(`/v1/field/visits/${visit.id}/diagnostics`); await get(`/v1/documents?ownerType=service_visit&ownerId=${visit.id}`);

// Nothing leaves this program that was not invented for it: no address of a real domain, no other facility or organisation, no other manufacturer.
const all = bodies.join('\n'), known = new Set([...SITES.map((s) => s.id), TENANT.id]), strange = [
  ...(all.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []).filter((m) => !m.endsWith('@example.invalid')), ...(all.match(/\b(?:esite|ten)_[a-z0-9_]+/g) ?? []).filter((m) => !known.has(m)),
  ...[...all.matchAll(/"manufacturer":"([^"]+)"/g)].map((m) => m[1]!).filter((m) => !['Example Solar', 'Sample Power'].includes(m)), ...(all.match(/Huawei|SMA|Sungrow|Fronius|Solis|Victron|Grenlec|"password|"secret|Bearer /gi) ?? [])];
if (strange.length) throw new Error(`the recording contains what must not be published: ${[...new Set(strange)].slice(0, 10).join(', ')}`);

const refused = Object.entries(answers).filter(([, a]) => a[0] >= 400);
for (const [k, a] of refused) console.warn(`  ${a[0]} ${k}: ${bodies[a[2]]!.slice(0, 110)}`);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ now: NOW, answers, bodies }));
console.log(`${Object.keys(answers).length} answers, ${bodies.length} different, ${(JSON.stringify(bodies).length / 1e6).toFixed(2)} MB`);
await deps.db.close(); process.exit(0);
