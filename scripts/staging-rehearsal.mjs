#!/usr/bin/env node
// C.10.8: rehearse private staging on one machine with the REAL staging files and the REAL staging settings.
//
//   npm run rehearse:staging [-- --image <image>] [--out <new folder>]    ALL of the following in order, one report, and everything removed (Stage 6A)
//   npm run rehearse:staging -- --without-docker                         the part that needs no Docker (scripts/staging-rehearsal-local.mjs)
//   node scripts/staging-rehearsal.mjs up --image <image> [--profiles field,edge,transition]
//   node scripts/staging-rehearsal.mjs accept            acceptance tests through the reverse proxy (scripts/staging-acceptance.mjs)
//   node scripts/staging-rehearsal.mjs gateway           the real gateway agent and field work, through TLS and the reverse proxy
//   node scripts/staging-rehearsal.mjs faults [--only F1,F3]   parts that fail, and what comes back by itself (scripts/staging-faults.mjs)
//   node scripts/staging-rehearsal.mjs roll [--image X]  restart the two API copies one by one, under load; with an image: a whole
//                                                        update as in docs/80 §6 (migrate, API copies, then the worker and web servers)
//   node scripts/staging-rehearsal.mjs recover           backup, a new database server and bucket, restoration, proof (scripts/staging-recover.mjs)
//   node scripts/staging-rehearsal.mjs status | down
//
// What is real: deploy/compose.staging.yml and compose.dokploy.yml unchanged, their settings, deploy/managed-db-setup.sql,
// scripts/check-deploy.mjs as for a server, the image. What stands in: the database, the storage, the identity provider, the
// place where alerts arrive, Traefik's certificate (deploy/rehearsal/compose.outside.yml). So a rehearsal is NOT an acceptance
// of a hosted system, and the evidence says so (docs/107 §5).
//
// Needs Docker with Compose, openssl, and an image built from this repository. Makes synthetic organisations only. Every
// password and key is made for one run, kept in a directory that only this user can read, never printed, and removed by `down`.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkEnv, checkEnvReached, checkResolved, parseEnv } from './check-deploy.mjs';
import { startedDirectly } from './platform.mjs';
import { exposure, parseVerify } from './staging-acceptance.mjs';
import { recover, RESTORED, RESTORED_BUCKET } from './staging-recover.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = 'systems.tropos.rehearsal=1';
export const PROJECT = 'tropos-rehearsal', DOMAIN = 'staging.example.invalid';
const DIR = process.env.TROPOS_REHEARSAL_DIR ?? path.join(tmpdir(), 'tropos-staging-rehearsal');
const f = (n) => path.join(DIR, n);
const REAL = ['-f', 'deploy/compose.staging.yml', '-f', 'deploy/compose.dokploy.yml'], REACH = ['-f', 'deploy/rehearsal/compose.reach-outside.yml'];
export const HOSTS = { operations: `operations.${DOMAIN}`, energy: `energy.${DOMAIN}`, transition: `transition.${DOMAIN}`, field: `field.${DOMAIN}`, edge: `edge.${DOMAIN}` };

const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
const stop = (m) => { console.error(`staging rehearsal: ${m}`); process.exit(1); };
/** Compose lets a variable of the shell win over the env file. A name of ours left in the shell would silently replace what the
 *  file says, so none is passed on (check-deploy --env … --resolved … finds the same mistake on an operator's machine). */
const OURS = /^(AWS_|S3_|OIDC_|SMTP_|MAIL_|HOST_|WEB_URL_|REHEARSAL_|EDGE_|TROPOS_|PG_CA_CERT$|DATABASE_URL$|MIGRATION_DATABASE_URL$|SESSION_SECRET|PAYMENT_WEBHOOK_SECRET$|ALERT_WEBHOOK_URL$|ERROR_REPORT_URL$|CAP_|HSTS$|CLAMAV_IMAGE$|API_LB_IMAGE$)/;
const shell = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !OURS.test(k)));
function run(cmd, args, o = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...o, env: { ...shell(), ...o.env } });
  if (r.status !== 0 && !o.allowFail) stop(`${cmd} ${args.slice(0, 6).join(' ')} … failed (${r.status ?? r.error?.message})\n${`${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-12).join('\n')}`);
  return r;
}
const docker = (args, o) => run('docker', args, o);
/** Compose for the Tropos stack, as an operator would call it, plus the one overlay that lets it reach the stand-ins. */
export function stack(args, o = {}) {
  const s = state();
  return docker(['compose', '-p', PROJECT, '--env-file', f('staging.env'), ...REAL, ...(o.real ? [] : REACH), ...s.profiles.flatMap((p) => ['--profile', p]), ...args], { ...o, env: { ...(o.image ? { TROPOS_IMAGE: o.image } : {}), ...o.extra } });
}
const outside = (args, o = {}) => docker(['compose', '-f', 'deploy/rehearsal/compose.outside.yml', ...args], { ...o, env: outsideEnv() });
export const state = () => (existsSync(f('state.json')) ? JSON.parse(readFileSync(f('state.json'), 'utf8')) : stop('nothing is running: start with `up --image <image>`'));

function keep(name, text, mode = 0o600) { writeFileSync(f(name), text, { mode }); chmodSync(f(name), mode); }
const secret = (n = 24) => randomBytes(n).toString('hex');

/** A throwaway certificate authority and one certificate for each stand-in, valid for two days. */
function certificates() {
  const ssl = (args) => run('openssl', args, { cwd: DIR });
  ssl(['req', '-x509', '-new', '-nodes', '-newkey', 'rsa:2048', '-days', '2', '-subj', '/CN=Tropos rehearsal throwaway CA', '-keyout', 'ca.key', '-out', 'ca.crt']);
  const names = { db: ['pg.rehearsal.example.invalid', 'pg-restored.rehearsal.example.invalid'], s3: ['s3.rehearsal.example.invalid'], idp: ['idp.rehearsal.example.invalid'], alerts: ['alerts.rehearsal.example.invalid'], web: Object.values(HOSTS) };
  for (const [n, dns] of Object.entries(names)) {
    ssl(['req', '-new', '-nodes', '-newkey', 'rsa:2048', '-subj', `/CN=${dns[0]}`, '-keyout', `${n}.key`, '-out', `${n}.csr`]);
    writeFileSync(f(`${n}.ext`), `subjectAltName=${dns.map((d) => `DNS:${d}`).join(',')}\nextendedKeyUsage=serverAuth\n`);
    ssl(['x509', '-req', '-in', `${n}.csr`, '-CA', 'ca.crt', '-CAkey', 'ca.key', '-CAcreateserial', '-days', '2', '-extfile', `${n}.ext`, '-out', `${n}.crt`]);
  }
}

function outsideEnv() {
  const s = state(), t = (n) => readFileSync(f(n), 'utf8');
  return {
    TROPOS_IMAGE: s.image, REHEARSAL_PROJECT: PROJECT, REHEARSAL_DB_ADMIN_PASSWORD: s.secrets.dbAdmin, REHEARSAL_S3_ENCRYPTION_KEY: s.secrets.s3Encryption,
    // Two keys, as at a provider: the application's reaches this one bucket and may not create or configure buckets.
    REHEARSAL_S3_JSON: JSON.stringify({ identities: [
      { name: 'provider', credentials: [{ accessKey: s.secrets.s3AdminId, secretKey: s.secrets.s3AdminKey }], actions: ['Admin'] },
      { name: 'tropos', credentials: [{ accessKey: s.secrets.s3Id, secretKey: s.secrets.s3Key }], actions: ['Read', 'Write', 'List'].flatMap((a) => [`${a}:tropos-rehearsal`, `${a}:${RESTORED_BUCKET}`]) }] }),
    REHEARSAL_REDIRECT_URIS: Object.values(HOSTS).map((h) => `https://${h}/`).join(','),
    ...Object.fromEntries(['db', 's3', 'idp', 'alerts', 'web'].flatMap((n) => [[`REHEARSAL_${n.toUpperCase()}_CRT`, t(`${n}.crt`)], [`REHEARSAL_${n.toUpperCase()}_KEY`, t(`${n}.key`)]])),
    // Managed PostgreSQL is asked for verified TLS, so a connection without it is refused here as well.
    REHEARSAL_PG_HBA: 'local all all trust\nhostssl all all all scram-sha-256\nhostnossl all all all reject\n',
    REHEARSAL_TRAEFIK_YML: 'tls:\n  certificates:\n    - { certFile: /run/secrets/web.crt, keyFile: /run/secrets/web.key }\n',
  };
}

/** The operator's env file, with the names of deploy/staging.env.example. */
function envFile(s) {
  const db = (login, pw) => `postgres://${login}:${pw}@pg.rehearsal.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`;
  const e = {
    TROPOS_IMAGE: s.image, DATABASE_URL: db('tropos_runtime', s.secrets.dbRuntime), MIGRATION_DATABASE_URL: db('tropos_owner', s.secrets.dbOwner),
    PG_CA_CERT: readFileSync(f('ca.crt'), 'utf8').trim().replace(/\n/g, '\\n'),
    OIDC_ISSUER: 'https://idp.rehearsal.example.invalid', OIDC_JWKS_URL: 'https://idp.rehearsal.example.invalid/jwks', OIDC_AUDIENCE: 'tropos-staging-api', OIDC_CLIENT_ID: 'tropos-web',
    SESSION_SECRET: s.secrets.session, PAYMENT_WEBHOOK_SECRET: s.secrets.webhook,
    S3_ENDPOINT: 'https://s3.rehearsal.example.invalid', S3_BUCKET: 'tropos-rehearsal', S3_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: s.secrets.s3Id, AWS_SECRET_ACCESS_KEY: s.secrets.s3Key,
    ALERT_WEBHOOK_URL: 'https://alerts.rehearsal.example.invalid/alerts', ERROR_REPORT_URL: 'https://alerts.rehearsal.example.invalid/errors',
    ...(s.profiles.includes('transition') ? { CAP_TRANSITION_MRV: 'live' } : {}),
    ...Object.fromEntries(Object.entries(HOSTS).flatMap(([k, h]) => [[`HOST_${k.toUpperCase()}`, h], ...(['operations', 'energy', 'transition'].includes(k) ? [[`WEB_URL_${k.toUpperCase()}`, `https://${h}`]] : [])])),
  };
  return Object.entries(e).map(([k, v]) => `${k}="${v}"`).join('\n') + '\n';
}

/** What the overlay changes, compared with what a server would run. Anything but the network and the trust is a problem. */
export function overlayDifferences(real, rehearsal) {
  const out = [];
  for (const [name, a] of Object.entries(real.services)) {
    const b = structuredClone(rehearsal.services[name] ?? {});
    delete b.networks?.outside; if (b.environment) delete b.environment.NODE_EXTRA_CA_CERTS;
    if (!(a.secrets ?? []).length) delete b.secrets;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)) out.push(`${name}.${k}`);
  }
  for (const name of Object.keys(rehearsal.services)) if (!real.services[name]) out.push(`service ${name} exists only in the rehearsal`);
  return out;
}

async function until(what, seconds, test) {
  const end = Date.now() + seconds * 1000;
  for (;;) { const v = await test(); if (v) return v; if (Date.now() > end) stop(`${what} did not happen within ${seconds} s`); await new Promise((r) => setTimeout(r, 1000)); }
}
const health = (service) => { const id = stack(['ps', '-q', service], { allowFail: true }).stdout.trim(); return id ? docker(['inspect', '--format', '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}', id], { allowFail: true }).stdout.trim() : 'absent'; };
export const psql = (sql, { db = 'tropos', user = 'provider_root', input } = {}) => outside(['exec', '-T', 'postgres', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', db, '-qtA', ...(input ? ['-f', '-'] : ['-c', sql])], input ? { input } : {}).stdout.trim();

const bucket = (s, name = 'tropos-rehearsal') => docker(['run', '--rm', '-i', '--network', 'tropos-rehearsal-outside', '-v', `${f('ca.crt')}:/ca.crt:ro`, '-e', 'NODE_EXTRA_CA_CERTS=/ca.crt', '-e', 'S3_ID', '-e', 'S3_KEY', '-e', 'S3_NAME', s.image, 'node', '--input-type=module', '-'], { allowFail: true, env: { S3_ID: s.secrets.s3AdminId, S3_KEY: s.secrets.s3AdminKey, S3_NAME: name }, input: `
import { AwsClient } from 'aws4fetch';
const aws = new AwsClient({ accessKeyId: process.env.S3_ID, secretAccessKey: process.env.S3_KEY, region: 'us-east-1', service: 's3' }), b = 'https://s3.rehearsal.example.invalid/' + process.env.S3_NAME;
const made = await aws.fetch(b, { method: 'PUT' });
const versions = await aws.fetch(b + '?versioning', { method: 'PUT', body: '<VersioningConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Status>Enabled</Status></VersioningConfiguration>' });
process.exit([200, 409].includes(made.status) && versions.ok ? 0 : 1);` });

async function up({ image, profiles }) {
  if (existsSync(f('state.json')) || left().length) stop('a rehearsal exists already, or part of one: `down` first');
  if (!image) stop('--image is required: an image built from this repository (docker build -f deploy/Dockerfile …)');
  // Staging runs an image by digest. Docker's own store answers for one, so no registry is needed and nothing is published.
  const [cfg] = JSON.parse(docker(['image', 'inspect', image]).stdout);
  const byDigest = /@sha256:/.test(image) ? image : `${image.split(':')[0]}@${cfg.Id}`;
  if (docker(['run', '--rm', '--network', 'none', byDigest, 'node', '-v'], { allowFail: true }).status !== 0) stop(`${byDigest} cannot be started by its digest (Docker needs the containerd image store)`);
  if (existsSync(DIR) && readdirSync(DIR).length) stop(`${DIR} holds something that is not of a rehearsal: choose another folder with TROPOS_REHEARSAL_DIR`); // `down` removes it
  mkdirSync(DIR, { recursive: true, mode: 0o700 }); chmodSync(DIR, 0o700);
  const s = { image: byDigest, name: image, build: (cfg.Config.Env ?? []).find((e) => e.startsWith('TROPOS_BUILD_SHA='))?.slice(17) ?? null, profiles, startedAt: new Date().toISOString(),
    secrets: { dbAdmin: secret(), dbOwner: secret(), dbRuntime: secret(), session: secret(32), webhook: secret(32), s3Id: `reh${secret(8)}`, s3Key: secret(20), s3AdminId: `adm${secret(8)}`, s3AdminKey: secret(20), s3Encryption: secret(32) } };
  keep('state.json', JSON.stringify(s, null, 1)); certificates(); keep('staging.env', envFile(s));

  say('1 · settings: checked as for a server');
  const env = parseEnv(readFileSync(f('staging.env'), 'utf8'));
  const real = JSON.parse(stack(['config', '--format', 'json'], { real: true }).stdout), rehearsal = JSON.parse(stack(['config', '--format', 'json']).stdout);
  const wrong = [...checkEnv(env), ...checkResolved(real, 'staging'), ...checkEnvReached(env, real), ...overlayDifferences(real, rehearsal).map((d) => `the rehearsal overlay changes more than network and trust: ${d}`)];
  if (wrong.length) stop(`the staging settings are refused:\n  - ${wrong.join('\n  - ')}`);

  say('2 · the outside: database, storage, identity provider, alert receiver, Traefik');
  docker(['network', 'create', '--label', OWN, 'dokploy-network'], { allowFail: true }); // on a computer with Dokploy it is there already, and is not ours
  outside(['up', '-d', '--quiet-pull']);
  await until('the database', 60, () => outside(['exec', '-T', 'postgres', 'pg_isready', '-h', '127.0.0.1', '-U', 'provider_root'], { allowFail: true }).status === 0);

  // The bucket, private and with versions, as the provider's console would make it.
  await until('the storage', 60, () => bucket(s).status === 0);

  say('3 · database set up with deploy/managed-db-setup.sql, as the provider\'s administrator');
  psql('CREATE ROLE provider_admin LOGIN CREATEROLE CREATEDB', { db: 'postgres' }); // what a provider gives: no superuser (C.11A)
  outside(['exec', '-T', 'postgres', 'psql', '-X', '-v', `owner_password=${s.secrets.dbOwner}`, '-v', `runtime_password=${s.secrets.dbRuntime}`, '-U', 'provider_admin', '-d', 'postgres', '-q', '-f', '-'], { input: readFileSync(path.join(ROOT, 'deploy/managed-db-setup.sql'), 'utf8') });

  say('4 · migrations, by the owner login');
  const t = Date.now(); stack(['run', '--rm', 'migrate']);
  say(`    ${psql('SELECT count(*) || \' applied, head \' || max(name) FROM schema_migrations')} in ${((Date.now() - t) / 1000).toFixed(1)} s`);

  say('5 · Tropos');
  stack(['up', '-d', '--quiet-pull']);
  const wait = ['api', 'api-b', 'operations', 'energy', 'clamav', ...profiles.map((p) => (p === 'edge' ? 'edge-ingress' : p))];
  for (const w of wait) await until(`${w} healthy`, w === 'clamav' ? 300 : 90, () => health(w) === 'healthy');
  say(`ready in ${((Date.now() - Date.parse(s.startedAt)) / 1000).toFixed(0)} s: build ${s.build}, profiles ${profiles.join(', ') || 'none'}`);
}

// ── what the acceptance needs from the inside ──
const ISSUER = 'https://idp.rehearsal.example.invalid';
const remember = (patch) => { const s = state(); keep('state.json', JSON.stringify({ ...s, ...patch, inside: { ...s.inside, ...patch.inside } }, null, 1)); };
/** A program of this repository in a container of its own on the public side: it reaches the web hosts through Traefik by their
 *  names, and trusts the throwaway authority. It gets no access to Docker, to the private network or to the settings. */
const visitor = (s, script, env = {}, extra = []) => ['run', '--rm', '-i', '--network', 'dokploy-network', '--network', 'tropos-rehearsal-outside', '--user', `${process.getuid()}:${process.getgid()}`, '-v', `${ROOT}/scripts:/w/scripts:ro`, '-v', `${ROOT}/deploy/rehearsal:/w/rehearsal:ro`, '-v', `${f('ca.crt')}:/ca.crt:ro`,
  '-e', 'NODE_EXTRA_CA_CERTS=/ca.crt', ...Object.keys(env).flatMap((k) => ['-e', k]), ...extra, s.image, 'node', ...script];
const cli = (...args) => stack(['exec', '-T', 'api', 'node', 'services/core-api/dist/cli.mjs', ...args], { allowFail: true }).stdout;
/** The first administrator's invitation, once. Printed by the command inside the container only; kept out of our output. */
let lastInvitation = '';
function invitation() { const s = state(); if (s.invited) return ''; const t = cli('bootstrap-admin', 'rehearsal.admin@example.invalid').match(/: ([A-Za-z0-9_-]{20,})\s*$/m)?.[1]; if (!t) stop('no invitation for the first administrator'); remember({ invited: true }); return (lastInvitation = t); }
const containers = () => docker(['ps', '--filter', `label=com.docker.compose.project=${PROJECT}`, '--format', '{{json .}}']).stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
function accept() {
  const s = state(), e = f('evidence'); mkdirSync(e, { recursive: true, mode: 0o700 });
  const verify = cli('verify', '--send-test-alert');
  remember({ inside: { settings: { ok: true, actual: 'checked before the start: env file, resolved configuration, both alike; the overlay adds only a network and the trust in the throwaway authority' }, exposure: exposure(containers(), PROJECT, 'dokploy-network'), verify: parseVerify(verify), alerts: alertsArrived('deployment.verify') } });
  keep('evidence/inside.json', JSON.stringify(state().inside));
  const r = run('docker', visitor(s, ['/w/scripts/staging-acceptance.mjs', '--class', 'rehearsal', '--domain', DOMAIN, '--out', '/out', '--inside', '/out/inside.json', '--profiles', s.profiles.join(','), '--build', s.build, '--image', s.image.split('@')[1], '--commit', process.env.REHEARSAL_COMMIT ?? s.build], { ACCEPT_MOCK_ISSUER: ISSUER, ACCEPT_MOCK_INVITATION: invitation() }, ['-v', `${e}:/out`]), { allowFail: true, env: { ACCEPT_MOCK_ISSUER: ISSUER, ACCEPT_MOCK_INVITATION: lastInvitation } });
  process.stdout.write(r.stdout.replaceAll('/out/', `${e}/`)); process.stderr.write(r.stderr); process.exitCode = r.status;
}
const received = (what = 'alerts') => JSON.parse(run('curl', ['-s', '--noproxy', '*', '-m', '10', '--cacert', f('ca.crt'), '--connect-to', `::127.0.0.1:${process.env.REHEARSAL_ALERTS_PORT ?? 8445}`, `https://alerts.rehearsal.example.invalid/${what}`]).stdout).data;
export const alertsArrived = (key) => { const got = received().filter((a) => a.body.key?.startsWith(key)); return { ok: got.length > 0, actual: got.length ? `${got.length} × ${key} arrived at the receiver` : `${key} was sent and did not arrive` }; };

/** People at work while something happens: six visitors with addresses of their own. Resolves to their added counts. */
const HEAD_START = 5000;
async function atWork(seconds, during) {
  const s = state(), { people } = peopleNow(), loads = [0, 1, 2, 3, 4, 5].map((i) => { const e = { LOAD_SECONDS: String(seconds), LOAD_DOMAIN: DOMAIN, LOAD_TOKENS: JSON.stringify([people[i % 2]]) }; return new Promise((ok) => { let t = ''; const c = spawn('docker', visitor(s, ['/w/rehearsal/load.mjs'], e), { cwd: ROOT, env: { ...shell(), ...e } }); c.stdout.on('data', (d) => (t += d)); c.on('close', () => { try { ok(JSON.parse(t)); } catch { ok({ requests: 0, failed: 1, limited: 0, longestGapMs: 0, failures: [{ why: 'a visitor ended early' }] }); } }); }); });
  await new Promise((r) => setTimeout(r, HEAD_START)); await during();
  const all = await Promise.all(loads), sum = (k) => all.reduce((a, l) => a + l[k], 0);
  return { seconds, requests: sum('requests'), failed: sum('failed'), limited: sum('limited'), failures: all.flatMap((l) => l.failures).sort((a, b) => a.at - b.at) };
}
/** Field and Edge from end to end (docs/103): the agent and the simulator run on this machine, as at a customer, and use the real host
 *  names. The names lead to this machine (deploy/rehearsal/names.mjs); the certificate is checked, not skipped. */
function gateway() {
  const s = state(); if (!['field', 'edge'].every((p) => s.profiles.includes(p))) stop('needs `up --profiles field,edge`');
  if (invitation()) stop('needs `accept` first: it creates the administrator');
  const web = process.env.REHEARSAL_HTTPS_PORT ?? 8443, url = (n) => `https://${HOSTS[n]}:${web}`, email = 'rehearsal.admin@example.invalid';
  const r = run(process.execPath, ['scripts/staging-acceptance-field-edge.mjs'], { allowFail: true, env: { FIELD_URL: url('field'), ENERGY_URL: url('energy'), OPS_URL: url('operations'), EDGE_URL: url('edge'), IDP_URL: `https://idp.rehearsal.example.invalid:${process.env.REHEARSAL_IDP_PORT ?? 8444}`,
    ACCEPT_ADMIN_EMAIL: email, ACCEPT_ADMIN_SUB: `mock|${createHash('sha256').update(email).digest('hex').slice(0, 20)}`, EXPECT_SCANNER: 'on', ...byName() } });
  const good = (r.stdout.match(/^✓/gm) ?? []).length, bad = r.stdout.split('\n').filter((l) => l.startsWith('✗'));
  process.stdout.write(r.stdout.split('\n').filter((l) => /^(✗|──)/.test(l)).join('\n') + '\n'); if (r.status) process.stderr.write(r.stderr);
  remember({ inside: { gateway: { ok: r.status === 0, actual: `${good} of ${good + bad.length} checks with the real gateway agent and field work` } } }); say(`Field and Edge: ${good} checks passed, ${bad.length} failed`); process.exitCode = r.status;
}
/** Synthetic people with a session, and the environment in which a program on this machine uses the real host names. */
function peopleNow() {
  const env = { M_ISSUER: ISSUER, M_INVITATION: invitation() && lastInvitation };
  return JSON.parse(run('docker', visitor(state(), ['--input-type=module', '-'], env), { env, input: `const { rehearsalPeople } = await import('/w/scripts/staging-acceptance.mjs'); console.log(JSON.stringify(await rehearsalPeople('${DOMAIN}', process.env.M_ISSUER, process.env.M_INVITATION)));` }).stdout);
}
const byName = () => ({ NODE_EXTRA_CA_CERTS: f('ca.crt'), NODE_OPTIONS: `--import ${pathToFileURL(path.join(ROOT, 'deploy/rehearsal/names.mjs')).href}`, NODE_USE_ENV_PROXY: '', NO_PROXY: '.example.invalid', no_proxy: '.example.invalid' });
const composeCommand = () => `docker ${['compose', '-p', PROJECT, '--env-file', f('staging.env'), ...REAL, ...REACH, ...state().profiles.flatMap((p) => ['--profile', p])].join(' ')}`;
function faults({ only }) {
  const s = state(), e = f('evidence'); mkdirSync(e, { recursive: true, mode: 0o700 });
  const r = run(process.execPath, ['scripts/staging-faults.mjs'], { allowFail: true, stdio: ['ignore', 'inherit', 'inherit'], env: { ...byName(), FAULTS_ONLY: only ?? '', FAULTS_OUT: e, FAULTS_PROJECT: PROJECT, FAULTS_COMPOSE: composeCommand(), FAULTS_IMAGE: s.image, FAULTS_IMAGE_NAME: s.name, FAULTS_PEOPLE: JSON.stringify(peopleNow()),
    FAULTS_OPS: `https://${HOSTS.operations}:${process.env.REHEARSAL_HTTPS_PORT ?? 8443}`, FAULTS_ALERTS: `https://alerts.rehearsal.example.invalid:${process.env.REHEARSAL_ALERTS_PORT ?? 8445}` } });
  const { rows, inside } = JSON.parse(readFileSync(path.join(e, 'faults.json'), 'utf8')); remember({ inside }); say(`${rows.filter((x) => x.ok).length} of ${rows.length} scenarios as expected`); process.exitCode = r.status;
}
async function roll({ image }) {
  const s = state(), next = image ? (/@sha256:/.test(image) ? image : `${image.split(':')[0]}@${JSON.parse(docker(['image', 'inspect', image]).stdout)[0].Id}`) : s.image, t = Date.now();
  if (image) { run('docker', ['image', 'inspect', next], { allowFail: false }); writeFileSync(f('staging.env'), readFileSync(f('staging.env'), 'utf8').replace(/^TROPOS_IMAGE=.*$/m, `TROPOS_IMAGE="${next}"`)); say(`rolling update to ${image}`); }
  let took = 0, web = null;
  if (image) { stack(['run', '--rm', 'migrate']); say(`    migrated by the new image, while the old one runs: ${psql('SELECT count(*) || \' applied, head \' || max(name) FROM schema_migrations')}`); }
  // On the clock of the requests, which have run for five seconds then. Before C.11B it began with the preparation; on a busy machine that takes long, and
  // the pause of the web servers was counted as a failure of the API copies.
  let began = 0;
  const seen = await atWork(60, async () => {
    began = Date.now() - HEAD_START;
    await new Promise((ok) => { const c = spawn('bash', ['scripts/rolling-restart.sh'], { cwd: ROOT, env: { ...shell(), COMPOSE: composeCommand() } }); for (const o of [c.stdout, c.stderr]) o.on('data', (d) => process.stdout.write(`    ${d}`)); c.on('close', (code) => { took = Math.round((Date.now() - t) / 1000); if (code) process.exitCode = 1; ok(); }); });
    // Each web server exists once. Its update is the one moment in which people notice something; how long, is measured here.
    if (image && !process.exitCode) { web = Date.now() - began; stack(['up', '-d']); }
  });
  const early = seen.failures.filter((x) => web === null || x.at * 1000 < web - 2000), late = seen.failures.filter((x) => !early.includes(x)), pause = late.length ? late.at(-1).at - late[0].at + 1 : 0;
  const good = !early.length && !process.exitCode, actual = `${seen.requests} requests in ${seen.seconds} s while both copies were ${image ? 'updated' : 'restarted'}: ${early.length} failed${seen.limited ? `, ${seen.limited} held back by the request limit` : ''}${image ? `; then, while the worker and the web servers were updated, ${seen.failed - early.length} failed within ${pause} s` : ''}`;
  remember({ ...(image ? { image: next, name: image, build: docker(['run', '--rm', '--network', 'none', next, 'node', '-p', 'process.env.TROPOS_BUILD_SHA']).stdout.trim() } : {}), inside: { rolling_restart: { ok: good, actual } } });
  say(actual); if (!good) { console.log(JSON.stringify(seen.failures.slice(0, 12), null, 1)); process.exitCode = 1; }
}

/** One request to the API from inside its own container: of the running system, or of the restored one, which has no public host. */
function inApi(project, token, p, { method = 'GET', type, name, body } = {}) {
  const compose = project === 'live' ? stack : restored, env = { X_REQ: JSON.stringify({ token, p, method, type, name, body }) };
  const r = compose(['exec', '-T', '-e', 'X_REQ', 'api', 'node', '-e', `const q = JSON.parse(process.env.X_REQ); fetch('http://127.0.0.1:4000' + q.p, { method: q.method, body: q.body ?? undefined, headers: { ...(q.token ? { authorization: 'Bearer ' + q.token } : {}), ...(q.type ? { 'content-type': q.type } : {}), ...(q.name ? { 'x-filename': q.name } : {}) } }).then(async (r) => { const t = await r.text(); let json = null; try { json = JSON.parse(t); } catch {} console.log(JSON.stringify({ status: r.status, json, text: json ? undefined : t })); }, () => console.log('{"status":0}'))`], { allowFail: true, extra: env });
  try { return JSON.parse(r.stdout); } catch { return { status: 0 }; }
}
const restored = (args, o = {}) => docker(['compose', '-p', RESTORED, '--env-file', f('restored.env'), ...REAL, ...REACH, ...args], { ...o, env: { EDGE_NETWORK: 'dokploy-network', ...o.extra } });
/** A fresh proof of the identity provider for one person, with a second factor: what the restored system accepts instead of a session of the lost one. */
const identity = (email) => JSON.parse(run('curl', ['-s', '--noproxy', '*', '-m', '10', '--cacert', f('ca.crt'), '--connect-to', `::127.0.0.1:${process.env.REHEARSAL_IDP_PORT ?? 8444}`, '-d', JSON.stringify({ sub: `mock|${createHash('sha256').update(email).digest('hex').slice(0, 20)}`, amr: ['pwd', 'mfa'], email }), `${ISSUER}/test/token`]).stdout).id_token;
async function recoverNow() {
  mkdirSync(f('evidence'), { recursive: true, mode: 0o700 });
  const r = await recover({ state: state(), dir: DIR, say, stop, shell, outside, bucket, until, peopleNow, identity, adminEmail: 'rehearsal.admin@example.invalid', inApi, restored }); remember({ inside: r.inside }); if (!r.good) process.exitCode = 1;
}

const PROJECTS = [RESTORED, PROJECT, 'tropos-rehearsal-outside'];
/** What Docker still has of a rehearsal, whatever state it is in. */
const left = () => PROJECTS.flatMap((p) => [['ps', '-aq'], ['volume', 'ls', '-q']].flatMap((a) => docker([...a, '--filter', `label=com.docker.compose.project=${p}`]).stdout.trim().split('\n').filter(Boolean)));

function down() {
  // By project name and without the files, so that it also works when a start failed half-way or the settings are gone.
  for (const p of PROJECTS) docker(['compose', '-p', p, 'down', '-v', '--remove-orphans', '-t', '5'], { allowFail: true });
  // Stage 6A: only what a rehearsal made. Before, the network of a real Dokploy on the same computer went too when nothing used it at that moment.
  for (const id of docker(['network', 'ls', '-q', '--filter', `label=${OWN}`], { allowFail: true }).stdout.trim().split('\n').filter(Boolean)) docker(['network', 'rm', id], { allowFail: true });
  if (existsSync(f('state.json'))) rmSync(DIR, { recursive: true, force: true }); else if (existsSync(DIR)) say(`${DIR} is left as it is: it has no record of a rehearsal`);
  const rest = left(); if (rest.length) stop(`something of the rehearsal is still there: ${rest.join(', ')}`);
  say('stopped; volumes, passwords and keys removed');
}

/** Stage 6A: the steps of the whole rehearsal with Docker, in the order in which each finds what it needs. */
export const STEPS = [['accept'], ['gateway'], ['faults'], ['recover'], ['roll'], ['accept']];
/** What is missing for the rehearsal with Docker: all of it at once, before anything is made. */
export function lacking(ask = (a) => spawnSync('docker', a, { encoding: 'utf8' })) {
  const out = [], engine = ask(['version', '--format', '{{.Server.Version}}']); if (engine.error) out.push('Docker is not installed'); else if (engine.status !== 0) out.push('the Docker service does not answer: start Docker, and make sure that this user may use it');
  else if (Number.parseInt(engine.stdout, 10) < 25) out.push(`Docker Engine ${engine.stdout.trim()}: 25 or later is needed`);
  if (!engine.error && ask(['compose', 'version', '--short']).status !== 0) out.push('the plugin "docker compose" is missing'); if (spawnSync('openssl', ['version']).error) out.push('the program "openssl" is missing'); return out;
}
async function all({ image, out: asked }) {
  const lacks = lacking(); if (lacks.length) { console.error(`The rehearsal with Docker cannot start. Nothing was made.\n${lacks.map((x) => `  - ${x}`).join('\n')}\nThe part that needs no Docker: npm run rehearse:staging -- --without-docker`); process.exit(2); }
  if (existsSync(f('state.json')) || left().length) stop('a rehearsal exists already: look at it, then `node scripts/staging-rehearsal.mjs down`'); // somebody may be working with it
  if (asked && existsSync(asked) && readdirSync(asked).length) stop(`${asked} is not empty: choose a new folder for the report`);
  const out = asked ? path.resolve(asked) : mkdtempSync(path.join(tmpdir(), 'tropos-rehearsal-report-')), rows = [], self = fileURLToPath(import.meta.url), commit = run('git', ['rev-parse', '--short=12', 'HEAD']).stdout.trim(); mkdirSync(out, { recursive: true });
  const step = (name, cmd, args) => { const t = Date.now(); console.log(`\n══ ${name}`); const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' }), ok = r.status === 0; rows.push({ name, ok, seconds: Math.round((Date.now() - t) / 1000) }); return ok; };
  const name = image ?? `tropos-rehearsal:${commit}`; let ending = false; const tidy = () => { if (ending) return; ending = true; for (const n of existsSync(f('evidence')) ? readdirSync(f('evidence')).filter((x) => /\.md$/.test(x)) : []) copyFileSync(path.join(DIR, 'evidence', n), path.join(out, n)); step('remove everything that was made', process.execPath, [self, 'down']); if (!image) docker(['image', 'rm', name], { allowFail: true }); };
  for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => { tidy(); process.exit(130); });
  try { if ((image || step('build the image', 'docker', ['build', '-f', 'deploy/Dockerfile', '--build-arg', `GIT_SHA=${commit}`, '-t', name, '.'])) && step('start', process.execPath, [self, 'up', '--image', name, '--profiles', 'field,edge'])) for (const s of STEPS) step(s.join(' '), process.execPath, [self, ...s]); } finally { tidy(); }
  const bad = rows.filter((r) => !r.ok).length;
  writeFileSync(path.join(out, 'report.md'), ['# Rehearsal of private staging, with Docker', '', '**SYNTHETIC. One computer, invented organisations, stand-ins for every rented service. This is not an acceptance of a staging system: hosted acceptance 0 of 19.**', '', `Commit \`${commit}\`, ${new Date().toISOString()}. **${rows.length - bad} of ${rows.length} steps passed.** The details are in the other files of this folder.`, '', '| Step | Result | Seconds |', '|---|---|---:|', ...rows.map((r) => `| ${r.name} | ${r.ok ? 'PASS' : 'FAIL'} | ${r.seconds} |`), ''].join('\n'));
  console.log(`\n${rows.length - bad} of ${rows.length} steps passed. A rehearsal, never an acceptance.\nreport: ${path.join(out, 'report.md')}`); process.exitCode = bad ? 1 : 0;
}

if (startedDirectly(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2); const arg = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };
  if (cmd === 'all' && rest.includes('--without-docker')) process.exit(await (await import('./staging-rehearsal-local.mjs')).rehearseLocally({ out: arg('--out'), build: !rest.includes('--no-build') }));
  else if (cmd === 'all') await all({ image: arg('--image'), out: arg('--out') });
  else if (cmd === 'up') await up({ image: arg('--image'), profiles: (arg('--profiles') ?? '').split(',').filter(Boolean) });
  else if (cmd === 'down') down();
  else if (cmd === 'accept') accept();
  else if (cmd === 'gateway') gateway();
  else if (cmd === 'recover') await recoverNow();
  else if (cmd === 'faults') faults({ only: arg('--only') });
  else if (cmd === 'roll') await roll({ image: arg('--image') });
  else if (cmd === 'status') console.log(stack(['ps', '--format', 'table {{.Service}}\t{{.Status}}\t{{.Ports}}']).stdout);
  else { console.error('usage: staging-rehearsal.mjs all [--without-docker] [--image <image>] [--out <new folder>] | up --image <image> [--profiles field,edge,transition] | accept | gateway | faults [--only F1,F3] | recover | roll [--image <image>] | status | down'); process.exit(2); }
}
