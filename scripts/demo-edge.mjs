// C.9I: the Edge laboratory inside `npm run demo` — synthetic only, loopback only.
//
//   • the synthetic Modbus TCP simulator (`edge-agent simulate`, describes no real product) on 127.0.0.1:15020;
//   • a switchable local uplink (TCP relay 127.0.0.1:4010 → Core API :4000) that the agent uses, so a connectivity
//     outage can be rehearsed without touching any real network;
//   • one demonstration gateway at the fictional-data installation esite_harbour_cold, enrolled with its own Ed25519
//     key, approved by fingerprint as the synthetic energy manager, mapped to the simulator, and the agent running.
//
// The uplink is switched with `npm run demo:edge -- offline|online|status`, which talks to a control listener on
// 127.0.0.1:4011 (loopback only, not reachable from other machines). Nothing here writes to equipment: the agent and
// simulator are the read-only C.9E.1 components; the simulator refuses and counts any write function code.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { tsxCommand } from './platform.mjs';

export const EDGE_PORTS = { simulator: 15020, uplink: 4010, control: 4011 };
const CLI = path.resolve('services/edge-agent/src/cli.ts');
const API = 'http://127.0.0.1:4000';

function relay(listen, target) {
  let online = true;
  const socks = new Set();
  const server = net.createServer((c) => {
    if (!online) { c.destroy(); return; }
    const u = net.connect(target, '127.0.0.1');
    socks.add(c); socks.add(u);
    const end = () => { c.destroy(); u.destroy(); socks.delete(c); socks.delete(u); };
    c.on('error', end); u.on('error', end); c.on('close', end); u.on('close', end);
    c.pipe(u).pipe(c);
  });
  return {
    listen: () => new Promise((ok, fail) => { server.once('error', fail); server.listen(listen, '127.0.0.1', ok); }),
    set: (v) => { online = v; if (!v) for (const s of socks) s.destroy(); },
    get online() { return online; },
    close: () => new Promise((ok) => { for (const s of socks) s.destroy(); server.close(() => ok()); }),
  };
}

async function call(token, method, p, body) {
  const r = await fetch(`${API}${p}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${json?.error?.message ?? ''}`);
  return json;
}
const runCli = (args, env) => new Promise((ok, fail) => {
  const p = spawn(...tsxCommand([CLI, ...args]), { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (code) => (code === 0 ? ok(JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1))) : fail(new Error(err.slice(-500) || `exit ${code}`))));
});

/** Start the Edge laboratory. `spawnManaged(name, cmd, args, env)` starts a long-running child in the launcher's process
 *  group bookkeeping so shutdown reaches it. Returns a summary and a cleanup function. */
export async function startEdgeLab({ env, spawnManaged, log = console.log }) {
  const data = mkdtempSync(path.join(os.tmpdir(), 'tropos-demo-edge-'));
  const uplink = relay(EDGE_PORTS.uplink, 4000);
  await uplink.listen();
  const control = http.createServer((req, res) => {
    const m = /^\/edge\/network\/(online|offline|status)$/.exec(req.url ?? '');
    if (!m || (m[1] !== 'status' && req.method !== 'POST')) { res.writeHead(404).end(); return; }
    if (m[1] !== 'status') uplink.set(m[1] === 'online');
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ uplink: uplink.online ? 'online' : 'offline' }));
  });
  await new Promise((ok, fail) => { control.once('error', fail); control.listen(EDGE_PORTS.control, '127.0.0.1', ok); });
  spawnManaged('edge-sim', ...tsxCommand([CLI, 'simulate', '--port', String(EDGE_PORTS.simulator)]), env);

  // Provision the demonstration gateway exactly as a person and a gateway would, through the public endpoints.
  const { token } = await call(null, 'POST', '/v1/auth/dev-login', { email: 'energy.manager@example.invalid' });
  const g = await call(token, 'POST', '/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name: 'SYNTHETIC demonstration gateway (laboratory)', pollSeconds: 15 });
  const e = await runCli(['enrol', '--api', `http://127.0.0.1:${EDGE_PORTS.uplink}`, '--code', g.enrolmentCode, '--data', data], env);
  await call(token, 'POST', `/v1/edge/gateways/${g.gateway.id}/approve`, { fingerprint: e.fingerprint });
  await call(token, 'POST', `/v1/edge/gateways/${g.gateway.id}/mappings`, { deviceId: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: EDGE_PORTS.simulator, unitId: 1 });
  spawnManaged('edge-agent', ...tsxCommand([CLI, 'run', '--data', data]), env);
  log(`• Edge laboratory: gateway ${g.gateway.id} enrolled (fingerprint ${e.fingerprint}), approved, mapped to the simulator; agent running`);
  return {
    gatewayId: g.gateway.id,
    cleanup: async () => { await uplink.close(); await new Promise((ok) => control.close(() => ok())); try { rmSync(data, { recursive: true, force: true }); } catch { /* best effort */ } },
  };
}

// `npm run demo:edge -- offline|online|status` (talks to the running launcher only, on loopback).
// `npm run demo:edge -- enrol TEC-XXXX-XXXX-XXXX-XXXX` enrols an ADDITIONAL synthetic gateway created in Energy → Edge &
// connectivity, prints its fingerprint for approval, then runs its agent in this terminal until Ctrl+C (Journey C).
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/demo-edge.mjs')) {
  const action = process.argv[2] ?? 'status';
  if (action === 'enrol') {
    const code = process.argv[3] ?? '';
    if (!/^TEC-/i.test(code)) { console.error('usage: npm run demo:edge -- enrol TEC-XXXX-XXXX-XXXX-XXXX (the code Energy showed once)'); process.exit(2); }
    const dir = mkdtempSync(path.join(os.tmpdir(), 'tropos-demo-edge-extra-'));
    const e = await runCli(['enrol', '--api', `http://127.0.0.1:${EDGE_PORTS.uplink}`, '--code', code, '--data', dir], process.env).catch((err) => { console.error(`Enrolment refused: ${err.message}`); process.exit(1); });
    console.log(`Gateway ${e.gatewayId} enrolled. Fingerprint to compare and approve in Energy → Edge & connectivity:\n\n    ${e.fingerprint}\n`);
    console.log('Running its agent here (it waits for approval and a mapping; Ctrl+C stops it and removes its local data).');
    const p = spawn(...tsxCommand([CLI, 'run', '--data', dir]), { stdio: 'inherit' });
    const end = () => { p.kill('SIGTERM'); };
    process.on('SIGINT', end); process.on('SIGTERM', end);
    p.on('exit', () => { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); process.exit(0); });
  } else {
  if (!['online', 'offline', 'status'].includes(action)) { console.error('usage: npm run demo:edge -- online|offline|status | enrol <code>'); process.exit(2); }
  try {
    const r = await fetch(`http://127.0.0.1:${EDGE_PORTS.control}/edge/network/${action}`, { method: action === 'status' ? 'GET' : 'POST' });
    console.log(`Edge laboratory uplink: ${(await r.json()).uplink}`);
  } catch { console.error('The Edge laboratory is not running (start it with `npm run demo`).'); process.exit(1); }
  }
}
