#!/usr/bin/env node
// Stage 6A: the staging rehearsal WITHOUT Docker, called by `npm run rehearse:staging -- --without-docker`. SYNTHETIC throughout, never an acceptance.
//
// Real: PostgreSQL 16 on two servers of its own with verified TLS, deploy/managed-db-setup.sql run by an administrator who is no superuser, the built Core
// (two API copies and one worker as programs of their own) with the staging profile and WITHOUT the marker that relaxes it, the built web servers of
// Operations, Energy and Field, the acceptance tests, the backup scripts. Stand-ins of deploy/rehearsal/local-outside.mjs and scripts/mock-idp.mjs: reverse
// proxy, balancer, bucket, scanner, identity provider, receiver of alerts. Not looked at: everything that belongs to containers (NOT_HERE).
//
// It makes one new folder, free ports of this computer (127.0.0.1 only) and its own processes, and removes exactly those, also after an error or Ctrl+C. It
// takes no address of a database from anybody, passes no variable of the shell on, and writes nothing into the repository except the ordinary build output.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, chownSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkEnv, checkEnvReached, checkResolved, parseEnv, standIns } from './check-deploy.mjs';
import { checkNode, freeBytes } from './preflight.mjs';
import { npmCommand } from './platform.mjs';
import { parseVerify } from './staging-acceptance.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DOMAIN = 'staging.example.invalid', OUT = 'rehearsal.example.invalid';
/** What only the rehearsal with Docker shows, and what only a server shows. In every report, so that nobody takes the one for the other. */
export const NOT_HERE = ['the image and its digest, users and rights inside the containers, limits of memory, networks between containers', 'restart by Docker after a crash, and the health checks of the compose file', 'HAProxy, Traefik with the labels of Dokploy, ClamAV with its real list, a bucket that checks signatures (SeaweedFS)', 'the gateway agent through its own host, the image before and after an update'];
const PROGRAMS = ['initdb', 'pg_ctl', 'postgres', 'psql', 'pg_dump', 'pg_restore'];

/** Where the programs of PostgreSQL 16 are, or null. PG_BIN names the folder when they are nowhere usual. */
export function postgresFolder(env = process.env, has = existsSync, version = (p) => spawnSync(p, ['--version'], { encoding: 'utf8' }).stdout ?? '') {
  const places = [env.PG_BIN, '/usr/lib/postgresql/16/bin', '/usr/pgsql-16/bin', '/opt/homebrew/opt/postgresql@16/bin', '/usr/local/opt/postgresql@16/bin', ...(env.PATH ?? '').split(path.delimiter)].filter(Boolean);
  return places.find((d) => PROGRAMS.every((p) => has(path.join(d, p))) && /\(PostgreSQL\) 16\./.test(version(path.join(d, 'postgres')))) ?? null;
}
/** Everything that is missing, at once: what, and what to do. */
export function missing({ pg = postgresFolder(), node = checkNode(), platform = process.platform, installed = existsSync(path.join(ROOT, 'node_modules/yaml')), command = (c) => spawnSync(c, ['--version'], { stdio: 'ignore' }).error === undefined, free = freeBytes(os.tmpdir()) } = {}) {
  const out = [];
  if (platform === 'win32') out.push('Windows itself cannot run it: use WSL2 with Ubuntu, or the rehearsal with Docker');
  if (node.level === 'fail') out.push(`${node.title}. ${node.fix}`);
  if (!installed) out.push('the packages are not installed: run `npm ci` in the repository');
  if (!pg) out.push('PostgreSQL 16 with its server programs (initdb, pg_ctl) was not found: install postgresql-16 (Ubuntu) or postgresql@16 (Homebrew), or set PG_BIN to its folder. It does not have to run: the rehearsal starts servers of its own');
  for (const c of ['bash', 'openssl', 'tar', 'sha256sum']) if (!command(c)) out.push(`the program "${c}" is missing`);
  if (free !== null && free < 2e9) out.push(`only ${(free / 1e9).toFixed(1)} GB are free in ${os.tmpdir()}; 2 GB are needed`);
  return out;
}
export function reportText(r) {
  const n = (s) => r.checks.filter((c) => c.result === s).length, cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' ');
  return ['# Rehearsal of private staging, without Docker', '', '**SYNTHETIC. One computer, invented organisations, stand-ins for every rented service. This is not an acceptance of a staging system: hosted acceptance 0 of 19.**', '',
    `Commit \`${r.commit}\`${r.dirty ? ' with changes that are not committed' : ''}, ${r.at}, ${r.seconds} s. **${n('pass')} passed, ${n('fail')} failed, ${n('not run')} not run.**`, '', '| Part | Check | Result | What was seen |', '|---|---|---|---|', ...r.checks.map((c) => `| ${c.part} | ${cell(c.what)} | ${c.result.toUpperCase()} | ${cell(c.seen)} |`), '',
    '**Not looked at here,** because it needs Docker (`npm run rehearse:staging` where Docker runs):', '', ...NOT_HERE.map((x) => `- ${x}`), '', '**Only a server can show:** public names and certificates, the real identity provider with its second factor, the provider\'s database, bucket and copies, the network, a person who receives an alert, durations with real amounts.', ''].join('\n');
}

export async function rehearseLocally({ out: asked, build = true } = {}) {
  const lacks = missing(); if (lacks.length) { console.error(`The rehearsal cannot start. Nothing was made.\n${lacks.map((x) => `  - ${x}`).join('\n')}`); return 2; }
  if (asked && existsSync(asked) && readdirSync(asked).length) { console.error(`${asked} is not empty: choose a new folder for the report`); return 2; }
  const started = Date.now(), out = asked ? path.resolve(asked) : mkdtempSync(path.join(os.tmpdir(), 'tropos-rehearsal-report-')), work = mkdtempSync(path.join(os.tmpdir(), 'tropos-rehearsal-local-')), f = (...p) => path.join(work, ...p);
  mkdirSync(out, { recursive: true }); chmodSync(work, 0o711); mkdirSync(f('logs'), { mode: 0o700 });
  const PG = postgresFolder(), checks = [], secret = (n = 24) => randomBytes(n).toString('hex'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let part = '';
  const begin = (t) => { part = t; console.log(`\n${t}`); }, note = (what, result, seen = '') => { checks.push({ part, what, result, seen: String(seen).slice(0, 400) }); console.log(`  ${{ pass: '✓', fail: '✗' }[result] ?? '·'} ${what}${seen ? `: ${String(seen).slice(0, 400)}` : ''}`); return result === 'pass'; }, check = (what, ok, seen) => note(what, ok ? 'pass' : 'fail', seen);

  // ── what it makes, and how it is removed ──
  const running = new Map(), clusters = [];
  const plain = { ...Object.fromEntries(['HOME', 'USER', 'LANG', 'TMPDIR', 'TERM'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])), PATH: `${PG}${path.delimiter}${process.env.PATH}` };
  const user = process.getuid() === 0 ? ['postgres', 'nobody'].map((u) => ['-u', '-g'].map((x) => Number(spawnSync('id', [x, u], { encoding: 'utf8' }).stdout || NaN))).find(([u]) => u > 0) : null; // PostgreSQL refuses to run as root
  const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...o, env: { ...plain, ...o.env } }); if (r.status !== 0 && !o.allowFail) throw new Error(`${path.basename(cmd)} ${args[0] ?? ''} ended with ${r.status ?? r.error?.message}: ${clean(`${r.stdout ?? ''}${r.stderr ?? ''}`).trim().split('\n').slice(-6).join(' / ')}`); return r; };
  const pgRun = (cmd, args, o = {}) => run(path.join(PG, cmd), args, { cwd: work, ...(user ? { uid: user[0], gid: user[1] } : {}), ...o });
  let removed = false;
  const remove = () => {
    if (removed) return; removed = true;
    for (const p of running.values()) p.kill('SIGKILL');
    for (const c of clusters) spawnSync(path.join(PG, 'pg_ctl'), ['-D', c.dir, '-m', 'immediate', '-w', 'stop'], { cwd: work, env: plain, stdio: 'ignore', ...(user ? { uid: user[0], gid: user[1] } : {}) });
    rmSync(work, { recursive: true, force: true });
  };
  process.on('exit', remove); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => { remove(); process.exit(130); });
  const secrets = { owner: secret(), runtime: secret(), root: secret(), admin: secret(), session: secret(32), webhook: secret(32), s3Id: `reh${secret(8)}`, s3Key: secret(20), client: secret() };
  const clean = (t) => Object.values(secrets).reduce((a, s) => a.replaceAll(s, '[secret]'), t);
  const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

  try {
    const names = ['pgA', 'pgB', 'front', 'http', 'lb', 'apiA', 'apiB', 'apiR', 'worker', 'operations', 'energy', 'field', 'storage', 'scanner', 'idp', 'alerts'], P = {}; for (const n of names) { let p; do p = await freePort(); while (Object.values(P).includes(p)); P[n] = p; }
    const hosts = { operations: `operations.${DOMAIN}`, energy: `energy.${DOMAIN}`, field: `field.${DOMAIN}` };
    const ports = { ...Object.fromEntries(Object.values(hosts).flatMap((h) => [[`${h}:443`, P.front], [`${h}:80`, P.http]])), [`s3.${OUT}:443`]: P.storage, [`idp.${OUT}:443`]: P.idp, [`alerts.${OUT}:443`]: P.alerts };
    const byName = { NODE_EXTRA_CA_CERTS: f('ca.crt'), NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, 'deploy/rehearsal/names.mjs')).href}`, REHEARSAL_PORTS: JSON.stringify(ports) };
    const program = (name, file, args = [], env = {}) => { const p = spawn(process.execPath, [file, ...args], { cwd: ROOT, env: { ...plain, HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => appendFileSync(f('logs', `${name}.log`), d)); running.set(name, p); p.on('exit', () => { if (running.get(name) === p) running.delete(name); }); return p; };
    const end = (name, signal = 'SIGKILL') => new Promise((ok) => { const p = running.get(name); if (!p) return ok(); p.once('exit', ok); p.kill(signal); });
    /** One request through the front, with the real name and the certificate checked. */
    const ask = (host, p, { method = 'GET', token, type = 'application/json', body, headers = {}, port = P.front } = {}) => new Promise((ok) => { const r = https.request({ host: '127.0.0.1', port, servername: host, ca: readFileSync(f('ca.crt')), path: p, method, agent: false, timeout: 40_000, headers: { host, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': type, 'content-length': Buffer.byteLength(body) } : {}), ...headers } }, (a) => { let t = ''; a.on('data', (d) => (t += d)); a.on('end', () => { let json = null; try { json = JSON.parse(t); } catch { /* a page */ } ok({ status: a.statusCode, json, text: t }); }); }); r.on('error', (e) => ok({ status: 0, text: e.code, json: null })); r.on('timeout', () => r.destroy(new Error('timeout'))); r.end(body); });
    const api = (p, o) => ask(hosts.operations, `/api${p}`, o), until = async (what, seconds, test) => { const stop = Date.now() + seconds * 1000; for (;;) { const v = await test(); if (v) return v; if (Date.now() > stop) throw new Error(`${what} did not happen within ${seconds} s`); await sleep(400); } };
    const plainReady = async (port) => { try { return (await fetch(`http://127.0.0.1:${port}/readyz`, { signal: AbortSignal.timeout(20_000) })).status; } catch { return 0; } }, alerts = async (path_ = 'alerts') => (await ask(`alerts.${OUT}`, `/${path_}`, { port: P.alerts })).json?.data ?? [];

    begin('1 · Settings');
    const ssl = (a) => run('openssl', a, { cwd: work }); ssl(['req', '-x509', '-new', '-nodes', '-newkey', 'rsa:2048', '-days', '2', '-subj', '/CN=Tropos rehearsal throwaway CA', '-keyout', 'ca.key', '-out', 'ca.crt']);
    for (const [n, dns] of Object.entries({ db: [`pg.${OUT}`, `pg-restored.${OUT}`], out: [`s3.${OUT}`, `idp.${OUT}`, `alerts.${OUT}`], web: Object.values(hosts) })) { ssl(['req', '-new', '-nodes', '-newkey', 'rsa:2048', '-subj', `/CN=${dns[0]}`, '-keyout', `${n}.key`, '-out', `${n}.csr`]); writeFileSync(f(`${n}.ext`), `subjectAltName=${dns.map((d) => `DNS:${d}`).join(',')}\nextendedKeyUsage=serverAuth\n`); ssl(['x509', '-req', '-in', `${n}.csr`, '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', `${n}.ext`, '-out', `${n}.crt`]); }
    const db = (login, pw, host = `pg.${OUT}`, port = 5432, ca = '/run/secrets/pg-ca.crt') => `postgres://${login}:${pw}@${host}:${port}/tropos?sslmode=verify-full&sslrootcert=${ca}`;
    const file = Object.entries({ TROPOS_IMAGE: `tropos@sha256:${'0'.repeat(64)}`, DATABASE_URL: db('tropos_runtime', secrets.runtime), MIGRATION_DATABASE_URL: db('tropos_owner', secrets.owner), PG_CA_CERT: readFileSync(f('ca.crt'), 'utf8').trim().replace(/\n/g, '\\n'),
      OIDC_ISSUER: `https://idp.${OUT}`, OIDC_JWKS_URL: `https://idp.${OUT}/jwks`, OIDC_AUDIENCE: 'tropos-staging-api', OIDC_CLIENT_ID: 'tropos-web', OIDC_CLIENT_SECRET: secrets.client, SESSION_SECRET: secrets.session, PAYMENT_WEBHOOK_SECRET: secrets.webhook,
      S3_ENDPOINT: `https://s3.${OUT}`, S3_BUCKET: 'documents', S3_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: secrets.s3Id, AWS_SECRET_ACCESS_KEY: secrets.s3Key, ALERT_WEBHOOK_URL: `https://alerts.${OUT}/alerts`, ERROR_REPORT_URL: `https://alerts.${OUT}/errors`,
      HOST_OPERATIONS: hosts.operations, HOST_ENERGY: hosts.energy, HOST_FIELD: hosts.field, WEB_URL_OPERATIONS: `https://${hosts.operations}`, WEB_URL_ENERGY: `https://${hosts.energy}` }).map(([k, v]) => `${k}="${v}"`).join('\n') + '\n';
    writeFileSync(f('staging.env'), file, { mode: 0o600 }); const env = parseEnv(file), wrong = checkEnv(env); check('the settings fit together (check-deploy)', !wrong.length, wrong.join('; ') || 'nothing found');
    const invented = standIns(env), pre = run(process.execPath, ['scripts/staging-preflight.mjs', '--env', f('staging.env')], { allowFail: true }); check('the same settings are refused as real staging (preflight:staging)', invented.length >= 6 && pre.status === 1 && !Object.values(secrets).some((s) => pre.stdout.includes(s)), `${invented.length} stand-ins named, no value printed`);
    const cfg = run('docker', ['compose', '-p', 'tropos-rehearsal-config', '--env-file', f('staging.env'), '-f', 'deploy/compose.staging.yml', '-f', 'deploy/compose.dokploy.yml', '--profile', 'field', 'config', '--format', 'json'], { allowFail: true }); let resolved = null;
    if (cfg.error || cfg.status !== 0) note('what Docker Compose would run', 'not run', 'the program "docker compose" is not on this computer'); else { resolved = JSON.parse(cfg.stdout); const bad = [...checkResolved(resolved, 'staging'), ...checkEnvReached(env, resolved)]; check('what Docker Compose would run', !bad.length, bad.join('; ') || 'resolved and checked, nothing started'); }

    begin('2 · Database servers');
    for (const [n, port] of [['a', P.pgA], ['b', P.pgB]]) {
      const top = f(`pg-${n}`), dir = path.join(top, 'data'); mkdirSync(top, { mode: 0o700 }); writeFileSync(path.join(top, 'pw'), secrets.root, { mode: 0o600 }); for (const x of ['db.crt', 'db.key']) writeFileSync(path.join(top, x), readFileSync(f(x)), { mode: 0o600 });
      if (user) for (const x of [top, ...['pw', 'db.crt', 'db.key'].map((y) => path.join(top, y))]) chownSync(x, ...user);
      pgRun('initdb', ['-D', dir, '-U', 'provider_root', '-A', 'scram-sha-256', '--pwfile', path.join(top, 'pw'), '-E', 'UTF8', '--locale=C']);
      const own = path.join(dir, 'postgresql.auto.conf'), hba = path.join(dir, 'pg_hba.conf'); writeFileSync(own, `port = ${port}\nlisten_addresses = '127.0.0.1'\nunix_socket_directories = ''\nssl = on\nssl_cert_file = '${top}/db.crt'\nssl_key_file = '${top}/db.key'\nmax_connections = 60\n`); writeFileSync(hba, 'hostssl all all 127.0.0.1/32 scram-sha-256\nhostnossl all all all reject\n');
      clusters.push({ n, dir, top, port }); pgRun('pg_ctl', ['-D', dir, '-l', path.join(top, 'log'), '-w', 'start'], { stdio: 'ignore' });
    }
    const at = (login, pw, n = 'a', base = 'tropos') => `postgres://${login}:${pw}@pg${n === 'a' ? '' : '-restored'}.${OUT}:${n === 'a' ? P.pgA : P.pgB}/${base}?sslmode=verify-full&sslrootcert=${f('ca.crt')}`, lib = (u) => `${u}&hostaddr=127.0.0.1`;
    const sql = (url, text, o = {}) => run(path.join(PG, 'psql'), ['-X', '-v', 'ON_ERROR_STOP=1', '-qtA', ...(o.file ? ['-f', o.file] : ['-c', text]), lib(url)], o), rootAt = (n) => at('provider_root', secrets.root, n, 'postgres');
    check('a connection without encryption is refused', sql(rootAt('a').replace('verify-full', 'disable'), 'SELECT 1', { allowFail: true }).status !== 0, 'as asked of a managed server');
    const setUp = (n) => { sql(rootAt(n), `CREATE ROLE provider_admin LOGIN CREATEROLE CREATEDB PASSWORD '${secrets.admin}'`); return sql(at('provider_admin', secrets.admin, n, 'postgres'), '', { file: 'deploy/managed-db-setup.sql', env: { TROPOS_OWNER_PASSWORD: secrets.owner, TROPOS_RUNTIME_PASSWORD: secrets.runtime }, allowFail: true }); };
    const made = setUp('a'); check('set up by an administrator who is no superuser', made.status === 0 && /roles and database are ready/.test(made.stdout), made.status ? made.stderr.trim().split('\n').at(-1) : 'deploy/managed-db-setup.sql ended with 0'); if (made.status) throw new Error('the database could not be set up');

    begin('3 · Build and migration');
    const node = (args, o) => run(process.execPath, args, o);
    if (build) { const b = run(...npmCommand(['run', 'build', '-w', '@tropos/core-api', '-w', 'tropos-operations', '-w', '@tropos/energy', '-w', '@tropos/field']), { allowFail: true }); check('Core, Operations, Energy and Field are built', b.status === 0, b.status ? b.stderr.trim().split('\n').at(-1) : 'the same commands as in the image'); if (b.status) throw new Error('the build failed'); }
    const sha = run('git', ['rev-parse', '--short=12', 'HEAD'], { allowFail: true }).stdout.trim() || 'unknown', CORE = 'services/core-api/dist/', fromFile = Object.fromEntries(Object.entries(env).filter(([k]) => !/^(HOST_|TROPOS_IMAGE|PG_CA_CERT|MIGRATION_|OIDC_CLIENT_SECRET)/.test(k)));
    const fixed = Object.fromEntries(Object.entries(resolved?.services.api.environment ?? await composeFixed()).filter(([k]) => !/DATABASE_URL/.test(k))); // what the compose file fixes, read from it and not repeated here
    const core = (n = 'a', more = {}) => ({ ...fixed, ...fromFile, ...byName, NODE_ENV: 'production', TROPOS_BUILD_SHA: sha, MIGRATIONS_DIR: path.join(ROOT, 'database/migrations'), CLAMAV_HOST: '127.0.0.1', CLAMAV_PORT: String(P.scanner), DATABASE_URL: at('tropos_runtime', secrets.runtime, n), ...more });
    const moved = node([`${CORE}cli.mjs`, 'migrate'], { env: core('a', { DATABASE_URL: at('tropos_owner', secrets.owner) }) }); check('every migration, by the login that owns the schema', /applied: 0001_/.test(moved.stdout), sql(at('tropos_owner', secrets.owner), "SELECT count(*) || ' applied, the last is ' || max(name) FROM schema_migrations").stdout.trim());
    const may = sql(at('tropos_runtime', secrets.runtime), 'CREATE TABLE not_allowed (a int)', { allowFail: true }), asOwner = node([`${CORE}server.mjs`], { env: core('a', { DATABASE_URL: at('tropos_owner', secrets.owner), PORT: String(P.apiA), HOST: '127.0.0.1' }), allowFail: true, timeout: 30_000 });
    check('the running login cannot change the schema', may.status !== 0, may.stderr.trim().split('\n')[0]); check('Core refuses to serve with the login of the owner', asOwner.status > 0 && /not separated|runtime/i.test(asOwner.stderr + asOwner.stdout), 'it ends with an error');
    const dev = node([`${CORE}cli.mjs`, 'verify'], { env: core('a', { AUTH_MODE: 'dev' }), allowFail: true }), noTls = node([`${CORE}cli.mjs`, 'verify'], { env: core('a', { DATABASE_URL: at('tropos_runtime', secrets.runtime).replace('verify-full', 'require') }), allowFail: true });
    check('Core refuses the sign-in of the demonstration, and a database without a checked certificate', /AUTH_MODE=dev is not allowed/.test(dev.stderr) && /sslmode=verify-full/.test(noTls.stderr), 'both end before anything starts');

    begin('4 · Tropos, started as in the compose file');
    const tlsOf = (n) => ({ TLS_CERT_FILE: f(`${n}.crt`), TLS_KEY_FILE: f(`${n}.key`) }), OUTSIDE = 'deploy/rehearsal/local-outside.mjs'; mkdirSync(f('bucket', 'documents'), { recursive: true });
    const start = {
      storage: () => program('storage', OUTSIDE, ['storage'], { PORT: P.storage, STORAGE_DIR: f('bucket'), STORAGE_KEY_ID: secrets.s3Id, ...tlsOf('out') }), scanner: () => program('scanner', OUTSIDE, ['scanner'], { PORT: P.scanner }),
      idp: () => program('idp', 'scripts/mock-idp.mjs', [], { PORT: P.idp, ISSUER: `https://idp.${OUT}`, AUDIENCE: 'tropos-staging-api', CLIENT_ID: 'tropos-web', REDIRECT_URIS: Object.values(hosts).map((h) => `https://${h}/`).join(','), ...tlsOf('out') }), alerts: () => program('alerts', 'deploy/rehearsal/receiver.mjs', [], { PORT: P.alerts, ...tlsOf('out') }),
      apiA: () => program('apiA', `${CORE}server.mjs`, [], core('a', { ENGINE: 'off', PORT: P.apiA, SHUTDOWN_DELAY_MS: '3000' })), apiB: () => program('apiB', `${CORE}server.mjs`, [], core('a', { ENGINE: 'off', PORT: P.apiB, SHUTDOWN_DELAY_MS: '3000' })), worker: () => program('worker', `${CORE}server.mjs`, [], core('a', { ENGINE: 'on', PORT: P.worker })),
      lb: () => program('lb', OUTSIDE, ['balancer'], { PORT: P.lb, COPIES: `${P.apiA},${P.apiB}` }), front: () => program('front', OUTSIDE, ['front'], { PORT: P.front, HTTP_PORT: P.http, ROUTES: JSON.stringify({ [hosts.operations]: P.operations, [hosts.energy]: P.energy, [hosts.field]: P.field }), ...tlsOf('web') }),
      ...Object.fromEntries(['operations', 'energy', 'field'].map((n) => [n, () => program(n, `apps/${n}/server.mjs`, [], { ...byName, TROPOS_ENV: 'staging', NODE_ENV: 'production', TROPOS_API_URL: `http://127.0.0.1:${P.lb}`, HSTS: 'on', OIDC_CLIENT_SECRET: secrets.client, PORT: P[n] })])),
    };
    const t0 = Date.now(); for (const s of Object.values(start)) s();
    const lbState = async () => { try { return await (await fetch(`http://127.0.0.1:${P.lb}/__state`)).json(); } catch { return []; } }, bothUp = async () => (await lbState()).filter(Boolean).length === 2;
    await until('two ready API copies', 60, bothUp); await until('the web servers', 30, async () => (await api('/readyz')).json?.status === 'ready' && (await ask(hosts.energy, '/healthz')).status === 200 && (await ask(hosts.field, '/healthz')).status === 200); check('two API copies, one worker and three web servers are ready behind TLS', true, `after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    const own = [...running.values()].map((p) => p.pid), loose = spawnSync('ss', ['-Hltnp'], { encoding: 'utf8' }); if (loose.error || loose.status !== 0) note('nothing listens to the network', 'not run', 'the program "ss" is missing'); else { const open = loose.stdout.split('\n').filter((l) => own.some((p) => l.includes(`pid=${p},`)) && !/\s127\.0\.0\.1:\d+\s/.test(l)); check('nothing listens to the network, only this computer', !open.length, open.length ? `${open.length} open` : `${own.length} programs`); }

    begin('5 · Verification and acceptance tests');
    const verify = node([`${CORE}cli.mjs`, 'verify', '--url', `https://${hosts.operations}`, '--send-test-alert'], { env: core(), allowFail: true }), rows = parseVerify(verify.stdout), bad = rows.filter((r) => r.status === 'fail');
    check('cli.mjs verify', verify.status === 0 && rows.length > 15, bad.map((r) => `${r.name}: ${r.detail}`).join('; ') || `${rows.filter((r) => r.status === 'pass').length} passed, ${rows.filter((r) => r.status === 'warn').map((r) => r.name).join(', ')}: a person has to look`);
    const arrived = (await alerts()).filter((a) => a.body.key === 'deployment.verify').length; check('an alert left Tropos and arrived', arrived > 0, 'at the stand-in for the receiver');
    const token = node([`${CORE}cli.mjs`, 'bootstrap-admin', 'rehearsal.admin@example.invalid'], { env: core() }).stdout.match(/: ([A-Za-z0-9_-]{20,})\s*$/m)?.[1];
    writeFileSync(f('inside.json'), JSON.stringify({ settings: { ok: !wrong.length, actual: 'env file checked before the start' }, verify: rows, alerts: { ok: arrived > 0, actual: `${arrived} test alert(s) arrived at the receiver` } }));
    const accept = node(['scripts/staging-acceptance.mjs', '--class', 'rehearsal', '--domain', DOMAIN, '--out', out, '--inside', f('inside.json'), '--profiles', 'field', '--build', sha, '--commit', sha], { env: { ...byName, ACCEPT_MOCK_ISSUER: `https://idp.${OUT}`, ACCEPT_MOCK_INVITATION: token }, allowFail: true, timeout: 300_000 });
    const results = existsSync(path.join(out, 'acceptance-rehearsal.json')) ? JSON.parse(readFileSync(path.join(out, 'acceptance-rehearsal.json'), 'utf8')).results : []; if (!results.length) throw new Error(`the acceptance tests gave no result: ${clean(accept.stderr).slice(-400)}`);
    for (const r of results) note(`${r.id} ${r.title}`, r.rehearsal.status === 'not_executed' ? 'not run' : r.rehearsal.status, r.rehearsal.actual);
    const people = JSON.parse(node(['--input-type=module', '-e', `const { rehearsalPeople } = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'scripts/staging-acceptance.mjs')).href)}); console.log(JSON.stringify(await rehearsalPeople('${DOMAIN}', 'https://idp.${OUT}')));`], { env: byName, timeout: 300_000 }).stdout), me = people.people[0];
    const upload = (name) => api(`/v1/documents/upload?ownerType=energy_site&ownerId=${me.site}&kind=commissioning_report`, { method: 'POST', token: me.token, type: 'application/pdf', headers: { 'x-filename': `${name}.pdf` }, body: `%PDF-1.4\n% SYNTHETIC ${name}\n%%EOF\n` }), content = (id) => api(`/v1/documents/${id}/content`, { token: me.token }), sites = () => api('/v1/energy/sites', { token: me.token });
    /** Somebody reads, five times a second, while something happens. */
    const meanwhile = async (what) => { let go = true, n = 0; const lost = []; const reader = (async () => { while (go) { const r = await sites(); n++; if (r.status !== 200) lost.push(r.status); await sleep(200); } })(); try { await what(); } finally { go = false; await reader; } return { n, lost }; };

    begin('6 · Parts that fail');
    const kept = await upload('before'); check('a file can be stored', kept.status === 201 && (await content(kept.json?.id)).status === 200, `HTTP ${kept.status}`);
    await end('scanner'); const locked = await upload('locked'), shut = await content(locked.json?.id); check('scanner away: a new file is locked, the rest works', locked.status === 201 && shut.status >= 400 && (await sites()).status === 200, `stored as ${locked.json?.state ?? locked.json?.scanStatus}, opening it: HTTP ${shut.status}`);
    const told = async (key, seconds) => { try { return await until(key, seconds, async () => (await alerts()).find((a) => a.body.key === key)); } catch { return null; } };
    const scannerAlert = await told('health.scanner', 200); check('scanner away: somebody is told', !!scannerAlert, scannerAlert?.body.summary ?? 'no alert within 200 s');
    start.scanner(); check('scanner back: the file is released by itself', await until('the release', 400, async () => (await content(locked.json.id)).status === 200).catch(() => false), 'without anybody doing anything');
    await end('worker'); const workerAway = Date.now();
    await end('storage'); const no = await upload('refused'), stillReads = await sites(); check('storage away: an upload is refused in words, readings are there', no.status === 503 && /storage/.test(no.text) && stillReads.status === 200, `HTTP ${no.status}`); start.storage(); check('storage back: an upload works', await until('an upload', 20, async () => (await upload('again')).status === 201).catch(() => false));
    await end('idp'); const inside = await sites(), login = await ask(hosts.operations, `/bff/oidc/login?${new URLSearchParams({ redirect_uri: `https://${hosts.operations}/`, state: 's'.repeat(22), code_challenge: 'c'.repeat(43) })}`); check('sign-in away: who is inside works on', inside.status === 200, `a new sign-in meanwhile: HTTP ${login.status}`); start.idp();
    const crash = await meanwhile(async () => { await sleep(1000); await end('apiB'); await sleep(4000); }); check('one API copy is killed: nobody notices', !crash.lost.length && crash.n > 10, `${crash.n} requests, ${crash.lost.length} failed`); start.apiB(); await until('both copies', 60, bothUp);
    const roll = await meanwhile(async () => { for (const c of ['apiA', 'apiB']) { await end(c, 'SIGTERM'); await sleep(500); start[c](); await until('both copies', 60, bothUp); } }); check('both API copies are restarted one after the other', !roll.lost.length && roll.n > 20, `${roll.n} requests, ${roll.lost.length} failed`);
    pgRun('pg_ctl', ['-D', clusters[0].dir, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore' }); const away = await sites(); check('database away: refused as "temporarily", nobody is signed out', away.status === 503, `HTTP ${away.status}`); await sleep(3000);
    pgRun('pg_ctl', ['-D', clusters[0].dir, '-l', path.join(clusters[0].top, 'log'), '-w', 'start'], { stdio: 'ignore' }); const since = Date.now(); check('database back: works again without a restart, with the same sign-in', await until('an answer', 60, async () => (await sites()).status === 200).catch(() => false), `after ${((Date.now() - since) / 1000).toFixed(1)} s`);
    const workerAlert = await told('health.worker', 420); check('worker away: the API copies tell somebody', !!workerAlert, workerAlert ? `${Math.round((Date.parse(workerAlert.at) - workerAway) / 1000)} s later: ${workerAlert.body.summary}` : 'no alert within 7 minutes'); start.worker(); check('worker back: its return is told', !!(await told('health.worker.recovered', 200)));

    begin('7 · Backup, a new server, and the way back');
    const backups = f('backups'), tool = { ...byName, OBJECT_STORAGE_DIR: f('bucket', 'documents') }, dump = run('bash', ['scripts/db-backup.sh', backups], { env: { ...tool, DATABASE_URL: lib(at('tropos_owner', secrets.owner)) }, allowFail: true }); check('the database is copied', dump.status === 0, clean(dump.status ? dump.stderr : dump.stdout).trim().split('\n').at(-1).replaceAll(work, '…'));
    const files = run('bash', ['scripts/objects-backup.sh', backups], { env: tool, allowFail: true }); check('the files are copied, and none that the database knows is missing', files.status === 0, clean(files.status ? files.stderr : files.stdout).trim().split('\n').at(-1).replaceAll(work, '…'));
    const second = setUp('b'), name = readdirSync(backups).find((n) => n.endsWith('.dump')), restore = run('bash', ['scripts/db-restore.sh', path.join(backups, name)], { env: { ...tool, TARGET_DATABASE_URL: lib(at('tropos_owner', secrets.owner, 'b')) }, allowFail: true });
    check('restored on a new server, every table compared by its content', second.status === 0 && restore.status === 0 && /VERIFIED/.test(restore.stdout), clean(restore.stdout.split('\n').find((l) => /VERIFIED|MISMATCH/.test(l)) ?? restore.stderr.trim().split('\n').at(-1)));
    const archive = readdirSync(backups).find((n) => /^tropos-objects-.*\.tar\.gz$/.test(n)), filesBack = run('bash', ['scripts/objects-restore.sh', path.join(backups, archive), f('bucket', 'restored')], { allowFail: true }); check('the files are restored, each compared by its hash', filesBack.status === 0, `${clean(filesBack.stdout).match(/\(.*\)/)?.[0] ?? filesBack.stderr.slice(-200)}`);
    const again = core('b', { ENGINE: 'off', PORT: P.apiR, S3_BUCKET: 'restored' }); start.apiR = () => program('apiR', `${CORE}server.mjs`, [], again); start.apiR(); check('Tropos starts on the copy', await until('ready', 60, async () => (await plainReady(P.apiR)) === 200).catch(() => false), 'the same build, without a worker');
    const docs = node([`${CORE}cli.mjs`, 'documents-verify'], { env: again, allowFail: true }); check('every restored file is the one that was uploaded', docs.status === 0, clean(docs.stdout).trim().split('\n').at(-1));
    const owner = at('tropos_owner', secrets.owner, 'b'), head = sql(owner, 'SELECT max(name) FROM schema_migrations').stdout.trim(); sql(owner, "INSERT INTO schema_migrations (name) VALUES ('9999_newer_version.sql')");
    const refused = await plainReady(P.apiR); sql(owner, `INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES ('9999_newer_version.sql', '${head}', 'additive', 'SYNTHETIC rehearsal')`); const allowed = await plainReady(P.apiR);
    check('going back to this build after a newer migration: refused, unless that migration allows it', refused === 503 && allowed === 200, `undeclared HTTP ${refused}, declared compatible HTTP ${allowed}`);

    begin('8 · Logs');
    const text = readdirSync(f('logs')).map((n) => [n, readFileSync(f('logs', n), 'utf8')]), coreLines = text.filter(([n]) => /^(api|worker)/.test(n)).flatMap(([, t]) => t.split('\n').filter(Boolean)), notJson = coreLines.filter((l) => { try { JSON.parse(l); return false; } catch { return true; } });
    check('no password, key, session or e-mail address is in any log', !text.some(([, t]) => Object.values(secrets).some((s) => t.includes(s)) || t.includes(me.token) || /@example\.invalid/.test(t)), `${text.length} logs`); check('Core writes one line of JSON for each event', coreLines.length > 20 && !notJson.length, `${coreLines.length} lines, ${notJson.length} others${notJson.length ? `: ${clean(notJson[0]).slice(0, 120)}` : ''}`);
  } catch (e) { note('the rehearsal ended early', 'fail', clean(e.message)); if (existsSync(f('logs'))) for (const n of readdirSync(f('logs')).filter((x) => /^(api|worker|oper|front|lb)/.test(x))) console.error(`── ${n}\n${clean(readFileSync(f('logs', n), 'utf8')).trim().split('\n').slice(-6).join('\n')}`); }

  begin('9 · Removal'); const pids = [...[...running.values()].map((p) => p.pid), ...clusters.map((c) => Number((existsSync(path.join(c.dir, 'postmaster.pid')) ? readFileSync(path.join(c.dir, 'postmaster.pid'), 'utf8') : '').split('\n')[0]) || 0)].filter(Boolean); remove(); await sleep(500);
  const alive = pids.filter((p) => { try { process.kill(p, 0); return true; } catch { return false; } }); check('its programs have ended and its folder is gone', !alive.length && !existsSync(work), 'databases, files, passwords and keys; only the report is left');
  const result = { note: 'SYNTHETIC rehearsal without Docker. Never an acceptance: hosted acceptance 0 of 19.', at: new Date().toISOString(), commit: run('git', ['rev-parse', 'HEAD'], { allowFail: true }).stdout.trim(), dirty: !!run('git', ['status', '--porcelain'], { allowFail: true }).stdout.trim(), seconds: Math.round((Date.now() - started) / 1000), checks, notLookedAt: NOT_HERE };
  const md = reportText(result), json = JSON.stringify(result, null, 1); if (Object.values(secrets).some((s) => md.includes(s) || json.includes(s))) { console.error('the report contains a secret: not written'); return 1; }
  writeFileSync(path.join(out, 'report.md'), md); writeFileSync(path.join(out, 'record.json'), json); const failed = checks.filter((c) => c.result === 'fail').length;
  console.log(`\n${checks.filter((c) => c.result === 'pass').length} passed, ${failed} failed, ${checks.filter((c) => c.result === 'not run').length} not run. A rehearsal, never an acceptance.\nreport: ${path.join(out, 'report.md')}`); return failed ? 1 : 0;
}
/** The fixed values of the API in the compose file, without the program "docker compose". */
async function composeFixed() { const { parse } = await import('yaml'), e = parse(readFileSync(path.join(ROOT, 'deploy/compose.staging.yml'), 'utf8'), { merge: true }).services.api.environment; return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, String(v)]).map(([k, v]) => [k, /^\$\{[A-Z0-9_]+:\?/.test(v) ? '' : v.replace(/^\$\{[A-Z0-9_]+:-(.*)\}$/, '$1')])); }
