#!/usr/bin/env node
// Stage 6A: can private staging be started from this computer with these settings? `npm run preflight:staging -- --env staging.env [--backup backup.env] [--json]`
//
// It reads. It connects to nothing, starts nothing, changes nothing, and never prints a value of a setting. The rules are those of scripts/check-deploy.mjs;
// this puts them in one list with the tools of the computer and with what no program can decide here. Five answers:
//   PASS                           looked at here, and as it must be
//   FAIL                           staging would not start, or would be unsafe
//   WARNING                        works, and somebody should look at it
//   OWNER ACTION                   a decision or an account of REAP (docs/122)
//   EXTERNAL VALIDATION REQUIRED   the setting is there; whether it WORKS is only seen on the running system
// A list without FAIL means that the settings fit together. It never means that a system is safe, reachable or accepted: that is `cli.mjs verify` and the
// acceptance tests S1 to S19 (docs/80 §10), on the real system. Ends with 1 when there is a FAIL.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBackup, checkCompose, checkEnv, checkEnvRead, parseEnv, standIns } from './check-deploy.mjs';
import { checkNode, parseVersion } from './preflight.mjs';
import { npmCommand, startedDirectly } from './platform.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEVELS = ['PASS', 'FAIL', 'WARNING', 'OWNER ACTION', 'EXTERNAL VALIDATION REQUIRED'];
export const VERDICT = 'Settings were read, nothing was tried. This is no statement that a system is safe, works or is accepted.';
const PG = 16; // docs/42; the scripts of the backup ask the same of the programs and of the server before they write anything

const said = (cmd, args, cwd = ROOT) => { try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000 }).trim(); } catch { return null; } };
const atLeast = (v, want) => { const a = parseVersion(v); for (let i = 0; i < want.length; i++) if ((a[i] ?? 0) !== want[i]) return (a[i] ?? 0) > want[i]; return true; };

/** The programs of this computer. `ask` runs one and gives what it said, or null. */
export function tools(ask = said, { backupTools } = {}) {
  const out = [], add = (level, what, detail) => out.push({ area: 'Tools', level, what, detail });
  const node = checkNode(); add({ ok: 'PASS', warn: 'WARNING', fail: 'FAIL' }[node.level], 'Node.js', node.level === 'ok' ? node.title : `${node.title}. ${node.fix}`);
  const npm = ask(...npmCommand(['--version'])); add(npm ? 'PASS' : 'FAIL', 'npm', npm ? `npm ${npm}` : 'not found; it comes with Node.js');
  const engine = ask('docker', ['version', '--format', '{{.Server.Version}}']), compose = ask('docker', ['compose', 'version', '--short']);
  add(!engine ? 'FAIL' : atLeast(engine, [25]) ? 'PASS' : 'FAIL', 'Docker', !engine ? 'the Docker service does not answer here. Staging runs in containers: run this on the server, or start Docker' : `Docker Engine ${engine}${atLeast(engine, [25]) ? '' : ': 25 or later is needed (start_interval of the health checks)'}`);
  add(!compose ? 'FAIL' : atLeast(compose, [2, 24]) ? 'PASS' : 'FAIL', 'Docker Compose', !compose ? 'the plugin "docker compose" is missing' : `Compose ${compose}${atLeast(compose, [2, 24]) ? '' : ': 2.24 or later is needed (configurations written in the file, secrets from variables)'}`);
  const openssl = ask('openssl', ['version']); add(openssl ? 'PASS' : 'WARNING', 'openssl', openssl ? openssl.split(' ').slice(0, 2).join(' ') : 'not found; the secrets are made with it');
  for (const p of ['psql', 'pg_dump', 'pg_restore']) {
    const major = Number(/(\d+)(\.\d+)?/.exec(ask(p, ['--version']) ?? '')?.[1] ?? 0);
    add(major === PG ? 'PASS' : backupTools ? 'PASS' : major ? 'FAIL' : 'WARNING', p, major === PG ? `PostgreSQL ${PG}` : backupTools ? `from the image of PG_DOCKER_IMAGE${major ? `, not the ${major} of this computer` : ''}` : major ? `is of PostgreSQL ${major}; ${PG} is needed, or a backup may not be restorable. Install postgresql-client-${PG}, or set PG_DOCKER_IMAGE=postgres:${PG} in the settings of the backup` : `not found: needed for the set-up of the database and the backup. Install postgresql-client-${PG}, or use PG_DOCKER_IMAGE=postgres:${PG}`);
  }
  return out;
}

const AREAS = [
  ['Database', /^(DATABASE_URL|MIGRATION_DATABASE_URL|PG_CA_CERT)/], ['Sign-in', /^(OIDC_|AUTH_MODE|DEV_AUTH)/], ['Files', /^(S3_|AWS_|OBJECT_STORAGE)/], ['Scanner', /^(UPLOAD_SCANNER|CLAMAV)/], ['Backup', /^(OFFSITE_|KEEP_LOCAL|BACKUP_)/],
  ['Monitoring', /^(ALERT_|ERROR_REPORT)/], ['Addresses and TLS', /^(HOST_|WEB_URL_|HSTS|CORS_|NODE_)/], ['Outside services', /^(AI_|MAIL_|SMTP_|ALLOW_|CROSS_|ENERGY_CONN|CHARGING|CAP_)/], ['Image', /^TROPOS_IMAGE/], ['Secrets', /^(SESSION_SECRET|PAYMENT_WEBHOOK)/],
];
const areaOf = (problem) => AREAS.find(([, re]) => re.test(problem))?.[0] ?? 'Other settings';

/** The settings. `files`: { envMode, backupText, backupMode, envIgnored }; nothing of a value is in the result. */
export function settings(env, compose, { envMode = null, envIgnored = null, backupText = null, backupMode = null } = {}) {
  const out = [], add = (area, level, what, detail) => out.push({ area, level, what, detail }), failed = new Set();
  const fail = (area, p, why = '') => { failed.add(area); const m = /^([A-Z][A-Z0-9_, ]*[A-Z0-9])(?: and [A-Z_]+)?: (.*)$/s.exec(p); add(area, 'FAIL', m ? m[1] : 'compose files', `${m ? m[2] : p}${why}`); };
  for (const p of [...checkEnv(env), ...checkEnvRead(env)]) fail(areaOf(p), p);
  for (const p of standIns(env)) fail(areaOf(p), p, '. Refused: staging is no demonstration, test or rehearsal');
  for (const p of checkCompose(compose.base, compose.routing)) fail('Compose files', p);
  const fine = (area, what, detail) => { if (!failed.has(area)) add(area, 'PASS', what, detail); }, outside = (area, what, detail) => add(area, 'EXTERNAL VALIDATION REQUIRED', what, detail);

  fine('Database', 'two logins', 'the running login and the owner of the schema are two, with two passwords, and both ask for a verified encrypted connection');
  outside('Database', 'the server', `PostgreSQL ${PG}, encryption, rights, row security and the number of connections: \`cli.mjs verify\` asks the server. Point-in-time recovery: a person looks at the provider`);
  fine('Sign-in', 'provider', 'an identity provider over https, with an audience');
  outside('Sign-in', 'the second factor', 'administrators get in only when the token says so in `amr`; without it they are refused. Sign in once with and once without it (docs/94 §1)');
  add('Sign-in', 'OWNER ACTION', 'the service', 'which service people sign in with, in an account of REAP, and who may enter staging at all (docs/122, 4 and 6)');
  fine('Files', 'private storage', 'address, bucket and key are there');
  outside('Files', 'the bucket', '`cli.mjs verify` writes, reads and deletes a file there and tries what differs between providers: whether the request for encryption is accepted, whether a stranger is refused, whether versions are kept');
  const env0 = compose.base.services?.api?.environment ?? {}, svc = compose.base.services ?? {};
  add('Scanner', svc.clamav && env0.UPLOAD_SCANNER === 'clamav' ? 'PASS' : 'FAIL', 'malware scanner', svc.clamav ? 'part of the compose file and cannot be switched off by a setting' : 'missing in the compose file'); outside('Scanner', 'the scanner', '`cli.mjs verify` sends the harmless test file; it needs up to five minutes after the start');
  if (backupText === null) add('Backup', 'WARNING', 'nightly copy', 'its settings were not looked at: --backup <file> (docs/110 §6)');
  else { for (const p of [...checkBackup(backupText, env, backupMode), ...standIns({ ...parseEnv(backupText), DATABASE_URL: undefined, ALERT_WEBHOOK_URL: undefined })]) fail('Backup', p); fine('Backup', 'nightly copy', 'database and files, a second place at another provider, and somebody who is told'); }
  outside('Backup', 'a restore', 'a backup counts after a restore from the real provider (docs/110 §6), acceptance tests S8 and S9');
  const always = Object.entries(svc).filter(([, s]) => s.restart !== 'no'), unlimited = always.filter(([, s]) => !s.logging?.options?.['max-size']).map(([n]) => n);
  add('Logs and health', unlimited.length ? 'FAIL' : 'PASS', 'logs', unlimited.length ? `without a limit in ${unlimited.join(', ')}: the disk fills up` : 'every container keeps a limited amount'); if (env0.LOG_LEVEL === 'debug') add('Logs and health', 'WARNING', 'LOG_LEVEL', 'debug writes much and is for a short search only');
  const web = ['api', 'api-b', 'operations', 'energy', 'transition', 'field', 'edge-ingress'], blind = web.filter((n) => svc[n] && !svc[n].healthcheck); add('Logs and health', blind.length ? 'FAIL' : 'PASS', 'health checks', blind.length ? `missing: ${blind.join(', ')}` : 'on both API copies and every web server; the worker is watched by the API copies');
  if (!env.ERROR_REPORT_URL) { failed.add('Monitoring'); add('Monitoring', 'FAIL', 'ERROR_REPORT_URL', 'missing: errors would only be in the logs, and `cli.mjs verify` fails'); }
  fine('Monitoring', 'addresses', 'for alerts and errors'); outside('Monitoring', 'an alert', '`cli.mjs verify --send-test-alert`, and a person says that it arrived (S18). The server itself: scripts/server-watch.mjs (docs/58 §4)'); add('Monitoring', 'OWNER ACTION', 'who is called', 'an incident owner and a deputy (docs/122, 5)');
  fine('Addresses and TLS', 'hosts', 'names of its own for each product, https in every link, HSTS on'); outside('Addresses and TLS', 'certificates', 'public names and certificates are seen from outside only: `cli.mjs verify --url`, S2 and S3');
  fine('Outside services', 'activation', `external AI, manufacturers, real chargers and payments are off${env.MAIL_PROVIDER === 'smtp' ? '; e-mail is ON' : ', and so is e-mail'}`); if (env.MAIL_PROVIDER === 'smtp') add('Outside services', 'OWNER ACTION', 'MAIL_PROVIDER', 'e-mail leaves this system: it needs the approval of REAP and a verified domain (docs/94 §5)');
  fine('Image', 'TROPOS_IMAGE', 'one exact image, by its digest'); add('Image', 'OWNER ACTION', 'the release', 'that this digest is the approved one: compare it with the record of the release (docs/122, 7 and 8)');
  if (envMode !== null && (envMode & 0o077) !== 0) { failed.add('Secrets'); add('Secrets', 'FAIL', 'the file', 'can be read by other people of this computer: chmod 600'); }
  if (envIgnored === false) { failed.add('Secrets'); add('Secrets', 'FAIL', 'the file', 'lies in the repository and git does not ignore it: move it away before anybody commits it'); }
  fine('Secrets', 'secrets', 'long enough, different from each other, and no known value of a test'); outside('Secrets', 'where they are kept', 'a program cannot see who else has a copy: only the secret store of the server, and a second person of REAP (docs/110 §2)');
  return out;
}

export function report(rows) {
  const n = (l) => rows.filter((r) => r.level === l).length; let area = '';
  return ['', 'Preflight of private staging: reads, tries nothing', ...rows.flatMap((r) => { const head = r.area === area ? [] : ['', `  ${(area = r.area)}`]; return [...head, `    ${r.level.padEnd(12)} ${r.what}: ${r.detail}`]; }), '', `  ${LEVELS.map((l) => `${n(l)} ${l}`).join(' · ')}`, '', `  ${n('FAIL') ? 'Do not start with these settings.' : 'The settings fit together.'} ${VERDICT}`, n('FAIL') ? '' : '  Next: docs/110 §4, then `cli.mjs verify` and the acceptance tests S1 to S19 on the real system.\n'].join('\n');
}

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; }, envFile = arg('--env'), backupFile = arg('--backup');
  if (!envFile) { console.error('usage: npm run preflight:staging -- --env <staging.env> [--backup <backup.env>] [--json]'); process.exit(2); }
  for (const f of [envFile, backupFile]) if (f && !existsSync(f)) { console.error(`${f}: there is no such file`); process.exit(2); }
  let parse; try { ({ parse } = await import('yaml')); } catch { console.error('the packages are not installed: run `npm ci` first'); process.exit(2); }
  const read = (f) => parse(readFileSync(path.join(ROOT, f), 'utf8'), { merge: true }), mode = (f) => (process.platform === 'win32' ? null : statSync(f).mode), backupText = backupFile ? readFileSync(backupFile, 'utf8') : null;
  const full = path.resolve(envFile), within = !path.relative(ROOT, full).startsWith('..') && !path.isAbsolute(path.relative(ROOT, full));
  const rows = [...tools(said, { backupTools: !!backupText && !!parseEnv(backupText).PG_DOCKER_IMAGE }), ...settings(parseEnv(readFileSync(envFile, 'utf8')), { base: read('deploy/compose.staging.yml'), routing: read('deploy/compose.dokploy.yml') },
    { envMode: mode(envFile), envIgnored: within ? said('git', ['check-ignore', '-q', full]) !== null : null, backupText, backupMode: backupFile ? mode(backupFile) : null })];
  console.log(process.argv.includes('--json') ? JSON.stringify({ note: VERDICT, results: rows }, null, 1) : report(rows)); process.exit(rows.some((r) => r.level === 'FAIL') ? 1 : 0);
}
