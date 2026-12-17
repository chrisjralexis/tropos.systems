#!/usr/bin/env node
// Production-like local smoke test of the STAGING profile, against a mock OpenID provider.
// Requires an empty PostgreSQL database: STAGING_SMOKE_DATABASE_URL=postgres://… node scripts/staging-smoke.mjs
// Checks: config guards, migrations, admin bootstrap → invitation → IdP sign-in (with MFA) → Tropos
// session, dev sign-in refused, synthetic data absent, Operations prototypes/dev routes hidden.
import { ensureRuntimeLogin } from './db-runtime-login.mjs';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const req = createRequire(path.join(root, 'services/core-api/package.json'));
const { generateKeyPair, exportJWK, SignJWT } = await import(req.resolve('jose'));

const DB = process.env.STAGING_SMOKE_DATABASE_URL;
if (!DB) { console.error('Set STAGING_SMOKE_DATABASE_URL to an EMPTY PostgreSQL database'); process.exit(2); }
const IDP = 'http://127.0.0.1:4210', API = 'http://127.0.0.1:4200', OPS = 'http://127.0.0.1:4300';
const AUD = 'tropos-staging-api';
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++; };

// ── Mock IdP: discovery + JWKS; tokens are minted locally ───────────────────
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'smoke-1', alg: 'RS256', use: 'sig' };
const idp = createServer((rq, rs) => {
  rs.setHeader('content-type', 'application/json');
  if (rq.url === '/.well-known/openid-configuration') return rs.end(JSON.stringify({ issuer: IDP, jwks_uri: `${IDP}/jwks`, authorization_endpoint: `${IDP}/authorize`, token_endpoint: `${IDP}/token` }));
  if (rq.url === '/jwks') return rs.end(JSON.stringify({ keys: [jwk] }));
  rs.statusCode = 404; rs.end('{}');
}).listen(4210, '127.0.0.1');
// The invited, verified e-mail is in every token (Core binds invitation acceptance to it: C.3 INV-02).
const idToken = (sub, amr) => new SignJWT({ amr, email: 'smoke.admin@example.invalid', email_verified: true }).setProtectedHeader({ alg: 'RS256', kid: 'smoke-1' }).setIssuer(IDP).setAudience(AUD).setSubject(sub).setIssuedAt().setExpirationTime('10m').sign(privateKey);

const env = { ...process.env, TROPOS_ENV: 'staging', AUTH_MODE: 'oidc', OIDC_ISSUER: IDP, OIDC_JWKS_URL: `${IDP}/jwks`, OIDC_AUDIENCE: AUD, OIDC_CLIENT_ID: 'tropos-ops',
  DATABASE_URL: DB, TROPOS_REHEARSAL: 'local', SESSION_SECRET: randomBytes(32).toString('hex'), RATE_LIMIT_STORE: 'postgres', AUTO_SEED: 'off', PORT: '4200', UPLOAD_SCANNER: 'clamav', CLAMAV_HOST: '127.0.0.1', OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: path.join(root, '.data/smoke-objects') };
const procs = [];
// Each child runs in its own process group: killing only `npx` left the tsx server running, holding the port and the
// database for the next run (found in C.4.6).
const stop = () => { procs.forEach((p) => { try { process.kill(-p.pid, 'SIGTERM'); } catch { p.kill(); } }); idp.close(); };
try {
  // Config guards: dev auth must be refused before anything starts.
  let refused = false;
  try { execFileSync('npx', ['tsx', '-e', "import('./src/config.ts').then(m=>m.loadConfig(process.env))"], { cwd: path.join(root, 'services/core-api'), env: { ...env, AUTH_MODE: 'dev' }, stdio: 'pipe' }); } catch { refused = true; }
  check(refused, 'staging refuses AUTH_MODE=dev');

  execFileSync('npm', ['run', 'db:migrate', '-w', '@tropos/core-api'], { cwd: root, env, stdio: 'pipe' });
  // C.9V VG-04: migrations ran as the owner (STAGING_SMOKE_DATABASE_URL); everything else runs as the runtime login.
  env.DATABASE_URL = await ensureRuntimeLogin(DB, 'tropos_runtime', `staging-smoke-${randomBytes(9).toString('hex')}`);
  const boot = execFileSync('npm', ['run', 'db:bootstrap-admin', '-w', '@tropos/core-api', '--', 'smoke.admin@example.invalid'], { cwd: root, env, stdio: 'pipe' }).toString();
  const invite = /Single-use token[^:]*: (\S+)/.exec(boot)?.[1];
  check(!!invite, 'bootstrap-admin issued a single-use platform_admin invitation');

  procs.push(spawn('npx', ['tsx', 'src/server.ts'], { cwd: path.join(root, 'services/core-api'), env, stdio: 'ignore', detached: true }));
  procs.push(spawn('node', ['server.mjs'], { cwd: path.join(root, 'apps/operations'), env: { ...process.env, TROPOS_ENV: 'staging', PORT: '4300', TROPOS_API_URL: API }, stdio: 'ignore', detached: true }));
  // C.4.6: a second API instance with Transition explicitly enabled, and the Transition web server. Started now, before
  // the administrator exists: every non-demo instance disables @example.invalid (synthetic) accounts when it boots.
  const API_T = 'http://127.0.0.1:4201', TR = 'http://127.0.0.1:4400';
  procs.push(spawn('npx', ['tsx', 'src/server.ts'], { cwd: path.join(root, 'services/core-api'), env: { ...env, PORT: '4201', ENGINE: 'off', CAP_TRANSITION_MRV: 'live', REPORTS_INCLUDE_SYNTHETIC: 'off' }, stdio: 'ignore', detached: true }));
  procs.push(spawn('node', ['server.mjs'], { cwd: path.join(root, 'apps/transition'), env: { ...process.env, TROPOS_ENV: 'staging', PORT: '4400', TROPOS_API_URL: API_T }, stdio: 'ignore', detached: true }));
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${API_T}/readyz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
  for (let i = 0; i < 30; i++) { try { if ((await fetch(`${TR}/healthz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 500)); }
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${API}/readyz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
  for (let i = 0; i < 30; i++) { try { if ((await fetch(`${OPS}/healthz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 500)); }

  const meta = await (await fetch(`${API}/v1/meta`)).json();
  check(meta.authMode === 'oidc' && meta.profile === 'staging', `API reports staging + oidc (${meta.profile}/${meta.authMode})`);
  check((await fetch(`${API}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"admin@example.invalid"}' })).status >= 400, 'dev sign-in endpoint refused');
  const sites = await (await fetch(`${API}/v1/sites`)).json();
  check(Array.isArray(sites.data) && sites.data.length === 0, `no synthetic demo data in staging (sites: ${sites.data?.length})`);

  // Accept the invitation as the IdP user, then exchange for a Tropos session.
  const noMfa = await idToken('idp|smoke-admin', ['pwd']);
  const acc = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${noMfa}` }, body: JSON.stringify({ token: invite, displayName: 'Smoke Admin' }) });
  check(acc.status === 200 || acc.status === 201, `invitation accepted with an IdP token (${acc.status})`);
  const s1 = await fetch(`${API}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: noMfa }) });
  const sess1 = s1.ok ? await s1.json() : null;
  const h1 = sess1 ? await fetch(`${API}/v1/system/health`, { headers: { authorization: `Bearer ${sess1.accessToken}` } }) : { status: 0 };
  check(h1.status === 403 || s1.status === 403, `platform admin without MFA is refused privileged access (${s1.status}/${h1.status})`);
  const mfa = await idToken('idp|smoke-admin', ['pwd', 'mfa']);
  const s2 = await fetch(`${API}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: mfa }) });
  const sess = s2.ok ? await s2.json() : {};
  check(s2.ok && /^rt_/.test(sess.refreshToken ?? ''), `MFA sign-in exchanged for a Tropos session (${s2.status})`);
  const health = await fetch(`${API}/v1/system/health`, { headers: { authorization: `Bearer ${sess.accessToken}` } });
  const hj = health.ok ? await health.json() : {};
  check(health.ok && hj.profile === 'staging' && hj.rateLimitStore === 'postgres', `health visible to MFA admin (profile ${hj.profile}, limiter ${hj.rateLimitStore})`);
  const forged = await new SignJWT({ amr: ['mfa'] }).setProtectedHeader({ alg: 'HS256' }).setIssuer(IDP).setAudience(AUD).setSubject('idp|smoke-admin').setExpirationTime('10m').sign(new TextEncoder().encode('x'.repeat(32)));
  check((await fetch(`${API}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: forged }) })).status === 401, 'token not signed by the IdP is refused');
  const out = await fetch(`${API}/v1/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${sess.accessToken}`, 'content-type': 'application/json' }, body: '{}' });
  check(out.ok && (await fetch(`${API}/v1/me`, { headers: { authorization: `Bearer ${sess.accessToken}` } })).status === 401, 'logout revokes the access token immediately');

  // Browser session through the Operations server: refresh token in a Secure HttpOnly cookie only.
  const mfa2 = await idToken('idp|smoke-admin', ['pwd', 'mfa']);
  const bs = await fetch(`${OPS}/bff/session`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ idToken: mfa2 }) });
  const bj = await bs.json();
  const sc = bs.headers.get('set-cookie') ?? '';
  check(bs.ok && bj.accessToken && !bj.refreshToken && /^__Host-tropos_rt=rt_/.test(sc) && /HttpOnly/.test(sc) && /Secure/.test(sc), 'web sign-in: refresh token only in a __Host- Secure HttpOnly cookie');
  const br = await fetch(`${OPS}/bff/refresh`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', cookie: sc.split(';')[0] }, body: '{}' });
  check(br.ok && (await br.json()).accessToken, 'web session refresh through the cookie works');
  check((await fetch(`${OPS}/bff/refresh`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: sc.split(';')[0] }, body: '{}' })).status === 403, 'cookie refresh without the CSRF header is refused');
  for (const p of ['/prototype/', '/live', '/start.html']) check((await fetch(`${OPS}${p}`)).status === 404, `Operations hides ${p} in staging`);
  check((await (await fetch(`${OPS}/healthz`)).json()).profile === 'staging', 'Operations reports the staging profile');

  // C.4.6 Transition staging profile. Default staging: the capability is OFF and every Transition route is absent.
  const ts = await fetch(`${API}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await idToken('idp|smoke-admin', ['pwd', 'mfa']) }) });
  const tsj = await ts.json();
  check(ts.ok && !!tsj.accessToken, `fresh MFA session for the Transition checks (${ts.status} ${ts.ok ? '' : JSON.stringify(tsj).slice(0, 120)})`);
  const tok = tsj.accessToken;
  const tr = (base, t) => fetch(`${base}/v1/transition/me`, { headers: t ? { authorization: `Bearer ${t}` } : {} });
  const off = await tr(API, tok);
  check(off.status === 503 && /capability_disabled/.test(await off.text()), `Transition is off in default staging (503 capability_disabled; got ${off.status})`);
  const me = await fetch(`${API_T}/v1/me`, { headers: { authorization: `Bearer ${tok}` } });
  check(me.ok, `the same session works on the second instance (/v1/me ${me.status} ${me.ok ? '' : (await me.text()).slice(0, 100)})`);
  check((await tr(API_T)).status === 401, 'Transition enabled: routes exist and require sign-in (401)');
  // C.5.2: a platform administrator opens Transition for onboarding only; every data route refuses them.
  const noRole = await tr(API_T, tok);
  const nr = noRole.ok ? await noRole.json() : {};
  check(noRole.ok && nr.platformAdmin === true && nr.jurisdictions?.length === 0 && nr.regional === false, `Transition enabled: a platform admin has onboarding only, no jurisdiction (${noRole.status})`);
  const dash = await fetch(`${API_T}/v1/transition/jurisdictions/GD/dashboard`, { headers: { authorization: `Bearer ${tok}` } });
  check(dash.status === 404 || dash.status === 403, `Transition enabled: a platform admin cannot read a jurisdiction's data (${dash.status})`);
  const adm = await fetch(`${API_T}/v1/transition/admin/jurisdictions`, { headers: { authorization: `Bearer ${tok}` } });
  check(adm.ok, `Transition enabled: the onboarding API answers a platform admin (${adm.status})`);
  check((await (await fetch(`${TR}/healthz`)).json()).profile === 'staging', 'Transition web app reports the staging profile');
  check((await fetch(`${TR}/api/v1/transition/me`)).status === 401, 'Transition web app proxies the API (sign-in required through /api)');
} catch (e) { console.error(e); failures++; } finally { stop(); }
console.log(failures ? `\n${failures} check(s) failed` : '\nstaging smoke: all checks passed');
process.exit(failures ? 1 : 0);
