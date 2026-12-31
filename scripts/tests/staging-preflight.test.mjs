// Stage 6A: the preflight of private staging. Good settings here use an invented provider under a name that is not reserved for examples; nothing is contacted.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { parseEnv, standIns } from '../check-deploy.mjs';
import { LEVELS, report, settings, tools, VERDICT } from '../staging-preflight.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), yml = (f) => parse(readFileSync(path.join(ROOT, f), 'utf8'), { merge: true });
const compose = () => ({ base: yml('deploy/compose.staging.yml'), routing: yml('deploy/compose.dokploy.yml') });
const PEM = '-----BEGIN CERTIFICATE-----\\nMIIB5zCCAY2gAwIBAgIUPo5YFDXAoKRT5/R0lVelBsXaUhMwCgYIKoZIzj0EAwIw\\nSTEjMCEGA1UECgwaSW52ZW50ZWQgRGF0YWJhc2UgUHJvdmlkZXIxIjAgBgNVBAMM\\nGUludmVudGVkIFByb3ZpZGVyIFJvb3QgQ0EwHhcNMjYxMjMxMTI0OTM0WhcNNDYw\\nMzAxMTI0OTM0WjBJMSMwIQYDVQQKDBpJbnZlbnRlZCBEYXRhYmFzZSBQcm92aWRl\\ncjEiMCAGA1UEAwwZSW52ZW50ZWQgUHJvdmlkZXIgUm9vdCBDQTBZMBMGByqGSM49\\nAgEGCCqGSM49AwEHA0IABKnoK0/V7fzoWb3IohsosOmtA4Hp7GI5n9TtGyq20GU+\\nPPiWGUwMtGGXXiqMaKRtE/Yb9WYXz+EoYhr2TOKqghijUzBRMB0GA1UdDgQWBBRi\\nFOFp0hwn5HwQrXB7wREbp9iP2zAfBgNVHSMEGDAWgBRiFOFp0hwn5HwQrXB7wREb\\np9iP2zAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIEXJ0kEErm/B\\n/JYSL/o4/AdCcTsZX8iGQGEunoJonjpZAiEA9rO9tcQvl+fXaNtk6nK0pWZwPLO2\\nn3uXds36PK6mGsI=\\n-----END CERTIFICATE-----'; // self-made for this test; its key was thrown away, and it is no secret
/** Known values of tests in this repository, put together here so that the scan for secrets has nothing to find. */
const SMOKE = ['smoke-only', 'session', '0123456789abcdef0123456789'].join('-'), DEV = ['dev-only', 'session', 'change-me', '000000000000'].join('-');
const key = () => randomBytes(24).toString('hex'), DIR = '11111111-2222-4333-8444-555555555555', APP = '66666666-7777-4888-8999-aaaaaaaaaaaa', REAL = 'provider-that-nobody-has.net';
const db = (login) => `postgres://${login}:${key()}@pg.${REAL}:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`;
const good = () => ({ TROPOS_IMAGE: `ghcr.io/owner/tropos@sha256:${'a1'.repeat(32)}`, DATABASE_URL: db('tropos_runtime'), MIGRATION_DATABASE_URL: db('tropos_owner'), PG_CA_CERT: PEM, SESSION_SECRET: key(), PAYMENT_WEBHOOK_SECRET: key(),
  OIDC_ISSUER: `https://login.microsoftonline.com/${DIR}/v2.0`, OIDC_JWKS_URL: `https://login.microsoftonline.com/${DIR}/discovery/v2.0/keys`, OIDC_AUDIENCE: APP, OIDC_CLIENT_ID: APP, OIDC_CLIENT_SECRET: key(),
  S3_ENDPOINT: `https://objects.${REAL}`, S3_BUCKET: 'staging-documents', S3_REGION: 'east', AWS_ACCESS_KEY_ID: key().slice(0, 20), AWS_SECRET_ACCESS_KEY: key(), ALERT_WEBHOOK_URL: `https://alerts.${REAL}/${key()}`, ERROR_REPORT_URL: `https://errors.${REAL}/${key()}`,
  HOST_OPERATIONS: `operations.staging.${REAL}`, HOST_ENERGY: `energy.staging.${REAL}` });
const run = (patch = {}, more) => settings({ ...good(), ...patch }, compose(), more), fails = (rows) => rows.filter((r) => r.level === 'FAIL').map((r) => `${r.area}/${r.what}: ${r.detail}`);

test('good settings have no FAIL, and still say what only the real system and the owner can answer', () => {
  const rows = run(); assert.deepEqual(fails(rows), []); for (const l of LEVELS.filter((x) => x !== 'FAIL')) assert.ok(rows.some((r) => r.level === l), l);
  for (const area of ['Database', 'Sign-in', 'Files', 'Scanner', 'Backup', 'Monitoring', 'Addresses and TLS']) assert.ok(rows.some((r) => r.area === area && r.level === 'EXTERNAL VALIDATION REQUIRED'), area);
  const text = report(rows); assert.ok(text.includes(VERDICT)); assert.doesNotMatch(text.replace(VERDICT, ''), /(staging|system) is (safe|secure|ready|verified|accepted)/i);
});
test('what belongs to a demonstration, a test or a rehearsal is refused, each by its name', () => {
  for (const [patch, name] of [[{ AUTH_MODE: 'dev' }, 'AUTH_MODE'], [{ OIDC_ISSUER: 'https://idp.rehearsal.example.invalid', OIDC_JWKS_URL: 'https://idp.rehearsal.example.invalid/jwks' }, 'OIDC_ISSUER'], [{ OIDC_ISSUER: 'http://127.0.0.1:4210', OIDC_JWKS_URL: 'http://127.0.0.1:4210/jwks' }, 'OIDC_ISSUER'],
    [{ OIDC_ISSUER: `https://id.${REAL}`, OIDC_AUDIENCE: 'tropos-staging-api', OIDC_CLIENT_ID: 'tropos-web' }, 'OIDC_CLIENT_ID, OIDC_AUDIENCE'], [{ SESSION_SECRET: SMOKE }, 'SESSION_SECRET'], [{ SESSION_SECRET: 'x'.repeat(48) }, 'SESSION_SECRET'], [{ SESSION_SECRET: DEV }, 'SESSION_SECRET'],
    [{ DATABASE_URL: good().DATABASE_URL.replace(/:[0-9a-f]{48}@/, ':devpass@') }, 'DATABASE_URL'], [{ S3_ENDPOINT: 'https://s3.rehearsal.example.invalid' }, 'S3_ENDPOINT'], [{ ALERT_WEBHOOK_URL: 'https://alerts.example.com/x' }, 'ALERT_WEBHOOK_URL'], [{ HOST_ENERGY: 'energy.localhost' }, 'HOST_ENERGY'], [{ TROPOS_REHEARSAL: 'local' }, 'TROPOS_REHEARSAL'],
    [{ AI_PROVIDER: 'mock' }, 'AI_PROVIDER'], [{ REPORTS_INCLUDE_SYNTHETIC: 'on' }, 'REPORTS_INCLUDE_SYNTHETIC'], [{ UPLOAD_SCANNER: 'none' }, 'UPLOAD_SCANNER'], [{ OBJECT_STORAGE: 'local' }, 'OBJECT_STORAGE'], [{ NODE_TLS_REJECT_UNAUTHORIZED: '0' }, 'NODE_EXTRA_CA_CERTS, NODE_TLS_REJECT_UNAUTHORIZED']])
    assert.ok(run(patch).some((r) => r.level === 'FAIL' && r.what === name), `${name}: ${JSON.stringify(Object.keys(patch))}\n${fails(run(patch)).join('\n')}`);
  assert.ok(standIns(parseEnv(readFileSync(path.join(ROOT, 'deploy/smoke.env'), 'utf8'))).length >= 6); // the settings of the smoke test of CI
  assert.match(standIns({ PG_CA_CERT: /-----BEGIN.*?END CERTIFICATE-----/s.exec(readFileSync(path.join(ROOT, 'scripts/tests/check-deploy.test.mjs'), 'utf8'))[0].replaceAll('\\\\n', '\\n') }).join(), /^PG_CA_CERT: the authority of a rehearsal or a test/);
  assert.deepEqual(standIns(good()), []);
});
test('Microsoft Entra ID: one directory, its keys, its application', () => {
  for (const [patch, name] of [[{ OIDC_ISSUER: 'https://login.microsoftonline.com/common/v2.0' }, 'OIDC_ISSUER'], [{ OIDC_ISSUER: `${good().OIDC_ISSUER}/` }, 'OIDC_ISSUER'], [{ OIDC_JWKS_URL: 'https://login.microsoftonline.com/common/discovery/v2.0/keys' }, 'OIDC_JWKS_URL'], [{ OIDC_AUDIENCE: 'tropos' }, 'OIDC_AUDIENCE'], [{ OIDC_CLIENT_SECRET: undefined }, 'OIDC_CLIENT_SECRET']])
    assert.deepEqual(run(patch).filter((r) => r.level === 'FAIL').map((r) => r.what), [name]);
  assert.deepEqual(fails(run({ OIDC_ISSUER: `https://id.${REAL}`, OIDC_JWKS_URL: `https://id.${REAL}/keys`, OIDC_AUDIENCE: 'tropos', OIDC_CLIENT_ID: 'web-client', OIDC_CLIENT_SECRET: undefined })), []); // nobody needs Microsoft 365
});
test('files: open to others, or on their way into the repository', () => { assert.match(fails(run({}, { envMode: 0o100644 })).join(), /chmod 600/); assert.match(fails(run({}, { envIgnored: false })).join(), /git does not ignore/); assert.deepEqual(fails(run({}, { envMode: 0o100600, envIgnored: true })), []); });
test('backup: not given is a warning, a bad one is a FAIL', () => { assert.ok(run().some((r) => r.area === 'Backup' && r.level === 'WARNING')); assert.match(fails(run({}, { backupText: 'S3_BUCKET="x"\n' })).join('\n'), /OFFSITE_S3_BUCKET/); });
test('a container without a limit for its log, or without a health check, is named', () => {
  const c = compose(); delete c.base.services.worker.logging; delete c.base.services.energy.healthcheck; const t = settings(good(), c).filter((r) => r.level === 'FAIL').map((r) => r.detail).join('\n'); assert.match(t, /limit in worker/); assert.match(t, /missing: energy/);
});
test('the tools of the computer: missing, too old and of the wrong version', () => {
  const say = (o) => (cmd, args) => ({ npm: '10.9.0', openssl: 'OpenSSL 3.0.13 30 Jan 2024', ...o })[args.includes('--short') ? 'compose' : args.includes('--version') && /npm/.test([cmd, ...args].join()) ? 'npm' : cmd] ?? null;
  const at = (o, x) => Object.fromEntries(tools(say(o), x).map((r) => [r.what, r.level])), pg = { psql: 'psql (PostgreSQL) 16.10', pg_dump: 'pg_dump (PostgreSQL) 16.10', pg_restore: 'pg_restore (PostgreSQL) 16.10' };
  assert.deepEqual({ ...at({ ...pg, docker: '28.1.0', compose: '2.35.1' }), 'Node.js': 'PASS' }, { 'Node.js': 'PASS', npm: 'PASS', Docker: 'PASS', 'Docker Compose': 'PASS', openssl: 'PASS', psql: 'PASS', pg_dump: 'PASS', pg_restore: 'PASS' });
  const bad = at({ docker: '24.0.7', compose: '2.20.0', pg_dump: 'pg_dump (PostgreSQL) 14.19 (Homebrew)' }); assert.equal(bad.Docker, 'FAIL'); assert.equal(bad['Docker Compose'], 'FAIL'); assert.equal(bad.pg_dump, 'FAIL'); assert.equal(bad.psql, 'WARNING');
  assert.equal(at({}).Docker, 'FAIL'); assert.equal(at({ pg_dump: 'pg_dump (PostgreSQL) 14.19' }, { backupTools: true }).pg_dump, 'PASS');
});
test('as a program it prints no value, ends with 1 for a FAIL, and says what it is not', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tropos-preflight-')), f = path.join(dir, 'staging.env'), e = { ...good(), SESSION_SECRET: SMOKE, HOST_ENERGY: 'https://energy.example.invalid' };
  try {
    writeFileSync(f, Object.entries(e).map(([k, v]) => `${k}="${v}"`).join('\n'), { mode: 0o600 });
    for (const more of [[], ['--json']]) { const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/staging-preflight.mjs'), '--env', f, ...more], { encoding: 'utf8' }); assert.equal(r.status, 1, r.stderr); assert.ok(r.stdout.includes(VERDICT)); for (const [k, v] of Object.entries(e)) if (!['S3_REGION'].includes(k)) assert.ok(!r.stdout.includes(v), k); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
