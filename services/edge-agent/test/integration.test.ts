// Real processes end to end (ADR-0010; docs/98 §7 step 2b): Tropos Core API, the synthetic Modbus simulator and the
// agent CLI each run as their own process. The agent reaches Core through a TCP proxy this test can switch off, to
// rehearse a connectivity outage. Synthetic data only; nothing connects to real equipment or networks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, statSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { Queue } from '../src/queue';

const T0 = Date.UTC(2026, 10, 20, 12, 0, 0);
const sample = { equipment: 'edev_harbour_inv1', parameter: 'device_status', value: 1, unit: 'code', profile: 'synthetic.inverter@1', quality: 'good' as const };
const run = promisify(execFile);
const ROOT = path.resolve(__dirname, '..', '..', '..');
const TSX = ['--import', 'tsx']; // one Node process, so that it starts and stops the same way on every system
const AGENT = path.resolve(__dirname, '..', 'src', 'cli.ts');
const procs: ChildProcess[] = [];
const freePort = () => new Promise<number>((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => ok(p)); }); });
async function waitFor(url: string, ms = 90_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if ((await fetch(url)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 300)); }
  throw new Error(`timeout waiting for ${url}`);
}

/** A switchable TCP proxy standing in for the gateway's internet connection. */
function proxy(listen: number, target: number) {
  let server: net.Server | null = null;
  const socks = new Set<net.Socket>();
  return {
    up: () => new Promise<void>((ok) => {
      server = net.createServer((c) => { const u = net.connect(target, '127.0.0.1'); socks.add(c); socks.add(u); c.pipe(u).pipe(c); const end = () => { c.destroy(); u.destroy(); }; c.on('error', end); u.on('error', end); c.on('close', end); });
      server.listen(listen, '127.0.0.1', () => ok());
    }),
    down: () => new Promise<void>((ok) => { for (const s of socks) s.destroy(); socks.clear(); if (server) server.close(() => ok()); else ok(); server = null; }),
  };
}

let api = '', apiPort = 0, simPort = 0, proxyPort = 0, net1: ReturnType<typeof proxy>, data = '', token = '';
const call = async (method: string, p: string, body?: unknown) => {
  const r = await fetch(`${api}${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) as any };
};
const agent = async (...args: string[]) => {
  const { stdout } = await run(process.execPath, [...TSX, AGENT, ...args], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, timeout: 60_000 });
  return JSON.parse(stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1)!);
};

beforeAll(async () => {
  [apiPort, simPort, proxyPort] = [await freePort(), await freePort(), await freePort()];
  api = `http://127.0.0.1:${apiPort}`;
  procs.push(spawn(process.execPath, [...TSX, 'src/server.ts'], { cwd: path.join(ROOT, 'services/core-api'), env: { ...process.env, PORT: String(apiPort), TROPOS_ENV: 'test', RATE_LIMIT_PER_MIN: '5000', AUTH_RATE_LIMIT_PER_MIN: '1000', RATE_LIMIT_PER_USER_PER_MIN: '100000' }, stdio: 'ignore' }));
  procs.push(spawn(process.execPath, [...TSX, AGENT, 'simulate', '--port', String(simPort)], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, stdio: 'ignore' }));
  await waitFor(`${api}/readyz`);
  net1 = proxy(proxyPort, apiPort);
  await net1.up();
  data = mkdtempSync(path.join(tmpdir(), 'tropos-edge-'));
  token = ((await (await fetch(`${api}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'energy.manager@example.invalid' }) })).json()) as { token: string }).token;
}, 120_000);
afterAll(async () => { await net1?.down(); for (const p of procs) p.kill('SIGTERM'); });

describe('gateway lifecycle with real processes', () => {
  let gatewayId = '';
  it('enrols with a code, is approved by fingerprint, polls the simulator read-only and delivers', async () => {
    const g = await call('POST', '/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name: 'SYNTHETIC laboratory gateway', pollSeconds: 5 });
    expect(g.status, JSON.stringify(g.json)).toBe(201);
    gatewayId = g.json.gateway.id;
    const e = await agent('enrol', '--api', `http://127.0.0.1:${proxyPort}`, '--code', g.json.enrolmentCode, '--data', data);
    expect(e.gatewayId).toBe(gatewayId);
    // Before approval nothing is sent or accepted.
    expect((await agent('run', '--once', '--data', data)).config).toBe('not_approved');
    expect((await call('POST', `/v1/edge/gateways/${gatewayId}/approve`, { fingerprint: e.fingerprint })).status).toBe(200);
    expect((await call('POST', `/v1/edge/gateways/${gatewayId}/mappings`, { deviceId: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: simPort, unitId: 1 })).status).toBe(201);
    const r = await agent('run', '--once', '--data', data);
    expect(r).toMatchObject({ config: 'ok', read: 4, upload: { stopped: 'empty', acked: 1 }, health: true, queueDepth: 0 });
    const o = await call('GET', '/v1/edge/observations?energySiteId=esite_harbour_cold&deviceId=edev_harbour_inv1');
    const by = Object.fromEntries(o.json.data.map((x: any) => [x.parameter, x]));
    expect(Object.keys(by).sort()).toEqual(['ac_active_power', 'ac_energy_total_kwh', 'device_status', 'inverter_temperature']);
    expect(by.ac_active_power).toMatchObject({ value: 41.2, unit: 'kW', quality: 'good', source: 'edge' });
    expect(by.inverter_temperature).toMatchObject({ value: 41.2, unit: '°C', quality: 'good' });
    expect(by.ac_energy_total_kwh.value).toBeGreaterThanOrEqual(1000); // the simulator's counter advances every 5 s
    expect(by.ac_energy_total_kwh.unit).toBe('kWh');
  });

  it('keeps polling through an outage, buffers locally, and delivers everything once when the connection returns', async () => {
    await net1.down();
    const a = await agent('run', '--once', '--data', data);
    await new Promise((r) => setTimeout(r, 1100)); // distinct observation instants
    const b = await agent('run', '--once', '--data', data);
    expect(a).toMatchObject({ config: 'offline', read: 4, upload: { stopped: 'offline' }, health: false });
    expect(b.queueDepth).toBe(8);
    await net1.up();
    const c = await agent('run', '--once', '--data', data);
    expect(c).toMatchObject({ config: 'ok', read: 4, upload: { stopped: 'empty' }, health: true, queueDepth: 0 });
    const o = await call('GET', '/v1/edge/observations?energySiteId=esite_harbour_cold&deviceId=edev_harbour_inv1&parameter=ac_active_power');
    expect(o.json.data).toHaveLength(4); // one before, two buffered, one after: none lost, none doubled
    expect(new Set(o.json.data.map((x: any) => x.observedAt)).size).toBe(4);
    const d = await call('GET', `/v1/edge/gateways/${gatewayId}`);
    expect(d.json.gateway).toMatchObject({ connectivity: 'online', agentVersion: '0.1.0-alpha.1' });
    expect(d.json.mappings[0].communication).toMatchObject({ ok: true });
  });

  it('readings lost in an outage are reported once, and forgotten on the receipt of the real Tropos Core (C.10.2)', async () => {
    await net1.down();
    for (let i = 0; i < 3; i++) { // room for four readings: the first four wait in a batch, the next two polls are lost
      expect(await agent('run', '--once', '--data', data, '--queue-cap', '4')).toMatchObject({ upload: { stopped: 'offline' }, health: false, queueDepth: 4 });
      await new Promise((r) => setTimeout(r, 1100));
    }
    await net1.up();
    const lost = async () => (await call('GET', `/v1/edge/gateways/${gatewayId}`)).json.dataLoss.map((l: any) => [l.observations, l.reason]);
    expect(await lost()).toEqual([]);
    for (let i = 0; i < 2; i++) { // the second report has nothing more to say
      expect(await agent('run', '--once', '--data', data)).toMatchObject({ config: 'ok', health: true, queueDepth: 0 });
      expect(await lost()).toEqual([[4, 'queue_full'], [4, 'queue_full']]);
    }
    const q = new Queue(path.join(data, 'queue.db'));
    try { expect(q.unreportedLoss()).toEqual([]); } finally { q.close(); }
  }, 60_000); // five real processes with pauses between readings

  it('a queue destroyed twice during an outage: polling goes on with the last configuration, and the real Tropos Core keeps two incidents of unknown size, each once (B50)', async () => {
    const file = path.join(data, 'queue.db'), damages = async () => (await call('GET', `/v1/edge/gateways/${gatewayId}`)).json;
    const before = (await damages()).dataLoss;
    /** One page of the readings is overwritten; the pages with the configuration stay readable. */
    const damage = () => { { const q = new Queue(file); q.push(Array.from({ length: 2000 }, (_, i) => ({ ...sample, observedAt: new Date(T0 + i * 1000).toISOString(), collectedAt: new Date(T0 + i * 1000).toISOString() }))); q.close(); }
      const size = statSync(file).size, fd = openSync(file, 'r+'); writeSync(fd, Buffer.alloc(8192, 0xa5), 0, 8192, Math.floor(size / 2 / 4096) * 4096); closeSync(fd); };
    await net1.down();
    damage(); const a = await agent('run', '--once', '--data', data); expect(a).toMatchObject({ config: 'offline', read: 4, health: false });
    damage(); const b = await agent('run', '--once', '--data', data); expect(b).toMatchObject({ config: 'offline', read: 4, health: false });
    await net1.up();
    for (let i = 0; i < 3; i++) expect(await agent('run', '--once', '--data', data)).toMatchObject({ config: 'ok', health: true, queueDepth: 0 });
    const d = await damages();
    expect(d.queueDamage).toHaveLength(2); expect(new Set(d.queueDamage.map((x: any) => x.at)).size).toBe(2);
    expect(d.queueDamage.every((x: any) => x.recovered > 0)).toBe(true);
    expect(d.dataLoss).toEqual(before); // no number was invented for either
    expect(d.gateway.healthReport).toMatchObject({ acceptedAt: expect.any(String), refusedAt: null });
  }, 60_000);

  it('after revocation the agent is refused and keeps its data; nothing is deleted without an acknowledgement', async () => {
    expect((await call('POST', `/v1/edge/gateways/${gatewayId}/revoke`, { reason: 'SYNTHETIC end of laboratory run' })).status).toBe(200);
    const r = await agent('run', '--once', '--data', data);
    expect(r).toMatchObject({ config: 'not_approved', upload: { stopped: 'not_approved' }, queueDepth: 4 });
  });
});

// C.9EF (docs/98 §7 step 3): Field and Edge together, with real processes. A provider technician runs a diagnostic
// session on a visit while the agent polls the simulator (read-only); the supervisor verifies the visit; the owner's
// report staff prepare a controlled diagnostic summary, which a different person approves and issues.
describe('Field visit with an Edge diagnostic session (combined)', () => {
  const tokens = new Map<string, string>();
  const as = async (email: string, method: string, p: string, body?: unknown) => {
    if (!tokens.has(email)) tokens.set(email, ((await (await fetch(`${api}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json()) as { token: string }).token);
    const r = await fetch(`${api}${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.get(email)}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json: any = null; try { json = text ? JSON.parse(text) : null; } catch { json = text; }
    return { status: r.status, json };
  };
  const MGR = 'energy.manager@example.invalid', REV = 'engineering.reviewer@example.invalid', SVC = 'service.manager@example.invalid',
    TECH = 'field.technician@example.invalid', SUP = 'field.supervisor@example.invalid', OWNER = 'facilities@example.invalid';
  const pause = () => new Promise((r) => setTimeout(r, 1100)); // distinct observation instants

  it('runs from visit to issued diagnostic summary', async () => {
    // A gateway at the installation, polling the simulator.
    const data2 = mkdtempSync(path.join(tmpdir(), 'tropos-edge-ef-'));
    const g = await as(MGR, 'POST', '/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name: 'SYNTHETIC portable diagnostic gateway', pollSeconds: 5 });
    expect(g.status, JSON.stringify(g.json)).toBe(201);
    const e = await agent('enrol', '--api', `http://127.0.0.1:${proxyPort}`, '--code', g.json.enrolmentCode, '--data', data2);
    expect((await as(MGR, 'POST', `/v1/edge/gateways/${g.json.gateway.id}/approve`, { fingerprint: e.fingerprint })).status).toBe(200);
    expect((await as(MGR, 'POST', `/v1/edge/gateways/${g.json.gateway.id}/mappings`, { deviceId: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: simPort, unitId: 1 })).status).toBe(201);

    // The customer delegates corrective maintenance with diagnostic sessions to REAP; a visit is dispatched.
    const now = Date.now();
    const d = await as(SVC, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
      activities: ['corrective_maintenance', 'diagnostic_session'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 30 * 86_400_000).toISOString() });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    expect((await as(OWNER, 'POST', `/v1/service-delegations/${d.json.id}/decision`, { decision: 'approve' })).status).toBe(200); // the customer approves
    const wo = await as(MGR, 'POST', '/v1/work-orders', { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'SYNTHETIC inverter output check' });
    expect(wo.status, JSON.stringify(wo.json)).toBe(201);
    const v = await as(SVC, 'POST', '/v1/field/visits', { workOrderId: wo.json.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
    expect(v.status, JSON.stringify(v.json)).toBe(201);
    const V = v.json.id as string;
    for (const action of ['accept', 'start']) expect((await as(TECH, 'POST', `/v1/field/visits/${V}/transition`, { action })).status).toBe(200);

    // The technician starts a session on the gateway; the agent polls before and after the marked intervention.
    const gws = await as(TECH, 'GET', `/v1/field/visits/${V}/diagnostic-gateways`);
    expect(gws.json.data.map((x: any) => x.id)).toContain(g.json.gateway.id);
    const s = await as(TECH, 'POST', `/v1/field/visits/${V}/diagnostic-sessions`, { gatewayId: g.json.gateway.id });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    for (let i = 0; i < 3; i++) { await pause(); expect((await agent('run', '--once', '--data', data2)).upload.stopped).toBe('empty'); }
    await pause();
    expect((await as(TECH, 'POST', `/v1/field/visits/${V}/diagnostic-sessions/${s.json.id}/intervention`, { note: 'SYNTHETIC DC isolator re-seated' })).status).toBe(200);
    for (let i = 0; i < 3; i++) { await pause(); expect((await agent('run', '--once', '--data', data2)).upload.stopped).toBe('empty'); }
    await pause();
    expect((await as(TECH, 'POST', `/v1/field/visits/${V}/diagnostic-sessions/${s.json.id}/end`, {})).status).toBe(200);
    expect((await as(TECH, 'POST', `/v1/field/visits/${V}/transition`, { action: 'submit' })).status).toBe(200);

    // Review: the supervisor sees the telemetry with the comparison, then verifies the recorded activity.
    const diag = await as(SUP, 'GET', `/v1/field/visits/${V}/diagnostics`);
    const p = diag.json.sessions[0].parameters.find((x: any) => x.parameter === 'ac_active_power');
    expect(p.prePost.before.good).toBe(3);
    expect(p.prePost.after.good).toBe(3);
    expect(p.prePost.meanChange).toBe(0); // the simulator's output did not change: a descriptive result, not a judgement
    const energy = diag.json.sessions[0].parameters.find((x: any) => x.parameter === 'ac_energy_total_kwh');
    expect(energy.whole.energyKwh).toBeGreaterThan(0); // the counter advanced during the window
    expect((await as(SUP, 'POST', `/v1/field/visits/${V}/transition`, { action: 'verify', note: 'SYNTHETIC checked' })).status).toBe(200);

    // Controlled report: prepared by the owner's report staff, approved and issued by a different person.
    const r = await as(MGR, 'POST', '/v1/energy/sites/esite_harbour_cold/reports', { kind: 'diagnostic', visitId: V });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const rv = r.json.revisionId as string;
    expect((await as(MGR, 'POST', `/v1/energy/report-revisions/${rv}/submit`, {})).status).toBe(200);
    const doc = await fetch(`${api}/v1/energy/report-revisions/${rv}/document`, { headers: { authorization: `Bearer ${tokens.get(REV) ?? (await as(REV, 'GET', '/v1/me'), tokens.get(REV))}` } });
    expect(await doc.text()).toContain('SYNTHETIC DC isolator re-seated');
    const decision = await as(REV, 'POST', `/v1/energy/report-revisions/${rv}/decision`, { decision: 'approved', reviewedSha256: doc.headers.get('x-report-material-sha256') });
    expect(decision.status, JSON.stringify(decision.json)).toBe(200);
    expect((await as(REV, 'POST', `/v1/energy/report-revisions/${rv}/issue`, {})).status).toBe(200);
    expect((await as(SVC, 'GET', `/v1/energy/report-revisions/${rv}/document`)).status).toBe(404); // the provider never reads the customer's controlled reports
  }, 180_000);
});
