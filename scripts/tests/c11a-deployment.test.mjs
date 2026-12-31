// C.11A (finding M04): what the instructions for a private staging must never say again, and the nightly backup with stand-ins for its programs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const docs = [...readdirSync(path.join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`), 'deploy/README.md', 'scripts/check-deploy.mjs'];

test('no instruction writes the resolved configuration, with every secret in clear text, into a file', () => {
  assert.deepEqual(docs.filter((f) => /config\s+--format json\s*>/.test(read(f)) || /resolved\.json/.test(read(f))), []);
});

test('no instruction puts a database password on a command line, and the set-up ends at its first error whoever calls it', () => {
  assert.deepEqual(docs.filter((f) => /-v (owner|runtime)_password=/.test(read(f))), []);
  assert.match(read('deploy/managed-db-setup.sql'), /^\\set ON_ERROR_STOP on$/m);
});

test('the resolved configuration is read from the pipe; nothing in it is an error, not a success', () => {
  const marker = ['shown', 'nowhere'].join('-');
  const run = (input) => spawnSync('node', ['scripts/check-deploy.mjs', '--resolved', '-'], { cwd: ROOT, input, encoding: 'utf8' });
  assert.equal(run('').status, 2); assert.match(run('').stderr, /could not be read/);
  const bad = run(JSON.stringify({ services: { api: { image: 'tropos:latest', environment: { SESSION_SECRET: marker } } } })); assert.equal(bad.status, 1); assert.ok(!(bad.stderr + bad.stdout).includes(marker));
});

/** The script beside stand-ins: db-backup.sh and objects-backup.sh write small files; `aws` copies into a folder; `curl` notes who was told. */
function night(change = () => {}, extra = '') {
  const w = mkdtempSync(path.join(tmpdir(), 'tropos-night-')), f = (...p) => path.join(w, ...p), sh = (name, text) => { writeFileSync(f(name), `#!/usr/bin/env bash\nset -eu\n${text}\n`); chmodSync(f(name), 0o755); };
  for (const d of ['scripts', 'bin', 'out', 'remote']) mkdirSync(f(d));
  for (const s of ['backup-nightly.sh', 'backup-tools.sh']) cpSync(path.join(ROOT, 'scripts', s), f('scripts', s));
  sh('scripts/db-backup.sh', 'for x in dump dump.files dump.manifest dump.sha256; do echo "db $x" > "$1/tropos-20260101T000000Z.$x"; done');
  sh('scripts/objects-backup.sh', 'for x in tar.gz tar.gz.sha256 manifest; do echo "files $x" > "$1/tropos-objects-20260101T000000Z.$x"; done');
  // Reads its input, as a program in a container does: the list of files must not be on it.
  sh('bin/aws', `cat > /dev/null; echo "$AWS_ACCESS_KEY_ID" >> ${f('keys')}; a=(); while [ $# -gt 0 ]; do case "$1" in --endpoint-url|--sse) shift ;; --*) ;; *) a+=("$1") ;; esac; shift; done; m() { case "$1" in s3://*) echo "${f('remote')}/$(echo "$1" | sed 's#s3://##; s#/#_#g')" ;; *) echo "$1" ;; esac; }; cp "$(m "\${a[2]}")" "$(m "\${a[3]}")"`);
  sh('bin/curl', `cat >> ${f('told')}; echo >> ${f('told')}`);
  writeFileSync(f('env'), `DATABASE_URL="postgres://synthetic"\nS3_BUCKET="live"\nAWS_ACCESS_KEY_ID="first"\nAWS_SECRET_ACCESS_KEY="x"\nOFFSITE_S3_ENDPOINT="https://elsewhere.example.invalid"\nOFFSITE_S3_BUCKET="copies"\nOFFSITE_AWS_ACCESS_KEY_ID="second"\nOFFSITE_AWS_SECRET_ACCESS_KEY="y"\nALERT_WEBHOOK_URL="https://alert.example.invalid"\nBACKUP_PING_URL="https://ping.example.invalid"\n${extra}`, { mode: 0o600 });
  writeFileSync(f('out/tropos-old.dump'), 'old'); utimesSync(f('out/tropos-old.dump'), new Date(0), new Date(0));
  change(w, sh);
  const r = spawnSync('bash', [f('scripts/backup-nightly.sh'), f('env'), f('out')], { encoding: 'utf8', input: '', env: { ...process.env, PATH: `${f('bin')}:${process.env.PATH}` } });
  const has = (p) => existsSync(f(p)), text = (p) => (has(p) ? readFileSync(f(p), 'utf8') : ''), out = { ...r, remote: readdirSync(f('remote')), told: text('told'), keys: text('keys'), old: has('out/tropos-old.dump') };
  rmSync(w, { recursive: true, force: true }); return out;
}
const linux = process.platform === 'linux' ? {} : { skip: 'GNU find, stat and flock: the server is Linux' };

test('a good night: seven files at the other provider with its own key, one sign of life, nothing removed unless asked', linux, () => {
  const r = night(); assert.equal(r.status, 0, r.stderr); assert.equal(r.remote.length, 7); assert.match(r.stdout, /complete: 7 files/);
  assert.deepEqual([...new Set(r.keys.trim().split('\n'))], ['second']); assert.match(r.told, /ping/); assert.doesNotMatch(r.told, /alert/); assert.equal(r.old, true);
  assert.equal(night(undefined, 'KEEP_LOCAL_DAYS="14"\n').old, false);
});
test('every bad night ends with an error and tells somebody once, and never removes an old copy', linux, () => {
  const bad = {
    'the database copy fails': (_w, sh) => sh('scripts/db-backup.sh', 'exit 1'),
    'the files are missing': (_w, sh) => sh('scripts/objects-backup.sh', 'true'),
    'the other provider refuses': (_w, sh) => sh('bin/aws', 'exit 1'),
    'the other provider returns something else': (w, sh) => sh('bin/aws', `cat > /dev/null; while [ $# -gt 1 ]; do last="$2"; shift; case "$last" in ${w}/*/.back) echo other > "$last" ;; esac; done`),
    'the second bucket is the first': (w) => writeFileSync(path.join(w, 'env'), readFileSync(path.join(w, 'env'), 'utf8').replace('OFFSITE_S3_ENDPOINT="https://elsewhere.example.invalid"\n', '').replace('"copies"', '"live"')),
  };
  for (const [what, change] of Object.entries(bad)) { const r = night(change, 'KEEP_LOCAL_DAYS="14"\n'); assert.notEqual(r.status, 0, what); assert.equal(r.told.match(/alert/g)?.length, 1, `${what}: ${r.told}`); assert.doesNotMatch(r.told, /ping/, what); assert.equal(r.old, true, what); assert.doesNotMatch(r.stdout, /complete/, what); }
});
test('a stored file that is gone: what is there reaches the other provider, and the night has failed all the same', linux, () => {
  const r = night((_w, sh) => sh('scripts/objects-backup.sh', 'for x in tar.gz tar.gz.sha256 manifest; do echo "files $x" > "$1/tropos-objects-20260101T000000Z.$x"; done; exit 3'), 'KEEP_LOCAL_DAYS="0"\n');
  assert.equal(r.status, 3); assert.equal(r.remote.length, 7); assert.equal(r.told.match(/alert/g)?.length, 1); assert.doesNotMatch(r.told, /ping/); assert.equal(r.old, true, 'an older copy may be the only one that has the file');
});
test('the storage of the files is away: the copy of the database reaches the other provider all the same, and the night has failed (Stage 5)', linux, () => {
  const r = night((_w, sh) => sh('scripts/objects-backup.sh', 'exit 1'), 'KEEP_LOCAL_DAYS="0"\n');
  assert.equal(r.status, 1); assert.deepEqual(r.remote.map((f) => f.replace(/^.*Z\./, '')).sort(), ['dump', 'dump.files', 'dump.manifest', 'dump.sha256']);
  assert.equal(r.told.match(/alert/g)?.length, 1); assert.doesNotMatch(r.told, /ping/); assert.equal(r.old, true);
});
test('settings that others can read are refused before anything is done', linux, () => {
  const r = night((w) => chmodSync(path.join(w, 'env'), 0o644)); assert.equal(r.status, 2); assert.equal(r.remote.length, 0); assert.match(r.stderr, /chmod 600/);
  // A path that does not exist said "chmod 600", which sent people the wrong way.
  const gone = night((w) => rmSync(path.join(w, 'env'))); assert.equal(gone.status, 2); assert.equal(gone.remote.length, 0); assert.match(gone.stderr, /not there/); assert.doesNotMatch(gone.stderr, /chmod/);
});
