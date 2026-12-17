#!/usr/bin/env node
// C.9V VG-04: create (or refresh) a RUNTIME login for the API and worker on a disposable or rehearsal database, the way
// an administrator does on managed PostgreSQL (deploy/managed-db-setup.sql block E). The connecting role must be able to
// create roles and hold ADMIN on tropos_app and tropos_system (true for the owner that ran the migrations with CREATEROLE).
//   node scripts/db-runtime-login.mjs <owner-url> [login] [password]   → prints the runtime URL (same host, db and TLS)
// Never use for a real deployment's credentials: the password here is supplied on the command line.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ident = (s) => { if (!/^[a-z_][a-z0-9_]{0,62}$/.test(s)) throw new Error(`invalid role name: ${s}`); return s; };

/** Returns the runtime URL. Idempotent. */
export async function ensureRuntimeLogin(ownerUrl, login = 'tropos_runtime', password) {
  if (!password || password.length < 12) throw new Error('a password of at least 12 characters is required');
  const pg = require('pg');
  const u = new URL(ownerUrl);
  const c = new pg.Client({ connectionString: ownerUrl });
  await c.connect();
  try {
    const role = ident(login);
    const quoted = `'${password.replace(/'/g, "''")}'`;
    const exists = (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])).rowCount > 0;
    // On an existing role only the password changes: PostgreSQL 16 refuses any SUPERUSER/BYPASSRLS clause (even NO…) from
    // a non-superuser. The attributes are then verified instead of re-set.
    if (exists) {
      await c.query(`ALTER ROLE ${role} LOGIN PASSWORD ${quoted}`);
      const r = (await c.query('SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = $1', [role])).rows[0];
      if (r.rolsuper || r.rolbypassrls || r.rolcreaterole || r.rolcreatedb) throw new Error(`existing role ${role} has superuser, BYPASSRLS, CREATEROLE or CREATEDB: not a runtime login`);
    } else await c.query(`CREATE ROLE ${role} LOGIN PASSWORD ${quoted} NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB`);
    await c.query(`GRANT tropos_system TO ${role}`);
    await c.query(`GRANT tropos_app TO ${role} WITH INHERIT FALSE`);
  } finally { await c.end(); }
  u.username = login; u.password = password;
  return u.toString();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [owner, login, password] = process.argv.slice(2);
  if (!owner) { console.error('usage: db-runtime-login.mjs <owner-url> [login] [password]'); process.exit(2); }
  console.log(await ensureRuntimeLogin(owner, login ?? 'tropos_runtime', password ?? (await import('node:crypto')).randomBytes(18).toString('hex')));
}
