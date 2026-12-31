#!/usr/bin/env node
// C.10.8: the staging acceptance tests S1 to S19 (docs/80 §10) in one place, with evidence for each.
//
//   node scripts/staging-acceptance.mjs --list                       every test, what it expects and who has to look
//   node scripts/staging-acceptance.mjs --class hosted --domain staging.<domain> --out <dir> [--inside inside.json] [--manual manual.json]
//   COMPOSE="docker compose -p <project> --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml" \
//     node scripts/staging-acceptance.mjs --collect --env staging.env --out inside.json     what only the server can tell (needs its Docker)
//   (a rehearsal on one machine: node scripts/staging-rehearsal.mjs accept, which calls this)
//
// Two results are kept apart for every test:
//   hosted      pass | fail | not_executed | blocked   counts for the acceptance of the staging system (OA-37)
//   rehearsal   pass | fail | not_executed             a local substitute. It never counts as acceptance.
// In a rehearsal every hosted result is `blocked`, whatever the substitute did: there is no hosted system, no certificate that a
// browser trusts, and no real identity provider.
//
// It works from the outside through the public hosts, like a browser. What can only be seen on the server comes in one file
// (--inside; docs/80 §10), what only a person can judge in another (--manual). Tokens come from the environment, are never
// written, and the evidence is searched for them before it is saved. Synthetic organisations only. No dependency.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { checkEnv, checkEnvReached, checkResolved, parseEnv, standIns } from './check-deploy.mjs';
import { startedDirectly } from './platform.mjs';

const PRIVATE_PORTS = [2375, 2376, 3000, 3310, 4000, 4001, 5174, 5176, 5177, 5178, 5432, 8080, 8404];
const pass = (actual) => ({ status: 'pass', actual }), fail = (actual) => ({ status: 'fail', actual }), skip = (actual) => ({ status: 'not_executed', actual });
const verdict = (problems, good) => (problems.length ? fail(problems.join('; ')) : pass(good));

/** The register. `blocked`: why a rehearsal cannot be the acceptance of this test. `reviewer`: a person has to look as well. */
export const TESTS = [
  { id: 'S1', title: 'Settings are accepted before anything starts', expected: 'check-deploy finds nothing in the env file and in what Docker would run, and both say the same', blocked: 'the settings of the real server do not exist', run: insideCheck('settings') },
  { id: 'S2', title: 'Only the reverse proxy can be reached', expected: 'from outside only 80, 443 and the restricted 22 answer', blocked: 'no server, firewall or public address', reviewer: 'engineer',
    run: async (x) => {
      if (x.klass === 'rehearsal') return insideCheck('exposure')(x);
      const open = (await Promise.all(PRIVATE_PORTS.map(async (p) => ((await answers(x.hosts.operations, p)) ? p : null)))).filter(Boolean);
      return verdict(open.map((p) => `port ${p} answers`), `none of ${PRIVATE_PORTS.length} internal ports answers from here`);
    } },
  { id: 'S3', title: 'HTTPS, redirect and security headers on every web host', expected: '200, a trusted certificate valid for more than 14 days, http leads to https, HSTS, a strict content policy, no framing', blocked: 'no certificate from a public authority',
    run: async (x) => {
      const bad = [], days = [];
      for (const [name, host] of x.web()) {
        const h = await get(x, name, '/healthz'), page = await get(x, name, '/'), http = await fetch(`http://${host}/`, { redirect: 'manual' }).catch(() => null), cert = await certificate(host).catch((e) => ({ error: e.message }));
        if (h.status !== 200) bad.push(`${name}: /healthz ${h.status}`);
        if (cert.error) bad.push(`${name}: certificate ${cert.error}`); else { days.push(cert.days); if (cert.days <= (x.klass === 'hosted' ? 14 : 0)) bad.push(`${name}: certificate ends in ${cert.days} days`); }
        if (!http || ![301, 308].includes(http.status) || !(http.headers.get('location') ?? '').startsWith(`https://${host}`)) bad.push(`${name}: http is not led to https (${http?.status ?? 'no answer'})`);
        const csp = page.headers.get('content-security-policy') ?? '';
        for (const [what, ok] of Object.entries({ HSTS: /max-age=\d{7,}/.test(page.headers.get('strict-transport-security') ?? ''), 'script policy': /script-src 'self'(;|$)/.test(csp), 'framing refused': /frame-ancestors 'none'/.test(csp) && page.headers.get('x-frame-options') === 'DENY', nosniff: page.headers.get('x-content-type-options') === 'nosniff', referrer: !!page.headers.get('referrer-policy') })) if (!ok) bad.push(`${name}: ${what} missing`);
      }
      return verdict(bad, `${x.web().length} hosts; the first certificate ends in ${Math.min(...days)} days`);
    } },
  { id: 'S4', title: 'The Core API has no public address', expected: 'no host leads to the API; it is reached only through a web host, and refuses an unsigned request there', blocked: 'no public DNS or proxy',
    run: async (x) => {
      const bad = [], apiHost = `api.${x.domain}`;
      const direct = await fetch(`https://${apiHost}/readyz`, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? 'answers' : `HTTP ${r.status}`), () => 'no answer');
      if (direct === 'answers') bad.push(`https://${apiHost}/readyz answers`);
      const raw = await get(x, 'operations', '/v1/meta'); if (/application\/json/.test(raw.headers.get('content-type') ?? '')) bad.push('a web host answers /v1 without its proxy path');
      const me = await get(x, 'operations', '/api/v1/me'); if (me.status !== 401) bad.push(`/api/v1/me without a sign-in: ${me.status}`);
      return verdict(bad, `${apiHost}: ${direct}; through the web host an unsigned request gets 401`);
    } },
  { id: 'S5', title: 'Sign-in with the identity provider, and the session after it', expected: 'code flow through the web server; refresh token only in a Secure, HttpOnly, __Host- cookie; refresh and sign-out work; no second factor means no privileged role; development sign-in refused', blocked: 'no real identity provider; the mock signs anybody in', reviewer: 'engineer', run: signIn },
  { id: 'S6', title: 'The deployed version, without synthetic data', expected: 'staging profile, identity provider sign-in, the expected build and schema, Transition only when chosen', blocked: 'nothing is deployed',
    run: async (x) => {
      const m = await json(await get(x, 'operations', '/api/v1/meta')), r = await json(await get(x, 'operations', '/api/readyz')), sites = await json(await get(x, 'operations', '/api/v1/sites')), bad = [];
      if (m.profile !== 'staging' || m.environment !== 'staging') bad.push(`profile ${m.profile}`); if (m.authMode !== 'oidc') bad.push(`sign-in ${m.authMode}`);
      if (r.status !== 'ready') bad.push(`readiness ${r.status}`); if (x.build && m.build !== x.build) bad.push(`build ${m.build} instead of ${x.build}`); if (r.schema !== m.release?.schema?.expected) bad.push(`schema ${r.schema} instead of ${m.release?.schema?.expected}`);
      if ((sites.data ?? [1]).length) bad.push('public charging sites exist: synthetic data?');
      const caps = (await json(await get(x, 'operations', '/api/v1/capabilities'))).capabilities ?? {}, tr = caps.transition_mrv?.mode;
      if ((tr === 'live') !== x.profiles.includes('transition')) bad.push(`Transition is ${tr}`);
      return verdict(bad, `${m.version}, build ${m.build}, schema ${r.schema}, Transition ${tr}`);
    } },
  { id: 'S7', title: 'Database: migrations, roles, encryption', expected: 'every migration applied; the running login owns nothing and is not a superuser; verified TLS; row-level security on', blocked: 'no managed database', run: insideVerify('database') },
  { id: 'S8', title: 'The way back', expected: 'the copy made before the change is restored into a second database and verified; an earlier image only where docs/42 allows it', blocked: 'no provider copy, no second managed database', reviewer: 'engineer', run: insideCheck('recovery') },
  { id: 'S9', title: 'Copies of database and files', expected: 'a copy restores with the same rows and with every file matching its recorded hash', blocked: 'no provider copy, no real bucket', reviewer: 'engineer', run: insideCheck('backup') },
  { id: 'S10', title: 'External AI is off', expected: 'provider off; the Energy Copilot answers with evidence and says that no AI is connected', blocked: 'nothing is deployed',
    run: async (x) => {
      if (!x.admin || !x.managerA) return skip('needs the test people (docs/80 §10)');
      const p = await json(await call(x, x.admin, 'GET', '/v1/platform/ai')); const provider = p.provider?.name ?? p.provider ?? p.mode;
      const c = await json(await call(x, x.managerA, 'POST', `/v1/energy/sites/${x.siteA}/copilot`, { question: 'performance_summary' }));
      return verdict([...(provider === 'off' ? [] : [`provider ${JSON.stringify(provider)}`]), ...(/off|planned|unavailable/.test(JSON.stringify(c.ai ?? c.status ?? c.reason ?? c)) ? [] : [`Copilot answered ${JSON.stringify(c).slice(0, 120)}`])], 'provider off; the Copilot says so');
    } },
  { id: 'S11', title: 'A malicious file is refused', expected: 'the EICAR test file gets 422, is never stored, and leaves a security event; a clean file is stored', blocked: 'the scanner of the server is not running anywhere',
    run: async (x) => {
      if (!x.admin || !x.managerA) return skip('needs the test people (docs/80 §10)');
      const up = (name, type, text) => call(x, x.managerA, 'POST', `/v1/documents/upload?ownerType=energy_site&ownerId=${x.siteA}&kind=commissioning_report`, new TextEncoder().encode(text), { 'content-type': type, 'x-filename': name });
      const clean = await up('clean.pdf', 'application/pdf', '%PDF-1.4\n% SYNTHETIC acceptance document\n%%EOF\n'), cj = await json(clean); x.documentA = cj.id;
      // The harmless anti-malware test text, put together here so that no scanner takes this file away.
      const storage = (x.inside?.verify ?? []).filter((c) => c.area === 'storage' && c.status === 'fail').map((c) => `storage, ${c.name}: ${c.detail}`); // Stage 6A: private, encrypted, versions: tried by `verify` at the real provider
      const bad = await up('readings.csv', 'text/csv', ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(''));
      const events = (await json(await call(x, x.admin, 'GET', '/v1/platform/security-events'))).data ?? [];
      return verdict([...storage, ...(clean.status === 201 && cj.scanStatus === 'clean' ? [] : [`clean file: ${clean.status} ${cj.scanStatus}`]), ...(bad.status === 422 ? [] : [`test file: ${bad.status}`]), ...(events.some((e) => e.kind === 'upload.quarantined') ? [] : ['no security event'])], 'clean file stored, test file refused with 422, security event recorded');
    } },
  { id: 'S12', title: 'One customer never sees another', expected: 'a person with the same role in another organisation gets 404 for the facility, its readings, documents and reports', blocked: 'nothing is deployed',
    run: async (x) => {
      if (!x.managerA || !x.managerB) return skip('needs the test people (docs/80 §10)');
      const paths = [`/v1/energy/sites/${x.siteA}`, `/v1/energy/sites/${x.siteA}/performance`, `/v1/energy/sites/${x.siteA}/reports`, `/v1/documents?ownerType=energy_site&ownerId=${x.siteA}`, `/v1/work-orders?energySiteId=${x.siteA}`, ...(x.documentA ? [`/v1/documents/${x.documentA}/content`] : [])], bad = [];
      for (const p of paths) { const own = await call(x, x.managerA, 'GET', p), other = await call(x, x.managerB, 'GET', p), leaked = other.status === 200 && ((await json(other)).data ?? []).length; if (own.status !== 200) bad.push(`${p}: the owner gets ${own.status}`); if (other.status !== 404 && (other.status !== 200 || leaked)) bad.push(`${p}: the other customer gets ${other.status}`); }
      const list = (await json(await call(x, x.managerB, 'GET', '/v1/energy/sites'))).data ?? []; if (list.some((s) => s.id === x.siteA)) bad.push('the facility is in the other customer\'s list');
      const write = await call(x, x.managerB, 'POST', '/v1/work-orders', { energySiteId: x.siteA, kind: 'corrective', title: 'SYNTHETIC not allowed' }); if (write.status !== 404) bad.push(`a job at the other facility: ${write.status}`);
      return verdict(bad, `${paths.length} answers and one change refused; the owner can read all of them`);
    } },
  { id: 'S13', title: 'Payments, manufacturers and equipment control are off or simulated', expected: 'payments and charging simulated, no connection to a manufacturer possible, equipment control off', blocked: 'nothing is deployed',
    run: async (x) => {
      const m = await json(await get(x, 'operations', '/api/v1/meta')), caps = (await json(await get(x, 'operations', '/api/v1/capabilities'))).capabilities ?? {}, bad = [];
      if (m.energyControlEnabled !== false) bad.push('equipment control is not off'); for (const k of ['payments', 'charging', 'telematics']) if (!['simulated', 'off'].includes(caps[k]?.mode)) bad.push(`${k} is ${caps[k]?.mode}`);
      if (x.managerA) { const c = await json(await call(x, x.managerA, 'GET', '/v1/energy/connectors')); const on = JSON.stringify(c).match(/"enabled":true/g); if (on) bad.push(`${on.length} manufacturer connections are switched on`); }
      return verdict(bad, 'payments, charging and vehicle data simulated; no manufacturer; equipment control off');
    } },
  { id: 'S14', title: 'What a platform administrator may not do', expected: 'the administrator cannot read or change energy data of a customer without that customer\'s approval', blocked: 'nothing is deployed',
    run: async (x) => {
      if (!x.admin || !x.siteA) return skip('needs the test people (docs/80 §10)');
      const r = await call(x, x.admin, 'GET', `/v1/energy/sites/${x.siteA}`), w = await call(x, x.admin, 'POST', '/v1/work-orders', { energySiteId: x.siteA, kind: 'corrective', title: 'SYNTHETIC not allowed' });
      return verdict([[r.status, 'reading'], [w.status, 'a change']].filter(([s]) => ![403, 404].includes(s)).map(([s, n]) => `${n}: ${s}`), `reading ${r.status}, a change ${w.status}`);
    } },
  { id: 'S15', title: 'The scanner stops', expected: 'an upload is not available to anybody until the scanner answers again; nothing else stops', blocked: 'the scanner of the server is not running anywhere', reviewer: 'engineer', run: insideCheck('scanner_stopped') },
  { id: 'S16', title: 'The API copies are restarted one by one', expected: 'no failed request while people work', blocked: 'one machine is not a server under load from another place', reviewer: 'engineer', run: insideCheck('rolling_restart') },
  { id: 'S17', title: 'Field and gateways, only when chosen', expected: 'the gateway host answers four signed paths and nothing else; without the profiles neither host exists', blocked: 'no public hosts',
    run: async (x) => {
      const bad = [];
      for (const n of ['field', 'edge']) if (!x.profiles.includes(n)) { const r = await get(x, n, '/healthz').catch(() => null); if (r?.ok) bad.push(`${n} answers although it was not chosen`); }
      if (x.profiles.includes('edge')) {
        for (const p of ['/', '/v1/meta', '/api/v1/meta', '/readyz', '/v1/edge/gateways', '/v1/auth/session']) { const r = await get(x, 'edge', p); if (r.status !== 404) bad.push(`edge ${p}: ${r.status}`); }
        const u = await get(x, 'edge', '/v1/edge/config'); if (u.status !== 401) bad.push(`an unsigned gateway: ${u.status}`);
        const big = await fetch(`https://${x.hosts.edge}/v1/edge/telemetry`, { method: 'POST', body: new Uint8Array(256 * 1024 + 1) }).then((r) => r.status, () => 413); if (big !== 413) bad.push(`a body that is too large: ${big}`);
      }
      if (x.profiles.includes('field')) { const f = await get(x, 'field', '/'); if (f.status !== 200) bad.push(`field: ${f.status}`); }
      const g = x.inside?.gateway; if (g && !g.ok) bad.push(g.actual);
      return verdict(bad, `chosen: ${x.profiles.filter((p) => p !== 'transition').join(', ') || 'neither'}${g ? `; ${g.actual}` : ''}`);
    } },
  { id: 'S18', title: 'An alert reaches a person', expected: 'a test alert and a real one arrive where the incident owner reads them', blocked: 'no alert destination and no incident owner (OA-27)', reviewer: 'incident owner', run: insideCheck('alerts') },
  { id: 'S19', title: 'The audit chain', expected: 'verification finds no break, also after a restore', blocked: 'nothing is deployed',
    run: async (x) => {
      if (!x.admin) return skip('needs the test people (docs/80 §10)');
      const r = await call(x, x.admin, 'GET', '/v1/platform/audit/verify'), a = await json(r); return verdict(r.status === 200 && a.ok !== false && !a.brokenSealId ? [] : [`${r.status} ${JSON.stringify(a).slice(0, 160)}`], `no break (${a.seals ?? a.checkedSeals ?? 0} seals)`);
    } },
];

function insideCheck(key) { return (x) => { const r = x.inside?.[key]; return !r ? skip('no result from the server was given (--inside)') : r.ok ? pass(r.actual) : fail(r.actual); }; }
function insideVerify(area) { return (x) => { const rows = (x.inside?.verify ?? []).filter((c) => c.area === area); return !rows.length ? skip('no output of `cli.mjs verify` was given (--inside)') : verdict(rows.filter((c) => c.status === 'fail').map((c) => `${c.name}: ${c.detail}`), rows.map((c) => c.detail).join('; ')); }; }

// ── the inside: what only the server can tell ──
export const parseVerify = (text) => [...text.matchAll(/^(PASS|FAIL|WARN|SKIP)\s+(\S+)\s+([^:]+): (.*)$/gm)].map(([, status, area, name, detail]) => ({ status: status.toLowerCase(), area, name, detail }));
/** S2 from the inside: which containers of the project Docker publishes, and which of them stand on the proxy's network. */
export function exposure(rows, project, proxyNetwork) {
  const bad = [];
  for (const c of rows) {
    const name = c.Names.replace(`${project}-`, '').replace(/-1$/, '');
    if (/(\d+\.){3}\d+:|\[?::\]?:\d+->/.test(c.Ports)) bad.push(`${name} publishes ${c.Ports}`);
    if (c.Networks.split(',').includes(proxyNetwork) && !['operations', 'energy', 'transition', 'field', 'edge-ingress'].includes(name)) bad.push(`${name} stands on the proxy's network`);
  }
  if (!rows.length) bad.push(`no container of ${project} is running`);
  return { ok: !bad.length, actual: bad.join('; ') || `none of ${rows.length} containers publishes a port; only the web servers and the gateway entrance stand on the proxy's network` };
}
/** Settings, exposure and the API's own verification. Values of settings are never part of the result. */
function collect(compose, envFile) {
  const [cmd, ...base] = compose.split(' ').filter(Boolean), sh = (args, c = cmd) => { const r = spawnSync(c, args, { encoding: 'utf8', maxBuffer: 64 << 20 }); if (r.error) throw r.error; return r; };
  const c = sh([...base, 'config', '--format', 'json']); if (c.status) { console.error('the configuration cannot be resolved: a required setting is missing (see `docker compose config`)'); process.exit(1); }
  const cfg = JSON.parse(c.stdout), env = parseEnv(readFileSync(envFile, 'utf8')), wrong = [...checkEnv(env), ...standIns(env), ...checkResolved(cfg, 'staging'), ...checkEnvReached(env, cfg)];
  const rows = sh(['ps', '--filter', `label=com.docker.compose.project=${cfg.name}`, '--format', '{{json .}}']).stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const verify = parseVerify(sh([...base, 'exec', '-T', 'api', 'node', 'services/core-api/dist/cli.mjs', 'verify', '--send-test-alert']).stdout), alert = verify.find((v) => v.name === 'test alert');
  return { at: new Date().toISOString(), settings: { ok: !wrong.length, actual: wrong.join('; ') || 'env file and resolved configuration checked, both alike' }, exposure: exposure(rows, cfg.name, cfg.networks?.edge?.name), verify, ...(alert ? { alerts: { ok: alert.status === 'pass', actual: alert.detail } } : {}) };
}

// ── the outside ──
const answers = (host, port) => new Promise((ok) => { const s = net.connect({ host, port, timeout: 3000 }); s.on('connect', () => { s.destroy(); ok(true); }); for (const e of ['error', 'timeout']) s.on(e, () => { s.destroy(); ok(false); }); });
const certificate = (host) => new Promise((ok, no) => { const s = tls.connect({ host, port: 443, servername: host, timeout: 10_000 }, () => { const c = s.getPeerCertificate(); s.end(); ok({ days: Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000) }); }); s.on('error', no); s.on('timeout', () => no(new Error('timeout'))); });
const get = (x, name, p, headers = {}) => fetch(`https://${x.hosts[name]}${p}`, { headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
const json = async (r) => { try { return await r.json(); } catch { return {}; } };
const call = (x, token, method, p, body, headers = {}) => patient(() => fetch(`https://${x.hosts.operations}/api${p}`, { method, headers: { authorization: `Bearer ${token}`, ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined || body instanceof Uint8Array ? body : JSON.stringify(body), signal: AbortSignal.timeout(60_000) }));
/** Sign-ins are limited for each address. A client waits when it is told to; the limit is not relaxed for a test. */
async function patient(f) { for (let i = 0; ; i++) { const r = await f(); if (r.status !== 429 || i >= 8) return r; await new Promise((k) => setTimeout(k, 10_000)); } }
const once = (x, host, p, body, headers = {}) => fetch(`https://${x.hosts[host]}/bff/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', ...headers }, body: JSON.stringify(body ?? {}) });
const bff = (...a) => patient(() => once(...a));

/** The browser's path, with the identity provider's own pages: only the mock can be driven by a program. */
const codeFlow = (...a) => patient(() => oneCodeFlow(...a)); // a code is good for one use: after a 429 the sign-in starts again
async function oneCodeFlow(x, host, email, { mfa = true, invitation } = {}) {
  const b64 = (b) => Buffer.from(b).toString('base64url'), verifier = b64(crypto.getRandomValues(new Uint8Array(48))), state = b64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))), redirect = `https://${x.hosts[host]}/`;
  const q = new URLSearchParams({ client_id: x.mock.clientId, redirect_uri: redirect, response_type: 'code', code_challenge_method: 'S256', code_challenge: challenge, state, scope: 'openid email', email, verified: '1', ...(mfa ? { mfa: '1' } : {}) });
  const back = new URL((await fetch(`${x.mock.issuer}/authorize/approve?${q}`, { redirect: 'manual' })).headers.get('location'));
  if (back.searchParams.get('state') !== state) throw new Error('the identity provider returned another state');
  return once(x, host, 'oidc/callback', { code: back.searchParams.get('code'), codeVerifier: verifier, redirectUri: redirect, ...(invitation ? { invitation } : {}) });
}
const token = async (x, host, email, o) => { const r = await codeFlow(x, host, email, o), j = await json(r); if (!r.ok || !j.accessToken) throw new Error(`${email} could not sign in: ${r.status} ${JSON.stringify(j).slice(0, 200)}`); return j.accessToken; };

async function signIn(x) {
  const bad = [];
  const dev = await fetch(`https://${x.hosts.operations}/api/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"admin@example.invalid"}' }); if (dev.ok) bad.push('development sign-in is possible');
  const forged = await bff(x, 'operations', 'session', { idToken: `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"x"}').toString('base64url')}.` }); if (forged.status !== 401) bad.push(`an unsigned token gets ${forged.status}`);
  const noCsrf = await fetch(`https://${x.hosts.operations}/bff/refresh`, { method: 'POST' }); if (noCsrf.status !== 403) bad.push(`a request from another page gets ${noCsrf.status}`);
  if (!x.mock) return bad.length ? fail(bad.join('; ')) : skip('refusals checked and correct; the sign-in itself needs a person with the real identity provider (--manual S5)');
  const r = await codeFlow(x, 'operations', x.mock.adminEmail), j = await json(r), cookie = r.headers.get('set-cookie') ?? '';
  if (!r.ok || !j.accessToken) return fail(`sign-in ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
  if (j.refreshToken) bad.push('the page receives the refresh token'); for (const [n, re] of Object.entries({ '__Host- name': /^__Host-/, Secure: /; Secure/i, HttpOnly: /; HttpOnly/i, SameSite: /; SameSite=(Strict|Lax)/i })) if (!re.test(cookie)) bad.push(`cookie without ${n}`);
  const jar = cookie.split(';')[0], again = await bff(x, 'operations', 'refresh', {}, { cookie: jar }), a = await json(again), jar2 = (again.headers.get('set-cookie') ?? '').split(';')[0]; if (!again.ok || !a.accessToken) bad.push(`refresh ${again.status}`); if (jar2 === jar) bad.push('the refresh token is not renewed');
  await bff(x, 'operations', 'logout', {}, { cookie: jar2, authorization: `Bearer ${a.accessToken}` }); const after = await bff(x, 'operations', 'refresh', {}, { cookie: jar2 }); if (after.status !== 401) bad.push(`refresh after sign-out ${after.status}`);
  const weak = await codeFlow(x, 'operations', x.mock.adminEmail, { mfa: false }), wj = await json(weak), console_ = weak.ok ? (await call(x, wj.accessToken, 'GET', '/v1/platform/overview')).status : weak.status; if (console_ === 200) bad.push('a privileged role works without a second factor');
  return verdict(bad, `code flow, protected cookie, refresh renewed, sign-out ends it; without a second factor the administrator gets ${console_}`);
}

const hostsOf = (domain) => Object.fromEntries(['operations', 'energy', 'transition', 'field', 'edge'].map((n) => [n, `${n}.${domain}`]));
/** Rehearsal only: two synthetic customers and their people, made through the public hosts as an administrator would. */
export async function rehearsalPeople(domain, issuer, invitation) {
  const x = { domain, hosts: hostsOf(domain), mock: mockProvider(issuer, invitation) }; await people(x);
  return { admin: x.admin, people: [{ token: x.managerA, site: x.siteA, email: x.mailA }, { token: x.managerB, site: x.siteB, email: x.mailB }] };
}
const mockProvider = (issuer, invitation) => ({ issuer, clientId: 'tropos-web', adminEmail: 'rehearsal.admin@example.invalid', invitation });
async function people(x) {
  const n = Date.now().toString(36), ok = async (r, s, what) => { if (![].concat(s).includes(r.status)) throw new Error(`${what}: ${r.status} ${(await r.text()).slice(0, 200)}`); return json(r); };
  if (x.mock.invitation) await token(x, 'operations', x.mock.adminEmail, { invitation: { kind: 'organisation', token: x.mock.invitation, displayName: 'SYNTHETIC administrator' } });
  x.admin = await token(x, 'operations', x.mock.adminEmail);
  for (const k of ['A', 'B']) {
    const id = `ten_accept_${k.toLowerCase()}_${n}`, site = `esite_accept_${k.toLowerCase()}_${n}`, mail = (w) => `${w}.${k.toLowerCase()}.${n}@example.invalid`;
    const org = await ok(await call(x, x.admin, 'POST', '/v1/tenants', { id, name: `SYNTHETIC acceptance customer ${k} ${n}`, kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products: ['energy'], adminEmail: mail('admin') }), 201, 'organisation');
    await ok(await call(x, x.admin, 'POST', '/v1/platform/subscriptions', { tenantId: id, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 2, asset: 5, user: 5 }, reason: 'SYNTHETIC staging acceptance' }), 201, 'subscription');
    const adm = await token(x, 'operations', mail('admin'), { invitation: { kind: 'organisation', token: org.adminInvitation.token, displayName: 'SYNTHETIC organisation administrator' } });
    const inv = await ok(await call(x, adm, 'POST', '/v1/invitations', { tenantId: id, email: mail('manager'), role: 'energy_manager' }), 201, 'invitation');
    x[`manager${k}`] = await token(x, 'energy', mail('manager'), { invitation: { kind: 'organisation', token: inv.token, displayName: 'SYNTHETIC energy manager' } });
    await ok(await call(x, x[`manager${k}`], 'POST', '/v1/energy/sites', { tenantId: id, portfolio: 'Acceptance', id: site, name: `SYNTHETIC acceptance rooftop ${k}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10 }), 201, 'facility');
    x[`site${k}`] = site; x[`mail${k}`] = mail('manager');
  }
}

// ── evidence ──
/** One row of evidence. In a rehearsal the hosted result is always `blocked`: this is the only place that decides it. */
export function record(test, result, x, manual) {
  const at = new Date().toISOString(), base = { id: test.id, title: test.title, environment: x.klass, commit: x.commit ?? null, image: x.image ?? null, profile: ['core', ...x.profiles].join('+'), at, expected: test.expected, reviewer: test.reviewer ?? null, evidence: x.evidence ?? null };
  if (x.klass === 'rehearsal') return { ...base, hosted: { status: 'blocked', actual: test.blocked }, rehearsal: result };
  if (manual) return { ...base, at: manual.at ?? at, hosted: result.status === 'fail' ? result : { status: manual.status, actual: `${manual.actual} (seen by ${manual.reviewer})` }, rehearsal: null };
  if (test.reviewer && result.status === 'pass') return { ...base, hosted: { status: 'not_executed', actual: `the automatic part passed: ${result.actual}. ${test.reviewer} has still to look (--manual)` }, rehearsal: null };
  return { ...base, hosted: result, rehearsal: null };
}
const MANUAL = ['pass', 'fail', 'not_executed', 'blocked'];
export function readManual(rows) { // [{ id, status, actual, reviewer, at }]
  const out = {}; for (const r of rows ?? []) { if (!TESTS.some((t) => t.id === r.id) || !MANUAL.includes(r.status) || !r.actual || !r.reviewer) throw new Error(`manual result ${r.id ?? '?'}: id, status (${MANUAL.join(', ')}), actual and reviewer are needed`); out[r.id] = r; } return out;
}
export function summary(rows) {
  const n = (k, s) => rows.filter((r) => r[k]?.status === s).length, hosted = `${n('hosted', 'pass')} of ${rows.length} passed, ${n('hosted', 'fail')} failed, ${n('hosted', 'not_executed')} not executed, ${n('hosted', 'blocked')} blocked`;
  return { hosted, rehearsal: rows.some((r) => r.rehearsal) ? `${n('rehearsal', 'pass')} of ${rows.length} passed, ${n('rehearsal', 'fail')} failed, ${n('rehearsal', 'not_executed')} not executed` : null, accepted: n('hosted', 'pass') === rows.length, failed: n('hosted', 'fail') + n('rehearsal', 'fail') };
}
export function markdown(rows, x) {
  const s = summary(rows), cell = (v) => String(v ?? '—').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  return [`# Staging acceptance: ${x.klass}`, '', `Commit \`${x.commit ?? 'unknown'}\`, image \`${x.image ?? 'unknown'}\`, profile ${['core', ...x.profiles].join('+')}, ${new Date().toISOString()}.`, '',
    `**Hosted acceptance:** ${s.hosted}. ${s.accepted ? 'The owner decides on acceptance (OA-37).' : '**The staging system is not accepted.**'}`, ...(s.rehearsal ? ['', `**Rehearsal on one machine** (substitutes for the provider, the certificate and the identity provider; never an acceptance): ${s.rehearsal}.`] : []), '',
    '| Test | Expected | Hosted | Rehearsal | What was seen | Also needs |', '|---|---|---|---|---|---|',
    ...rows.map((r) => `| **${r.id}** ${cell(r.title)} | ${cell(r.expected)} | ${r.hosted.status.toUpperCase().replace('_', ' ')}${r.hosted.status === 'blocked' ? `: ${cell(r.hosted.actual)}` : ''} | ${r.rehearsal ? r.rehearsal.status.toUpperCase().replace('_', ' ') : '—'} | ${cell(r.rehearsal?.actual ?? r.hosted.actual)} | ${cell(r.reviewer)} |`), ''].join('\n');
}

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; }, file = (k) => (arg(k) ? JSON.parse(readFileSync(arg(k), 'utf8')) : null);
  if (process.argv.includes('--list')) { for (const t of TESTS) console.log(`${t.id.padEnd(4)}${t.title}\n      expected: ${t.expected}${t.reviewer ? `\n      a person has to look: ${t.reviewer}` : ''}`); process.exit(0); }
  if (process.argv.includes('--collect')) {
    if (!process.env.COMPOSE || !arg('--env') || !arg('--out')) { console.error('usage: COMPOSE="docker compose …" staging-acceptance.mjs --collect --env <file> --out <inside.json>'); process.exit(2); }
    const inside = collect(process.env.COMPOSE, arg('--env')); writeFileSync(arg('--out'), JSON.stringify(inside, null, 1), { mode: 0o600 });
    for (const [k, v] of Object.entries(inside)) if (v.actual) console.log(`${v.ok ? '✓' : '✗'} ${k}: ${v.actual}`); console.log(`${inside.verify.length ? inside.verify.filter((v) => v.status === 'fail').length : 'no'} of ${inside.verify.length} checks of the API failed; add the results of S8, S9, S15 and S16 by hand (docs/80 §10)`);
    process.exit(inside.settings.ok && inside.exposure.ok && inside.verify.length ? 0 : 1);
  }
  const klass = arg('--class'), domain = arg('--domain'), out = arg('--out');
  if (!['hosted', 'rehearsal'].includes(klass) || !domain || !out) { console.error('usage: staging-acceptance.mjs --class hosted|rehearsal --domain <domain> --out <dir> [--profiles field,edge,transition] [--commit <sha>] [--image <digest>] [--build <id>] [--inside <file>] [--manual <file>]'); process.exit(2); }
  // A rehearsal uses names that can never exist, so neither class can be mistaken for the other.
  if ((klass === 'rehearsal') !== domain.endsWith('.example.invalid')) { console.error(`--class ${klass} does not go with ${domain}: a rehearsal uses *.example.invalid and nothing else does`); process.exit(2); }
  const E = process.env, x = { klass, domain, profiles: (arg('--profiles') ?? '').split(',').filter(Boolean), commit: arg('--commit'), image: arg('--image'), build: arg('--build'), inside: file('--inside'), evidence: `acceptance-${klass}.json`,
    hosts: hostsOf(domain), admin: E.ACCEPT_ADMIN_TOKEN, managerA: E.ACCEPT_MANAGER_A_TOKEN, managerB: E.ACCEPT_MANAGER_B_TOKEN, siteA: E.ACCEPT_SITE_A,
    mock: klass === 'rehearsal' && E.ACCEPT_MOCK_ISSUER ? mockProvider(E.ACCEPT_MOCK_ISSUER, E.ACCEPT_MOCK_INVITATION) : null };
  x.web = () => Object.entries(x.hosts).filter(([n]) => ['operations', 'energy'].includes(n) || (n !== 'edge' && x.profiles.includes(n)));
  const manual = readManual(file('--manual')), rows = [];
  if (x.mock) await people(x);
  for (const t of TESTS) {
    let r; try { r = await t.run(x); } catch (e) { r = fail(`the test ended with an error: ${e.cause?.code ?? e.message}`); }
    const row = record(t, r, x, manual[t.id]); rows.push(row); const seen = row.rehearsal ?? row.hosted;
    console.log(`${{ pass: '✓', fail: '✗' }[seen.status] ?? '·'} ${t.id.padEnd(4)}${t.title}: ${seen.actual}`);
  }
  const text = JSON.stringify({ summary: summary(rows), results: rows }, null, 1), md = markdown(rows, x);
  const secrets = [x.admin, x.managerA, x.managerB, x.mock?.invitation].filter(Boolean); if (secrets.some((s) => text.includes(s) || md.includes(s)) || /eyJ[\w-]{10,}\.|postgres:\/\/[^ ]*:[^ ]*@|BEGIN [A-Z ]*PRIVATE KEY/.test(text)) { console.error('the evidence contains a secret: not written'); process.exit(1); }
  mkdirSync(out, { recursive: true }); writeFileSync(path.join(out, `acceptance-${klass}.json`), text); writeFileSync(path.join(out, `acceptance-${klass}.md`), md);
  const s = summary(rows); console.log(`\nhosted acceptance: ${s.hosted}${s.rehearsal ? `\nrehearsal, never an acceptance: ${s.rehearsal}` : ''}\nevidence: ${path.join(out, `acceptance-${klass}.md`)}`);
  process.exit(s.failed || (klass === 'hosted' && !s.accepted) ? 1 : 0);
}
