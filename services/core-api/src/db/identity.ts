// C.9V VG-04: the API's runtime database identity must not be the schema owner.
//
// The migrate job connects as the owner (MIGRATION_DATABASE_URL in the compose files); the API and worker connect as a
// separate runtime login that is a member of tropos_system (system paths) and tropos_app (requests), owns nothing and
// cannot create objects, bypass row-level security, create roles or use the evidence-disposal exception.
// database/migrations/0068_runtime_identity.sql and deploy/managed-db-setup.sql set this up.
import type { Db } from './db';

export interface RuntimeIdentity {
  login: string;
  /** Each entry is a reason the login is NOT a separated runtime identity. Empty = separated. */
  problems: string[];
}

/** Inspect the connected login. PGlite (embedded, demo/test only) has a single superuser and is reported as such. */
export async function inspectRuntimeIdentity(db: Db): Promise<RuntimeIdentity | null> {
  if (db.kind !== 'pg') return null;
  const r = (await db.query<{
    login: string; rolsuper: boolean; rolbypassrls: boolean; rolcreaterole: boolean; owned: number; owns_schema: boolean; owns_db: boolean;
    can_create: boolean; custodian: boolean; system: boolean; app: boolean; passing: string | null;
  }>(`SELECT current_user AS login, r.rolsuper, r.rolbypassrls, r.rolcreaterole,
       (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relowner = r.oid)::int AS owned,
       (SELECT nspowner = r.oid FROM pg_namespace WHERE nspname = 'public') AS owns_schema,
       (SELECT datdba = r.oid FROM pg_database WHERE datname = current_database()) AS owns_db,
       has_schema_privilege(current_user, 'public', 'CREATE') AS can_create,
       CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_evidence_custodian')
            THEN pg_has_role(current_user, 'tropos_evidence_custodian', 'USAGE') ELSE false END AS custodian,
       CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_system')
            THEN pg_has_role(current_user, 'tropos_system', 'USAGE') ELSE false END AS system,
       CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_app')
            THEN pg_has_role(current_user, 'tropos_app', 'SET') ELSE false END AS app,
       (SELECT string_agg(rolname, ', ' ORDER BY rolname) FROM pg_roles WHERE rolname IN ('tropos_app', 'tropos_system') AND (rolsuper OR rolbypassrls)) AS passing
     FROM pg_roles r WHERE r.rolname = current_user`)).rows[0]!;
  const p: string[] = [];
  if (r.rolsuper) p.push('is a superuser');
  if (r.rolbypassrls) p.push('has BYPASSRLS');
  if (r.rolcreaterole) p.push('has CREATEROLE');
  if (r.owned > 0) p.push(`owns ${r.owned} table(s)/sequence(s)/view(s) in public`);
  if (r.owns_schema) p.push('owns schema public');
  if (r.owns_db) p.push('owns the database');
  if (r.can_create) p.push('may CREATE in schema public');
  if (r.custodian) p.push('holds tropos_evidence_custodian');
  if (!r.system) p.push('is not a member of tropos_system (system paths would be denied)');
  if (!r.app) p.push('cannot SET ROLE tropos_app (request transactions would be denied)');
  // A request works as tropos_app, not as the login. Roles are in no backup and are made by hand on a new server, so theirs is asked as well (Stage 5).
  if (r.passing) p.push(`works as ${r.passing}, which may pass row-level security (superuser or BYPASSRLS)`);
  return { login: r.login, problems: p };
}

/**
 * Staging and production refuse to serve as the owner (or any login with owner-like authority). Development, test and
 * demo report but continue, because their embedded or throwaway databases intentionally use one login.
 */
export async function enforceRuntimeIdentity(db: Db, profile: string): Promise<RuntimeIdentity | null> {
  const id = await inspectRuntimeIdentity(db);
  if (!id || !id.problems.length) return id;
  if (profile === 'staging' || profile === 'production') {
    throw new Error(`runtime database login "${id.login}" is not separated from the schema owner: ${id.problems.join('; ')}. `
      + 'Connect the API and worker as the runtime login (deploy/managed-db-setup.sql) and run migrations with MIGRATION_DATABASE_URL.');
  }
  return id;
}
