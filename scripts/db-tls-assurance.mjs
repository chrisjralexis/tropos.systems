#!/usr/bin/env node
// C.9.1.3B: database transport and role assurance. Run against a disposable PostgreSQL with TLS (CI: scripts/ci-postgres-tls.sh),
// or, read-only, against a new managed database before staging acceptance. It proves rather than assumes that:
//   1. the intended URL (sslmode=verify-full + the provider's CA) connects, and the session really is encrypted;
//   2. a missing CA, an untrusted CA and a wrong host name are each REFUSED (certificate and hostname verification);
//   3. the login role is not a superuser and does not bypass row-level security, and the request role tropos_app cannot log
//      in and does not bypass RLS either.
//   node scripts/db-tls-assurance.mjs "postgres://tropos_owner:…@host:port/db?sslmode=verify-full&sslrootcert=/path/ca.crt"
// Nothing is written to the database. Exit 1 on any failed check. Credentials are never printed.
import pg from 'pg';
import { parse } from 'pg-connection-string';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const url = process.argv[2];
if (!url) { console.error('usage: db-tls-assurance.mjs <postgres url with sslmode=verify-full&sslrootcert=…>'); process.exit(2); }
const u = new URL(url);
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); if (!ok) failed++; };
const base = parse(url);
const ca = u.searchParams.get('sslrootcert') ? readFileSync(u.searchParams.get('sslrootcert'), 'utf8') : undefined;
check('URL uses sslmode=verify-full', u.searchParams.get('sslmode') === 'verify-full');
check('URL does not opt into weaker libpq semantics', (u.searchParams.get('uselibpqcompat') ?? '') !== 'true');

async function attempt(ssl) {
  const c = new pg.Client({ host: base.host, port: Number(base.port ?? 5432), user: base.user, password: base.password, database: base.database, ssl, connectionTimeoutMillis: 8000 });
  try { await c.connect(); const r = await c.query('SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid()'); return { ok: true, row: r.rows[0], c }; }
  catch (e) { await c.end().catch(() => {}); return { ok: false, err: e.code ?? e.message }; }
}

// 1. The intended configuration, parsed exactly as the API does (connectionString).
{
  const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  try {
    await c.connect();
    const s = (await c.query('SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid()')).rows[0];
    check('intended URL connects over TLS', s?.ssl === true, s?.version ?? 'no TLS');
    const me = (await c.query(`SELECT current_user AS u, rolsuper, rolbypassrls, rolconnlimit FROM pg_roles WHERE rolname = current_user`)).rows[0];
    check('login role is not a superuser', me.rolsuper === false, me.u);
    check('login role does not bypass row-level security', me.rolbypassrls === false);
    console.log(`INFO  login role connection limit: ${me.rolconnlimit === -1 ? 'none (set one: deploy/managed-db-setup.sql)' : me.rolconnlimit}`);
    const app = (await c.query(`SELECT rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'tropos_app'`)).rows[0];
    if (app) {
      check('request role tropos_app cannot log in', app.rolcanlogin === false);
      check('request role tropos_app does not bypass RLS and is not a superuser', app.rolbypassrls === false && app.rolsuper === false);
    } else console.log('INFO  tropos_app not created yet (migrations create it)');
    const st = (await c.query(`SHOW statement_timeout`)).rows[0].statement_timeout;
    console.log(`INFO  statement_timeout for this session: ${st}`);
  } catch (e) { check('intended URL connects over TLS', false, e.code ?? e.message); }
  finally { await c.end().catch(() => {}); }
}

// 2. Negative cases: each must be refused by the client before any query runs.
const tls = { rejectUnauthorized: true };
const noCa = await attempt({ ...tls });
check('without the provider CA the connection is refused', !noCa.ok, noCa.ok ? 'CONNECTED (untrusted server accepted)' : noCa.err);
if (noCa.ok) await noCa.c.end();

const dir = mkdtempSync(path.join(tmpdir(), 'tropos-otherca-'));
execFileSync('openssl', ['req', '-x509', '-new', '-nodes', '-newkey', 'rsa:2048', '-days', '1', '-subj', '/CN=Tropos unrelated CA', '-keyout', path.join(dir, 'k'), '-out', path.join(dir, 'c')], { stdio: 'ignore' });
const other = await attempt({ ...tls, ca: readFileSync(path.join(dir, 'c'), 'utf8') });
check('a certificate from an untrusted CA is refused', !other.ok, other.ok ? 'CONNECTED' : other.err);
if (other.ok) await other.c.end();

// Host-name verification: reach the SAME server under an address its certificate does not name. (pg sets the TLS server
// name from the host, so a servername override would be ignored; the address itself must differ.) Override the probe
// address with TLS_ASSURANCE_OTHER_HOST; for host=localhost the probe is 127.0.0.1 (the CI certificate names only DNS:localhost).
if (ca) {
  const otherHost = process.env.TLS_ASSURANCE_OTHER_HOST ?? (base.host === 'localhost' ? '127.0.0.1' : '');
  if (!otherHost) console.log('SKIP  host-name check: set TLS_ASSURANCE_OTHER_HOST to another address of this server that its certificate does not name');
  else {
    const c = new pg.Client({ host: otherHost, port: Number(base.port ?? 5432), user: base.user, password: base.password, database: base.database, ssl: { ...tls, ca }, connectionTimeoutMillis: 8000 });
    try { await c.connect(); check(`a certificate that does not name ${otherHost} is refused (hostname verification)`, false, 'CONNECTED'); }
    catch (e) {
      const code = e.code ?? e.message;
      if (/ECONNREFUSED|EADDRNOTAVAIL|ENETUNREACH|EHOSTUNREACH|EAFNOSUPPORT/.test(String(code))) console.log(`SKIP  host-name check: ${otherHost} is not reachable (${code})`);
      else check(`a certificate that does not name ${otherHost} is refused (hostname verification)`, /ERR_TLS_CERT_ALTNAME_INVALID|altnames|Hostname\/IP does not match/.test(String(code) + String(e.message)), code);
    } finally { await c.end().catch(() => {}); }
  }
} else console.log('SKIP  host-name check: no sslrootcert in the URL (a public CA is in use)');

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall database transport and role checks passed');
process.exit(failed ? 1 : 0);
