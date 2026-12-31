#!/usr/bin/env node
// Backup → restore → verify drill covering database records AND uploaded files.
//   node scripts/backup-drill.mjs <source-db-url> <target-db-url (empty database)>
// Starts a sandbox API on the source database with local object storage, uploads documents through the API,
// then runs db-backup.sh + objects-backup.sh, restores both into fresh targets, and verifies with db-verify.sh
// and backup-verify.mjs. Synthetic data only.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';

const [src, dst] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: backup-drill.mjs <source-db-url> <target-db-url>'); process.exit(2); }
const work = mkdtempSync(path.join(tmpdir(), 'tropos-drill-'));
const objects = path.join(work, 'objects'), restored = path.join(work, 'objects-restored'), backups = path.join(work, 'backups');
const port = 4791, base = `http://127.0.0.1:${port}`;
const env = { ...process.env, TROPOS_ENV: 'development', DATABASE_URL: src, PORT: String(port), OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: objects, AUTO_SEED: 'on', MIGRATE_ON_START: 'on', ENGINE: 'off', LOG_LEVEL: 'warn', RATE_LIMIT_PER_MIN: '100000' };
const sh = (cmd, args, extra = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...extra } });
// Spawn tsx directly in its own process group so the whole server tree is stopped afterwards.
const api = spawn(path.resolve('node_modules/.bin/tsx'), ['src/server.ts'], { cwd: 'services/core-api', env, stdio: ['ignore', 'ignore', 'inherit'], detached: true });
try {
  for (let i = 0; i < 90; i++) { try { if ((await fetch(`${base}/readyz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
  const token = (await (await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'energy.manager@example.invalid' }) })).json()).token;
  const pdf = (n) => new TextEncoder().encode(`%PDF-1.4\n% Tropos backup drill document ${n}\n`);
  for (let n = 1; n <= 3; n++) {
    const r = await fetch(`${base}/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf', 'x-filename': `drill-${n}.pdf` }, body: pdf(n) });
    if (r.status !== 201) throw new Error(`upload ${n}: ${r.status} ${await r.text()}`);
  }
  console.log('uploaded 3 documents through the API');
} finally { try { process.kill(-api.pid, 'SIGTERM'); } catch { /* already gone */ } await new Promise((r) => setTimeout(r, 1500)); }
sh('scripts/db-backup.sh', [backups], { DATABASE_URL: src });
sh('scripts/objects-backup.sh', [backups], { OBJECT_STORAGE_DIR: objects });
const latest = (ext) => execFileSync('bash', ['-c', `ls -t ${backups}/*${ext} | head -1`]).toString().trim();
// Stage 5.1: a restoration that stops half-way leaves a database into which nobody is let; one that comes to its end leaves recovery mode.
const ask = async (url, text) => { const x = new pg.Client({ connectionString: url }); await x.connect(); try { return (await x.query(text)).rows ?? []; } finally { await x.end(); } };
const phase = async () => JSON.parse(((await ask(dst, `SELECT shobj_description(oid, 'pg_database') AS c FROM pg_database WHERE datname = current_database()`))[0].c ?? 'tropos-recovery {}').slice(16)).phase;
{
  const damaged = path.join(work, 'damaged.dump'), bytes = readFileSync(latest('.dump')); writeFileSync(damaged, bytes.fill(0, Math.floor(bytes.length * 0.97), Math.floor(bytes.length * 0.98)));
  copyFileSync(`${latest('.dump')}.manifest`, `${damaged}.manifest`); execFileSync('bash', ['-c', 'sha256sum damaged.dump > damaged.dump.sha256'], { cwd: work });
  const r = spawnSync('scripts/db-restore.sh', [damaged], { encoding: 'utf8', env: { ...process.env, TARGET_DATABASE_URL: dst } });
  if (!r.status || !/DID NOT COME TO ITS END/.test(r.stderr) || (await phase()) !== 'restoring') throw new Error(`a restoration that stopped half-way: status ${r.status}, phase ${await phase()}\n${r.stderr.slice(-600)}`);
  await ask(dst, 'DROP SCHEMA public CASCADE'); await ask(dst, 'CREATE SCHEMA public');
}
sh('scripts/db-restore.sh', [latest('.dump')], { TARGET_DATABASE_URL: dst });
if ((await phase()) !== 'recovery') throw new Error('the restored database is not in recovery mode');
sh('scripts/objects-restore.sh', [latest('.tar.gz'), restored]);
sh('scripts/db-verify.sh', [], { SOURCE_DATABASE_URL: src, TARGET_DATABASE_URL: dst });
sh('node', ['scripts/backup-verify.mjs', dst, restored]);
// C.10.8: and a copy that differs must be found, or "verified" means nothing. Stage 5: one difference of each kind, one after the other, each taken back.
const c = new pg.Client({ connectionString: dst }); await c.connect();
const one = async (text) => { const r = (await c.query(text)).rows[0]; if (!r) throw new Error(`nothing to try this with: ${text}`); return r; };
const manifest = `${latest('.dump')}.manifest`, refused = (cmd, args, extra) => { const r = spawnSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...extra } }); return r.status ? `${r.stdout}${r.stderr}` : null; };
const inPublic = `connamespace = 'public'::regnamespace`, name = (await one('SELECT id, name FROM tenants ORDER BY id LIMIT 1'));
const rule = await one(`SELECT conrelid::regclass::text AS t, quote_ident(conname) AS n, pg_get_constraintdef(oid) AS def, (SELECT quote_ident(attname) FROM pg_attribute WHERE attrelid = conrelid AND attnum = conkey[1]) AS col
  FROM pg_constraint WHERE ${inPublic} AND contype = 'c' AND cardinality(conkey) = 1 ORDER BY conname LIMIT 1`);
const trigger = await one(`SELECT tgrelid::regclass::text AS t, quote_ident(tgname) AS n FROM pg_trigger WHERE NOT tgisinternal ORDER BY tgname LIMIT 1`);
const policy = await one(`SELECT quote_ident(tablename) AS t, quote_ident(policyname) AS n, qual FROM pg_policies WHERE schemaname = 'public' AND qual IS NOT NULL AND qual <> 'true' ORDER BY 1, 2 LIMIT 1`);
const unique = await one(`SELECT i.indexrelid::regclass::text AS n, i.indrelid::regclass::text AS t, pg_get_indexdef(i.indexrelid) AS def, (SELECT string_agg(quote_ident(a.attname), ',') FROM pg_attribute a WHERE a.attrelid = i.indexrelid) AS cols
  FROM pg_index i JOIN pg_class x ON x.oid = i.indexrelid WHERE x.relnamespace = 'public'::regnamespace AND i.indisunique AND i.indexprs IS NULL AND i.indpred IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conindid = i.indexrelid) ORDER BY 1 LIMIT 1`);
const usual = await one(`SELECT c.relname AS t, a.attname AS n, pg_get_expr(d.adbin, d.adrelid) AS def FROM pg_attrdef d JOIN pg_class c ON c.oid = d.adrelid JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum WHERE c.relname = 'jobs' AND a.attname = 'state'`);
const counter = await one(`SELECT last_value, is_called FROM audit_events_id_seq`);
const DIFFERENCES = [
  ['one name', `UPDATE tenants SET name = name || ' x' WHERE id = '${name.id}'`, `UPDATE tenants SET name = '${name.name.replaceAll("'", "''")}' WHERE id = '${name.id}'`],
  ['a rule with the same name that allows everything', `ALTER TABLE ${rule.t} DROP CONSTRAINT ${rule.n}, ADD CONSTRAINT ${rule.n} CHECK (${rule.col} IS NULL OR ${rule.col} IS NOT NULL)`, `ALTER TABLE ${rule.t} DROP CONSTRAINT ${rule.n}, ADD CONSTRAINT ${rule.n} ${rule.def}`],
  ['a trigger that is switched off', `ALTER TABLE ${trigger.t} DISABLE TRIGGER ${trigger.n}`, `ALTER TABLE ${trigger.t} ENABLE TRIGGER ${trigger.n}`],
  ['a column that may be empty', 'ALTER TABLE tenants ALTER COLUMN name DROP NOT NULL', 'ALTER TABLE tenants ALTER COLUMN name SET NOT NULL'],
  ['a column without its default', `ALTER TABLE ${usual.t} ALTER COLUMN ${usual.n} DROP DEFAULT`, `ALTER TABLE ${usual.t} ALTER COLUMN ${usual.n} SET DEFAULT ${usual.def}`],
  ['an index with the same name that keeps nothing unique', `DROP INDEX ${unique.n}; CREATE UNIQUE INDEX ${unique.n} ON ${unique.t} (${unique.cols}) WHERE false`, `DROP INDEX ${unique.n}; ${unique.def}`],
  ['a policy that lets everybody through', `ALTER POLICY ${policy.n} ON ${policy.t} USING (true)`, `ALTER POLICY ${policy.n} ON ${policy.t} USING (${policy.qual})`],
  ['row-level security switched off', `ALTER TABLE ${policy.t} DISABLE ROW LEVEL SECURITY`, `ALTER TABLE ${policy.t} ENABLE ROW LEVEL SECURITY`],
  ['a right for everybody', 'GRANT SELECT ON users TO PUBLIC', 'REVOKE SELECT ON users FROM PUBLIC'],
  ['a right to one column', 'GRANT UPDATE (action) ON audit_events TO tropos_app', 'REVOKE UPDATE (action) ON audit_events FROM tropos_app'],
  ['a counter of ids that starts again', `SELECT setval('audit_events_id_seq', 1, false)`, `SELECT setval('audit_events_id_seq', ${counter.last_value}, ${counter.is_called})`],
];
const missed = [];
for (const [what, change, back] of DIFFERENCES) { await c.query(change); if (!refused('scripts/db-verify.sh', [manifest], { TARGET_DATABASE_URL: dst })?.includes('MISMATCH')) missed.push(what); await c.query(back); }
await c.end();
// A manifest that was cut off, or lost one line, must not pass for a complete one; and without a manifest nothing is restored unless somebody says so.
const lines = readFileSync(manifest, 'utf8').split('\n'), cut = path.join(work, 'cut.manifest');
for (const [what, rest] of [['a manifest that was cut off', lines.slice(0, 40)], ['a manifest that lost a line', lines.filter((l) => !l.startsWith('#functions\t'))]]) { writeFileSync(cut, rest.join('\n')); if (!refused('scripts/db-verify.sh', [cut], { TARGET_DATABASE_URL: dst })?.includes('not complete')) missed.push(what); }
copyFileSync(latest('.dump'), path.join(work, 'alone.dump')); if (!refused('scripts/db-restore.sh', [path.join(work, 'alone.dump')], { TARGET_DATABASE_URL: dst })?.includes('is not beside the backup')) missed.push('a dump without its manifest');
if (missed.length) throw new Error(`a copy was called verified in spite of: ${missed.join('; ')}`);
sh('scripts/db-verify.sh', [manifest], { TARGET_DATABASE_URL: dst }); // everything was taken back, so each was found for itself
console.log(`backup drill: database and files restored and verified; ${DIFFERENCES.length + 3} differences found, one of each kind`);
