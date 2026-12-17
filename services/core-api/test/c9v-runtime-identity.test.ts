// C.9V VG-04: the API's runtime database login is separated from the schema owner (migration 0068).
// Structural checks run everywhere; the privilege checks need PostgreSQL (TEST_DATABASE_URL), where the harness already
// runs the application as the synthetic runtime login and migrates/seeds as the owner.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { harness, TEST_RUNTIME_LOGIN } from './helpers';
import { enforceRuntimeIdentity, inspectRuntimeIdentity } from '../src/db/identity';
import { migrate } from '../src/db/migrate';

const PG = !!process.env.TEST_DATABASE_URL;
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

describe('C.9V VG-04 · structure (every database)', () => {
  it('every table with row-level security has an explicit system_access policy for tropos_system', async () => {
    const missing = await sys<{ t: string }>(`SELECT c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND c.relrowsecurity
        AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname AND p.policyname = 'system_access'
                        AND p.roles @> ARRAY['tropos_system']::name[])`);
    expect(missing.map((r) => r.t)).toEqual([]);
  });

  it('functions restricted to the request role are callable by the system role; disposal stays custodian-only', async () => {
    const gaps = await sys<{ f: string }>(`SELECT p.oid::regprocedure::text f FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND has_function_privilege('tropos_app', p.oid, 'EXECUTE') AND NOT has_function_privilege('tropos_system', p.oid, 'EXECUTE')`);
    expect(gaps.map((r) => r.f)).toEqual([]);
    const [d] = await sys(`SELECT has_function_privilege('tropos_system', 'tropos_dispose_evidence(text,text,text,text,text,text)', 'EXECUTE') s,
      has_function_privilege('tropos_app', 'tropos_dispose_evidence(text,text,text,text,text,text)', 'EXECUTE') a`);
    expect(d).toEqual({ s: false, a: false });
  });

  it('the system role is append-only on audit and ledger, read-only on migration bookkeeping, and holds no DDL attributes', async () => {
    const [p] = await sys(`SELECT has_table_privilege('tropos_system','audit_events','UPDATE') au, has_table_privilege('tropos_system','audit_events','DELETE') ad,
      has_table_privilege('tropos_system','ledger_entries','DELETE') ld, has_table_privilege('tropos_system','schema_migrations','INSERT') mi,
      has_table_privilege('tropos_app','schema_migrations','UPDATE') am, has_table_privilege('tropos_system','evidence_disposals','INSERT') ei,
      has_table_privilege('tropos_system','schema_migrations','SELECT') ms,
      (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolcanlogin FROM pg_roles WHERE rolname='tropos_system') attrs`);
    expect(p).toEqual({ au: false, ad: false, ld: false, mi: false, am: false, ei: false, ms: true, attrs: false });
  });

  it('0068 declares itself additive against 0067 (a 0067 build connected as the owner is unaffected)', async () => {
    const [r] = await sys(`SELECT min_app_schema, kind FROM schema_compat WHERE name='0068_runtime_identity.sql'`);
    expect(r).toEqual({ min_app_schema: '0067_report_customer_notices.sql', kind: 'additive' });
  });
});

describe('C.9V VG-06 · build and release identity', () => {
  it('/v1/meta reports the ecosystem version, channel, API contract and the schema this build expects', async () => {
    const m = (await h.req('GET', '/v1/meta')).json;
    const compat = JSON.parse(readFileSync(new URL('../../../release/compatibility.json', import.meta.url), 'utf8'));
    expect(m.version).toBe(compat.components['core-api'].version);
    expect(m.release).toEqual({ ecosystem: compat.ecosystem.version, channel: compat.ecosystem.channel, apiContract: compat.api.contractVersion,
      schema: { expected: compat.database.head, minimumCompatible: compat.database.minimumCompatibleSchema }, reportRenderer: compat.methodologies.reportRenderer });
    const applied = await sys<{ n: string }>('SELECT max(name) n FROM schema_migrations');
    expect(applied[0]!.n).toBe(m.release.schema.expected);
  });
});

describe.runIf(PG)('C.9V VG-04 · the runtime login (PostgreSQL)', () => {
  it('is the separated runtime login: owns nothing, cannot create, is not a custodian; the owner is not', async () => {
    const id = await inspectRuntimeIdentity(h.deps.db);
    expect(id).toEqual({ login: TEST_RUNTIME_LOGIN, problems: [] });
    const owner = await inspectRuntimeIdentity(await h.owner());
    expect(owner!.problems.join('; ')).toMatch(/owns \d+ table/);
    expect(owner!.problems.join('; ')).toMatch(/CREATEROLE/);
  });

  it('staging and production refuse to start as the owner; the runtime login passes; development only reports', async () => {
    await expect(enforceRuntimeIdentity(await h.owner(), 'production')).rejects.toThrow(/not separated from the schema owner/);
    await expect(enforceRuntimeIdentity(await h.owner(), 'staging')).rejects.toThrow(/MIGRATION_DATABASE_URL/);
    expect((await enforceRuntimeIdentity(await h.owner(), 'development'))!.problems.length).toBeGreaterThan(0);
    expect(await enforceRuntimeIdentity(h.deps.db, 'production')).toEqual({ login: TEST_RUNTIME_LOGIN, problems: [] });
  });

  it.each([
    ['create a table', 'CREATE TABLE zz_runtime_probe (id int)', /permission denied for schema public/],
    ['alter a table', 'ALTER TABLE energy_sites ADD COLUMN zz int', /must be owner/],
    ['drop a table', 'DROP TABLE audit_events', /must be owner/],
    ['switch off row-level security', 'ALTER TABLE documents DISABLE ROW LEVEL SECURITY', /must be owner/],
    ['disable a guard trigger', 'ALTER TABLE documents DISABLE TRIGGER USER', /must be owner/],
    ['create a role', 'CREATE ROLE zz_runtime_probe', /permission denied to create role/],
    ['become the owner', 'SET ROLE tropos_owner', /permission denied to set role/],
    ['become an evidence custodian', 'SET ROLE tropos_evidence_custodian', /permission denied to set role/],
    ['rewrite migration history', `UPDATE schema_migrations SET checksum = 'x'`, /permission denied for table schema_migrations/],
    ['rewrite an audit row', `UPDATE audit_events SET action = 'x' WHERE id = (SELECT min(id) FROM audit_events)`, /permission denied for table audit_events/],
    ['dispose of evidence', `SELECT tropos_dispose_evidence('d','t','r','reason long enough','a','b')`, /permission denied for function/],
  ])('cannot %s', async (_label, sql, re) => {
    await expect(sys(sql)).rejects.toThrow(re);
  });

  it('cannot grant privileges: PostgreSQL only warns, and the access list is unchanged', async () => {
    const acl = async () => (await sys<{ a: string }>(`SELECT relacl::text a FROM pg_class WHERE relname = 'energy_sites' AND relnamespace = 'public'::regnamespace`))[0]!.a;
    const before = await acl();
    await sys('GRANT ALL ON energy_sites TO PUBLIC').catch(() => {});
    expect(await acl()).toBe(before);
    expect(before).not.toMatch(/(^|[{,])=/); // no PUBLIC entry
  });

  it('request transactions still run under tenant isolation (the system policy does not apply after SET ROLE tropos_app)', async () => {
    const all = (await sys<{ n: number }>(`SELECT count(DISTINCT tenant_id)::int n FROM energy_sites`))[0]!.n;
    expect(all).toBeGreaterThan(1);
    const seen = await h.deps.db.tx({ tenantIds: ['ten_harbour'], userId: 'usr_harbour' }, async (q) => (await q.query<{ t: string }>('SELECT DISTINCT tenant_id t FROM energy_sites')).rows.map((r) => r.t));
    expect(seen).toEqual(['ten_harbour']);
    const none = await h.deps.db.tx({ tenantIds: [], userId: null }, async (q) => (await q.query<{ n: number }>('SELECT count(*)::int n FROM documents')).rows[0]!.n);
    expect(none).toBe(0);
  });

  it('migrate as the runtime login: an up-to-date schema is verified without DDL; a pending migration is refused', async () => {
    expect(await migrate(h.deps.db)).toEqual([]);
    const dir = mkdtempSync(path.join(tmpdir(), 'tropos-c9v-'));
    writeFileSync(path.join(dir, '9001_runtime_probe.sql'), 'CREATE TABLE zz_runtime_probe (id int);');
    await expect(migrate(h.deps.db, dir)).rejects.toThrow(/permission denied|must be owner/);
  });
});
