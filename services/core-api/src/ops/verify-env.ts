// Deployment verification (Phase 6 WS2): proves that a real environment on REAP's accounts is wired correctly,
// without changing business data. Run inside the deployed image with the environment's own settings:
//   node services/core-api/dist/cli.mjs verify [--url https://<a web host>] [--send-test-alert]
// What it touches:
//  • database: read-only queries (role, TLS, RLS, migrations);
//  • identity provider: GET discovery document and JWKS;
//  • object storage: writes, reads back and deletes probe objects of its own under probe/ (no customer data);
//  • ClamAV: scans the standard EICAR test string (harmless by design) and a clean buffer;
//  • alerts: sends one test alert only with --send-test-alert;
//  • public URL: GET /healthz and /readyz, TLS certificate expiry, HSTS header.
// It never prints secrets. Exit code 1 if any required check fails.
import { randomUUID } from 'node:crypto';
import { inspectRuntimeIdentity } from '../db/identity';
import { connect as tlsConnect } from 'node:tls';
import { readdir } from 'node:fs/promises';
import type { Config } from '../config';
import { profileOf } from '../config';
import type { Db } from '../db/db';
import type { ObjectStore } from '../storage/objects';
import type { MalwareScanner } from '../storage/scanner';
import type { AlertSink } from '../obs/log';
import { MIGRATIONS_DIR } from '../db/migrate';
import { PRIVILEGED_ROLES } from '../auth/principal';

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'skip';
export interface Check { area: string; name: string; status: CheckStatus; detail: string }
export interface VerifyDeps {
  cfg: Config;
  db: Db;
  objects: ObjectStore;
  scanner: MalwareScanner;
  alerts?: AlertSink;
  fetch?: typeof fetch;
  /** TLS certificate lookup (injectable for tests). Returns the certificate's notAfter. */
  certExpiry?: (host: string, port: number) => Promise<Date>;
}
export interface VerifyOptions { url?: string; sendTestAlert?: boolean; now?: Date }

/** The EICAR anti-virus test string: every scanner reports it as infected; it is not malware. */
/** Connections that a deployment of two API copies and one worker needs at the most: a pool each, one more for `migrate`, `verify` or another command, two for
 *  the backup (psql and pg_dump in one snapshot) and one for a person who looks. No copy of the API is started before the one it replaces has ended. */
export const connectionsNeeded = (pool: number) => ({ running: 3 * pool, most: 4 * pool + 3 });

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export async function verifyEnvironment(d: VerifyDeps, o: VerifyOptions = {}): Promise<{ ok: boolean; checks: Check[] }> {
  const checks: Check[] = [];
  const add = (area: string, name: string, status: CheckStatus, detail: string) => checks.push({ area, name, status, detail });
  const strict = profileOf(d.cfg) !== 'demo'; // staging and production: problems are failures, not warnings
  const f = d.fetch ?? fetch;
  const now = o.now ?? new Date();

  // ── configuration (loadConfig already enforced the profile's guards before we got here) ──
  add('config', 'profile and guards', 'pass', `TROPOS_ENV=${d.cfg.TROPOS_ENV}, DEPLOYMENT_PROFILE=${d.cfg.DEPLOYMENT_PROFILE}, simulation ${d.cfg.SIMULATION}, synthetic in reports ${d.cfg.REPORTS_INCLUDE_SYNTHETIC}`);

  // ── database ──
  try {
    if (d.db.kind === 'pglite') add('database', 'engine', strict ? 'fail' : 'warn', 'embedded PGlite: development only; staging and production need managed PostgreSQL 16');
    else {
      const role = (await d.db.query<{ u: string; superuser: boolean; bypass: boolean; v: string }>(
        `SELECT current_user u, r.rolsuper superuser, r.rolbypassrls bypass, current_setting('server_version') v FROM pg_roles r WHERE r.rolname = current_user`)).rows[0]!;
      add('database', 'server', Number(role.v.split('.')[0]) >= 16 ? 'pass' : 'fail', `PostgreSQL ${role.v}`);
      add('database', 'application role', role.superuser || role.bypass ? 'fail' : 'pass',
        role.superuser || role.bypass ? `role ${role.u} is superuser or BYPASSRLS: row-level security would not apply` : `role ${role.u}: not superuser, no BYPASSRLS`);
      // C.9V VG-04: the runtime login must not be the schema owner (src/db/identity.ts).
      const id = await inspectRuntimeIdentity(d.db);
      if (id) add('database', 'runtime identity separated from owner', id.problems.length ? (strict ? 'fail' : 'warn') : 'pass',
        id.problems.length ? `login ${id.login}: ${id.problems.join('; ')}` : `login ${id.login}: owns nothing, cannot create objects, member of tropos_system and tropos_app, not a custodian`);
      // Stage 6A: small plans of managed databases allow few connections, and it was noticed under load for the first time.
      const c = (await d.db.query<{ most: number; kept: number; login: number }>(`SELECT current_setting('max_connections')::int AS most, current_setting('superuser_reserved_connections')::int + coalesce(current_setting('reserved_connections', true)::int, 0) AS kept,
        (SELECT rolconnlimit FROM pg_roles WHERE rolname = current_user) AS login`)).rows[0]!, need = connectionsNeeded(d.cfg.DB_POOL_MAX), free = c.most - c.kept;
      add('database', 'connections', free < need.running || (c.login >= 0 && c.login < need.running) ? (strict ? 'fail' : 'warn') : free < need.most || (c.login >= 0 && c.login < need.running + d.cfg.DB_POOL_MAX) ? 'warn' : 'pass',
        `the server allows ${free} (${c.most} less ${c.kept} that it keeps for itself)${c.login >= 0 ? `, this login ${c.login}` : ''}; two API copies and the worker use up to ${need.running}, with a migration and a backup ${need.most} (DB_POOL_MAX=${d.cfg.DB_POOL_MAX})`);
      const ssl = (await d.db.query<{ ssl: boolean | null }>(`SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()`)).rows[0]?.ssl;
      add('database', 'TLS to database', ssl ? 'pass' : strict ? 'fail' : 'warn', ssl ? 'connection encrypted' : 'connection NOT encrypted (use sslmode=require)');
    }
    const rls = (await d.db.query<{ n: number; total: number; asleep: string | null }>(`SELECT count(*) FILTER (WHERE c.relrowsecurity)::int n, count(*)::int total,
      string_agg(c.relname, ', ' ORDER BY c.relname) FILTER (WHERE NOT c.relrowsecurity AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.relname)) asleep
      FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='public' AND c.relkind='r'`)).rows[0]!;
    // Stage 5: one table with row-level security was enough for "pass". A policy on a table where it is switched off protects nothing.
    add('database', 'row-level security', rls.n > 0 && !rls.asleep ? 'pass' : 'fail', rls.asleep ? `switched off although there are policies: ${rls.asleep}` : `${rls.n} of ${rls.total} tables have RLS enabled`);
    const off = (await d.db.query<{ names: string | null }>(`SELECT string_agg(c.relname || '.' || t.tgname, ', ' ORDER BY c.relname, t.tgname) names FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='public' AND NOT t.tgisinternal AND t.tgenabled='D'`)).rows[0]!.names;
    add('database', 'protecting triggers', off ? 'fail' : 'pass', off ? `switched off: ${off}` : 'all switched on');
    const papers = (await d.db.query<{ n: number }>(`SELECT count(*)::int n FROM energy_report_revisions v WHERE v.issued_at IS NOT NULL AND (SELECT count(*) FROM energy_report_artifacts a WHERE a.revision_id=v.id) < 4`)).rows[0]!.n;
    add('database', 'issued reports', papers ? 'fail' : 'pass', papers ? `${papers} issued revision(s) without all their documents: they were lost, and Tropos does not make them again` : 'every issued revision has its documents');
    const files = (await readdir(MIGRATIONS_DIR)).filter((x) => /^\d{4}_.+\.sql$/.test(x));
    const applied = new Set((await d.db.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const pending = files.filter((x) => !applied.has(x));
    add('database', 'migrations', pending.length ? 'fail' : 'pass', pending.length ? `${pending.length} pending: ${pending.join(', ')} (run migrate after db:preflight and a backup)` : `${files.length} applied, none pending`);
    // C.10.8: what the database allows for a way back, before anybody needs it (docs/42). A closed facility narrows it (0096).
    const back = (await d.db.query<{ oldest: string; narrowed: boolean }>(`SELECT max(min_app_schema) AS oldest, bool_or(evidence LIKE '%Narrowed by 0096%') AS narrowed FROM schema_compat`)).rows[0];
    if (back?.oldest) add('database', 'oldest build that may be put back', 'pass', `one that knows ${back.oldest}${back.narrowed ? ': a facility has been closed, and an earlier build would show it as operating (docs/42)' : ''}`);
  } catch (e) { add('database', 'connection', 'fail', `cannot query the database: ${(e as Error).message}`); }

  // ── identity provider ──
  if (d.cfg.AUTH_MODE !== 'oidc') add('identity', 'OIDC', strict ? 'fail' : 'skip', `AUTH_MODE=${d.cfg.AUTH_MODE}`);
  else {
    try {
      const issuer = d.cfg.OIDC_ISSUER!.replace(/\/$/, '');
      const disc = await f(`${issuer}/.well-known/openid-configuration`);
      const doc = disc.ok ? await disc.json() as { issuer?: string; jwks_uri?: string } : null;
      add('identity', 'discovery document', doc && doc.issuer?.replace(/\/$/, '') === issuer ? 'pass' : 'fail', doc ? `issuer ${doc.issuer}` : `HTTP ${disc.status}`);
      const jw = await f(d.cfg.OIDC_JWKS_URL!);
      const keys = jw.ok ? ((await jw.json()) as { keys?: unknown[] }).keys ?? [] : [];
      add('identity', 'signing keys (JWKS)', keys.length ? 'pass' : 'fail', jw.ok ? `${keys.length} key(s)` : `HTTP ${jw.status}`);
      add('identity', 'MFA for privileged roles', 'warn', `cannot be verified from configuration: confirm in the IdP that users holding ${PRIVILEGED_ROLES.join(', ')} are enrolled in MFA (the API refuses those roles when the token's amr claim shows no second factor)`);
    } catch (e) { add('identity', 'reachability', 'fail', (e as Error).message); }
  }

  // ── object storage ──
  try {
    if (d.objects.kind === 'local') add('storage', 'object storage', strict ? 'fail' : 'warn', 'local disk: use S3-compatible storage (OBJECT_STORAGE=s3) outside development');
    const key = `probe/verify-${randomUUID().slice(0, 8)}`;
    const bytes = new TextEncoder().encode(`tropos deployment probe ${now.toISOString()}`);
    await d.objects.put(key, bytes, 'text/plain');
    const back = await d.objects.get(key);
    await d.objects.delete(key);
    const gone = (await d.objects.get(key)) == null;
    add('storage', 'write, read back, delete', back && Buffer.from(back.bytes).equals(Buffer.from(bytes)) && gone ? 'pass' : 'fail', `${d.objects.kind} store: one probe object (${key})${gone ? '' : ' was NOT deleted'}`);
    // C.10.8: "S3-compatible" says little. What Tropos relies on is tried before anybody relies on it.
    if (d.objects.examine) {
      const s = await d.objects.examine(`probe/verify-${randomUUID().slice(0, 8)}`);
      add('storage', 'encryption at rest', s.encryptionAccepted === null ? 'warn' : 'pass', s.encryptionAccepted === null ? 'not asked for (S3_SERVER_SIDE_ENCRYPTION=provider-default): confirm in the provider\'s documentation that everything is encrypted without being asked' : 'the provider accepts the request for AES256 with each file');
      add('storage', 'private bucket', s.privateRead ? 'pass' : 'fail', s.privateRead ? 'without a signature a file cannot be read' : 'a file can be read WITHOUT a signature: make the bucket private before anything is stored in it');
      add('storage', 'earlier versions are kept', s.versioning === 'on' ? 'pass' : s.versioning === 'off' && strict ? 'fail' : 'warn', s.versioning === 'on' ? 'versioning is on' : s.versioning === 'off' ? 'versioning is OFF: an overwritten or deleted file cannot be brought back' : 'our key may not ask: look in the provider\'s console');
      const set = d.cfg.S3_CONDITIONAL_DELETE === 'if-match';
      add('storage', 'deletion bound to a version', s.conditionalDelete ? 'pass' : set ? 'fail' : 'warn', s.conditionalDelete ? `a deletion that names another version is refused${set ? '' : ' (S3_CONDITIONAL_DELETE=if-match may be set, OA-C961-02)'}` : 'the provider deletes whatever version is there: S3_CONDITIONAL_DELETE has to stay unverified');
    }
  } catch (e) { add('storage', 'write, read back, delete', 'fail', (e as Error).message); }

  // ── upload scanning ──
  if (d.scanner.kind === 'none') add('scanning', 'ClamAV', strict ? 'fail' : 'skip', 'UPLOAD_SCANNER=none (production refuses this)');
  else {
    const bad = await d.scanner.scan(new TextEncoder().encode(EICAR));
    const good = await d.scanner.scan(new TextEncoder().encode('tropos clean probe'));
    const ok = bad.verdict === 'infected' && good.verdict === 'clean';
    add('scanning', 'ClamAV detects EICAR, passes clean data', ok ? 'pass' : 'fail', `EICAR → ${bad.verdict}${'detail' in bad ? ` (${bad.detail})` : ''}; clean → ${good.verdict}`);
  }

  // ── error reporting and alerts ──
  add('monitoring', 'error reporting', d.cfg.ERROR_REPORT_URL ? 'pass' : strict ? 'fail' : 'skip', d.cfg.ERROR_REPORT_URL ? 'ERROR_REPORT_URL configured' : 'ERROR_REPORT_URL not set: errors are only logged');
  add('monitoring', 'alerts', d.cfg.ALERT_WEBHOOK_URL ? 'pass' : strict ? 'fail' : 'skip', d.cfg.ALERT_WEBHOOK_URL ? 'ALERT_WEBHOOK_URL configured' : 'ALERT_WEBHOOK_URL not set: alerts are only logged');
  if (o.sendTestAlert && d.alerts) {
    d.alerts.alert('deployment.verify', `Tropos deployment verification test alert (${d.cfg.TROPOS_ENV}, ${now.toISOString()})`);
    const lost = (await d.alerts.settled?.()) ?? []; // until C.10.8 the program ended before the message had left
    if (d.cfg.ALERT_WEBHOOK_URL) add('monitoring', 'test alert', lost.length ? 'fail' : 'pass', lost.length ? `not accepted by the destination (${lost[0]!.reason})` : 'accepted by the destination: confirm that a person saw it');
  }

  // ── public endpoint ──
  if (!o.url) add('endpoint', 'public URL', strict ? 'warn' : 'skip', 'pass --url https://<a web host, e.g. Operations> to check health, readiness through it, TLS and HSTS');
  else {
    try {
      const u = new URL(o.url);
      if (u.protocol !== 'https:') add('endpoint', 'HTTPS', strict ? 'fail' : 'warn', `${u.origin} is not HTTPS`);
      const hz = await f(new URL('/healthz', u).toString());
      add('endpoint', '/healthz', hz.ok ? 'pass' : 'fail', `HTTP ${hz.status}`);
      // C.10.8: the API has no public address, so the URL is a web host. That answers /readyz with its own page and 200,
      // which says nothing about the API: only the API's own answer counts, and it comes through /api.
      const answer = async (path: string) => { const r = await f(new URL(path, u).toString()); return { code: r.status, state: await r.json().then((j) => (j as { status?: string } | null)?.status, () => undefined) }; };
      let path = '/api/readyz', rz = await answer(path); if (rz.state === undefined) { const direct = await answer('/readyz'); if (direct.state !== undefined) { path = '/readyz'; rz = direct; } }
      add('endpoint', 'readiness of the API', rz.code === 200 && rz.state === 'ready' ? 'pass' : 'fail', `${path}: HTTP ${rz.code}, ${rz.state ?? 'not an answer of the API'}`);
      if (u.protocol === 'https:') {
        add('endpoint', 'HSTS', hz.headers.get('strict-transport-security') ? 'pass' : 'warn', hz.headers.get('strict-transport-security') ?? 'no Strict-Transport-Security header (set it at the load balancer)');
        const exp = await (d.certExpiry ?? certExpiry)(u.hostname, Number(u.port || 443));
        const days = Math.floor((exp.getTime() - now.getTime()) / 86_400_000);
        add('endpoint', 'TLS certificate', days > 14 ? 'pass' : days > 0 ? 'warn' : 'fail', `expires ${exp.toISOString().slice(0, 10)} (${days} days)`);
      }
    } catch (e) { add('endpoint', 'reachability', 'fail', (e as Error).message); }
  }
  return { ok: !checks.some((c) => c.status === 'fail'), checks };
}

function certExpiry(host: string, port: number): Promise<Date> {
  return new Promise((resolve, reject) => {
    const s = tlsConnect({ host, port, servername: host, timeout: 10_000 }, () => { const c = s.getPeerCertificate(); s.end(); resolve(new Date(c.valid_to)); });
    s.on('error', reject); s.on('timeout', () => { s.destroy(); reject(new Error('TLS timeout')); });
  });
}

export function formatChecks(checks: Check[]): string {
  const mark: Record<CheckStatus, string> = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', skip: 'SKIP' };
  return checks.map((c) => `${mark[c.status]}  ${c.area.padEnd(10)} ${c.name}: ${c.detail}`).join('\n');
}
