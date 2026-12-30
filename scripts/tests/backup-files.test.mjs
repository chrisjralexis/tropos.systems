// The copy of the stored files (scripts/objects-backup.sh, objects-restore.sh) with a list of the files that the database knows, as db-backup.sh writes it.
// No database is needed here; the whole way with a real one is scripts/backup-drill.mjs, in CI.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)), linux = process.platform === 'linux' ? {} : { skip: 'GNU find, tar and sha256sum: the server is Linux' };
const made = []; after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
const sha = (t) => createHash('sha256').update(t).digest('hex');
/** `stored`: the files that are there. `known`: what the database says ([key, text, state]), or null when there is no backup of it. */
function copy({ stored = {}, known = null, folder = true }) {
  const w = mkdtempSync(path.join(tmpdir(), 'tropos-files-')), dir = path.join(w, 'objects'), out = path.join(w, 'out'); made.push(w); mkdirSync(out); if (folder) mkdirSync(dir);
  for (const [k, text] of Object.entries(stored)) { mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); writeFileSync(path.join(dir, k), text); }
  if (known) writeFileSync(path.join(out, 'tropos-20260101T000000Z.dump.files'), known.map(([k, text, state = 'stored']) => `${state}\t${sha(text)}\t${k}\n`).join(''));
  const r = spawnSync('bash', [path.join(ROOT, 'scripts/objects-backup.sh'), out], { encoding: 'utf8', env: { PATH: process.env.PATH, OBJECT_STORAGE_DIR: dir } }), archive = readdirSync(out).find((f) => f.endsWith('.tar.gz'));
  const restore = (change = () => {}) => { change(path.join(out, archive)); const to = path.join(w, `back${Math.random()}`), b = spawnSync('bash', [path.join(ROOT, 'scripts/objects-restore.sh'), path.join(out, archive), to], { encoding: 'utf8', env: { PATH: process.env.PATH } }); return { ...b, has: (k) => existsSync(path.join(to, k)) && readFileSync(path.join(to, k), 'utf8') }; };
  return { ...r, archive, restore };
}
const A = 'ten_a/doc_1', B = 'ten_b/doc_2';

test('every file that the database knows is in the copy, and comes back', linux, () => {
  const r = copy({ stored: { [A]: 'one', [B]: 'two' }, known: [[A, 'one'], [B, 'two']] }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /every one of the 2 files that tropos-20260101T000000Z\.dump knows is in it\n$/);
  const b = r.restore(); assert.equal(b.status, 0, b.stderr); assert.deepEqual([b.has(A), b.has(B)], ['one', 'two']);
});
test('a file that is gone, or is not what was uploaded, is named; what is there is copied all the same', linux, () => {
  const gone = copy({ stored: { [A]: 'one' }, known: [[A, 'one'], [B, 'two']] }); assert.equal(gone.status, 3); assert.match(gone.stderr, /INCOMPLETE[^]*missing: ten_b\/doc_2/); assert.doesNotMatch(gone.stderr, /doc_1/); assert.equal(gone.restore().has(A), 'one');
  const other = copy({ stored: { [A]: 'one', [B]: 'three' }, known: [[A, 'one'], [B, 'two']] }); assert.equal(other.status, 3); assert.match(other.stderr, /not the file that was uploaded: ten_b\/doc_2/);
  const all = copy({ known: [[A, 'one']] }); assert.equal(all.status, 3, 'the storage is empty and should not be'); assert.match(all.stderr, /missing: ten_a\/doc_1/);
});
test('a file that waited for the malware check may have been refused since: it is told, and the night is good', linux, () => {
  const r = copy({ stored: { [A]: 'one' }, known: [[A, 'one'], [B, 'two', 'quarantined']] }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /waited for the malware check and is not there: ten_b\/doc_2/);
});
test('an installation that never stored a file can be copied and brought back, with or without its folder', linux, () => {
  for (const folder of [true, false]) { const r = copy({ known: [], folder }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /\(0 objects\)/); const b = r.restore(); assert.equal(b.status, 0, b.stderr); }
});
test('a folder that is not there is an error as long as the database knows files, or nobody asked it', linux, () => {
  const some = copy({ known: [[A, 'one']], folder: false }); assert.equal(some.status, 1); assert.match(some.stderr, /does not exist, but the database knows 1 stored files/); assert.equal(some.archive, undefined);
  const none = copy({ folder: false }); assert.equal(none.status, 1); assert.match(none.stderr, /no list of a database backup/);
});
test('without a backup of the database the copy is made, and says that nothing was compared', linux, () => { const r = copy({ stored: { [A]: 'one' } }); assert.equal(r.status, 0); assert.match(r.stdout, /not compared with the database/); });
test('an archive that was cut off or altered is refused', linux, () => {
  const cut = copy({ stored: { [A]: 'one' }, known: [[A, 'one']] }).restore((f) => writeFileSync(f, readFileSync(f).subarray(0, 40))); assert.equal(cut.status, 1); assert.match(cut.stdout, /checksum mismatch/);
});
