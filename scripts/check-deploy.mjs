#!/usr/bin/env node
// C.8.4 deployment configuration checks (no network, no Docker needed).
//
//   node scripts/check-deploy.mjs                       # the staging compose files in this repository
//   node scripts/check-deploy.mjs --env staging.env     # also an operator's env file (values are never printed)
//   docker compose --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml config --format json | node scripts/check-deploy.mjs --env staging.env --resolved -
//   … --resolved <file | -> [--rehearsal]   # what Docker would actually run (C.9.0.9B)
//   node scripts/check-deploy.mjs --env staging.env --backup backup.env   # also the settings of scripts/backup-nightly.sh (Stage 5)
//
// Topology rules (deploy/compose.staging.yml + compose.dokploy.yml):
//   • no service in the base staging file publishes a host port; no database container in it;
//   • the API, worker, migrations and ClamAV are not on the reverse-proxy (`edge`) network and have no router labels;
//   • every API variable is one the API reads (catches renamed variables such as S3_ACCESS_KEY_ID);
//   • unapproved integrations, cross-product reporting and external AI are pinned off, not left to defaults;
//   • TRUSTED_PROXY_HOPS is 2 only while the API is reachable solely through a web server's proxy.
//   • C.9.1: an approved image by digest (no build on the server), no-new-privileges, dropped capabilities, memory limits,
//     no host mounts or host namespaces; scanning, S3 storage, enforced entitlements and the profile pinned.
// Env-file rules (managed PostgreSQL and secrets): DATABASE_URL uses verify-full TLS, a non-superuser role and a non-local host;
// SESSION_SECRET and PAYMENT_WEBHOOK_SECRET are long enough; nothing development-only is set.
import { X509Certificate } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startedDirectly } from './platform.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIVATE = ['api', 'api-b', 'api-lb', 'worker', 'migrate', 'clamav'];
const PINNED_OFF = { ENERGY_CONNECTORS: 'off', ALLOW_UNVERIFIED_CONNECTORS: 'off', ALLOW_UNVERIFIED_CSMS: 'off', CHARGING_ADAPTER: 'sim', CROSS_PRODUCT_REPORTING: 'off', AI_PROVIDER: 'off', AUTO_SEED: 'off', REPORTS_INCLUDE_SYNTHETIC: 'off', AUTH_MODE: 'oidc', TROPOS_ENV: 'staging', RATE_LIMIT_STORE: 'postgres',
  // C.9.1 (DEP-04): security controls pinned in the file, not left to environment overrides.
  UPLOAD_SCANNER: 'clamav', OBJECT_STORAGE: 's3', ENTITLEMENT_MODE: 'enforce', DEPLOYMENT_PROFILE: 'beta_staging' };
/** Settings a named local rehearsal may relax (the API also requires TROPOS_REHEARSAL=local for each). */
const REHEARSAL_MAY_RELAX = ['AUTH_MODE', 'OBJECT_STORAGE'];
/** Tropos's own containers (built from deploy/Dockerfile). */
const TROPOS = ['migrate', 'api', 'api-b', 'worker', 'operations', 'energy', 'transition', 'field', 'edge-ingress'];
/** Tropos containers on the reverse-proxy network: they serve pages or pass requests on, and hold no server secret. */
const FRONT = ['operations', 'energy', 'transition', 'field', 'edge-ingress'];
const SERVER_SECRETS = ['DATABASE_URL', 'MIGRATION_DATABASE_URL', 'SESSION_SECRET', 'SESSION_SECRET_PREVIOUS', 'PAYMENT_WEBHOOK_SECRET', 'AWS_SECRET_ACCESS_KEY', 'SMTP_PASSWORD', 'PG_CA_CERT'];
/** ST-02: everything the gateway ingress may be given. It holds no credential of any kind. */
const INGRESS_ENV = ['TROPOS_ENV', 'TROPOS_API_URL', 'PORT', 'HSTS', 'EDGE_PROXY_HOPS', 'EDGE_ENROL_PER_MIN', 'EDGE_REQUESTS_PER_MIN', 'EDGE_MAX_IN_FLIGHT', 'EDGE_UPSTREAM_TIMEOUT_MS', 'EDGE_BODY_TIMEOUT_MS'];
const DIGEST = /@sha256:[0-9a-f]{64}$/;
/** C.9.2.3: where the managed database's CA appears inside the API, worker and migration containers. */
export const CA_PATH = '/run/secrets/pg-ca.crt';
/** C.9.2.3: X-Forwarded-For hops the API must trust, from the edge mode recorded on the API service (label tropos.edge).
 *  dns-only (staging reference): Traefik + web server = 2. cloudflare-proxied (production overlay): Cloudflare-trusting
 *  Traefik + web server, with Cloudflare's own entry = 3. A directly routed API: 1. */
export function expectedHops(svcs) {
  // C.9.3.3: every API replica must record the same edge mode (they share one TRUSTED_PROXY_HOPS).
  const replicas = ['api', 'api-b'].filter((n) => svcs[n]);
  const modes = new Set(replicas.map((n) => JSON.stringify(svcs[n]?.labels?.['tropos.edge'] ?? null)));
  if (modes.size > 1) return { error: `API replicas record different edge modes (${replicas.map((n) => `${n}: ${svcs[n]?.labels?.['tropos.edge'] ?? 'none'}`).join(', ')}); they must match` };
  const labels = svcs.api?.labels ?? {};
  if (/traefik\.http\.routers/.test(JSON.stringify(labels))) return { hops: '1', why: 'a directly routed API' };
  const edge = labels['tropos.edge'];
  if (edge === 'dns-only') return { hops: '2', why: 'Cloudflare DNS only (Traefik + web server)' };
  if (edge === 'cloudflare-proxied') return { hops: '3', why: 'Cloudflare proxied (Cloudflare + Traefik + web server)' };
  return { error: `api: label tropos.edge is ${JSON.stringify(edge ?? null)}; expected dns-only or cloudflare-proxied` };
}
/** Variables read outside config.ts's schema (by libraries or capability parsing). */
const EXTRA_KNOWN = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'CAP_TRANSITION_MRV'];

export function configKeys(src = readFileSync(path.join(ROOT, 'services/core-api/src/config.ts'), 'utf8')) {
  return new Set([...src.matchAll(/^\s+([A-Z][A-Z0-9_]+):\s*z\./gm)].map((m) => m[1]).concat(EXTRA_KNOWN));
}

/** Check a parsed base compose file (and optionally a routing override). Returns a list of problems. */
export function checkCompose(base, routing, keys = configKeys()) {
  const out = [];
  const svcs = base.services ?? {};
  if (svcs.db || Object.values(svcs).some((s) => /^postgres(:|$)/.test(String(s.image ?? '')))) out.push('base: contains a database container (staging uses managed PostgreSQL; the stand-in belongs in compose.staging.local.yml)');
  for (const [name, s] of Object.entries(svcs)) {
    if (s.ports?.length) out.push(`base: ${name} publishes host ports (${s.ports.join(', ')}); use expose and the reverse proxy`);
    const nets = Array.isArray(s.networks) ? s.networks : Object.keys(s.networks ?? {});
    if (PRIVATE.includes(name) && nets.includes('edge')) out.push(`base: ${name} is on the edge network; it must be private`);
    // Field Mobile and the gateway ingress are opt-in: starting the stack must not expose them (docs/qa/c9i-staging-preparation.md).
    if (['field', 'edge-ingress'].includes(name) && !(s.profiles ?? []).length) out.push(`base: ${name} must be opt-in (a compose profile)`);
  }
  const env = svcs.api?.environment ?? {};
  for (const k of Object.keys(env)) if (!keys.has(k) && !['ENGINE', 'PORT'].includes(k) && !keys.has(k.replace(/^CAP_/, 'CAP_'))) out.push(`api: ${k} is not read by the API (renamed or misspelt?)`);
  for (const [k, v] of Object.entries(PINNED_OFF)) if (String(env[k] ?? '') !== v) out.push(`api: ${k} must be pinned to "${v}" in staging (found ${env[k] === undefined ? 'nothing' : JSON.stringify(env[k])})`);
  if (!/^\$\{DATABASE_URL:\?/.test(String(env.DATABASE_URL ?? ''))) out.push('api: DATABASE_URL must be required (${DATABASE_URL:?...})');
  // C.9V VG-04: only the migrate job connects as the schema owner.
  if (!/^\$\{MIGRATION_DATABASE_URL:\?/.test(String(svcs.migrate?.environment?.DATABASE_URL ?? ''))) out.push('migrate: DATABASE_URL must be ${MIGRATION_DATABASE_URL:?...} (the owner login; the API and worker use the runtime login)');
  // C.9.1 (DEP-06): the base file never builds; it runs a required, approved image (by digest at deployment time).
  for (const name of TROPOS) {
    const sv = svcs[name]; if (!sv) continue;
    if (sv.build) out.push(`base: ${name} has a build section; staging runs an approved image only (local builds: compose.staging.local.yml)`);
    if (!/^\$\{TROPOS_IMAGE:\?/.test(String(sv.image ?? ''))) out.push(`base: ${name} image must be \${TROPOS_IMAGE:?...} (required, no local default)`);
  }
  const hops = String(env.TRUSTED_PROXY_HOPS ?? '').match(/(\d+)\}?$/)?.[1];
  if (routing) {
    for (const [name, s] of Object.entries(routing.services ?? {})) {
      const labels = JSON.stringify(s.labels ?? {});
      if (PRIVATE.includes(name) && /traefik\.http\.routers/.test(labels)) out.push(`routing: ${name} has a public router; only web servers may be routed`);
      if (s.ports?.length) out.push(`routing: ${name} publishes host ports`);
    }
    const apiRouted = /traefik\.http\.routers/.test(JSON.stringify(routing.services?.api?.labels ?? {}));
    if (apiRouted && hops !== '1') out.push('routing: the API is routed directly, so TRUSTED_PROXY_HOPS must be 1 (2 would trust a client-supplied X-Forwarded-For)');
  }
  if (hops !== '2' && hops !== '1') out.push(`api: TRUSTED_PROXY_HOPS default must be 1 or 2 (found ${hops ?? 'nothing'})`);
  return out;
}

/** C.9.0.9B: check a RESOLVED configuration (`docker compose … config --format json`), i.e. what Docker would actually run
 *  after merging every file. This catches an override that publishes ports or adds a database, which the per-file check
 *  cannot see. `target` is 'staging' (a real deployment) or 'rehearsal' (local / CI, where loopback ports are allowed). */
export function checkResolved(cfg, target = 'staging', keys = configKeys()) {
  const out = [];
  const svcs = cfg.services ?? {};
  const netName = (n) => cfg.networks?.[n]?.name ?? n;
  for (const [name, s] of Object.entries(svcs)) {
    const ports = s.ports ?? [];
    for (const p of ports) {
      const ip = p.host_ip ?? '';
      if (target === 'staging') out.push(`resolved: ${name} publishes port ${p.published ?? '?'}→${p.target} on ${ip || 'all interfaces'}; staging publishes nothing (the reverse proxy reaches services over the edge network)`);
      else if (!['127.0.0.1', '::1'].includes(ip)) out.push(`resolved: ${name} publishes port ${p.published ?? '?'} on ${ip || 'all interfaces'}; rehearsals bind to 127.0.0.1 only`);
    }
    const nets = Object.keys(s.networks ?? {}).map(netName);
    const edge = netName('edge');
    if (PRIVATE.includes(name) && nets.includes(edge)) out.push(`resolved: ${name} is on the reverse-proxy network (${edge}); it must be private`);
    if (PRIVATE.includes(name) && /traefik\.http\.routers/.test(JSON.stringify(s.labels ?? {}))) out.push(`resolved: ${name} has a public router`);
    const env = s.environment ?? {};
    if (FRONT.includes(name)) for (const k of SERVER_SECRETS) if (env[k]) out.push(`resolved: ${name} is given ${k}; services on the reverse-proxy network hold no server secret`);
    if (name === 'edge-ingress') {
      for (const k of Object.keys(env)) if (!INGRESS_ENV.includes(k)) out.push(`resolved: edge-ingress is given ${k}; it needs no such setting`);
      if (env.TROPOS_API_URL !== 'http://api-lb:4000') out.push(`resolved: edge-ingress must pass requests to the private API only (http://api-lb:4000; found ${JSON.stringify(env.TROPOS_API_URL ?? null)})`);
      const want = expectedHops(svcs).hops;
      if (target === 'staging' && want && Number(env.EDGE_PROXY_HOPS) !== Number(want) - 1) out.push(`resolved: edge-ingress: EDGE_PROXY_HOPS is ${env.EDGE_PROXY_HOPS ?? 'unset'}; expected ${Number(want) - 1}, one less than the API's TRUSTED_PROXY_HOPS`);
    }
    // C.9.1 (DEP-06/07): immutable image, least privilege and limits.
    if (s.privileged) out.push(`resolved: ${name} is privileged`);
    if (s.network_mode === 'host' || s.pid === 'host' || s.ipc === 'host') out.push(`resolved: ${name} shares a host namespace`);
    if (!(s.security_opt ?? []).some((o) => /^no-new-privileges(:true)?$/.test(o))) out.push(`resolved: ${name} lacks security_opt no-new-privileges:true`);
    if ((s.cap_add ?? []).length) out.push(`resolved: ${name} adds Linux capabilities (${s.cap_add.join(', ')})`);
    if (!s.mem_limit && !s.deploy?.resources?.limits?.memory) out.push(`resolved: ${name} has no memory limit`);
    if (TROPOS.includes(name)) {
      if (!(s.cap_drop ?? []).includes('ALL')) out.push(`resolved: ${name} does not drop all Linux capabilities`);
      if (s.user && /^(0|root)(:|$)/.test(String(s.user))) out.push(`resolved: ${name} runs as root`);
      if (target === 'staging' && !DIGEST.test(String(s.image ?? ''))) out.push(`resolved: ${name} image is ${JSON.stringify(s.image ?? null)}; staging runs an approved image by digest (…@sha256:<64 hex>)`);
      if (target === 'staging' && s.build) out.push(`resolved: ${name} would be built on the server; staging runs an approved image only`);
    }
    // C.9.3.1: third-party containers (ClamAV, the internal API load balancer) are pinned by digest too, so a base update
    // is a reviewed change and the scanned image is the one that runs.
    else if (target === 'staging' && !DIGEST.test(String(s.image ?? ''))) out.push(`resolved: ${name} image is ${JSON.stringify(s.image ?? null)}; staging pins third-party images by digest (set ${name.toUpperCase().replace(/-/g, '_')}_IMAGE to a reviewed …@sha256:<64 hex>)`);
    if (target === 'staging') for (const v of s.volumes ?? []) if (v.type === 'bind') out.push(`resolved: ${name} mounts a host path (${v.source ?? '?'}); staging uses no host mounts`);
    if (target === 'staging' && env.TROPOS_REHEARSAL) out.push(`resolved: ${name} sets TROPOS_REHEARSAL (compose.staging.local.yml is for local rehearsals and CI only)`);
    if (target === 'staging' && /^postgres(:|$)/.test(String(s.image ?? ''))) out.push(`resolved: ${name} runs a PostgreSQL container; staging uses managed PostgreSQL`);
    if (['api', 'api-b', 'worker', 'migrate'].includes(name)) {
      for (const k of Object.keys(env)) if (!keys.has(k) && !['ENGINE', 'PORT', 'TROPOS_REHEARSAL'].includes(k)) out.push(`resolved: ${name}: ${k} is not read by the API`);
      for (const [k, v] of Object.entries(PINNED_OFF)) if (k !== 'TROPOS_ENV' && String(env[k] ?? '') !== v && !(target === 'rehearsal' && REHEARSAL_MAY_RELAX.includes(k))) out.push(`resolved: ${name}: ${k} is ${JSON.stringify(env[k] ?? null)}, expected "${v}"`);
      if (target === 'staging') {
        // C.9.1 (DEP-05): verify-full only (require/verify-ca lose certificate checks in pg v9; see services/core-api/src/config.ts).
        let q = null; try { q = new URL(String(env.DATABASE_URL)).searchParams; } catch { /* reported below */ }
        if (q?.get('sslmode') !== 'verify-full') out.push(`resolved: ${name}: DATABASE_URL must use sslmode=verify-full (with sslrootcert= for the provider's CA)`);
        if ((q?.get('uselibpqcompat') ?? '').toLowerCase() === 'true') out.push(`resolved: ${name}: DATABASE_URL must not set uselibpqcompat=true`);
        // C.9.2.3: the provider CA arrives as the env-sourced secret pg_ca at /run/secrets/pg-ca.crt (no host file).
        if (q && q.get('sslrootcert') !== CA_PATH) out.push(`resolved: ${name}: DATABASE_URL must use sslrootcert=${CA_PATH} (the provider CA secret)`);
        if (!(s.secrets ?? []).some((x) => x.source === 'pg_ca' && x.target === 'pg-ca.crt')) out.push(`resolved: ${name}: does not mount the pg_ca secret as pg-ca.crt`);
        const hops = String(env.TRUSTED_PROXY_HOPS ?? '');
        const want = expectedHops(svcs);
        if (want.error) out.push(`resolved: ${want.error}`);
        else if (hops !== want.hops) out.push(`resolved: ${name}: TRUSTED_PROXY_HOPS is ${hops || 'unset'}; expected ${want.hops} for ${want.why}`);
      }
    }
  }
  if (target === 'staging' && !svcs.clamav) out.push('resolved: ClamAV is not running (uploads must be scanned)');
  if (target === 'staging') {
    const ca = cfg.secrets?.pg_ca;
    if (!ca) out.push('resolved: the pg_ca secret (provider CA) is not defined');
    else if (ca.file) out.push('resolved: the pg_ca secret comes from a host file; supply the PEM as PG_CA_CERT (environment source)');
    else if (ca.environment !== 'PG_CA_CERT') out.push('resolved: the pg_ca secret must be sourced from PG_CA_CERT');
  }
  return out;
}

/** Stage 6A: what stands in for the real thing in a demonstration, a test or a rehearsal, and is no staging. `checkEnv` cannot refuse it, because the rehearsal
 *  uses the same settings on purpose; the preflight and the hosted acceptance do. Names the variable and the reason, never the value. */
const NOWHERE = /(^|\.)(invalid|test|example|localhost|local|localdomain)$|(^|\.)example\.(com|org|net)$|^(\d+\.){3}\d+$|^\[?[0-9a-f]*:[0-9a-f:]*\]?$|^[^.]+$/i;
const INVENTED = /smoke|rehears|devpass|dev-only|change-?me|synthetic|placeholder|profile-smoke|password|secret|(^|[^a-z])(test|demo|dummy|example|mock)([^a-z]|$)/i;
export function standIns(env) {
  const out = [], host = (v) => { try { return new URL(v).hostname; } catch { return null; } }, has = (k) => env[k] && !/<[^<>]*>|REPLACE_WITH/.test(env[k]);
  const address = (k, h, what) => { if (h && NOWHERE.test(h)) out.push(`${k}: ${what} at an address that no real service has (an example name, this computer, or a number)`); };
  for (const [k, what] of Object.entries({ DATABASE_URL: 'a database', MIGRATION_DATABASE_URL: 'a database', OIDC_ISSUER: 'a mock identity provider', OIDC_JWKS_URL: 'a mock identity provider', S3_ENDPOINT: 'a stand-in for the storage', ALERT_WEBHOOK_URL: 'a receiver of alerts', ERROR_REPORT_URL: 'a receiver of errors', OFFSITE_S3_ENDPOINT: 'a stand-in for the second storage', BACKUP_PING_URL: 'an uptime service' })) if (has(k)) address(k, host(env[k]), what);
  for (const p of ['OPERATIONS', 'ENERGY', 'TRANSITION', 'FIELD', 'EDGE']) if (has(`HOST_${p}`)) address(`HOST_${p}`, env[`HOST_${p}`], 'a host');
  if (has('SMTP_HOST')) address('SMTP_HOST', env.SMTP_HOST, 'a mail server');
  if (['tropos-staging-api'].includes(env.OIDC_AUDIENCE) || /^tropos-web(-smoke)?$/.test(env.OIDC_CLIENT_ID ?? '')) out.push('OIDC_CLIENT_ID, OIDC_AUDIENCE: the names of the mock identity provider of this repository, which signs anybody in');
  const password = (k) => { try { return decodeURIComponent(new URL(env[k]).password); } catch { return ''; } };
  for (const [k, v] of [...['SESSION_SECRET', 'SESSION_SECRET_PREVIOUS', 'PAYMENT_WEBHOOK_SECRET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'OIDC_CLIENT_SECRET', 'SMTP_PASSWORD', 'OFFSITE_AWS_SECRET_ACCESS_KEY'].map((x) => [x, has(x) ? env[x] : '']), ...['DATABASE_URL', 'MIGRATION_DATABASE_URL'].map((x) => [x, has(x) ? password(x) : ''])])
    if (v && (INVENTED.test(v) || new Set(v).size < 8)) out.push(`${k}: a password or key of a test, or one that somebody thought of; make it with openssl rand`);
  if (env.TROPOS_REHEARSAL) out.push('TROPOS_REHEARSAL: marks a rehearsal on one machine and relaxes safeguards');
  if (env.NODE_EXTRA_CA_CERTS || env.NODE_TLS_REJECT_UNAUTHORIZED === '0') out.push('NODE_EXTRA_CA_CERTS, NODE_TLS_REJECT_UNAUTHORIZED: trust in certificates that no public authority made');
  if (env.AUTH_MODE === 'dev' || has('DEV_AUTH_SECRET')) out.push('AUTH_MODE, DEV_AUTH_SECRET: the sign-in of the demonstration, without a password');
  if (env.AI_PROVIDER === 'mock') out.push('AI_PROVIDER: mock is the invented assistant of the tests');
  if (env.REPORTS_INCLUDE_SYNTHETIC === 'on') out.push('REPORTS_INCLUDE_SYNTHETIC: reports would contain invented readings');
  const pem = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec((env.PG_CA_CERT ?? '').replace(/\\n/g, '\n'))?.[0];
  if (pem) try { if (/rehears|throwaway|localhost|test/i.test(new X509Certificate(pem).subject)) out.push('PG_CA_CERT: the authority of a rehearsal or a test, not of a provider'); } catch { /* checkEnv says that it cannot be read */ }
  return out;
}

/** Parse KEY=VALUE lines (comments and blanks ignored). */
export function parseEnv(text) {
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/\s+#.*$/, '').replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

/** Check an operator's env file. Messages name the variable and the rule, never the value. */
export function checkEnv(env) {
  const out = [];
  const isPlaceholder = (v) => /^<.*>$/.test(v ?? '');
  const db = env.DATABASE_URL;
  if (!db || isPlaceholder(db)) out.push('DATABASE_URL: missing');
  else {
    let u;
    try { u = new URL(db); } catch { out.push('DATABASE_URL: not a valid URL'); }
    if (u) {
      if (!/^postgres(ql)?:$/.test(u.protocol)) out.push('DATABASE_URL: must be a postgres:// URL');
      if (['postgres', 'root', 'admin', 'rdsadmin', 'doadmin', 'azure_superuser'].includes(decodeURIComponent(u.username))) out.push('DATABASE_URL: connects as an administrator role; use the runtime login (tropos_runtime in deploy/managed-db-setup.sql)');
      if (['localhost', '127.0.0.1', '::1', 'db'].includes(u.hostname)) out.push('DATABASE_URL: points at a local database; staging uses managed PostgreSQL');
      if (u.searchParams.get('sslmode') !== 'verify-full') out.push('DATABASE_URL: must set sslmode=verify-full (and sslrootcert= for the provider\'s CA)');
      if ((u.searchParams.get('uselibpqcompat') ?? '').toLowerCase() === 'true') out.push('DATABASE_URL: must not set uselibpqcompat=true');
      if (u.searchParams.get('sslrootcert') !== CA_PATH) out.push(`DATABASE_URL: must set sslrootcert=${CA_PATH} (the provider CA, supplied as PG_CA_CERT)`);
    }
  }
  // C.9V VG-04: a separate owner URL for the migrate job, on the same host and database, as a DIFFERENT login.
  const mig = env.MIGRATION_DATABASE_URL;
  if (!mig || isPlaceholder(mig)) out.push('MIGRATION_DATABASE_URL: missing (the schema owner, used only by the migrate job)');
  else {
    let m, u;
    try { m = new URL(mig); } catch { out.push('MIGRATION_DATABASE_URL: not a valid URL'); }
    try { u = new URL(db); } catch { /* reported above */ }
    if (m) {
      if (m.searchParams.get('sslmode') !== 'verify-full' || m.searchParams.get('sslrootcert') !== CA_PATH) out.push(`MIGRATION_DATABASE_URL: must set sslmode=verify-full and sslrootcert=${CA_PATH}`);
      if (['postgres', 'root', 'admin', 'rdsadmin', 'doadmin', 'azure_superuser'].includes(decodeURIComponent(m.username))) out.push('MIGRATION_DATABASE_URL: connects as an administrator role; use the non-superuser owner');
      if (u && decodeURIComponent(m.username) === decodeURIComponent(u.username)) out.push('DATABASE_URL: uses the same login as MIGRATION_DATABASE_URL; the API must run as the separate runtime login (managed-db-setup.sql)');
      if (u && (m.hostname !== u.hostname || m.pathname !== u.pathname)) out.push('MIGRATION_DATABASE_URL: must name the same host and database as DATABASE_URL');
    }
  }
  const pem = env.PG_CA_CERT ?? '';
  const cert = pem.replace(/\\n/g, '\n');
  if (!/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(cert)) out.push('PG_CA_CERT: must contain the managed database provider\'s CA certificate (PEM)');
  else {
    // Stage 5: read, not only looked at. One that lost its line breaks passed here and ended the first connection.
    try { const x = new X509Certificate(cert); if (new Date(x.validTo) < new Date()) out.push(`PG_CA_CERT: the certificate ended on ${x.validTo}`); }
    catch { out.push('PG_CA_CERT: cannot be read as a certificate; put the line breaks in as \\n, on one line in double quotes (docs/110 §3)'); }
  }
  for (const k of ['SESSION_SECRET', 'PAYMENT_WEBHOOK_SECRET']) if (!env[k] || isPlaceholder(env[k]) || env[k].length < 32) out.push(`${k}: missing or shorter than 32 characters`);
  if ((env.AUTH_MODE ?? 'oidc') !== 'oidc') out.push('AUTH_MODE: must be oidc');
  for (const k of ['OIDC_ISSUER', 'OIDC_JWKS_URL']) if (env[k] && !isPlaceholder(env[k]) && !env[k].startsWith('https://')) out.push(`${k}: must be https`);
  // Stage 6A: the same three rules with which Core refuses to start (services/core-api/src/auth/entra.ts; docs/94 §6).
  if (/^https:\/\/login\.microsoftonline\.com(\/|$)/i.test(env.OIDC_ISSUER ?? '')) {
    const dir = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/v2\.0$/.exec(env.OIDC_ISSUER)?.[1];
    if (!dir || dir === '9188040d-6c67-4c5b-b112-36a304b66dad') out.push('OIDC_ISSUER: with Microsoft Entra ID the address of ONE directory, ending in /v2.0 without a slash; common, organizations and consumers let in everybody with a Microsoft account');
    else if (env.OIDC_JWKS_URL !== `https://login.microsoftonline.com/${dir}/discovery/v2.0/keys`) out.push('OIDC_JWKS_URL: is not the address of the keys of the directory in OIDC_ISSUER');
    if (env.OIDC_AUDIENCE !== env.OIDC_CLIENT_ID) out.push('OIDC_AUDIENCE: with Microsoft Entra ID it has to be the application (client) ID, as OIDC_CLIENT_ID');
    if (!env.OIDC_CLIENT_SECRET) out.push('OIDC_CLIENT_SECRET: missing; Entra asks a web application for it');
  }
  if (env.MAIL_PROVIDER === 'log') out.push('MAIL_PROVIDER: log is for development only');
  for (const [k, v] of Object.entries({ CROSS_PRODUCT_REPORTING: 'on', ALLOW_UNVERIFIED_CONNECTORS: 'on', ALLOW_UNVERIFIED_CSMS: 'on', AUTO_SEED: 'on' })) if (env[k] === v) out.push(`${k}: must stay off in staging`);
  if (env.TROPOS_IMAGE && !isPlaceholder(env.TROPOS_IMAGE) && !DIGEST.test(env.TROPOS_IMAGE)) out.push('TROPOS_IMAGE: must reference the approved image by digest (…@sha256:<64 hex>), never a mutable tag');
  for (const [k, v] of Object.entries({ UPLOAD_SCANNER: 'none', OBJECT_STORAGE: 'local', ENTITLEMENT_MODE: 'report' })) if (env[k] === v) out.push(`${k}: ${v} is refused in staging`);
  if (env.AI_PROVIDER && env.AI_PROVIDER !== 'off' && env.AI_PROVIDER !== 'mock') out.push('AI_PROVIDER: external AI providers need REAP approval (docs/83); use off or mock');
  if (/^(off|false|0|no)$/i.test(env.HSTS ?? '')) out.push('HSTS: must stay on; without it a browser may be led back to an unencrypted address');
  if ((env.CORS_ORIGINS ?? '').split(',').some((o) => o.includes('*'))) out.push('CORS_ORIGINS: must not allow every address; leave it empty, because browsers reach the API through the web servers');
  out.push(...checkEnvComplete(env));
  return out;
}

/** Stage 5: a line of the env file that nothing reads was accepted without a word: a name with a typing error, or a setting that the compose files fix, such as
 *  TROPOS_ENV or SIMULATION. Whoever wrote it believes that it works. The template may name a fixed value when it is the same. */
export function checkEnvRead(env, texts = ['deploy/compose.staging.yml', 'deploy/compose.dokploy.yml', 'deploy/compose.edge-cloudflare.yml'].map((f) => readFileSync(path.join(ROOT, f), 'utf8'))) {
  const all = texts.join('\n'), read = new Set([...all.matchAll(/\$\{([A-Z][A-Z0-9_]*)|\benvironment:[ \t]*"?([A-Z][A-Z0-9_]*)"?[ \t]*(?:#.*)?$/gm)].map((m) => m[1] ?? m[2])); // the second: the certificate, a secret from a variable
  const fixed = {}; for (const m of all.matchAll(/(?:^\s+|[{,]\s*)([A-Z][A-Z0-9_]+):\s+"?([^"\s#$,}]+)"?/gm)) (fixed[m[1]] ??= new Set()).add(m[2]);
  return Object.entries(env).filter(([k, v]) => !read.has(k) && !fixed[k]?.has(v))
    .map(([k]) => (k in fixed ? `${k}: has no effect; the compose files fix it, on purpose` : `${k}: nothing reads it; a typing error in the name, or a setting that does not exist here`));
}

/** Stage 5: the settings of the nightly backup (docs/110 §6). They were tried for the first time by the first night. `staging` is the env file of the system. */
export function checkBackup(text, staging = {}, mode = null) {
  const out = [], env = parseEnv(text), url = (v) => { try { return new URL(v); } catch { return null; } };
  if (mode !== null && (mode & 0o077) !== 0) out.push('the file holds passwords and can be read by others: chmod 600');
  // The script reads it as a program of the shell: an address with & in it, without quotes, ends in the middle.
  for (const l of text.split(/\r?\n/)) { const m = /^\s*([A-Z][A-Z0-9_]*)=(.*)$/.exec(l); if (m && /[&;|<>()\s$`]/.test(m[2].trim()) && !/^(".*"|'.*')$/.test(m[2].trim())) out.push(`${m[1]}: put the value in quotes`); }
  for (const [k, why] of Object.entries({ DATABASE_URL: 'the login of the schema owner', S3_BUCKET: '', AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: '', OFFSITE_S3_BUCKET: 'a copy at another provider is part of the backup', OFFSITE_AWS_ACCESS_KEY_ID: '', OFFSITE_AWS_SECRET_ACCESS_KEY: '',
    ALERT_WEBHOOK_URL: 'a night that failed is told to nobody', BACKUP_PING_URL: 'a backup that never ran is noticed by nobody' })) if (!env[k] || /^<.*>$|REPLACE_WITH/.test(env[k])) out.push(`${k}: missing${why ? ` (${why})` : ''}`);
  const db = url(env.DATABASE_URL), owner = url(staging.MIGRATION_DATABASE_URL), app = url(staging.DATABASE_URL);
  if (env.DATABASE_URL && !db) out.push('DATABASE_URL: not a valid URL');
  if (db) {
    if (db.searchParams.get('sslmode') !== 'verify-full') out.push('DATABASE_URL: must set sslmode=verify-full');
    if (db.searchParams.get('sslrootcert') === CA_PATH) out.push('DATABASE_URL: sslrootcert names the place inside the containers; the backup runs on the server and needs the place of the certificate there');
    if (app && db.username === app.username) out.push('DATABASE_URL: uses the login of the application, which may not read everything; the backup needs the schema owner');
    if (owner && (db.hostname !== owner.hostname || db.pathname !== owner.pathname)) out.push('DATABASE_URL: is not the database of the staging settings');
  }
  if (env.S3_BUCKET && staging.S3_BUCKET && env.S3_BUCKET !== staging.S3_BUCKET) out.push('S3_BUCKET: is not the bucket of the staging settings');
  const there = (v) => url(v)?.hostname.split('.').slice(-2).join('.');
  if (env.OFFSITE_S3_BUCKET && (env.OFFSITE_S3_ENDPOINT ?? '') === (env.S3_ENDPOINT ?? '')) out.push('OFFSITE_S3_ENDPOINT: is the storage of the system itself; when that provider or account is lost, both copies are');
  else if (there(env.OFFSITE_S3_ENDPOINT) && there(env.OFFSITE_S3_ENDPOINT) === there(env.S3_ENDPOINT)) out.push('OFFSITE_S3_ENDPOINT: looks like the same provider as S3_ENDPOINT; the second copy belongs to another one');
  if (env.OFFSITE_AWS_ACCESS_KEY_ID && env.OFFSITE_AWS_ACCESS_KEY_ID === env.AWS_ACCESS_KEY_ID) out.push('OFFSITE_AWS_ACCESS_KEY_ID: the key of the system; the second copy needs a key of its own that cannot delete');
  for (const k of ['S3_ENDPOINT', 'OFFSITE_S3_ENDPOINT', 'ALERT_WEBHOOK_URL', 'BACKUP_PING_URL']) if (env[k] && !env[k].startsWith('https://')) out.push(`${k}: must be https`);
  if (env.KEEP_LOCAL_DAYS !== undefined && !/^[1-9]\d*$/.test(env.KEEP_LOCAL_DAYS)) out.push('KEEP_LOCAL_DAYS: a number of days, 1 or more; without the line nothing is removed');
  return out;
}

/** C.10.8: what is missing, still a placeholder of the template, or said twice in two ways. Every one of these was accepted before, and
 *  would have come to light after the start: no files, no alerts, a sign-in that leads nowhere, links in e-mails to another host. */
const NEEDED = ['TROPOS_IMAGE', 'OIDC_ISSUER', 'OIDC_JWKS_URL', 'OIDC_AUDIENCE', 'OIDC_CLIENT_ID', 'S3_ENDPOINT', 'S3_BUCKET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'ALERT_WEBHOOK_URL', 'HOST_OPERATIONS', 'HOST_ENERGY'];
function checkEnvComplete(env) {
  const out = [], own = ['DATABASE_URL', 'MIGRATION_DATABASE_URL', 'PG_CA_CERT', 'SESSION_SECRET', 'PAYMENT_WEBHOOK_SECRET']; // reported above with their own words
  const open = (v) => /<[^<>]*>|REPLACE_WITH/.test(v ?? '') && !/^[^<]*<[^\s<>@]+@[^\s<>@]+>$/.test(v), has = (k) => !!env[k] && !open(env[k]);
  for (const [k, v] of Object.entries(env)) if (open(v) && !own.includes(k)) out.push(`${k}: still a placeholder of the template; fill it in or remove the line`);
  for (const k of NEEDED) if (!env[k]) out.push(`${k}: missing`);
  for (const k of ['S3_ENDPOINT', 'ALERT_WEBHOOK_URL', 'ERROR_REPORT_URL', 'WEB_URL_OPERATIONS', 'WEB_URL_ENERGY', 'WEB_URL_TRANSITION']) if (has(k) && !env[k].startsWith('https://')) out.push(`${k}: must be https`);
  const products = ['OPERATIONS', 'ENERGY', 'TRANSITION', 'FIELD', 'EDGE'], hosts = products.filter((p) => has(`HOST_${p}`));
  for (const p of hosts) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(env[`HOST_${p}`])) out.push(`HOST_${p}: must be a host name only, without https:// and without a path`);
    if (has(`WEB_URL_${p}`) && env[`WEB_URL_${p}`].replace(/\/$/, '') !== `https://${env[`HOST_${p}`]}`) out.push(`WEB_URL_${p}: is not https:// and HOST_${p}; links in e-mails would lead to another place`);
    const twin = hosts.find((q) => q < p && env[`HOST_${q}`] === env[`HOST_${p}`]); if (twin) out.push(`HOST_${p}: the same host as HOST_${twin}`);
  }
  if (env.SESSION_SECRET && env.SESSION_SECRET === env.PAYMENT_WEBHOOK_SECRET && !open(env.SESSION_SECRET)) out.push('SESSION_SECRET and PAYMENT_WEBHOOK_SECRET: the same value; each needs its own');
  const password = (k) => { try { return new URL(env[k]).password; } catch { return ''; } };
  if (password('DATABASE_URL') && password('DATABASE_URL') === password('MIGRATION_DATABASE_URL')) out.push('DATABASE_URL: the same password as MIGRATION_DATABASE_URL; two logins with one password are not two');
  if (env.MAIL_PROVIDER === 'smtp') for (const k of ['SMTP_HOST', 'MAIL_FROM', 'WEB_URL_OPERATIONS', 'WEB_URL_ENERGY']) if (!env[k]) out.push(`${k}: missing, and MAIL_PROVIDER is smtp`);
  if (['live', 'on'].includes(env.CAP_TRANSITION_MRV) && !env.HOST_TRANSITION) out.push('HOST_TRANSITION: missing, and Transition is switched on (CAP_TRANSITION_MRV)');
  if (env.S3_SERVER_SIDE_ENCRYPTION && !['AES256', 'provider-default'].includes(env.S3_SERVER_SIDE_ENCRYPTION)) out.push('S3_SERVER_SIDE_ENCRYPTION: must be AES256, or provider-default when the provider confirms that it always encrypts');
  return out;
}

/** C.10.8: is what Docker would run what the env file says? Compose lets a variable of the operator's shell win over the file, so a
 *  forgotten AWS_ACCESS_KEY_ID or TROPOS_IMAGE silently replaces the reviewed value. Names the variable, never a value. */
export function checkEnvReached(env, cfg) {
  const out = new Set(), plain = (v) => String(v).replace(/\\n/g, '\n').trim();
  const from = { TROPOS_IMAGE: (s) => s.image, MIGRATION_DATABASE_URL: (s, n) => (n === 'migrate' ? s.environment?.DATABASE_URL : undefined), DATABASE_URL: (s, n) => (n === 'migrate' ? undefined : s.environment?.DATABASE_URL) };
  for (const [name, s] of Object.entries(cfg.services ?? {})) {
    if (!TROPOS.includes(name)) continue;
    for (const [k, v] of Object.entries(env)) {
      const got = from[k] ? from[k](s, name) : s.environment?.[k];
      if (k !== 'ENGINE' && got !== undefined && got !== null && plain(got) !== plain(v)) out.add(k); // ENGINE: on in the worker and off in the API, by the compose file
    }
  }
  return [...out].sort().map((k) => `${k}: the resolved configuration does not have the value of the env file. Either a variable of the same name in your shell wins over the file (unset it), or the compose file fixes the value on purpose, or the value holds a $ that Compose replaces (write $$)`);
}

if (startedDirectly(import.meta.url)) {
  const r = process.argv.indexOf('--resolved');
  // `yaml` is loaded only for YAML input, so --resolved (JSON) runs without installed dependencies (CI container job).
  const { parse } = r > 0 ? { parse: null } : await import('yaml');
  const read = (f) => parse(readFileSync(path.join(ROOT, f), 'utf8'), { merge: true });
  // C.11A: `-` reads the resolved configuration from the pipe. It has every secret in clear text and does not belong in a file.
  let resolved = null;
  if (r > 0) { const from = process.argv[r + 1]; try { resolved = JSON.parse(readFileSync(from === '-' ? 0 : from, 'utf8')); } catch { console.error('deployment configuration: the resolved configuration could not be read. Did `docker compose config` end with an error?'); process.exit(2); } }
  const problems = r > 0
    ? checkResolved(resolved, process.argv.includes('--rehearsal') ? 'rehearsal' : 'staging')
    : checkCompose(read('deploy/compose.staging.yml'), read('deploy/compose.dokploy.yml'));
  const i = process.argv.indexOf('--env'), b = process.argv.indexOf('--backup');
  let env = {};
  if (i > 0) {
    env = parseEnv(readFileSync(process.argv[i + 1], 'utf8'));
    problems.push(...checkEnv(env).map((p) => `env: ${p}`), ...checkEnvRead(env).map((p) => `env: ${p}`));
    if (r > 0) problems.push(...checkEnvReached(env, resolved).map((p) => `env: ${p}`));
  }
  if (b > 0) { const f = process.argv[b + 1]; problems.push(...checkBackup(readFileSync(f, 'utf8'), env, process.platform === 'win32' ? null : statSync(f).mode).map((p) => `backup: ${p}`)); }
  else if (i > 0) console.log('the settings of the nightly backup were not looked at: --backup <file> (docs/110 §6)');
  if (problems.length) { console.error(`deployment configuration: ${problems.length} problem(s)\n  - ${problems.join('\n  - ')}`); process.exit(1); }
  console.log('deployment configuration: ok');
}
