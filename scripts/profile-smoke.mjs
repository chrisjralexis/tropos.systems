#!/usr/bin/env node
// Production-profile start-up smoke test: boots the real API process with TROPOS_ENV=production and
// DEPLOYMENT_PROFILE=energy_production (simulation off, OIDC, Postgres safeguards) and checks that it starts,
// reports its capabilities, serves Energy and refuses charging and payments. No external service is contacted.
//   node scripts/profile-smoke.mjs <postgres-url-of-a-disposable-database>   (the schema OWNER: it runs the migrations; the
//   API then starts as a separate runtime login created here, because production refuses to serve as the owner — C.9V)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { ensureRuntimeLogin } from './db-runtime-login.mjs';

const db = process.argv[2];
if (!db) { console.error('usage: profile-smoke.mjs <postgres-url>'); process.exit(2); }
const port = 4790;
const env = {
  ...process.env, TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', PORT: String(port), DATABASE_URL: db,
  AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/.well-known/jwks.json', OIDC_AUDIENCE: 'tropos',
  SESSION_SECRET: 'profile-smoke-'.padEnd(48, 'x'), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', CLAMAV_HOST: '127.0.0.1', AUTO_SEED: 'off',
  OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-profile-smoke', S3_REGION: 'us-east-1', S3_ENDPOINT: 'https://s3.example.invalid', AWS_ACCESS_KEY_ID: 'profile-smoke-placeholder', AWS_SECRET_ACCESS_KEY: 'profile-smoke-placeholder', ENGINE: 'off', LOG_LEVEL: 'warn', // C.9.1: production refuses local storage; S3 is not contacted at start-up
};
for (const k of ['SIMULATION', 'CAP_CHARGING', 'CAP_PAYMENTS']) delete env[k];
// Always test the current code: build the production bundle first.
await new Promise((res, rej) => spawn('npm', ['run', 'build', '-w', '@tropos/core-api'], { stdio: 'inherit' }).on('exit', (c) => (c === 0 ? res() : rej(new Error('build failed')))));
const prebuilt = existsSync('services/core-api/dist/server.mjs');
const run = (args) => new Promise((res, rej) => { const p = spawn(args[0], args.slice(1), { cwd: 'services/core-api', env, stdio: 'inherit' }); p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`${args.join(' ')} exited ${c}`)))); });
await run(prebuilt ? ['node', 'dist/cli.mjs', 'migrate'] : ['npx', 'tsx', 'src/db/cli.ts', 'migrate']);
// C.9V VG-04: first prove production refuses the owner login, then start as the runtime login.
const asOwner = await new Promise((res) => { const p = spawn(prebuilt ? 'node' : 'npx', prebuilt ? ['dist/server.mjs'] : ['tsx', 'src/server.ts'], { cwd: 'services/core-api', env: { ...env, PORT: String(port + 1) }, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = ''; p.stderr.on('data', (d) => { err += d; }); const t = setTimeout(() => { p.kill(); res({ code: null, err }); }, 30_000); p.on('exit', (code) => { clearTimeout(t); res({ code, err }); }); });
env.DATABASE_URL = await ensureRuntimeLogin(db, 'tropos_runtime', `profile-smoke-${randomBytes(9).toString('hex')}`);
const srv = spawn(prebuilt ? 'node' : 'npx', prebuilt ? ['dist/server.mjs'] : ['tsx', 'src/server.ts'], { cwd: 'services/core-api', env, stdio: ['ignore', 'pipe', 'inherit'] });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); if (!ok) failed++; };
check('production refuses to serve as the schema owner (C.9V VG-04)', asOwner.code !== null && asOwner.code !== 0 && /not separated from the schema owner/.test(asOwner.err), `exit ${asOwner.code}`);
try {
  const base = `http://127.0.0.1:${port}`;
  let ready = null;
  for (let i = 0; i < 60 && !ready; i++) { try { const r = await fetch(`${base}/readyz`); if (r.ok) ready = await r.json(); } catch { /* starting */ } if (!ready) await new Promise((r) => setTimeout(r, 1000)); }
  check('API starts in production with simulation off', !!ready, ready ? `schema ${ready.schema}` : 'not ready after 60 s');
  const caps = await (await fetch(`${base}/v1/capabilities`)).json();
  check('profile is energy_production', caps.deploymentProfile === 'energy_production' && caps.environment === 'production');
  check('no capability is simulated', Object.values(caps.capabilities).every((x) => x.mode !== 'simulated'));
  check('charging, payments, wallets are off', ['charging', 'payments', 'wallets'].every((k) => caps.capabilities[k].mode === 'off'));
  check('energy monitoring and services are live', caps.capabilities.energy_monitoring.mode === 'live' && caps.capabilities.energy_services.mode === 'live');
  const s = await fetch(`${base}/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  check('charging refused server-side (503 capability_disabled)', s.status === 503 && (await s.json()).error.code === 'capability_disabled');
  const w = await fetch(`${base}/v1/payments/webhooks/pay.sandbox`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  check('payment webhooks refused (503)', w.status === 503);
  const e = await fetch(`${base}/v1/energy/sites`);
  check('energy API requires authentication (401, not 503)', e.status === 401);
  const d = await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"x@example.invalid"}' });
  check('development sign-in is not available', d.status === 404 || d.status === 403);
} finally { srv.kill('SIGTERM'); }
console.log(failed ? `${failed} check(s) failed` : 'profile smoke: all checks passed');
process.exit(failed ? 1 : 0);
