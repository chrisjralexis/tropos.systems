#!/usr/bin/env node
// How long Tropos Core takes to answer for ONE large organisation (C.10.7). perf-scale.mjs looks at single queries; this asks the API what the
// screens ask it, and sends what a gateway and a technician's phone send. Synthetic data, a DISPOSABLE PostgreSQL database and a local server only: it never measures anything that is deployed.
//   npx tsx scripts/perf-api.mjs <postgres-url, database name tropos_perf…> [http://127.0.0.1:4000] [--seed-only|--measure-only] [out.json]
// Start the server on the same database first (npm run start -w @tropos/core-api with DATABASE_URL, TROPOS_ENV=test, high RATE_LIMIT_*).
import pg from 'pg';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2), url = args[0], base = args.find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:4000', out = args.find((a) => a.endsWith('.json'));
if (!url || !/\/tropos_perf/.test(url) || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(`${base}/`)) { console.error('usage: npx tsx scripts/perf-api.mjs postgres://…/tropos_perf_x [http://127.0.0.1:4000] [--seed-only|--measure-only] [out.json]'); process.exit(2); }
const T = 'ten_perfbig', SITES = 120, CHARGERS = 200, SESSIONS = 20_000, VEHICLES = 300, DAYS = 35;

if (!args.includes('--measure-only')) {
  const c = new pg.Client({ connectionString: url }); await c.connect(); const t0 = Date.now(), q = (s) => c.query(s);
  await q(`INSERT INTO tenants (id, slug, name, kind, territory, plan_id, products) VALUES ('${T}','perfbig','SYNTHETIC large organisation','cpo','GD','cpo_per_charger',ARRAY['operations','energy','driver']) ON CONFLICT DO NOTHING`);
  for (const [u, r] of [['usr_energymgr', 'energy_manager'], ['usr_operator', 'charge_operator'], ['usr_fleetmgr', 'fleet_manager'], ['usr_orgadmin', 'org_admin'], ['usr_tech', 'om_technician']]) await q(`INSERT INTO memberships (user_id, tenant_id, role) SELECT id, '${T}', '${r}' FROM users WHERE id='${u}' ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO portfolios (id, tenant_id, name) VALUES ('pf_perfbig','${T}','SYNTHETIC') ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO energy_sites (id, tenant_id, portfolio_id, name, segment, parish, lat, lng, dc_kwp, commissioned_on, commissioning_basis, record_kind, ref_yield_kwh_per_kwp_day)
    SELECT 'esite_perfbig_'||g, '${T}', 'pf_perfbig', 'SYNTHETIC PV '||g, 'commercial', 'St. George', 12.05, -61.75, 100, '2024-01-01', 'legacy_unverified', 'synthetic', 4.4 FROM generate_series(1,${SITES}) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, rated_kw, adapter, status)
    SELECT 'edev_perfbig_'||g, '${T}', 'esite_perfbig_'||(1+g%${SITES}), CASE WHEN g%5=0 THEN 'meter' ELSE 'inverter' END, 'SYNTHETIC', 'M'||(g%6), 'PB-'||g, 25, 'none', 'in_service' FROM generate_series(1,${SITES * 5}) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, source, quality, provider)
    SELECT '${T}', 'esite_perfbig_'||s, date_trunc('day', now()) - i * interval '15 minutes', greatest(0, 20*sin(pi()*((i%96)/96.0))), 8, 'measured', 'simulated', 'perf' FROM generate_series(1,${SITES}) s, generate_series(1,${DAYS * 96}) i ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, severity, message, source, raised_at, cleared_at)
    SELECT 'alm_perfbig_'||g, '${T}', d.energy_site_id, d.id, 'major', 'SYNTHETIC alarm', 'reported', now() - g*interval '2 hours', CASE WHEN g%25=0 THEN NULL ELSE now() - g*interval '2 hours' + interval '3 hours' END FROM generate_series(1,4000) g JOIN energy_devices d ON d.id='edev_perfbig_'||(1+g%${SITES * 5}) ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO work_orders (id, tenant_id, energy_site_id, device_id, kind, title, state, due_on, created_at, completed_at)
    SELECT 'wo_perfbig_'||g, '${T}', d.energy_site_id, d.id, 'corrective', 'SYNTHETIC job '||g, CASE WHEN g%20=0 THEN 'open' ELSE 'done' END, (now() - g*interval '3 hours')::date, now() - g*interval '3 hours', CASE WHEN g%20=0 THEN NULL ELSE now() - g*interval '2 hours' END FROM generate_series(1,4000) g JOIN energy_devices d ON d.id='edev_perfbig_'||(1+g%${SITES * 5}) ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO sites (id, tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours) SELECT 'perfbig-'||g, '${T}', 'perf', 'SYNTHETIC charge '||g, 'SYNTHETIC', 'St. George', 12.05, -61.75, 'public', 'live', '24h' FROM generate_series(1,50) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, last_seen_at) SELECT 'chg_perfbig_'||g, '${T}', 'perfbig-'||(1+g%50), 'PB-'||g, 'ocpp1.6j', now() FROM generate_series(1,${CHARGERS}) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO connectors (charger_id, connector_no, tenant_id, standard, power_kw, mode, status, status_observed_at) SELECT id, 1, tenant_id, 'CCS2', 50, 'DC', 'available', now() FROM chargers WHERE id LIKE 'chg_perfbig_%' ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO tariff_versions (id, tenant_id, site_id, currency, energy_price_minor_per_kwh, idle_fee_minor_per_min, idle_grace_min, session_fee_minor, tax_rate, effective_from) SELECT 'trf_perfbig_'||g, '${T}', 'perfbig-'||g, 'XCD', 120, 0, 10, 0, 0.15, now() - interval '400 days' FROM generate_series(1,50) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO vehicles (id, tenant_id, make, model, plate, battery_kwh, inlet, km_per_kwh, depot) SELECT 'veh_perfbig_'||g, '${T}', 'SYNTHETIC', 'EV '||(g%7), 'PB'||g, 60, 'CCS2', 6.5, 'Depot '||(g%5) FROM generate_series(1,${VEHICLES}) g ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, vehicle_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, requested_at, started_at, ended_at, gross_minor, net_minor, tax_minor, currency, simulated)
    SELECT 'ses_perfbig_'||g, '${T}', '${T}', 'usr_drv_05', 'veh_perfbig_'||(1+g%${VEHICLES}), ch.site_id, ch.id, 1, 'completed', 'trf_perfbig_'||substr(ch.site_id, 9), 'wallet', 0, 10000+g%30000, ts, ts + interval '2 minutes', ts + interval '50 minutes', 1380, 1200, 180, 'XCD', true
    FROM generate_series(1,${SESSIONS}) g CROSS JOIN LATERAL (SELECT now() - g*interval '25 minutes' AS ts) t JOIN chargers ch ON ch.id='chg_perfbig_'||(1+g%${CHARGERS}) ON CONFLICT DO NOTHING`);
  await q(`INSERT INTO payments (id, tenant_id, session_id, user_id, provider, provider_ref, amount_minor, currency, status, created_at) SELECT 'pay_perfbig_'||substr(id,13), tenant_id, id, user_id, 'pay.sandbox', 'ref_perfbig_'||substr(id,13), gross_minor, 'XCD', 'captured', ended_at FROM charging_sessions WHERE id LIKE 'ses_perfbig_%' ON CONFLICT DO NOTHING`);
  await q('ANALYZE'); console.log(`seeded in ${((Date.now() - t0) / 1000).toFixed(1)} s`); await c.end();
}
if (args.includes('--seed-only')) process.exit(0);

const token = async (e) => (await (await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${e}@example.invalid` }) })).json()).token;
const day = (back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
const S = 'esite_perfbig_7';
const ASK = [
  ['energy.manager', 'Energy: portfolio, 30 days', '/v1/energy/sites'], ['energy.manager', 'Energy: one facility', `/v1/energy/sites/${S}`], ['energy.manager', 'Energy: performance of a facility', `/v1/energy/sites/${S}/performance`],
  ['energy.manager', 'Energy: maintenance of the portfolio', '/v1/energy/maintenance/portfolio'], ['energy.manager', 'Energy: equipment, first page', '/v1/energy/devices'], ['energy.manager', 'Energy: report preview (HTML)', `/v1/energy/sites/${S}/report?kind=performance&from=${day(31)}&to=${day(1)}`],
  ['energy.manager', 'Energy: work orders', '/v1/work-orders'], ['energy.manager', 'Field: jobs to dispatch', '/v1/field/dispatch/work-orders'], ['energy.manager', 'Edge: gateways', '/v1/edge/gateways'],
  ['operator', 'Operations: chargers', '/v1/chargers'], ['operator', 'Operations: latest sessions', '/v1/sessions?scope=tenant&limit=61'], ['operator', 'Operations: sessions by day', '/v1/reports/sessions-daily'], ['operator', 'Operations: revenue of the month', `/v1/reports/operator?from=${day(22)}`],
  ['operator', 'Operations: support cases', '/v1/support/cases'], ['operator', 'Operations: sites', '/v1/sites'], ['fleet.manager', 'Fleet: readiness', '/v1/fleet/readiness'], ['fleet.manager', 'Fleet: costs, 30 days', '/v1/fleet/costs'], ['fleet.manager', 'Fleet: schedule', '/v1/fleet/schedule'],
  ['driver.demo', 'Driver: stations', '/v1/sites', null], ['driver.demo', 'Driver: history', '/v1/sessions?scope=mine&limit=50', null], ['transition.viewer', 'Transition: dashboard', '/v1/transition/jurisdictions/GD/dashboard', null],
];
const tokens = new Map(), rows = [];
for (const [who, name, path, tenant = T] of ASK) {
  if (!tokens.has(who)) tokens.set(who, await token(who));
  const ms = []; let bytes = 0, status = 0;
  const until = Date.now() + 2500;
  for (let i = 0; i < 25 && (i < 5 || Date.now() < until); i++) { const t = performance.now(); const r = await fetch(base + path, { headers: { authorization: `Bearer ${tokens.get(who)}`, ...(tenant ? { 'x-tropos-tenant': tenant } : {}) } }); bytes = (await r.arrayBuffer()).byteLength; ms.push(performance.now() - t); status = r.status; }
  const s = ms.slice(1).sort((a, b) => a - b), at = (p) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]);
  rows.push({ name, path, status, p50: at(0.5), p95: at(0.95), kB: Math.round(bytes / 1024) });
}
// What arrives: batches of a gateway near the size limit, as after an outage, and the queue of a technician's phone, each time new records.
{
  const { canonicalRequest, keyFingerprint, SIGNATURE_HEADERS: H, MAX_BATCH_BYTES } = await import('@tropos/edge-protocol'), { generateKeyPairSync, randomBytes, sign } = await import('node:crypto');
  const run = randomBytes(4).toString('hex'), send = (method, path, body, headers) => fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const need = async (r, what) => { const j = await r.json(); if (!r.ok) throw new Error(`${what}: ${r.status} ${JSON.stringify(j)}`); return j; };
  const me = { authorization: `Bearer ${tokens.get('energy.manager')}` }, { publicKey, privateKey } = generateKeyPairSync('ed25519'), der = publicKey.export({ type: 'spki', format: 'der' });
  const times = async (name, n, one, right) => { const ms = []; for (let i = 0; i < n; i++) { const r = one(i), t = performance.now(), a = await r(); ms.push(performance.now() - t); const j = await need(a, name); if (!right(j)) throw new Error(`${name}: not everything was taken: ${JSON.stringify(j).slice(0, 300)}`); } ms.sort((x, y) => x - y); rows.push({ name, path: '', status: 200, p50: Math.round(ms[n >> 1]), p95: Math.round(ms[Math.floor(n * 0.95)]), kB: 0 }); };
  // What a measurement before this one left is taken away: a device has one gateway.
  const old = await (await fetch(`${base}/v1/edge/gateways?energySiteId=${S}`, { headers: { ...me, 'x-tropos-tenant': T } })).json();
  for (const g of old.data ?? []) if (g.status !== 'revoked') await send('POST', `/v1/edge/gateways/${g.id}/revoke`, { reason: 'SYNTHETIC: measured again' }, me);
  const gw = await need(await send('POST', '/v1/edge/gateways', { tenantId: T, energySiteId: S, name: 'SYNTHETIC gateway', pollSeconds: 30 }, me), 'gateway');
  await need(await send('POST', '/v1/edge/enrol', { code: gw.enrolmentCode, publicKey: der.toString('base64'), agentVersion: '0.1.0-alpha.1', hardware: 'SYNTHETIC' }), 'enrol');
  await need(await send('POST', `/v1/edge/gateways/${gw.gateway.id}/approve`, { fingerprint: keyFingerprint(der) }, me), 'approve');
  const DEVICE = 'edev_perfbig_6'; await need(await send('POST', `/v1/edge/gateways/${gw.gateway.id}/mappings`, { deviceId: DEVICE, profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 15020, unitId: 1 }, me), 'mapping');
  const MAX = Math.floor(MAX_BATCH_BYTES / 300);
  await times(`Edge: a batch of ${MAX} readings`, 20, (i) => {
    const now = new Date(), body = { protocol: 1, agent: { version: '0.1.0-alpha.1', hardware: 'SYNTHETIC' }, configRevision: 1, batch: { id: `batch_perf_${run}_${i}`, sequence: i + 1, createdAt: now.toISOString() },
      observations: Array.from({ length: MAX }, (_, k) => { const t = new Date(now.getTime() - (i * MAX + k) * 1000).toISOString(); return { equipment: DEVICE, parameter: 'ac_active_power', value: k % 90, unit: 'kW', observedAt: t, collectedAt: t, profile: 'synthetic.inverter@1', quality: 'good' }; }) };
    const raw = JSON.stringify(body), nonce = randomBytes(12).toString('hex'), sig = sign(null, Buffer.from(canonicalRequest('POST', '/v1/edge/telemetry', now.toISOString(), nonce, raw)), privateKey).toString('base64');
    return () => fetch(`${base}/v1/edge/telemetry`, { method: 'POST', headers: { 'content-type': 'application/json', [H.gateway]: gw.gateway.id, [H.timestamp]: now.toISOString(), [H.nonce]: nonce, [H.signature]: sig }, body: raw });
  }, (j) => j.accepted === MAX);
  const tech = { authorization: `Bearer ${await token('technician')}` };
  const job = await need(await send('POST', '/v1/work-orders', { energySiteId: S, kind: 'preventive', title: 'SYNTHETIC measured visit' }, me), 'work order');
  const visit = await need(await send('POST', '/v1/field/visits', { workOrderId: job.id, activity: 'preventive_maintenance', assigneeUserId: 'usr_tech', idempotencyKey: `visit-${job.id}` }, me), 'visit');
  for (const action of ['accept', 'start']) await need(await send('POST', `/v1/field/visits/${visit.id}/transition`, { action }, tech), action);
  await times('Field: a queue of 200 observations', 10, (i) => { const at = new Date().toISOString(), body = { protocol: 1, operations: Array.from({ length: 200 }, (_, k) => ({ opId: `op_perf_${run}_${i}_${k}`, kind: 'observation.create', visitId: visit.id, payload: { kind: 'defect', severity: 'low', text: `SYNTHETIC ${k}`, recordedAt: at }, createdAt: at })) }; return () => send('POST', '/v1/field/sync', body, tech); }, (j) => j.results.every((x) => x.result === 'applied'));
}
console.log('| What | Status | Median ms | 95 % ms | kB |\n|---|---:|---:|---:|---:|\n' + rows.map((r) => `| ${r.name} | ${r.status} | ${r.p50} | ${r.p95} | ${r.kB} |`).join('\n'));
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
