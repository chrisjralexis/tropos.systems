#!/usr/bin/env node
// Small, dependency-free load test for Tropos Core (demo/test profiles only — it signs in with
// synthetic accounts). Usage: node scripts/load-test.mjs [baseUrl] [seconds] [concurrency]
// Reports throughput, error rate and latency percentiles per endpoint. Never point it at production.
// OIDC stacks (the deployment rehearsal) have no dev sign-in: pass bearer tokens instead with LOAD_TOKEN_DRIVER,
// LOAD_TOKEN_ENERGY, LOAD_TOKEN_OPERATOR (and LOAD_ENERGY_SITE); endpoints without a token are left out of the mix.
const base = process.argv[2] ?? 'http://127.0.0.1:4000';
const seconds = Number(process.argv[3] ?? 20);
const concurrency = Number(process.argv[4] ?? 20);

async function login(email) {
  const r = await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
  if (!r.ok) throw new Error(`login ${email}: ${r.status} (load tests need the demo/test profile)`);
  return (await r.json()).token;
}
const env = process.env;
const oidc = Boolean(env.LOAD_TOKEN_DRIVER || env.LOAD_TOKEN_ENERGY || env.LOAD_TOKEN_OPERATOR);
const driver = oidc ? env.LOAD_TOKEN_DRIVER : await login('driver.demo@example.invalid');
const energy = oidc ? env.LOAD_TOKEN_ENERGY : await login('energy.manager@example.invalid');
const operator = oidc ? env.LOAD_TOKEN_OPERATOR : await login('operator@example.invalid');
const energySite = env.LOAD_ENERGY_SITE ?? 'esite_harbour_cold';
const mix = [
  { name: 'GET /v1/sites (public registry)', w: 4, path: '/v1/sites' },
  { name: 'GET /v1/wallet (driver)', w: 2, path: '/v1/wallet', token: driver },
  { name: 'GET /v1/notifications (driver)', w: 2, path: '/v1/notifications', token: driver },
  { name: 'GET /v1/energy/sites (portfolio)', w: 1, path: '/v1/energy/sites', token: energy },
  { name: 'GET /v1/energy/sites/:id?bucket=hour', w: 1, path: `/v1/energy/sites/${energySite}?bucket=hour`, token: energy },
  { name: 'GET /v1/sessions?scope=tenant (operator)', w: 1, path: '/v1/sessions?scope=tenant', token: operator },
].filter((m) => !('token' in m) || m.token);
const bag = mix.flatMap((m) => Array(m.w).fill(m));
const stats = new Map(mix.map((m) => [m.name, { lat: [], err: 0, codes: {} }]));
const end = Date.now() + seconds * 1000;

async function worker() {
  while (Date.now() < end) {
    const m = bag[Math.floor(Math.random() * bag.length)];
    const t = performance.now();
    let status = 0;
    try {
      const r = await fetch(base + m.path, { headers: m.token ? { authorization: `Bearer ${m.token}`, 'x-forwarded-for': `10.0.${Math.floor(Math.random() * 250)}.1` } : { 'x-forwarded-for': `10.1.${Math.floor(Math.random() * 250)}.1` } });
      status = r.status; await r.arrayBuffer();
    } catch { status = -1; }
    const s = stats.get(m.name);
    s.lat.push(performance.now() - t);
    s.codes[status] = (s.codes[status] ?? 0) + 1;
    if (status < 200 || status >= 400) s.err++;
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(0) : '—'; };
let total = 0, errs = 0;
console.log(`\nTropos Core load test · ${base} · ${seconds}s · concurrency ${concurrency}\n`);
console.log('endpoint'.padEnd(42), 'req'.padStart(6), 'err'.padStart(5), 'p50'.padStart(6), 'p95'.padStart(6), 'p99'.padStart(6), ' ms');
for (const [name, s] of stats) {
  total += s.lat.length; errs += s.err;
  console.log(name.padEnd(42), String(s.lat.length).padStart(6), String(s.err).padStart(5), pct(s.lat, 50).padStart(6), pct(s.lat, 95).padStart(6), pct(s.lat, 99).padStart(6), ' ', JSON.stringify(s.codes));
}
console.log(`\ntotal ${total} requests, ${(total / seconds).toFixed(1)} req/s, error rate ${((errs / Math.max(1, total)) * 100).toFixed(2)}%`);
process.exitCode = errs / Math.max(1, total) > 0.01 ? 1 : 0;
