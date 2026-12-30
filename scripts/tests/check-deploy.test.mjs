// C.8.4: the deployment configuration checks catch the defects found in C.8 (public ports, local database, renamed
// variables, unpinned integrations, spoofable proxy hops) and an unsafe managed-database URL. Placeholder values only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { checkBackup, checkCompose, checkEnv, checkEnvReached, checkEnvRead, parseEnv } from '../check-deploy.mjs';

/** A certificate made for these tests, of an authority that does not exist; its key was thrown away. */
const PEM = '-----BEGIN CERTIFICATE-----\\nMIIBvTCCAWOgAwIBAgIUBLIyIP5XbvZVifZqCwPgAqbU91UwCgYIKoZIzj0EAwIw\\nMzExMC8GA1UEAwwoU1lOVEhFVElDIHRlc3QgYXV0aG9yaXR5IGV4YW1wbGUuaW52\\nYWxpZDAgFw0yNjEyMzAyMjM2MzFaGA8yMTI2MTIwNjIyMzYzMVowMzExMC8GA1UE\\nAwwoU1lOVEhFVElDIHRlc3QgYXV0aG9yaXR5IGV4YW1wbGUuaW52YWxpZDBZMBMG\\nByqGSM49AgEGCCqGSM49AwEHA0IABPK09/5cnJGxbnD0pCPO4MtdQHiVUSZwDygX\\nHj182M8axveCDtPzrJMg9ivfMNumo8wPTkGdLf9yr/iNBZhNXkSjUzBRMB0GA1Ud\\nDgQWBBQOHmU6mnjFUvM6/52BmQt3gZC9ojAfBgNVHSMEGDAWgBQOHmU6mnjFUvM6\\n/52BmQt3gZC9ojAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gAMEUCIAsj\\nb8yPS10jVEbbohFmjxwDRw8bcDOeVRM5RDHV8UjZAiEA90DAEnTKPqY87t1SmB4U\\no5L7bIdKHEwXB5vKBHOVlUA=\\n-----END CERTIFICATE-----\\n';
/** The rest of a complete env file (C.10.8: an incomplete one is refused). Each secret is its own; a test looks for all of them in the messages. */
const REST = { TROPOS_IMAGE: `ghcr.io/example/tropos@sha256:${'a'.repeat(64)}`, PAYMENT_WEBHOOK_SECRET: 'w'.repeat(40), OIDC_ISSUER: 'https://idp.example.invalid/', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos', OIDC_CLIENT_ID: 'tropos-web',
  S3_ENDPOINT: 'https://objects.example.invalid', S3_BUCKET: 'staging', AWS_ACCESS_KEY_ID: 'k'.repeat(20), AWS_SECRET_ACCESS_KEY: 'z'.repeat(40), ALERT_WEBHOOK_URL: `https://alerts.example.invalid/${'h'.repeat(20)}`, HOST_OPERATIONS: 'operations.staging.example.invalid', HOST_ENERGY: 'energy.staging.example.invalid' };
const base = () => parse(readFileSync('deploy/compose.staging.yml', 'utf8'), { merge: true });
const routing = () => parse(readFileSync('deploy/compose.dokploy.yml', 'utf8'), { merge: true });

test('the repository staging topology passes', () => {
  assert.deepEqual(checkCompose(base(), routing()), []);
});

test('public ports, a database container and a private service on the edge network fail', () => {
  const b = base();
  b.services.api.ports = ['4000:4000'];
  b.services.db = { image: 'postgres:16' };
  b.services.worker.networks = ['backend', 'edge'];
  const p = checkCompose(b, routing()).join('\n');
  assert.match(p, /api publishes host ports/);
  assert.match(p, /database container/);
  assert.match(p, /worker is on the edge network/);
});

test('a variable the API does not read, or an integration left to its default, fails', () => {
  const b = base();
  b.services.api.environment = { ...b.services.api.environment, S3_ACCESS_KEY_ID: 'x' };
  delete b.services.api.environment.CROSS_PRODUCT_REPORTING;
  b.services.api.environment.AI_PROVIDER = 'anthropic';
  const p = checkCompose(b, routing()).join('\n');
  assert.match(p, /S3_ACCESS_KEY_ID is not read/);
  assert.match(p, /CROSS_PRODUCT_REPORTING must be pinned/);
  assert.match(p, /AI_PROVIDER must be pinned/);
});

test('routing the API directly with two trusted hops fails (spoofable X-Forwarded-For)', () => {
  const r = routing();
  r.services.api = { labels: { 'traefik.http.routers.api.rule': 'Host(`api.example.invalid`)' } };
  const p = checkCompose(base(), r).join('\n');
  assert.match(p, /api has a public router/);
  assert.match(p, /TRUSTED_PROXY_HOPS must be 1/);
});

test('managed database URL: administrator role, local host or no TLS fail; messages never include values', () => {
  const secret = 'q'.repeat(40);
  const ok = { DATABASE_URL: `postgres://tropos_runtime:${secret}@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`,
    MIGRATION_DATABASE_URL: `postgres://tropos_owner:${secret}o@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`, SESSION_SECRET: secret, PG_CA_CERT: PEM, ...REST };
  assert.deepEqual(checkEnv(ok), []);
  const bad = checkEnv({ ...ok, DATABASE_URL: `postgres://postgres:${secret}@localhost:5432/tropos`, SESSION_SECRET: 'short', MAIL_PROVIDER: 'log', CROSS_PRODUCT_REPORTING: 'on', AI_PROVIDER: 'openai' });
  const p = bad.join('\n');
  for (const re of [/administrator role/, /local database/, /sslmode/, /SESSION_SECRET/, /MAIL_PROVIDER/, /CROSS_PRODUCT_REPORTING/, /AI_PROVIDER/]) assert.match(p, re);
  assert.ok(!p.includes(secret));
});

test('C.9V VG-04: the API and the migrate job use different logins on the same database', () => {
  const secret = 'q'.repeat(40);
  const url = (user, host = 'pg.provider.example.invalid', db = 'tropos', q = 'sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt') => `postgres://${user}:${secret}${user}@${host}:5432/${db}?${q}`;
  const base = { DATABASE_URL: url('tropos_runtime'), SESSION_SECRET: secret, PG_CA_CERT: PEM, ...REST };
  assert.match(checkEnv(base).join('\n'), /MIGRATION_DATABASE_URL: missing/);
  assert.match(checkEnv({ ...base, DATABASE_URL: url('tropos_owner'), MIGRATION_DATABASE_URL: url('tropos_owner') }).join('\n'), /same login as MIGRATION_DATABASE_URL/);
  assert.match(checkEnv({ ...base, MIGRATION_DATABASE_URL: url('tropos_owner', 'other.example.invalid') }).join('\n'), /same host and database/);
  assert.match(checkEnv({ ...base, MIGRATION_DATABASE_URL: url('tropos_owner', undefined, undefined, 'sslmode=require') }).join('\n'), /MIGRATION_DATABASE_URL: must set sslmode=verify-full/);
  assert.match(checkEnv({ ...base, MIGRATION_DATABASE_URL: url('postgres') }).join('\n'), /MIGRATION_DATABASE_URL: connects as an administrator/);
  assert.deepEqual(checkEnv({ ...base, MIGRATION_DATABASE_URL: url('tropos_owner') }), []);
  assert.ok(!checkEnv({ ...base, DATABASE_URL: url('tropos_owner'), MIGRATION_DATABASE_URL: url('tropos_owner') }).join('').includes(secret));
});

test('the env template parses and only its placeholders are reported', () => {
  const env = parseEnv(readFileSync('deploy/staging.env.example', 'utf8'));
  assert.equal(env.TRUSTED_PROXY_HOPS, '2');
  const p = checkEnv(env).join('\n');
  assert.match(p, /DATABASE_URL: missing/); // a placeholder, not a value
  assert.match(p, /MIGRATION_DATABASE_URL: missing/);
  assert.doesNotMatch(p, /MAIL_PROVIDER|CROSS_PRODUCT/);
});

test('Stage 5: a line that nothing reads is told, whether it is a typing error or a setting that the compose files fix', () => {
  assert.deepEqual(checkEnvRead(parseEnv(readFileSync('deploy/staging.env.example', 'utf8'))), [], 'every line of the template does something, or says what is fixed');
  for (const [k, v] of Object.entries({ TROPOS_ENV: 'demo', DEPLOYMENT_PROFILE: 'demo', REPORTS_INCLUDE_SYNTHETIC: 'on', ENERGY_CONNECTORS: 'live', TRUSTED_PROXY_HOPS: '0', AUTH_MODE: 'dev' })) assert.match(checkEnvRead({ [k]: v }).join(), new RegExp(`^${k}: has no effect`), k);
  for (const k of ['S3_BUKET', 'TROPOS_REHEARSAL', 'DEV_AUTH_SECRET', 'NODE_TLS_REJECT_UNAUTHORIZED']) assert.match(checkEnvRead({ [k]: 'some-secret-value' }).join(), new RegExp(`^${k}: nothing reads it`), k);
  assert.ok(!checkEnvRead({ S3_BUKET: 'some-secret-value' }).join().includes('some-secret-value'));
  assert.match(checkEnv({ HSTS: 'off' }).join(), /HSTS: must stay on/); assert.match(checkEnv({ CORS_ORIGINS: 'https://a.example.invalid, *' }).join(), /CORS_ORIGINS: must not allow every address/);
});

test('Stage 5: the settings of the nightly backup are looked at before the first night', () => {
  const secret = 'q'.repeat(40), q = 'sslmode=verify-full&sslrootcert=/etc/tropos/pg-ca.crt';
  const staging = { DATABASE_URL: `postgres://tropos_runtime:${secret}@pg.provider.example.invalid:5432/tropos`, MIGRATION_DATABASE_URL: `postgres://tropos_owner:${secret}@pg.provider.example.invalid:5432/tropos`, S3_BUCKET: 'staging' };
  const good = { DATABASE_URL: `postgres://tropos_owner:${secret}@pg.provider.example.invalid:5432/tropos?${q}`, S3_ENDPOINT: 'https://objects.first.example', S3_BUCKET: 'staging', S3_REGION: 'x', AWS_ACCESS_KEY_ID: 'first', AWS_SECRET_ACCESS_KEY: secret,
    OFFSITE_S3_ENDPOINT: 'https://objects.second.example', OFFSITE_S3_BUCKET: 'copies', OFFSITE_AWS_ACCESS_KEY_ID: 'second', OFFSITE_AWS_SECRET_ACCESS_KEY: secret, ALERT_WEBHOOK_URL: 'https://alerts.example.invalid/x', BACKUP_PING_URL: 'https://ping.example.invalid/x' };
  const file = (change = {}) => Object.entries({ ...good, ...change }).filter(([, v]) => v !== null).map(([k, v]) => `${k}="${v}"`).join('\n'), told = (change, mode = 0o600) => checkBackup(file(change), staging, mode).join('\n');
  assert.deepEqual(checkBackup(file(), staging, 0o600), []); assert.deepEqual(checkBackup(file(), {}, null), [], 'also without the settings of the system');
  for (const [change, says] of [
    [{ OFFSITE_S3_BUCKET: null }, /OFFSITE_S3_BUCKET: missing/], [{ ALERT_WEBHOOK_URL: null }, /told to nobody/], [{ BACKUP_PING_URL: null }, /noticed by nobody/],
    [{ DATABASE_URL: staging.DATABASE_URL + '?' + q }, /login of the application/], [{ DATABASE_URL: good.DATABASE_URL.replace('/etc/tropos/', '/run/secrets/') }, /inside the containers/], [{ DATABASE_URL: good.DATABASE_URL.replace('verify-full', 'require') }, /verify-full/], [{ DATABASE_URL: good.DATABASE_URL.replace('/tropos?', '/other?') }, /not the database/],
    [{ S3_BUCKET: 'other' }, /not the bucket/], [{ OFFSITE_S3_ENDPOINT: good.S3_ENDPOINT }, /storage of the system itself/], [{ OFFSITE_S3_ENDPOINT: 'https://other-region.first.example' }, /same provider/], [{ OFFSITE_AWS_ACCESS_KEY_ID: 'first' }, /key of its own/],
    [{ BACKUP_PING_URL: 'http://ping.example.invalid' }, /must be https/], [{ KEEP_LOCAL_DAYS: '0' }, /KEEP_LOCAL_DAYS/],
  ]) { const p = told(change); assert.match(p, says); assert.equal(p.split('\n').length, 1, p); assert.ok(!p.includes(secret)); }
  assert.match(told({}, 0o644), /chmod 600/);
  // The template asks for the same, and passes for nothing as it is.
  const template = readFileSync('deploy/backup.env.example', 'utf8'), asked = checkBackup(template, {}, 0o600).map((x) => x.split(':')[0]);
  for (const k of ['DATABASE_URL', 'S3_BUCKET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'OFFSITE_S3_BUCKET', 'OFFSITE_AWS_ACCESS_KEY_ID', 'OFFSITE_AWS_SECRET_ACCESS_KEY', 'ALERT_WEBHOOK_URL', 'BACKUP_PING_URL']) assert.ok(asked.includes(k), k);
  assert.deepEqual(checkBackup(template.replace(/^([A-Z0-9_]+)=".*"/gm, (_l, k) => `${k}="${good[k] ?? 'eu'}"`), staging, 0o600), []);
  assert.match(checkBackup(file().replace(/^DATABASE_URL="(.*)"$/m, 'DATABASE_URL=$1'), staging, 0o600).join(), /DATABASE_URL: put the value in quotes/); // the shell would end it at the &
});

// C.9.0.9B: the resolved configuration (all files merged) is what is actually deployed.
import { checkResolved } from '../check-deploy.mjs';
const okEnv = { TROPOS_ENV: 'staging', DATABASE_URL: 'postgres://o@pg.example.invalid/t?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt', TRUSTED_PROXY_HOPS: '2', UPLOAD_SCANNER: 'clamav', OBJECT_STORAGE: 's3', ENTITLEMENT_MODE: 'enforce', DEPLOYMENT_PROFILE: 'beta_staging', ENERGY_CONNECTORS: 'off', ALLOW_UNVERIFIED_CONNECTORS: 'off', ALLOW_UNVERIFIED_CSMS: 'off', CHARGING_ADAPTER: 'sim', CROSS_PRODUCT_REPORTING: 'off', AI_PROVIDER: 'off', AUTO_SEED: 'off', REPORTS_INCLUDE_SYNTHETIC: 'off', AUTH_MODE: 'oidc', RATE_LIMIT_STORE: 'postgres' };
const IMG = `ghcr.io/example/tropos@sha256:${'a'.repeat(64)}`;
const hard = { image: IMG, security_opt: ['no-new-privileges:true'], cap_drop: ['ALL'], mem_limit: '536870912' };
const CA = [{ source: 'pg_ca', target: 'pg-ca.crt' }];
const resolved = () => ({
  secrets: { pg_ca: { name: 'x_pg_ca', environment: 'PG_CA_CERT' } },
  networks: { backend: { name: 'x_backend' }, edge: { name: 'dokploy-network', external: true } },
  services: {
    api: { ...hard, secrets: CA, labels: { 'tropos.edge': 'dns-only' }, environment: { ...okEnv, ENGINE: 'off', PORT: '4000' }, networks: { backend: null } },
    worker: { ...hard, secrets: CA, environment: { ...okEnv, ENGINE: 'on' }, networks: { backend: null } },
    migrate: { ...hard, secrets: CA, environment: { ...okEnv }, networks: { backend: null } },
    clamav: { image: 'clamav/clamav:stable@sha256:46eb6eaa5c37f92e472b9347090a5bb09f6d2ed57a0fce36af0843ddea98eddd', security_opt: ['no-new-privileges:true'], mem_limit: '3221225472', networks: { backend: null } },
    operations: { ...hard, networks: { backend: null, edge: null }, labels: { 'traefik.http.routers.tropos-ops.rule': 'Host(`o.example.invalid`)' } },
  },
});

test('resolved: a clean staging configuration passes', () => {
  assert.deepEqual(checkResolved(resolved()), []);
});

test('resolved: an override that publishes ports, adds a database, the rehearsal marker or TLS-less DB is refused for staging', () => {
  const c = resolved();
  c.services.api.ports = [{ target: 4000, published: '4000', host_ip: '' }];
  c.services.db = { image: 'postgres:16', security_opt: ['no-new-privileges:true'], mem_limit: '1g', networks: { backend: null } };
  c.services.api.environment = { ...c.services.api.environment, TROPOS_REHEARSAL: 'local', DATABASE_URL: 'postgres://o@db/t' };
  c.services.worker.networks = { backend: null, edge: null };
  delete c.services.clamav;
  const p = checkResolved(c).join('\n');
  for (const re of [/api publishes port 4000/, /PostgreSQL container/, /TROPOS_REHEARSAL/, /sslmode/, /worker is on the reverse-proxy network/, /ClamAV/]) assert.match(p, re);
});

test('resolved: a rehearsal may bind to loopback only', () => {
  const c = resolved();
  c.services.api.ports = [{ target: 4000, published: '4000', host_ip: '127.0.0.1' }];
  c.services.api.environment.TROPOS_REHEARSAL = 'local';
  assert.deepEqual(checkResolved(c, 'rehearsal'), []);
  c.services.operations.ports = [{ target: 3000, published: '3000', host_ip: '' }];
  assert.match(checkResolved(c, 'rehearsal').join('\n'), /operations publishes port 3000 on all interfaces/);
});

// C.9.1.3: negative tests. Each unsafe override must be refused for a real staging deployment.
test('resolved (C.9.1): a mutable tag or a server-side build is refused; staging runs an approved digest', () => {
  const c = resolved();
  c.services.api.image = 'ghcr.io/example/tropos:latest';
  c.services.worker.build = { context: '..' };
  const p = checkResolved(c).join('\n');
  assert.match(p, /api image is .*by digest/);
  assert.match(p, /worker would be built on the server/);
});

test('resolved (C.9.1): privilege escalation, added capabilities, host mounts, host namespaces and missing limits are refused', () => {
  const c = resolved();
  c.services.api.security_opt = [];
  c.services.api.cap_drop = [];
  c.services.worker.cap_add = ['NET_ADMIN'];
  c.services.worker.privileged = true;
  c.services.migrate.volumes = [{ type: 'bind', source: '/var/run/docker.sock', target: '/var/run/docker.sock' }];
  c.services.operations.network_mode = 'host';
  delete c.services.clamav.mem_limit;
  c.services.migrate.user = 'root';
  const p = checkResolved(c).join('\n');
  for (const re of [/api lacks security_opt no-new-privileges/, /api does not drop all Linux capabilities/, /worker adds Linux capabilities/, /worker is privileged/,
    /migrate mounts a host path/, /operations shares a host namespace/, /clamav has no memory limit/, /migrate runs as root/]) assert.match(p, re);
});

test('resolved (C.9.1): switching off scanning, S3 storage, entitlement enforcement or the profile by override is refused', () => {
  for (const [k, v] of [['UPLOAD_SCANNER', 'none'], ['OBJECT_STORAGE', 'local'], ['ENTITLEMENT_MODE', 'report'], ['DEPLOYMENT_PROFILE', 'sandbox']]) {
    const c = resolved();
    c.services.api.environment[k] = v;
    assert.match(checkResolved(c).join('\n'), new RegExp(`api: ${k} is "${v}"`), k);
  }
  const r = resolved();
  r.services.api.environment.OBJECT_STORAGE = 'local';
  r.services.api.environment.UPLOAD_SCANNER = 'none';
  const p = checkResolved(r, 'rehearsal').join('\n');
  assert.doesNotMatch(p, /OBJECT_STORAGE/); // a named rehearsal may use local disk
  assert.match(p, /UPLOAD_SCANNER/);        // but never skips malware scanning
});

test('resolved (C.9.1): database TLS must be verify-full; require, verify-ca and libpq-compatible semantics are refused', () => {
  for (const url of ['postgres://o@pg.example.invalid/t?sslmode=require', 'postgres://o@pg.example.invalid/t?sslmode=verify-ca', 'postgres://o@pg.example.invalid/t?sslmode=verify-full&uselibpqcompat=true']) {
    const c = resolved();
    c.services.api.environment.DATABASE_URL = url;
    assert.match(checkResolved(c).join('\n'), /sslmode=verify-full|uselibpqcompat/, url);
  }
});

test('env file (C.9.1): a mutable image tag and unsafe overrides are refused; values never printed', () => {
  const secret = 'q'.repeat(40);
  const ok = { DATABASE_URL: `postgres://tropos_runtime:${secret}@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`,
    MIGRATION_DATABASE_URL: `postgres://tropos_owner:${secret}o@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`, SESSION_SECRET: secret, PG_CA_CERT: PEM, ...REST };
  assert.deepEqual(checkEnv({ ...ok, TROPOS_IMAGE: IMG }), []);
  const p = checkEnv({ ...ok, TROPOS_IMAGE: 'ghcr.io/example/tropos:v1.0.0-rc.1', UPLOAD_SCANNER: 'none', OBJECT_STORAGE: 'local', ENTITLEMENT_MODE: 'report',
    DATABASE_URL: `postgres://tropos_owner:${secret}@pg.provider.example.invalid:5432/tropos?sslmode=require` }).join('\n');
  for (const re of [/TROPOS_IMAGE: must reference/, /UPLOAD_SCANNER/, /OBJECT_STORAGE/, /ENTITLEMENT_MODE/, /sslmode=verify-full/]) assert.match(p, re);
  assert.ok(!p.includes(secret));
});

test('base file (C.9.1): no build section and a required image', () => {
  const b = base();
  b.services.api.build = { context: '..' };
  b.services.worker.image = '${TROPOS_IMAGE:-tropos:local}';
  const p = checkCompose(b, routing()).join('\n');
  assert.match(p, /api has a build section/);
  assert.match(p, /worker image must be/);
});

// C.9.2.3: the provider CA reaches the containers as an environment-sourced secret, never a host file; the proxy-hop
// count must match the edge mode (Cloudflare DNS only = 2, proxied = 3, directly routed API = 1).
test('resolved (C.9.2): the database CA must be the pg_ca secret from PG_CA_CERT, mounted at /run/secrets/pg-ca.crt', () => {
  const c = resolved();
  c.secrets.pg_ca = { name: 'x', file: '/root/ca.pem' };
  delete c.services.worker.secrets;
  c.services.migrate.environment = { ...c.services.migrate.environment, DATABASE_URL: 'postgres://o@pg.example.invalid/t?sslmode=verify-full&sslrootcert=/etc/ca.pem' };
  const p = checkResolved(c).join('\n');
  for (const re of [/comes from a host file/, /worker: does not mount the pg_ca secret/, /migrate: DATABASE_URL must use sslrootcert=\/run\/secrets\/pg-ca.crt/]) assert.match(p, re);
  const d = resolved(); delete d.secrets;
  assert.match(checkResolved(d).join('\n'), /pg_ca secret \(provider CA\) is not defined/);
});
test('resolved (C.9.2): the trusted proxy hops must match the recorded edge mode', () => {
  const c = resolved();
  c.services.api.labels['tropos.edge'] = 'cloudflare-proxied';
  assert.match(checkResolved(c).join('\n'), /TRUSTED_PROXY_HOPS is 2; expected 3 for Cloudflare proxied/);
  for (const n of ['api', 'worker', 'migrate']) c.services[n].environment.TRUSTED_PROXY_HOPS = '3';
  assert.deepEqual(checkResolved(c), []);
  const d = resolved(); delete d.services.api.labels['tropos.edge'];
  assert.match(checkResolved(d).join('\n'), /label tropos.edge/);
});
test('env file (C.9.2): the CA PEM and the sslrootcert path are required', () => {
  const secret = 'q'.repeat(40);
  const p = checkEnv({ DATABASE_URL: `postgres://tropos_owner:${secret}@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/tmp/ca.pem`, SESSION_SECRET: secret, PAYMENT_WEBHOOK_SECRET: secret, PG_CA_CERT: 'not a pem' }).join('\n');
  assert.match(p, /sslrootcert=\/run\/secrets\/pg-ca.crt/); assert.match(p, /PG_CA_CERT: must contain/);
  assert.ok(!p.includes(secret));
});

test('resolved (C.9.3): a third-party image on a mutable tag is refused in staging, allowed in a rehearsal', () => {
  const c = resolved();
  c.services.clamav.image = 'clamav/clamav:stable';
  assert.match(checkResolved(c, 'staging').join('\n'), /clamav image is "clamav\/clamav:stable"; staging pins third-party images by digest/);
  assert.doesNotMatch(checkResolved(c, 'rehearsal').join('\n'), /pins third-party images/);
});

// ST-01/ST-02: Field Mobile and the gateway ingress.
const ingress = () => ({ ...hard, networks: { backend: null, edge: null }, environment: { TROPOS_ENV: 'staging', TROPOS_API_URL: 'http://api-lb:4000', PORT: '5178', HSTS: 'on', EDGE_PROXY_HOPS: '1' }, labels: { 'traefik.http.routers.tropos-edge.rule': 'Host(`e.example.invalid`)' } });
test('resolved: the gateway ingress passes as configured, holds no secret and reaches only the private API', () => {
  const c = resolved();
  c.services['edge-ingress'] = ingress();
  c.services.field = { ...hard, networks: { backend: null, edge: null }, environment: { TROPOS_API_URL: 'http://api-lb:4000', PORT: '5177' } };
  assert.deepEqual(checkResolved(c), []);
  c.services['edge-ingress'].environment = { ...ingress().environment, DATABASE_URL: 'x', TROPOS_API_URL: 'https://elsewhere.example.invalid', EDGE_PROXY_HOPS: '2' };
  c.services['edge-ingress'].cap_drop = [];
  c.services.field.environment.SESSION_SECRET = 'x';
  const p = checkResolved(c).join('\n');
  for (const re of [/edge-ingress is given DATABASE_URL; services on/, /private API only/, /EDGE_PROXY_HOPS is 2; expected 1/, /edge-ingress does not drop all/, /field is given SESSION_SECRET/]) assert.match(p, re);
  assert.doesNotMatch(p, /: x|"x"/); // values are never printed
});

test('base: Field Mobile and the gateway ingress are opt-in', () => {
  const b = parse(readFileSync('deploy/compose.staging.yml', 'utf8'), { merge: true });
  assert.deepEqual(b.services.field.profiles, ['field']);
  assert.deepEqual(b.services['edge-ingress'].profiles, ['edge']);
  delete b.services['edge-ingress'].profiles;
  assert.match(checkCompose(b).join('\n'), /edge-ingress must be opt-in/);
});

// C.10.8: incomplete and contradictory settings, each accepted before.
const complete = () => ({ DATABASE_URL: `postgres://tropos_runtime:${'r'.repeat(30)}@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`,
  MIGRATION_DATABASE_URL: `postgres://tropos_owner:${'o'.repeat(30)}@pg.provider.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`, SESSION_SECRET: 's'.repeat(40), PG_CA_CERT: PEM, ...REST });
test('env file (C.10.8): every setting staging needs is asked for by name, and an untouched template passes for nothing', () => {
  assert.deepEqual(checkEnv(complete()), []);
  for (const k of Object.keys(REST).filter((k) => k !== 'PAYMENT_WEBHOOK_SECRET')) { const e = complete(); delete e[k]; assert.deepEqual(checkEnv(e), [`${k}: missing`], k); }
  const text = readFileSync('deploy/staging.env.example', 'utf8'), names = [...text.matchAll(/^([A-Z0-9_]+)=.*(<[^\n]*>|REPLACE_WITH)/gm)].map((m) => m[1]), p = checkEnv(parseEnv(text)).join('\n');
  assert.ok(names.length > 20); for (const k of names) assert.match(p, new RegExp(`^${k}: `, 'm'));
  for (const k of [...Object.keys(REST), 'HOST_TRANSITION']) assert.ok(new RegExp(`^${k}=`, 'm').test(text), `${k} is missing in deploy/staging.env.example`);
});
test('env file (C.10.8): contradictions are refused, and no value is printed', () => {
  const bad = (patch) => checkEnv({ ...complete(), ...patch }), one = (patch, re) => { const p = bad(patch); assert.equal(p.length, 1, p.join(' | ')); assert.match(p[0], re); };
  one({ WEB_URL_ENERGY: 'https://energy.example.invalid' }, /^WEB_URL_ENERGY: .*HOST_ENERGY/); one({ HOST_FIELD: 'energy.staging.example.invalid' }, /^HOST_FIELD: the same host as HOST_ENERGY/);
  one({ HOST_ENERGY: 'https://energy.staging.example.invalid' }, /^HOST_ENERGY: must be a host name only/); one({ PAYMENT_WEBHOOK_SECRET: 's'.repeat(40) }, /each needs its own/);
  one({ S3_ENDPOINT: 'http://objects.example.invalid' }, /^S3_ENDPOINT: must be https/); one({ ALERT_WEBHOOK_URL: 'http://alerts.example.invalid/x' }, /^ALERT_WEBHOOK_URL: must be https/);
  one({ CAP_TRANSITION_MRV: 'live' }, /^HOST_TRANSITION: missing/); one({ S3_SERVER_SIDE_ENCRYPTION: 'none' }, /^S3_SERVER_SIDE_ENCRYPTION/); one({ OIDC_CLIENT_SECRET: '<secret, only if confidential>' }, /^OIDC_CLIENT_SECRET: still a placeholder/);
  one({ MIGRATION_DATABASE_URL: complete().MIGRATION_DATABASE_URL.replace('o'.repeat(30), 'r'.repeat(30)) }, /two logins with one password/);
  assert.equal(bad({ MAIL_PROVIDER: 'smtp' }).length, 4); assert.deepEqual(bad({ MAIL_FROM: 'Tropos Systems <no-reply@mail.example.invalid>', WEB_URL_ENERGY: 'https://energy.staging.example.invalid/' }), []);
  const all = bad({ WEB_URL_ENERGY: 'https://x.example.invalid', PAYMENT_WEBHOOK_SECRET: 's'.repeat(40), S3_ENDPOINT: 'http://user:pass@objects.example.invalid', ALERT_WEBHOOK_URL: `http://a.example.invalid/${'h'.repeat(20)}` }).join('\n');
  for (const v of ['s'.repeat(40), 'user:pass', 'h'.repeat(20), 'r'.repeat(30)]) assert.ok(!all.includes(v));
});
test('env file and resolved configuration (C.10.8): a variable left in the shell cannot replace the reviewed one unnoticed', () => {
  const env = { ...complete(), PG_CA_CERT: PEM }, cfg = resolved(), set = (o) => Object.assign(cfg.services.api.environment, o);
  for (const [n, s] of Object.entries(cfg.services)) if (['api', 'worker', 'migrate'].includes(n)) { s.image = env.TROPOS_IMAGE; Object.assign(s.environment, { AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID, DATABASE_URL: n === 'migrate' ? env.MIGRATION_DATABASE_URL : env.DATABASE_URL }); } else if (n === 'operations') s.image = env.TROPOS_IMAGE;
  assert.deepEqual(checkEnvReached(env, cfg), []);
  set({ AWS_ACCESS_KEY_ID: 'left-over-of-another-project' }); cfg.services.worker.image = 'ghcr.io/example/tropos@sha256:' + 'b'.repeat(64); cfg.services.migrate.environment.DATABASE_URL = 'postgres://somewhere-else';
  const p = checkEnvReached(env, cfg); assert.deepEqual(p.map((x) => x.split(':')[0]), ['AWS_ACCESS_KEY_ID', 'MIGRATION_DATABASE_URL', 'TROPOS_IMAGE']);
  assert.ok(!/left-over|somewhere-else|bbbb/.test(p.join())); assert.match(p[0], /in your shell wins over the file/);
  cfg.services.worker.environment.ENGINE = 'on'; assert.ok(!checkEnvReached({ ...env, ENGINE: 'off' }, cfg).join().includes('ENGINE'), 'the compose file sets it for each service (stage 5)');
});

test('Stage 5: a certificate that lost its line breaks, or that has ended, is noticed before the start', () => {
  assert.deepEqual(checkEnv({ ...complete(), PG_CA_CERT: PEM.replaceAll('\\n', '\n') }), []); // as compose reads it from the shell
  for (const broken of [PEM.replaceAll('\\n', ' '), PEM.replaceAll('\\n', ''), PEM.replace(/MII\w{40}/, 'MII')]) assert.match(checkEnv({ ...complete(), PG_CA_CERT: broken }).join(), /^PG_CA_CERT: cannot be read as a certificate/);
});

/** The template as a person fills it in: every placeholder gets a value of its kind, and nothing else is touched. */
const filledIn = () => { const all = { ...complete(), PG_CA_CERT: `"${PEM}"`, HOST_TRANSITION: 'transition.staging.example.invalid', HOST_FIELD: 'field.staging.example.invalid', HOST_EDGE: 'edge.staging.example.invalid' };
  return readFileSync('deploy/staging.env.example', 'utf8').split('\n').flatMap((l) => { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l); if (!m || !/<[^\n]*>|REPLACE_WITH/.test(m[2])) return [l]; if (all[m[1]]) return [`${m[1]}=${all[m[1]]}`]; return m[1].startsWith('WEB_URL_') ? [`${m[1]}=https://${all[`HOST_${m[1].slice(8)}`]}`] : []; }).join('\n'); };
const compose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0;
test('Stage 5: the template, filled in, passes both documented checks: alone, and as Docker Compose would run it', { skip: compose ? false : 'needs docker compose (without a running Docker); CI has it' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tropos-env-')), file = path.join(dir, 'staging.env');
  try {
    writeFileSync(file, filledIn()); const node = (args, input) => spawnSync(process.execPath, ['scripts/check-deploy.mjs', ...args], { encoding: 'utf8', input });
    const alone = node(['--env', file]); assert.equal(alone.status, 0, alone.stderr);
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|DOCKER_)/.test(k)));
    const cfg = spawnSync('docker', ['compose', '-p', 'tropos-check', '--env-file', file, '-f', 'deploy/compose.staging.yml', '-f', 'deploy/compose.dokploy.yml', 'config', '--format', 'json'], { encoding: 'utf8', env });
    assert.equal(cfg.status, 0, cfg.stderr); const both = node(['--env', file, '--resolved', '-'], cfg.stdout); assert.equal(both.status, 0, both.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
