#!/usr/bin/env node
// ST-06: staging acceptance for Tropos Field and Tropos Edge, from the outside: people go through the web servers, the
// gateway through the Edge ingress, exactly as deployed. Synthetic organisations, a mock identity provider and the
// synthetic Modbus simulator only. It refuses to run against anything but loopback addresses and the names of the local
// rehearsal, which can never exist (`node scripts/staging-rehearsal.mjs gateway`: through TLS and the reverse proxy).
//
// Needs the stack from CI's container job with profiles `field` and `edge`, AFTER scripts/container-smoke.mjs (which
// creates the administrator).
//   FIELD_URL ENERGY_URL OPS_URL EDGE_URL IDP_URL   (defaults: the loopback ports of compose.staging.local.yml)
import { spawn, execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const FIELD = E.FIELD_URL ?? 'http://127.0.0.1:5177', ENERGY = E.ENERGY_URL ?? 'http://127.0.0.1:5174', OPS = E.OPS_URL ?? 'http://127.0.0.1:3000', EDGE = E.EDGE_URL ?? 'http://127.0.0.1:5178', IDP = E.IDP_URL ?? 'http://127.0.0.1:4210';
for (const u of [FIELD, ENERGY, OPS, EDGE, IDP]) if (!['127.0.0.1', 'localhost'].includes(new URL(u).hostname) && !/\.(staging|rehearsal)\.example\.invalid$/.test(new URL(u).hostname)) { console.error(`refusing ${u}: this script creates synthetic organisations and runs against a loopback rehearsal only`); process.exit(2); }

let failures = 0;
const check = (ok, msg, extra) => { console.log(`${ok ? '✓' : '✗'} ${msg}${ok || extra === undefined ? '' : ` — ${JSON.stringify(extra).slice(0, 400)}`}`); if (!ok) failures++; return ok; };
const need = (ok, msg, extra) => { if (!check(ok, msg, extra)) throw new Error(`cannot continue: ${msg}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20_000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await sleep(500); } };

/** Sign-ins are limited per address (20 a minute): wait when told to, as any client must. The limit is not relaxed. */
async function patient(f) { for (let i = 0; ; i++) { const r = await f(); if (r.status !== 429 || i >= 8) return r; await sleep(10_000); } }

// ── People: identity provider → web server session cookie → access token (the browser's path) ──
const idToken = async (email, sub) => (await (await fetch(`${IDP}/test/token`, { method: 'POST', body: JSON.stringify({ sub, email, amr: ['pwd', 'mfa'] }) })).json()).id_token;
async function signIn(base, email, sub) {
  const r = await patient(async () => fetch(`${base}/bff/session`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ idToken: await idToken(email, sub) }) }));
  const j = await r.json().catch(() => ({}));
  need(r.ok && j.accessToken && !j.refreshToken && /HttpOnly/i.test(r.headers.get('set-cookie') ?? ''), `${email} signs in through ${new URL(base).port}`, { status: r.status, j });
  return { base, token: j.accessToken };
}
async function call(who, method, p, body, headers = {}) {
  const r = await fetch(`${who.base}/api${p}`, { method, headers: { authorization: `Bearer ${who.token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let json; try { json = JSON.parse(t); } catch { json = t; }
  return { status: r.status, json };
}
const must = async (who, method, p, body, status, msg) => { const r = await call(who, method, p, body); need([].concat(status).includes(r.status), msg, r); return r.json; };
async function join(admin, tenantId, role, email, base) {
  const inv = await must(admin, 'POST', '/v1/invitations', { tenantId, role, email }, 201, `invited ${email} as ${role}`);
  return accept(inv.token, email, base);
}
async function accept(token, email, base) {
  const sub = `idp|acceptance|${email}`;
  const r = await patient(async () => fetch(`${OPS}/api/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await idToken(email, sub)}` }, body: JSON.stringify({ token, displayName: `SYNTHETIC ${email.split('@')[0]}` }) }));
  need(r.status === 201, `${email} accepted the invitation`, { status: r.status, body: await r.text() });
  return signIn(base, email, sub);
}

// ── The gateway: the real agent and the synthetic simulator, behind a link this script can cut ──
const TSX = path.join(ROOT, 'node_modules/.bin/tsx'), CLI = path.join(ROOT, 'services/edge-agent/src/cli.ts');
const run = promisify(execFile), childEnv = { PATH: E.PATH, HOME: E.HOME, NODE_NO_WARNINGS: '1', ...Object.fromEntries(['NODE_EXTRA_CA_CERTS', 'NODE_OPTIONS'].filter((k) => E[k]).map((k) => [k, E[k]])) };
const agent = async (...args) => JSON.parse((await run(TSX, [CLI, ...args], { cwd: ROOT, env: childEnv, timeout: 60_000 })).stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function link(port, target) {
  let server = null; const socks = new Set();
  return {
    up: () => new Promise((ok) => { server = net.createServer((c) => { const u = net.connect(Number(target.port), target.hostname); for (const s of [c, u]) { socks.add(s); s.on('error', () => { c.destroy(); u.destroy(); }); s.on('close', () => { c.destroy(); u.destroy(); socks.delete(s); }); } c.pipe(u).pipe(c); }).listen(port, '127.0.0.1', ok); }),
    down: () => new Promise((ok) => { for (const s of socks) s.destroy(); if (!server) return ok(); server.close(() => ok()); server = null; }),
  };
}

const data = mkdtempSync(path.join(tmpdir(), 'tropos-acceptance-'));
let sim, wire;
const n = Date.now().toString(36);
const CUST = `ten_acc_customer_${n}`, OTHER = `ten_acc_other_${n}`, PROV = `ten_acc_provider_${n}`, SITE = `esite_acc_${n}`;
const mail = (who) => `${who}.${n}@example.invalid`;
try {
  console.log('── Surfaces');
  const home = await fetch(`${FIELD}/`), csp = home.headers.get('content-security-policy') ?? '';
  check(home.ok && /script-src 'self';/.test(csp) && /frame-ancestors 'none'/.test(csp), 'Field Mobile is served with a strict content policy');
  check((await (await fetch(`${FIELD}/healthz`)).json()).profile === 'staging', 'Field Mobile reports the staging profile');
  const sw = await fetch(`${FIELD}/sw.js`), manifest = await fetch(`${FIELD}/manifest.webmanifest`);
  check(sw.ok && sw.headers.get('cache-control') === 'no-store' && manifest.ok, 'Field Mobile can be installed (service worker and manifest)');
  check((await fetch(`${FIELD}/api/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'field.technician@example.invalid' }) })).status >= 400, 'development sign-in is refused');
  const on = async (method, p) => (await fetch(`${EDGE}${p}`, { method, ...(method === 'POST' ? { body: '{}', headers: { 'content-type': 'application/json' } } : {}) })).status;
  const closed = await Promise.all([['GET', '/'], ['GET', '/v1/meta'], ['GET', '/readyz'], ['GET', '/v1/edge/gateways'], ['POST', '/v1/auth/session'], ['POST', '/api/v1/edge/telemetry'], ['POST', '/v1/edge/telemetry/x']].map(([m, p]) => on(m, p)));
  check(closed.every((s) => s === 404), 'the Edge host answers nothing but the machine paths', closed);
  check((await on('GET', '/v1/edge/config')) === 401 && (await on('POST', '/v1/edge/telemetry')) === 401, 'an unsigned gateway request is refused by Tropos Core');
  check((await fetch(`${EDGE}/v1/edge/telemetry`, { method: 'POST', body: Buffer.alloc(256 * 1024 + 1) }).then((r) => r.status, () => 413)) === 413, 'a body above the protocol limit is refused at the ingress');

  console.log('── Organisations and people');
  const admin = await signIn(OPS, E.ACCEPT_ADMIN_EMAIL ?? 'container.admin@example.invalid', E.ACCEPT_ADMIN_SUB ?? 'idp|container-admin');
  const org = async (id, name, who, planId, products) => {
    const t = await must(admin, 'POST', '/v1/tenants', { id, name, kind: 'energy_client', territory: 'GD', planId, products, adminEmail: mail(who) }, 201, `organisation ${name}`);
    await must(admin, 'POST', '/v1/platform/subscriptions', { tenantId: id, planId, billingPeriod: 'agreement', trialDays: 30, limits: { user: 10, site: 2, asset: 10 }, reason: 'SYNTHETIC staging acceptance' }, 201, 'with a trial subscription (entitlements are enforced)');
    return accept(t.adminInvitation.token, mail(who), OPS);
  };
  const custAdmin = await org(CUST, 'SYNTHETIC acceptance customer', 'cust.admin', 'energy_per_site', ['energy', 'operations']);
  const otherAdmin = await org(OTHER, 'SYNTHETIC other customer', 'other.admin', 'energy_per_site', ['energy', 'operations']);
  const provAdmin = await org(PROV, 'SYNTHETIC service provider', 'prov.admin', 'energy_per_site', ['energy', 'operations']);
  const manager = await join(custAdmin, CUST, 'energy_manager', mail('manager'), ENERGY);
  const outsider = await join(otherAdmin, OTHER, 'energy_manager', mail('outsider'), ENERGY);
  const service = await join(provAdmin, PROV, 'service_manager', mail('service'), ENERGY);
  const supervisor = await join(provAdmin, PROV, 'field_supervisor', mail('supervisor'), ENERGY);
  const tech = await join(provAdmin, PROV, 'field_technician', mail('tech'), FIELD);
  const tech2 = await join(provAdmin, PROV, 'field_technician', mail('tech2'), FIELD);
  const idOf = async (who) => (await must(who, 'GET', '/v1/me', undefined, 200, 'profile')).user.id;
  const [techId, tech2Id] = [await idOf(tech), await idOf(tech2)];

  console.log('── Installation and gateway');
  await must(manager, 'POST', '/v1/energy/sites', { id: SITE, tenantId: CUST, portfolio: 'SYNTHETIC', name: 'SYNTHETIC acceptance rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 }, 201, 'installation registered');
  const device = (await must(manager, 'POST', `/v1/energy/sites/${SITE}/devices`, { kind: 'inverter', manufacturer: 'SYNTHETIC', model: 'Simulator inverter', serial: `SYN-${n}`, ratedKw: 50 }, 201, 'inverter registered')).id;
  const simPort = await freePort(), linkPort = await freePort();
  sim = spawn(TSX, [CLI, 'simulate', '--port', String(simPort)], { cwd: ROOT, env: childEnv, stdio: 'ignore' });
  wire = link(linkPort, new URL(EDGE)); await wire.up();
  // The agent dials the link, by the name it would really use: with https it checks the certificate of that name.
  const dial = new URL(EDGE); dial.port = String(linkPort);
  const g = await must(manager, 'POST', '/v1/edge/gateways', { tenantId: CUST, energySiteId: SITE, name: 'SYNTHETIC acceptance gateway', pollSeconds: 5 }, 201, 'gateway created');
  const gw = g.gateway.id;
  // Everyone in this test shares one address, and enrolment counts towards the same per-address limit as sign-in. An
  // installer would wait and repeat the command with the same code, so this does too; any other failure ends the test.
  let e;
  for (let i = 0; !e; i++) {
    try { e = await agent('enrol', '--api', dial.origin, '--code', g.enrolmentCode, '--data', data); }
    catch (err) { if (i >= 8 || !/the code has not been used/.test(String(err.stderr ?? err.message))) throw err; await sleep(10_000); }
  }
  check(e.gatewayId === gw, 'the gateway enrols through the Edge host');
  check((await agent('run', '--once', '--data', data)).config === 'not_approved', 'before approval it is given nothing');
  await must(manager, 'POST', `/v1/edge/gateways/${gw}/approve`, { fingerprint: e.fingerprint }, 200, 'its key is approved by fingerprint');
  await must(manager, 'POST', `/v1/edge/gateways/${gw}/mappings`, { deviceId: device, profile: 'synthetic.inverter@1', host: '127.0.0.1', port: simPort, unitId: 1 }, 201, 'the inverter is mapped');
  const cycle = async () => { const r = await agent('run', '--once', '--data', data); await sleep(1100); return r; };
  const first = await until(async () => { const r = await cycle(); return r.read === 4 ? r : null; });
  check(first?.upload.stopped === 'empty' && first.health === true && first.queueDepth === 0, 'signed readings and health arrive through the ingress', first);
  const power = async (who = manager) => (await call(who, 'GET', `/v1/edge/observations?energySiteId=${SITE}&deviceId=${device}&parameter=ac_active_power`));
  const before = (await power()).json.data.length;
  await wire.down();
  const off = [await cycle(), await cycle(), await cycle()];
  check(off.every((r) => r.upload.stopped === 'offline' && r.health === false) && off[2].queueDepth === 12, 'without a connection it keeps reading and buffers', off[2]);
  await wire.up();
  const back = await cycle();
  const rows = (await power()).json.data;
  check(back.queueDepth === 0 && rows.length === before + 4 && new Set(rows.map((r) => r.observedAt)).size === rows.length, 'the buffered readings arrive once each when it returns', { back, rows: rows.length, before });
  check((await power(outsider)).status === 404 && (await call(outsider, 'GET', `/v1/edge/gateways/${gw}`)).status === 404, 'another customer sees neither the gateway nor its readings');

  console.log('── Field service under a delegation');
  const now = Date.now(), at = (h) => new Date(now + h * 3_600_000).toISOString();
  const wo = await must(manager, 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: `SYNTHETIC inverter check ${n}` }, [200, 201], 'work order raised');
  const visitIn = { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: PROV };
  check((await call(service, 'POST', '/v1/field/visits', { ...visitIn, assigneeUserId: techId })).status === 404, 'without a delegation the provider cannot dispatch');
  const d = await must(service, 'POST', '/v1/service-delegations', { providerTenantId: PROV, customerTenantId: CUST, energySiteIds: [SITE], activities: ['corrective_maintenance', 'diagnostic_session'], effectiveFrom: at(-1), expiresAt: at(240) }, 201, 'the provider proposes a delegation');
  check((await call(service, 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' })).status >= 400, 'the provider cannot approve its own delegation');
  await must(manager, 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' }, 200, 'the customer approves it');
  const asked = { ...visitIn, assigneeUserId: techId, idempotencyKey: `visit-${n}-first` };
  const v = (await must(service, 'POST', '/v1/field/visits', asked, 201, 'a visit is dispatched')).id;
  check((await call(service, 'POST', '/v1/field/visits', asked)).json?.id === v, 'the same request sent again is the same visit, not a second one');
  await must(tech, 'POST', `/v1/field/visits/${v}/transition`, { action: 'accept' }, 200, 'the technician accepts it in Field Mobile');
  const pkg = await must(tech, 'GET', `/v1/field/work-packages/${v}`, undefined, 200, 'the offline work package downloads');
  const op = (kind, payload, baseVersion) => ({ opId: `op_acc_${n}_${Math.random().toString(36).slice(2, 12)}`, kind, visitId: v, payload, baseVersion, createdAt: new Date().toISOString() });
  const queue = [op('visit.transition', { action: 'start' }, pkg.visit.version), op('observation.create', { kind: 'defect', severity: 'low', text: 'SYNTHETIC loose cable tie', recordedAt: new Date().toISOString() }),
    op('measurement.create', { parameter: 'dc_string_voltage', value: 612.4, unit: 'V', provenance: 'manual', deviceId: device, observedAt: new Date().toISOString() })];
  const sync = async (who, operations) => (await must(who, 'POST', '/v1/field/sync', { protocol: 1, operations }, 200, `${operations.length} queued change(s) sent`)).results.map((r) => r.result);
  const s1 = await sync(tech, queue), s2 = await sync(tech, queue);
  check(s1.join() === 'applied,applied,applied' && s2.join() === 'duplicate,duplicate,duplicate', 'offline work is applied once; a repeat changes nothing', { s1, s2 });
  const doc = await fetch(`${FIELD}/api/v1/documents/upload?ownerType=service_visit&ownerId=${v}&kind=photo`, { method: 'POST', headers: { authorization: `Bearer ${tech.token}`, 'content-type': 'image/png', 'x-filename': 'synthetic.png', 'idempotency-key': `acc_${n}_photo` }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
  const dj = await doc.json();
  check(doc.status === 201 && (E.EXPECT_SCANNER === 'on' ? dj.scanStatus === 'clean' : dj.state === 'quarantined'), E.EXPECT_SCANNER === 'on' ? 'evidence is scanned and stored' : 'with no scanner running, evidence stays quarantined (fails closed)', dj);

  console.log('── Diagnostic session, review');
  const session = await must(tech, 'POST', `/v1/field/visits/${v}/diagnostic-sessions`, { gatewayId: gw }, 201, 'a diagnostic session starts');
  await cycle(); await cycle();
  await must(tech, 'POST', `/v1/field/visits/${v}/diagnostic-sessions/${session.id}/intervention`, { note: 'SYNTHETIC reseated connector' }, 200, 'the intervention is marked');
  await cycle(); await cycle();
  const ver = (await must(tech, 'GET', `/v1/field/visits/${v}`, undefined, 200, 'visit read')).visit.version;
  check((await sync(tech, [op('visit.transition', { action: 'submit' }, ver)]))[0] === 'rejected', 'the visit cannot be submitted while the session is open');
  await must(tech, 'POST', `/v1/field/visits/${v}/diagnostic-sessions/${session.id}/end`, {}, 200, 'the session ends');
  check((await sync(tech, [op('visit.transition', { action: 'submit' }, ver)]))[0] === 'applied', 'then it is submitted');
  check((await call(tech, 'POST', `/v1/field/visits/${v}/transition`, { action: 'verify' })).status === 403, 'the technician cannot verify the visit');
  await must(supervisor, 'POST', `/v1/field/visits/${v}/transition`, { action: 'verify', note: 'SYNTHETIC checked' }, 200, 'the supervisor verifies it');
  const dx = (await must(manager, 'GET', `/v1/field/visits/${v}/diagnostics`, undefined, 200, 'the customer reads the diagnostics')).sessions[0];
  check(dx.parameters.some((p) => p.parameter === 'ac_active_power' && p.whole.good >= 4), 'the session shows the gateway\'s readings', dx.parameters?.map((p) => [p.parameter, p.whole]));

  console.log('── Reassigned while offline');
  const v2 = (await must(service, 'POST', '/v1/field/visits', { ...visitIn, assigneeUserId: techId, idempotencyKey: `visit-${n}-second` }, 201, 'a second visit')).id;
  await must(tech, 'POST', `/v1/field/visits/${v2}/transition`, { action: 'accept' }, 200, 'accepted');
  const pkg2 = await must(tech, 'GET', `/v1/field/work-packages/${v2}`, undefined, 200, 'downloaded for offline use');
  await must(supervisor, 'POST', `/v1/field/visits/${v2}/transition`, { action: 'assign', assigneeUserId: tech2Id }, 200, 'meanwhile the supervisor assigns someone else');
  const late = await sync(tech, [{ ...op('visit.transition', { action: 'start' }, pkg2.visit.version), visitId: v2 }]);
  check(late[0] === 'quarantined', 'work of the previous assignee is quarantined, not applied', late);
  check((await must(supervisor, 'GET', '/v1/field/sync/exceptions', undefined, 200, 'the supervisor opens the exceptions')).data.some((x) => x.visitId === v2), 'and is waiting for the supervisor');

  console.log('── Monitoring and revocation');
  const refused = await fetch(`${EDGE}/v1/edge/telemetry`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${manager.token}` }, body: '{}' });
  check(refused.status === 401, 'a person\'s session is worth nothing on the Edge host');
  await must(manager, 'POST', `/v1/edge/gateways/${gw}/revoke`, { reason: 'SYNTHETIC end of acceptance' }, 200, 'the gateway is revoked');
  const last = await agent('run', '--once', '--data', data);
  check(last.config === 'not_approved' && last.queueDepth === 4, 'a revoked gateway is refused and keeps its unsent data', last);
  check((await power()).json.data.length > rows.length, 'recorded readings stay available to the customer');
  const detail = await must(manager, 'GET', `/v1/edge/gateways/${gw}`, undefined, 200, 'gateway detail');
  check(Array.isArray(detail.signals), 'the gateway detail lists monitoring signals');
} catch (err) { console.error(err instanceof Error ? err.message : err); failures++; } finally {
  sim?.kill('SIGTERM'); await wire?.down(); rmSync(data, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed` : '\nField and Edge staging acceptance: all checks passed');
process.exit(failures ? 1 : 0);
