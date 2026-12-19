// Real processes end to end (ADR-0010; docs/98 §7 step 2b): Tropos Core API, the synthetic Modbus simulator and the
// agent CLI each run as their own process. The agent reaches Core through a TCP proxy this test can switch off, to
// rehearse a connectivity outage. Synthetic data only; nothing connects to real equipment or networks.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = path.resolve(__dirname, '..', '..', '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');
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
  const { stdout } = await run(TSX, [AGENT, ...args], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, timeout: 60_000 });
  return JSON.parse(stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1)!);
};

beforeAll(async () => {
  [apiPort, simPort, proxyPort] = [await freePort(), await freePort(), await freePort()];
  api = `http://127.0.0.1:${apiPort}`;
  procs.push(spawn(TSX, ['src/server.ts'], { cwd: path.join(ROOT, 'services/core-api'), env: { ...process.env, PORT: String(apiPort), TROPOS_ENV: 'test', RATE_LIMIT_PER_MIN: '5000', AUTH_RATE_LIMIT_PER_MIN: '1000', RATE_LIMIT_PER_USER_PER_MIN: '100000' }, stdio: 'ignore' }));
  procs.push(spawn(TSX, [AGENT, 'simulate', '--port', String(simPort)], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, stdio: 'ignore' }));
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

  it('after revocation the agent is refused and keeps its data; nothing is deleted without an acknowledgement', async () => {
    expect((await call('POST', `/v1/edge/gateways/${gatewayId}/revoke`, { reason: 'SYNTHETIC end of laboratory run' })).status).toBe(200);
    const r = await agent('run', '--once', '--data', data);
    expect(r).toMatchObject({ config: 'not_approved', upload: { stopped: 'not_approved' }, queueDepth: 4 });
  });
});
