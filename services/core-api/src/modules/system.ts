// What a deployment is: liveness, readiness (is the schema the one this build expects?), version, capabilities, plans and public registers.
import { readdir, readFile } from 'node:fs/promises';
import compat from '../../../../release/compatibility.json';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { MIGRATIONS_DIR } from '../db/migrate';
import type { Hono } from 'hono';
import { VENDORS, PLANS, EMISSION_FACTORS, ENERGY_CONTROL_ENABLED, CAPABILITIES, CAPABILITY_LABELS, INTEGRATION_CAPABILITIES } from '@tropos/shared';
import type { Deps, Env } from './common';
import { profileOf } from '../config';

/** Version of this build: package version + image/commit id (TROPOS_BUILD_SHA, set by the Docker build). */
export const VERSION = '1.0.0-rc.5';
/** C.9V VG-06: the committed compatibility manifest, bundled at build time (build identity stays in TROPOS_BUILD_SHA). */
const RELEASE = {
  ecosystem: compat.ecosystem.version, channel: compat.ecosystem.channel, apiContract: compat.api.contractVersion,
  schema: { expected: compat.database.head, minimumCompatible: compat.database.minimumCompatibleSchema },
  reportRenderer: compat.methodologies.reportRenderer,
};
export const BUILD = process.env.TROPOS_BUILD_SHA ?? 'dev';
/** C.9.3.5: the migrations this build ships, with the same SHA-256 the migrator records (read once). */
let shipped: { name: string; sum: string }[] | null | undefined;
async function buildMigrations(): Promise<{ name: string; sum: string }[] | null> {
  if (shipped !== undefined) return shipped;
  try {
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    shipped = await Promise.all(files.map(async (name) => ({ name, sum: createHash('sha256').update(await readFile(path.join(MIGRATIONS_DIR, name), 'utf8')).digest('hex') })));
  } catch { shipped = null; }
  return shipped;
}
async function latestMigration(): Promise<string | null> {
  return (await buildMigrations())?.at(-1)?.name ?? null;
}

/** Applied migrations newer than `expected` that do not declare compatibility with a build expecting `expected`. */
/** Applied migrations that a build of schema `expected` may not run against. Every image since 1.0.0-rc.1 asks the same question. */
export async function incompatibleNewer(deps: Pick<Deps, 'db'>, expected: string): Promise<string[]> {
  const newer = (await deps.db.query<{ name: string }>('SELECT name FROM schema_migrations WHERE name > $1 ORDER BY name', [expected])).rows.map((r) => r.name);
  let compat = new Map<string, string>();
  try {
    compat = new Map((await deps.db.query<{ name: string; min_app_schema: string }>('SELECT name, min_app_schema FROM schema_compat WHERE name > $1', [expected])).rows.map((r) => [r.name, r.min_app_schema]));
  } catch { /* no compatibility table: nothing is declared, so everything newer blocks */ }
  return newer.filter((n) => { const min = compat.get(n); return !min || min > expected; });
}

export function registerSystem(app: Hono<Env>, deps: Deps) {
  app.get('/healthz', (c) => c.json({ status: 'ok' }));
  app.get('/readyz', async (c) => {
    if (deps.heartbeat.draining) return c.json({ status: 'not_ready', reason: 'shutting down' }, 503);
    try {
      await deps.db.query('SELECT 1');
      // Ready when the schema is exactly the version this build expects. A database AHEAD of the build (the previous image
      // redeployed after a migration) is ready only if EVERY newer applied migration declares, in schema_compat, that
      // this build's schema may run against it (C.9.2.4; replaces C.9.1 RB-01's "newer is fine"). Undeclared or
      // incompatible ⇒ not ready, fail closed: that rollback needs the backup-restore path (docs/42). Behind ⇒ not ready.
      const rows = (await deps.db.query<{ name: string; checksum: string | null }>('SELECT name, checksum FROM schema_migrations ORDER BY name')).rows;
      const applied = rows.at(-1)?.name ?? null;
      const expected = await latestMigration();
      // C.9.3.5: EVERY migration this build ships must be applied (not only the newest), with the content this build
      // ships (same SHA-256). A gap (a skipped or removed earlier migration) or an edited migration is not ready.
      const have = new Map(rows.map((r) => [r.name, r.checksum]));
      const files = (await buildMigrations()) ?? [];
      const missing = files.filter((f) => !have.has(f.name)).map((f) => f.name);
      if (expected && (applied === null || applied < expected)) return c.json({ status: 'not_ready', reason: 'database not migrated', applied, expected, missing }, 503);
      if (missing.length) return c.json({ status: 'not_ready', reason: 'database is missing migrations this build requires', applied, expected, missing }, 503);
      const altered = files.filter((f) => have.get(f.name) != null && have.get(f.name) !== f.sum).map((f) => f.name);
      if (altered.length) return c.json({ status: 'not_ready', reason: 'applied migrations differ from the ones this build ships (checksum mismatch)', altered }, 503);
      // Ready means that the platform administrators can work in it: with 503 a balancer would keep them out as well. Whether it is open to all is said beside it.
      deps.recovery.forget();
      const waiting = await deps.recovery.waiting();
      if (waiting?.phase === 'restoring') return c.json({ status: 'not_ready', reason: 'the restoration of this database has not come to its end', recovery: true }, 503);
      const schemaAhead = Boolean(expected && applied && applied > expected);
      if (schemaAhead) {
        const blocking = await incompatibleNewer(deps, expected!);
        if (blocking.length) return c.json({ status: 'not_ready', reason: 'database schema is newer than this build and not declared compatible with it', applied, expected, blocking }, 503);
      }
      return c.json({ status: 'ready', db: deps.db.kind, schema: applied, build: BUILD, ...(waiting ? { recovery: true } : {}), ...(schemaAhead ? { schemaAhead, expected } : {}) });
    }
    catch { return c.json({ status: 'not_ready' }, 503); }
  });
  app.get('/v1/meta', (c) => c.json({
    service: 'tropos-core-api', version: VERSION, build: BUILD, release: RELEASE, environment: deps.cfg.TROPOS_ENV,
    database: deps.db.kind, authMode: deps.cfg.AUTH_MODE, profile: profileOf(deps.cfg),
    // Public sign-in configuration for authorization-code + PKCE clients (no secrets).
    auth: deps.cfg.AUTH_MODE === 'oidc' ? { issuer: deps.cfg.OIDC_ISSUER, clientId: deps.cfg.OIDC_CLIENT_ID ?? null, audience: deps.cfg.OIDC_AUDIENCE ?? null } : { devSignIn: true },
    simulation: { charging: deps.charging.simulated, payments: deps.payments.simulated, vehicleTelemetry: deps.cfg.CAPS.telematics === 'simulated', energyTelemetry: deps.cfg.CAPS.energy_monitoring === 'simulated' },
    energyControlEnabled: ENERGY_CONTROL_ENABLED,
    notice: profileOf(deps.cfg) === 'demo' ? 'Demo. Synthetic data only — no real chargers, payments, vehicles or energy systems are connected.'
      : profileOf(deps.cfg) === 'staging' ? 'Staging (closed beta). Invited users; chargers, payments and vendor data are simulated.' : 'Production.',
  }));
  app.get('/v1/integrations/vendors', (c) => c.json({ data: VENDORS }));
  app.get('/v1/plans', (c) => c.json({ data: PLANS }));
  // Capability discovery: what this deployment offers. Clients use it to label or hide unavailable features.
  app.get('/v1/capabilities', (c) => {
    const note = (m: string, integ: boolean) => (m === 'off' ? 'Not enabled in this deployment' : m === 'simulated' ? 'Simulated — synthetic data, no real equipment or money' : integ ? 'Live integration' : null);
    return c.json({
      environment: deps.cfg.TROPOS_ENV, deploymentProfile: deps.cfg.DEPLOYMENT_PROFILE,
      capabilities: Object.fromEntries(CAPABILITIES.map((k) => [k, { mode: deps.cfg.CAPS[k], label: CAPABILITY_LABELS[k], note: note(deps.cfg.CAPS[k], INTEGRATION_CAPABILITIES.includes(k)) }])),
    });
  });
  app.get('/v1/emission-factors', (c) => c.json({ data: EMISSION_FACTORS }));
}
