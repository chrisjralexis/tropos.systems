// C.10.8: the staging acceptance keeps a rehearsal and a hosted system apart, and never writes a secret into its evidence.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { exposure, markdown, parseVerify, readManual, record, summary, TESTS } from '../staging-acceptance.mjs';
import { overlayDifferences } from '../staging-rehearsal.mjs';

const pass = { status: 'pass', actual: 'seen' }, hosted = { klass: 'hosted', profiles: [] }, rehearsal = { klass: 'rehearsal', profiles: ['field'], commit: 'c', image: 'sha256:i' };
const T = (id) => TESTS.find((t) => t.id === id);

test('the register is complete: S1 to S19, each with an expectation and with the reason why a rehearsal cannot accept it', () => {
  assert.deepEqual(TESTS.map((t) => t.id), Array.from({ length: 19 }, (_, i) => `S${i + 1}`));
  for (const t of TESTS) assert.ok(t.title && t.expected && t.blocked && typeof t.run === 'function', t.id);
  const doc = readFileSync('docs/80-dokploy-staging-package.md', 'utf8'); for (const t of TESTS) assert.match(doc, new RegExp(`\\| \\*{0,2}${t.id}\\*{0,2} \\|`), `${t.id} is missing in docs/80 §10`);
});
test('whatever the substitute did, the hosted result of a rehearsal is blocked, and nothing is accepted', () => {
  const rows = TESTS.map((t) => record(t, pass, rehearsal, { status: 'pass', actual: 'x', reviewer: 'y' })), s = summary(rows);
  assert.ok(rows.every((r) => r.hosted.status === 'blocked' && r.hosted.actual === T(r.id).blocked && r.rehearsal.status === 'pass'));
  assert.equal(s.accepted, false); assert.match(s.hosted, /^0 of 19 passed.*19 blocked$/); assert.match(s.rehearsal, /^19 of 19 passed/);
  const md = markdown(rows, rehearsal); assert.match(md, /The staging system is not accepted/); assert.match(md, /never an acceptance/); assert.doesNotMatch(md, /The owner decides on acceptance/);
});
test('hosted: where a person has to look, a pass of the program is not enough; and a person cannot overrule a failure', () => {
  assert.equal(record(T('S6'), pass, hosted).hosted.status, 'pass');
  assert.equal(record(T('S5'), pass, hosted).hosted.status, 'not_executed');
  const seen = { status: 'pass', actual: 'signed in with a passkey', reviewer: 'engineer', at: '2027-01-10T10:00:00Z' };
  assert.deepEqual(record(T('S5'), pass, hosted, seen).hosted, { status: 'pass', actual: 'signed in with a passkey (seen by engineer)' }); assert.equal(record(T('S5'), pass, hosted, seen).at, seen.at);
  assert.equal(record(T('S5'), { status: 'fail', actual: 'development sign-in is possible' }, hosted, seen).hosted.status, 'fail');
});
test('a result by hand needs the test, the state, what was seen and who saw it', () => {
  const ok = { id: 'S5', status: 'pass', actual: 'a', reviewer: 'b' }; assert.deepEqual(Object.keys(readManual([ok])), ['S5']);
  for (const bad of [{ ...ok, id: 'S99' }, { ...ok, status: 'ok' }, { ...ok, actual: '' }, { ...ok, reviewer: undefined }]) assert.throws(() => readManual([bad]), /manual result/);
});
test('a rehearsal and a hosted system cannot be mistaken for one another, and evidence with a secret is not written', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'acceptance-')), go = (args, env = {}) => spawnSync(process.execPath, ['scripts/staging-acceptance.mjs', '--out', dir, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } });
  try {
    for (const [k, d] of [['hosted', 'staging.example.invalid'], ['rehearsal', 'staging.tropos.test']]) { const r = go(['--class', k, '--domain', d]); assert.equal(r.status, 2); assert.match(r.stderr, /does not go with/); }
    assert.equal(go([]).status, 2);
    // No network: names under example.invalid never resolve, so every test ends as failed or not executed, quickly.
    const inside = path.join(dir, 'inside.json'), secret = 'postgres://tropos:hunter2@db.example.invalid/x';
    writeFileSync(inside, JSON.stringify({ settings: { ok: true, actual: secret } }));
    const leaked = go(['--class', 'rehearsal', '--domain', 'staging.example.invalid', '--inside', inside]); assert.equal(leaked.status, 1); assert.match(leaked.stderr, /contains a secret: not written/); assert.ok(!existsSync(path.join(dir, 'acceptance-rehearsal.json')));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('the overlay of a rehearsal may add a network and the trust in the throwaway authority, and nothing else', () => {
  const real = { services: { api: { image: 'i', environment: { A: '1' }, networks: { backend: null } }, operations: { image: 'i', environment: {}, networks: { edge: null } } } };
  const good = structuredClone(real); for (const s of Object.values(good.services)) { s.networks.outside = null; s.environment.NODE_EXTRA_CA_CERTS = '/run/secrets/pg-ca.crt'; }
  good.services.operations.secrets = [{ source: 'pg_ca', target: 'pg-ca.crt' }];
  assert.deepEqual(overlayDifferences(real, good), []);
  const bad = structuredClone(good); bad.services.api.environment.A = '2'; bad.services.operations.ports = ['80:80']; bad.services.extra = {}; delete bad.services.api.image;
  assert.deepEqual(overlayDifferences(real, bad), ['api.image', 'api.environment', 'operations.ports', 'service extra exists only in the rehearsal']);
});
test('the lines of `cli.mjs verify` are read with their area, name and reason', () => {
  assert.deepEqual(parseVerify('PASS  database  roles: owns nothing\nWARN  storage   deletion bound to a version: not verified: ask\nnoise\nFAIL  operations  test alert: HTTP 404\n'), [
    { status: 'pass', area: 'database', name: 'roles', detail: 'owns nothing' }, { status: 'warn', area: 'storage', name: 'deletion bound to a version', detail: 'not verified: ask' }, { status: 'fail', area: 'operations', name: 'test alert', detail: 'HTTP 404' }]);
});
test('a published port or a private service on the proxy\'s network is seen; nothing running is not a pass', () => {
  const c = (n, Ports = '', Networks = 'p_backend') => ({ Names: `p-${n}-1`, Ports, Networks }), ok = [c('api', '4000/tcp'), c('operations', '3000/tcp', 'dokploy-network,p_backend')];
  assert.equal(exposure(ok, 'p', 'dokploy-network').ok, true);
  assert.match(exposure([...ok, c('api-b', '0.0.0.0:4000->4000/tcp, [::]:4000->4000/tcp'), c('worker', '', 'dokploy-network')], 'p', 'dokploy-network').actual, /^api-b publishes .*; worker stands on the proxy's network$/);
  assert.equal(exposure([], 'p', 'dokploy-network').ok, false);
});
