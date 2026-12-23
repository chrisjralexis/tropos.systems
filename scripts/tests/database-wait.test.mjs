// C.10.9: a new PostgreSQL container first runs a server for its own set-up. For about a tenth of a second it answers on the local socket, then
// it is stopped and the real one starts. A wait that asked over the socket took the first for the second, and the next command found
// "the database system is shutting down" (CI of c58189d). The server of the set-up does not listen on TCP, so every wait asks there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const files = ['scripts', 'deploy'].flatMap((d) => readdirSync(path.join(ROOT, d), { recursive: true }).map((f) => path.join(d, String(f))))
  .filter((f) => /\.(mjs|sh|yml)$/.test(f) && !f.includes(`${path.sep}tests${path.sep}`));

test('every wait for a database asks over TCP', () => {
  const waits = files.flatMap((f) => readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter((l) => l.includes('pg_isready')).map((l) => ({ f, l: l.trim() })));
  assert.ok(waits.length >= 5, `found ${waits.length}: is this test looking in the right place?`);
  assert.deepEqual(waits.filter((w) => !/pg_isready[', ]+-h[', ]+127\.0\.0\.1/.test(w.l)), []);
});
