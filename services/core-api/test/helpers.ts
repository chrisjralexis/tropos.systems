import { expect } from 'vitest';
import { createApp } from '../src/http/app';
import { createChargingService } from '../src/services/charging';
import { buildDeps } from '../src/server';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { openDb, type Db } from '../src/db/db';
import type { Deps } from '../src/modules/common';
import { bodyProblemOf, problemsOf } from './openapi';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const T0 = new Date('2026-11-20T15:00:00Z');

export async function harness(env: Record<string, string> = {}) {
  let now = new Date(T0);
  // TEST_DATABASE_URL runs the suite against real PostgreSQL (CI); otherwise embedded PGlite.
  const pgUrl = process.env.TEST_DATABASE_URL;
  // C.9V VG-04: on PostgreSQL the schema owner (TEST_DATABASE_URL) migrates and seeds, then the application runs as a
  // separate runtime login that owns nothing — exactly as in staging and production.
  if (pgUrl) {
    const owner = await openDb({ DATABASE_URL: pgUrl });
    try {
      await owner.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
      await migrate(owner);
      await seed(owner, { now: T0, energyDays: 35 });
      await ensureTestRuntimeLogin(owner);
    } finally { await owner.close(); }
  }
  const deps: Deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on', RATE_LIMIT_PER_MIN: '10000', RATE_LIMIT_PER_USER_PER_MIN: '100000', OBJECT_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'tropos-objects-')), ...(pgUrl ? { DATABASE_URL: runtimeTestUrl(pgUrl) } : {}), ...env } as NodeJS.ProcessEnv, { now: () => new Date(now) });
  if (!pgUrl) {
    await migrate(deps.db);
    await seed(deps.db, { now: T0, energyDays: 35 });
  }
  const svc = createChargingService(deps);
  const app = createApp(deps, svc);
  const tokens = new Map<string, string>();
  const api = {
    deps,
    svc,
    /** For answers that are not JSON, such as a file. */
    app,
    advance(ms: number) { now = new Date(now.getTime() + ms); },
    async token(email: string) {
      if (!tokens.has(email)) {
        const r = await app.request('/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
        if (r.status !== 200) throw new Error(`login ${email}: ${r.status}`);
        tokens.set(email, ((await r.json()) as { token: string }).token);
      }
      return tokens.get(email)!;
    },
    async req(method: string, path: string, opts: { as?: string; body?: unknown; headers?: Record<string, string>; tenant?: string } = {}) {
      const headers: Record<string, string> = { ...(opts.headers ?? {}) };
      if (opts.as) headers.authorization = `Bearer ${await api.token(opts.as)}`;
      if (opts.tenant) headers['x-tropos-tenant'] = opts.tenant;
      if (opts.body !== undefined) headers['content-type'] = 'application/json';
      const r = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
      const text = await r.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      expect(problemsOf(method, path, r.status, json), `${method} ${path}: the answer and docs/api/openapi.yaml`).toEqual([]);
      expect(bodyProblemOf(method, path), `${method} ${path}`).toBeNull();
      return { status: r.status, json, headers: r.headers };
    },
    forget(email: string) { tokens.delete(email); },
    /** The schema owner's connection, for test set-up that needs DDL or roles (PGlite: the single connection). */
    async owner(): Promise<Db> {
      if (!pgUrl) return deps.db;
      ownerDb ??= await openDb({ DATABASE_URL: pgUrl });
      return ownerDb;
    },
    close: async () => { await deps.db.close(); await ownerDb?.close(); },
  };
  let ownerDb: Db | undefined;
  return api;
}

/** C.9V VG-04: the synthetic runtime login used by the PostgreSQL test suite (never a real credential). */
export const TEST_RUNTIME_LOGIN = 'tropos_test_runtime';
export function runtimeTestUrl(ownerUrl: string) {
  const u = new URL(ownerUrl); u.username = TEST_RUNTIME_LOGIN; u.password = 'synthetic-runtime-test-only';
  return u.toString();
}
/** Create the runtime login as an administrator would (deploy/managed-db-setup.sql block E). Idempotent. */
export async function ensureTestRuntimeLogin(owner: Db) {
  await owner.exec(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${TEST_RUNTIME_LOGIN}') THEN
    CREATE ROLE ${TEST_RUNTIME_LOGIN} LOGIN PASSWORD 'synthetic-runtime-test-only' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB; END IF; END $$;`);
  await owner.exec(`GRANT tropos_system TO ${TEST_RUNTIME_LOGIN}`);
  await owner.exec(`GRANT tropos_app TO ${TEST_RUNTIME_LOGIN} WITH INHERIT FALSE`);
}

export const U = {
  driver: 'driver.demo@example.invalid',
  fleetDriver: 'fleet.driver@example.invalid',
  fleetMgr: 'fleet.manager@example.invalid',
  operator: 'operator@example.invalid',
  greenOp: 'operator.green@example.invalid',
  host: 'host@example.invalid',
  ministry: 'ministry@example.invalid',
  energyMgr: 'energy.manager@example.invalid',
  reviewer: 'engineering.reviewer@example.invalid',
  harbour: 'facilities@example.invalid',
  tech: 'technician@example.invalid',
  admin: 'admin@example.invalid',
  admin2: 'admin2@example.invalid',
  orgAdmin: 'org.admin@example.invalid',
  shuttle: 'shuttle.driver@example.invalid',
  synth1: 'driver1@example.invalid',
};

/** A second, independent application instance (own pool, app and charging service) on the SAME PostgreSQL
 *  database as `h`, as when the API runs on several hosts. PostgreSQL only (PGlite has one connection). */
export async function secondInstance(h: Awaited<ReturnType<typeof harness>>) {
  const pgUrl = process.env.TEST_DATABASE_URL;
  if (!pgUrl) throw new Error('secondInstance needs TEST_DATABASE_URL');
  const deps: Deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on', RATE_LIMIT_PER_MIN: '10000', RATE_LIMIT_PER_USER_PER_MIN: '100000', OBJECT_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'tropos-objects-')), DATABASE_URL: runtimeTestUrl(pgUrl) } as NodeJS.ProcessEnv, { now: () => h.deps.now() });
  const svc = createChargingService(deps);
  const app = createApp(deps, svc);
  return {
    deps, svc,
    async req(method: string, p: string, opts: { as?: string; body?: unknown; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { ...(opts.headers ?? {}) };
      if (opts.as) headers.authorization = `Bearer ${await h.token(opts.as)}`;
      if (opts.body !== undefined) headers['content-type'] = 'application/json';
      const r = await app.request(p, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
      const text = await r.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      return { status: r.status, json };
    },
    close: () => deps.db.close(),
  };
}

/** C.9.6 §15.1: tests that need a fixture facility "planned" again clear its commissioning date the only way the
 *  database allows — an applied two-person correction in the same transaction. Never a bare UPDATE. */
export async function clearCommissioningForTest(h: Awaited<ReturnType<typeof harness>>, siteId: string) {
  await h.deps.db.sys(async (q) => {
    const s = (await q.query<any>('SELECT tenant_id, commissioned_on::text AS c, commissioning_basis AS b FROM energy_sites WHERE id=$1', [siteId])).rows[0];
    if (!s?.c) return;
    const id = `ecc_test_${siteId}_${Date.now()}`;
    await q.query(`INSERT INTO energy_commissioning_corrections (id, tenant_id, energy_site_id, kind, from_commissioned_on, from_basis, reason, status, requested_by, requested_at)
      VALUES ($1,$2,$3,'clear_commissioning_date',$4,$5,'Test fixture: treat this facility as planned for the workflow under test.','requested','usr_harbour',now())`, [id, s.tenant_id, siteId, s.c, s.b]);
    await q.query(`UPDATE energy_commissioning_corrections SET status='applied', decided_by='usr_energymgr', decided_at=now(), decision_note='test fixture', applied_txid=txid_current() WHERE id=$1`, [id]);
    await q.query('UPDATE energy_sites SET commissioned_on=NULL, commissioning_basis=NULL WHERE id=$1', [siteId]);
  });
}

/** C.9.6 §15.2: a legacy attestation sets no date until a second acceptor confirms it. Tests whose subject is not the
 *  attestation itself confirm the pending attestation as a fixture (a different user), then apply the date. */
export async function confirmLegacyForTest(h: Awaited<ReturnType<typeof harness>>, siteId: string) {
  await h.deps.db.sys(async (q) => {
    const l = (await q.query<any>(`SELECT id, attested_by, in_service_on::text AS d FROM energy_legacy_commissioning WHERE energy_site_id=$1 AND status='pending'`, [siteId])).rows[0];
    if (!l) throw new Error(`no pending legacy attestation for ${siteId}`);
    const by = l.attested_by === 'usr_harbour' ? 'usr_energymgr' : 'usr_harbour';
    await q.query(`UPDATE energy_legacy_commissioning SET status='confirmed', confirmed_by=$2, confirmed_at=now(), decision_note='test fixture confirmation' WHERE id=$1`, [l.id, by]);
    await q.query(`UPDATE energy_sites SET commissioned_on=$2, commissioning_basis='legacy_attested' WHERE id=$1`, [siteId, l.d]);
  });
}

/** C.9.6.3: approve a report revision as a reviewer does: open it, then approve the rendering opened (C963-04). */
export async function approveReport(h: Awaited<ReturnType<typeof harness>>, revisionId: string, as: string, extra: Record<string, unknown> = {}) {
  const doc = await h.req('GET', `/v1/energy/report-revisions/${revisionId}/document`, { as });
  const reviewedSha256 = doc.headers.get('x-report-material-sha256') ?? undefined;
  return h.req('POST', `/v1/energy/report-revisions/${revisionId}/decision`, { as, body: { decision: 'approved', ...(reviewedSha256 ? { reviewedSha256 } : {}), ...extra } });
}
/** C.9.6.3: acknowledge as a customer does: open the issued document, then accept or dispute that document (C963-07). */
export async function ackReport(h: Awaited<ReturnType<typeof harness>>, revisionId: string, as: string, status: 'accepted' | 'disputed', note?: string, format: 'html' | 'csv' = 'html') {
  const doc = await h.req('GET', `/v1/energy/report-revisions/${revisionId}/document?format=${format}`, { as });
  const artifactSha256 = doc.headers.get('x-report-artifact-sha256') ?? 'f'.repeat(64);
  return h.req('POST', `/v1/energy/report-revisions/${revisionId}/acknowledgements`, { as, body: { status, ...(note !== undefined ? { note } : {}), format, artifactSha256 } });
}

/**
 * C.9R RC-01: dispose of retained evidence as an evidence custodian, never as the application. On PostgreSQL this opens
 * a separate connection as a synthetic custodian login (a member of tropos_evidence_custodian, created for the test);
 * the application's own login is not a member. PGlite is single-user (superuser), so it calls the function directly.
 */
export async function disposeEvidenceAsCustodian(h: Awaited<ReturnType<typeof harness>>, a: { documentId: string; tenantId: string; reference?: string; reason?: string; requestedBy?: string; approvedBy?: string }) {
  const args = [a.documentId, a.tenantId, a.reference ?? 'SYNTHETIC-DISPOSAL-001', a.reason ?? 'SYNTHETIC reviewed disposal for the test', a.requestedBy ?? 'Synthetic requester', a.approvedBy ?? 'Synthetic approver'];
  const sql = 'SELECT tropos_dispose_evidence($1::text,$2::text,$3::text,$4::text,$5::text,$6::text) AS id';
  const pgUrl = process.env.TEST_DATABASE_URL;
  if (!pgUrl) return h.deps.db.sys(async (q) => (await q.query<{ id: string }>(sql, args)).rows[0]!.id);
  await (await h.owner()).exec(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_test_custodian') THEN CREATE ROLE tropos_test_custodian LOGIN PASSWORD 'synthetic-test-only'; END IF; END $$;`);
  await (await h.owner()).exec('GRANT tropos_evidence_custodian TO tropos_test_custodian');
  const pg = await import('pg');
  const u = new URL(pgUrl); u.username = 'tropos_test_custodian'; u.password = 'synthetic-test-only';
  const c = new pg.default.Client({ connectionString: u.toString() });
  await c.connect();
  try { return (await c.query(sql, args)).rows[0].id as string; } finally { await c.end(); }
}

/** Writes rows as a database can hold them that was filled before migration 0099 forbade negative energy: the rule is NOT VALID and leaves them as they are. */
export async function beforeNegativesWereRefused(h: { owner: () => Promise<{ exec: (sql: string) => Promise<unknown> }> }, sql: string): Promise<void> {
  const o = await h.owner(), rule = `ALTER TABLE energy_intervals ADD CONSTRAINT energy_intervals_not_negative CHECK (coalesce(least(generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, battery_charge_kwh, battery_discharge_kwh, poa_irradiation_kwh_m2), 0) >= 0) NOT VALID`;
  await o.exec(`ALTER TABLE energy_intervals DROP CONSTRAINT energy_intervals_not_negative`);
  try { await o.exec(sql); } finally { await o.exec(rule); }
}
