// Stage 5.1C: before a backup or a restoration writes anything, the versions, the programs, the rights and the places are checked, and nothing confidential is said.
// The programs of PostgreSQL are stand-ins that give a version and an answer, so other versions can be tried without having them. With the real ones: backup-drill.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), linux = process.platform === 'linux' ? {} : { skip: 'the server is Linux' };
const made = []; after(() => { for (const d of made) { chmodSync(path.join(d, 'shut'), 0o700); rmSync(d, { recursive: true, force: true }); } });
const PASSWORD = ['not', 'to', 'be', 'shown'].join('-'), URL_ = `postgres://tropos_owner:${PASSWORD}@db.example.invalid:5432/tropos`;
const PROGRAMS = ['bash', 'sh', 'awk', 'sed', 'grep', 'sha256sum', 'cut', 'tail', 'head', 'sort', 'find', 'mkdir', 'mktemp', 'rm', 'df', 'date', 'dirname', 'basename', 'tr', 'cat', 'diff', 'printf', 'node', 'npx', 'env', 'touch', 'du', 'id'];
/** Runs a script where only the stand-ins and the usual programs exist. `row` is what the server answers, without its version; `said` is an error of psql instead. */
function run(script, args, { version = {}, server = 16, row = 't|0|1000', said, list, without = [], env = {}, wrote } = {}) {
  const w = mkdtempSync(path.join(tmpdir(), 'tropos-compat-')), bin = path.join(w, 'bin'), log = path.join(w, 'log'); made.push(w); mkdirSync(bin); mkdirSync(path.join(w, 'shut'));
  for (const p of PROGRAMS) if (!without.includes(p)) { const at = ['/usr/bin', '/bin', path.dirname(process.execPath)].map((d) => path.join(d, p)).find(existsSync); if (at) symlinkSync(at, path.join(bin, p)); }
  const fake = (name, body) => { if (without.includes(name)) return; writeFileSync(path.join(bin, name), `#!/bin/sh\n[ "$1" = --version ] && { echo "${name} (PostgreSQL) ${version[name] ?? '16.4'} (Synthetic)"; exit 0; }\necho "${name}" >> "${log}"\n${body}\n`, { mode: 0o755 }); };
  fake('psql', said ? `echo '${said}' >&2; exit 2` : `case "$*" in *server_version_num*) echo '${server}|${row}' ;; *) exit 9 ;; esac`);
  fake('pg_dump', 'exit 9'); fake('pg_restore', list === undefined ? 'exit 9' : list === null ? `echo 'pg_restore: error: unsupported version (1.16) in file header' >&2; exit 1` : `cat <<'X'\n${list}\nX`);
  const r = spawnSync(path.join(bin, 'bash'), [path.join(ROOT, 'scripts', script), ...(typeof args === 'function' ? args(w) : args)], { encoding: 'utf8', cwd: w, env: { PATH: bin, HOME: w, TMPDIR: w, ...env } });
  const all = r.stdout + r.stderr;
  assert.ok(!all.includes(PASSWORD) && !/not-to-be|postgres:\/\//.test(all), `an address or a password was shown:\n${all}`);
  return { status: r.status, all, wrote: wrote?.(w), calls: existsSync(log) ? readFileSync(log, 'utf8') : '' };
}
const dumps = (w) => (existsSync(path.join(w, 'out')) ? readdirSync(path.join(w, 'out')) : []);
const backup = (o = {}) => run('db-backup.sh', (w) => [path.join(w, o.to ?? 'out')], { ...o, wrote: dumps, env: { DATABASE_URL: URL_, ...o.env } });
/** A backup file with its checksum and manifest; what is in it, `list` says. */
const LIST = (from = '16.4', by = '16.4') => `;     Dump Version: 1.15-0\n;     Dumped from database version: ${from}\n;     Dumped by pg_dump version: ${by}`;
const restore = (o = {}) => run('db-restore.sh', (w) => { const f = path.join(w, 'x.dump'); writeFileSync(f, 'x'); writeFileSync(`${f}.sha256`, `${createHash('sha256').update('x').digest('hex')}  x.dump\n`); writeFileSync(`${f}.manifest`, '#taken\t2026-01-01T00:00:00Z\t1\n'); return [f]; }, { row: 't|t|t', list: LIST(), ...o, env: { TARGET_DATABASE_URL: URL_, ...o.env } });
const says = (r, ...what) => { assert.equal(r.status, 2, r.all); assert.match(r.all, /CANNOT START: [^]*\n {2}why: [^]*\n {2}do: {2}/); assert.match(r.all, /Nothing was written/); for (const x of what) assert.match(r.all, x); };
const reachedTheWork = (r) => { assert.doesNotMatch(r.all, /CANNOT START/, r.all); assert.notEqual(r.status, 2); };

test('the supported version is the one of the image that CI and the runbooks use', () => {
  assert.match(readFileSync(path.join(ROOT, 'scripts/backup-tools.sh'), 'utf8'), /^PG_MAJOR=16 /m); assert.match(readFileSync(path.join(ROOT, 'deploy/backup.env.example'), 'utf8'), /PG_DOCKER_IMAGE="postgres:16"/);
});
test('with matching versions the work begins', linux, () => { const b = backup(); reachedTheWork(b); assert.match(b.calls, /psql\npsql/); reachedTheWork(restore()); });
test('a newer or older pg_dump or psql is refused before the backup: what, why, and what to do', linux, () => {
  for (const [program, v] of [['pg_dump', '17.2'], ['pg_dump', '15.8'], ['psql', '17.2'], ['pg_dump', '18beta1']]) {
    const r = backup({ version: { [program]: v } }); says(r, new RegExp(`${program} is of PostgreSQL ${v.slice(0, 2)}, and Tropos runs on PostgreSQL 16`), /postgresql-client-16.*PG_DOCKER_IMAGE=postgres:16/); assert.deepEqual(r.wrote, []);
  }
});
test('a pg_restore of another version is refused before the restoration', linux, () => says(restore({ version: { pg_restore: '17.2' } }), /pg_restore is of PostgreSQL 17/));
test('a server of another version is refused, older or newer', linux, () => {
  for (const server of [15, 17]) { says(backup({ server }), new RegExp(`the server is PostgreSQL ${server}, and Tropos supports PostgreSQL 16`)); says(restore({ server }), new RegExp(`the server is PostgreSQL ${server}`)); }
});
test('a backup that another version wrote is refused, also when it can be listed', linux, () => {
  says(restore({ list: LIST('17.2', '17.2') }), /made from PostgreSQL 17 with pg_dump 17/); says(restore({ list: LIST('16.4', '17.2') }), /from PostgreSQL 16 with pg_dump 17/);
  says(restore({ list: null }), /written by a newer pg_dump/); says(restore({ list: undefined }), /cannot be read as a backup/);
});
test('programs that are missing are all named at once', linux, () => {
  const r = backup({ without: ['pg_dump', 'psql', 'sha256sum'] }); says(r, /pg_dump is not there/, /psql is not there/, /"sha256sum" is not on this computer/, /3 problems/);
  says(restore({ without: ['pg_restore'] }), /pg_restore is not there/); says(restore({ without: ['npx'] }), /newer migrations could not be applied from here/);
  says(restore({ env: { TROPOS_IMAGE: 'x' } }), /TROPOS_IMAGE is set, but there is no docker here/); says(backup({ env: { PG_DOCKER_IMAGE: 'postgres:16' } }), /PG_DOCKER_IMAGE is set, but there is no docker here/);
});
test('an error of PostgreSQL is explained, and what it repeats of the address is never shown', linux, () => {
  const told = {
    [`psql: error: missing "=" after "${URL_}" in connection info string`]: /the reason is not repeated/,
    [`psql: error: invalid integer value "${PASSWORD}" for connection option "port"`]: /the reason is not repeated/,
    'psql: error: FATAL:  password authentication failed for user "tropos_owner"': /refused the login or its password/,
    'psql: error: could not translate host name "db.example.invalid" to address': /the name of the server is not known/,
    'psql: error: connection to server failed: Connection refused': /nothing answers at that address/,
    'psql: error: FATAL:  database "tropos" does not exist': /no database of that name/,
    'psql: error: SSL error: certificate verify failed': /sslmode and sslrootcert/,
  };
  for (const [said, what] of Object.entries(told)) { says(backup({ said }), /the database cannot be opened/, what); says(restore({ said }), what); }
});
test('a login without the rights, and a database that is not one of Tropos, are refused', linux, () => {
  says(backup({ row: 'f|0|1000' }), /not one of Tropos/); says(backup({ row: 't|3|1000' }), /may not read 3 of the tables/);
  says(restore({ row: 'f|t|t' }), /does not own the target database/); says(restore({ row: 't|f|t' }), /may not create anything/); says(restore({ row: 't|t|f' }), /roles of Tropos are not on this server/);
});
test('a place that cannot be written to, or is too small, is refused', linux, () => {
  says(backup({ row: 't|0|999999999999999' }), /not enough room/);
  says(run('db-backup.sh', (w) => { writeFileSync(path.join(w, 'a-file'), ''); return [path.join(w, 'a-file', 'out')]; }, { env: { DATABASE_URL: URL_ } }), /cannot be written to/);
});
test('a failed check of a backup tells somebody, like any other failure of it', linux, () => {
  const r = run('db-backup.sh', (w) => { writeFileSync(path.join(w, 'bin/curl'), `#!/bin/sh\ncat > "${w}/told"\n`, { mode: 0o755 }); return [path.join(w, 'out')]; }, { version: { pg_dump: '17.2' }, env: { DATABASE_URL: URL_, ALERT_WEBHOOK_URL: 'https://alert.example.invalid' }, wrote: (w) => existsSync(path.join(w, 'told')) });
  assert.equal(r.status, 2); assert.equal(r.wrote, true);
});
test('the list of what is missing says what it means when the old database cannot be read', linux, () => {
  const r = run('db-since.sh', (w) => { writeFileSync(path.join(w, 'm'), '#taken\t2026-01-01T00:00:00Z\t1\n'); return [path.join(w, 'm')]; }, { said: 'connection failed: Connection refused', env: { DATABASE_URL: URL_ } });
  says(r, /nobody can say what was done since 2026-01-01T00:00:00Z\. Every point then needs a person/);
});
test('recovery mode is written before the first row, no switch leaves it out, and a running system is not locked by accident', linux, () => {
  const text = readFileSync(path.join(ROOT, 'scripts/db-restore.sh'), 'utf8'), at = (x) => { const i = text.indexOf(x); assert.ok(i > 0, x); return i; };
  assert.ok(at('\nmark_recovery begin') < at("\npgtool sh -c 'pg_restore --no-owner")); assert.ok(at('\nrelease migrate') < at('\nmark_recovery open'));
  const r = run('db-recovery-mode.sh', [], { env: { TARGET_DATABASE_URL: URL_ } }); assert.equal(r.status, 2); assert.match(r.all, /--this-is-a-restored-copy/); assert.equal(r.calls, '');
});
test('the password is in no command line: the programs get it in the environment, decoded', linux, () => {
  const given = (url, more = {}) => {
    const r = spawnSync('bash', ['-c', '. scripts/backup-tools.sh; pgtool sh -c \'printf "%s\\n%s" "$DATABASE_URL" "${PGPASSWORD-none}"\'; printf "\\n%s" "$DATABASE_URL"'], { cwd: ROOT, encoding: 'utf8', env: { PATH: process.env.PATH, DATABASE_URL: url, ...more } });
    assert.equal(r.status, 0, r.stderr); const [address, password, after] = r.stdout.split('\n'); assert.equal(after, url, 'the setting of the script itself is not changed'); return [address, password];
  };
  const at = '127.0.0.1:5432/tropos?sslmode=verify-full';
  assert.deepEqual(given(`postgres://tropos_owner:plain-1@${at}`), [`postgres://tropos_owner@${at}`, 'plain-1']);
  assert.deepEqual(given(`postgresql://tropos_owner:a%2Fb%40c%25d%5Cn%3a@${at}`), [`postgresql://tropos_owner@${at}`, 'a/b@c%d\\n:']);
  assert.deepEqual(given(`postgres://tropos_owner:back\\x41@${at}`), [`postgres://tropos_owner@${at}`, 'back\\x41']);
  for (const wrong of ['50%', '%zz', '%4', 'a%00b']) assert.deepEqual(given(`postgres://tropos_owner:${wrong}@${at}`), [`postgres://tropos_owner:${wrong}@${at}`, 'none'], 'psql refuses it and says why');
  assert.deepEqual(given(`postgres://tropos_owner@${at}`, { PGPASSWORD: 'from outside' }), [`postgres://tropos_owner@${at}`, 'from outside']);
});
