// Stage 6A: the rehearsal refuses what it cannot do before it makes anything, and removes only what it made. The rehearsal itself is run by hand and in CI.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { missing, NOT_HERE, postgresFolder, reportText } from '../staging-rehearsal-local.mjs';
import { lacking } from '../staging-rehearsal.mjs';

const SCRIPT = fileURLToPath(new URL('../staging-rehearsal.mjs', import.meta.url)), skip = process.platform === 'win32';
test('without Docker: everything that is missing is said at once, with what to do', () => {
  const good = { pg: '/x', node: { level: 'ok' }, platform: 'linux', installed: true, command: () => true, free: 9e9 }; assert.deepEqual(missing(good), []);
  const all = missing({ pg: null, node: { level: 'fail', title: 'Node.js v18 is too old', fix: 'Install 22.' }, platform: 'win32', installed: false, command: () => false, free: 1e8 }); assert.equal(all.length, 9);
  for (const re of [/WSL2/, /too old/, /npm ci/, /PG_BIN/, /"openssl"/, /2 GB are needed/]) assert.match(all.join('\n'), re);
});
test('PostgreSQL: only a whole set of version 16 counts, and PG_BIN comes first', () => {
  const v = { '/a': '17.2', '/b': '16.10', '/c': '16.4' }, version = (p) => `postgres (PostgreSQL) ${v[path.dirname(p)]}`, env = { PATH: ['/a', '/b'].join(path.delimiter) }, has = (p) => Object.keys(v).includes(path.dirname(p));
  assert.equal(postgresFolder(env, has, version), '/b'); assert.equal(postgresFolder({ ...env, PG_BIN: '/c' }, has, version), '/c'); assert.equal(postgresFolder(env, (p) => has(p) && !p.endsWith('initdb'), version), null);
});
test('the report says what it is not, whatever the results', () => {
  const md = reportText({ commit: 'abc', at: 'now', seconds: 1, checks: [{ part: '1', what: 'x', result: 'pass', seen: 'a|b' }] });
  assert.match(md, /SYNTHETIC/); assert.match(md, /not an acceptance of a staging system: hosted acceptance 0 of 19/); assert.match(md, /a\\\|b/); for (const x of NOT_HERE) assert.ok(md.includes(x));
});
test('with Docker: absent, silent and too old are told apart', () => {
  const says = (engine, compose = { status: 0 }) => lacking((a) => (a[0] === 'version' ? engine : compose)).join();
  assert.match(says({ error: new Error('ENOENT') }), /not installed/); assert.match(says({ status: 1 }), /service does not answer/); assert.match(says({ status: 0, stdout: '24.0.7\n' }), /25 or later/); assert.match(says({ status: 0, stdout: '28.0.1\n' }, { status: 1 }), /docker compose/); assert.equal(says({ status: 0, stdout: '28.0.1\n' }), '');
});
test('it ends with 2 and makes nothing when Docker does not answer; `down` leaves a foreign folder and a foreign network alone', { skip }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tropos-reh-test-')), own = path.join(dir, 'mine'), said = path.join(dir, 'said'); mkdirSync(own); writeFileSync(path.join(own, 'letter.txt'), 'x'); mkdirSync(path.join(dir, 'bin'));
  const docker = (body) => { writeFileSync(path.join(dir, 'bin/docker'), `#!/bin/sh\necho "$@" >> ${said}\n${body}\n`); chmodSync(path.join(dir, 'bin/docker'), 0o755); }, run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], { encoding: 'utf8', env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`, TROPOS_REHEARSAL_DIR: own } });
  try {
    docker('exit 1'); const no = run('all'); assert.equal(no.status, 2); assert.match(no.stderr, /Nothing was made/); assert.doesNotMatch(readFileSync(said, 'utf8'), /\b(run|up|create|build)\b/);
    docker('exit 0'); const down = run('down'); assert.equal(down.status, 0, down.stderr); assert.ok(existsSync(path.join(own, 'letter.txt'))); assert.match(down.stdout, /left as it is/); assert.doesNotMatch(readFileSync(said, 'utf8'), /network rm/);
    docker('[ "$1 $2" = "network ls" ] && echo abc123; exit 0'); run('down'); assert.match(readFileSync(said, 'utf8'), /network rm abc123/); // the one with our label
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
