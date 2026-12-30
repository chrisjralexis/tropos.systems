// The rehearsal invents people and data and writes a whole system into a database: what it must refuse is tested here. The rehearsal itself needs a real
// PostgreSQL and its tools; it is run by hand and its record is in docs/121.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { generationIn, refusal } from '../review-rehearsal.mjs';

const A = 'postgres://owner:x@127.0.0.1:5999/one', B = 'postgres://owner:x@127.0.0.1:5999/two', NONE = async () => 0, nowhere = path.join(os.tmpdir(), 'tropos-review-that-does-not-exist');

test('two empty databases of this computer and a new folder are accepted', async () => {
  assert.equal(await refusal(A, B, nowhere, NONE), null);
  assert.equal(await refusal(A.replace('127.0.0.1', 'localhost'), B.replace('127.0.0.1', '[::1]'), nowhere, NONE), null);
});

test('a database that holds anything is refused, whichever of the two it is', async () => {
  for (const full of [A, B]) assert.match(await refusal(A, B, nowhere, async (u) => (u === full ? 1 : 0)), /is not empty: nothing was touched/);
});

test('another computer is refused before anything is asked of it', async () => {
  const asked = []; const tables = async (u) => { asked.push(u); return 0; };
  for (const u of ['postgres://o:x@db.example.invalid/one', 'postgres://o:x@10.0.0.5:5432/one', 'postgres://o:x@127.0.0.1:5999/one?host=db.example.invalid', 'postgres://o:x@127.0.0.1:5999/one?hostaddr=10.0.0.5',
    'postgres://o:x@127.0.0.1:5999/one?dbname=other', 'postgres://o:x@127.0.0.1:5999/one?service=production', 'postgres://o:x@127.0.0.1.example.invalid/one']) {
    assert.match(await refusal(u, B, nowhere, tables), /only databases on this computer/); assert.match(await refusal(B, u, nowhere, tables), /only databases on this computer/);
  }
  assert.deepEqual(asked, []);
});

test('the backup never goes back into the database it came from', async () => {
  assert.match(await refusal(A, A, nowhere, NONE), /must be different/);
  assert.match(await refusal(A, A.replace('owner:x', 'other:y').replace('127.0.0.1', 'localhost'), nowhere, NONE), /must be different/);
  assert.match(await refusal('postgres://o:x@127.0.0.1/one', 'postgres://o:x@127.0.0.1:5432/one', nowhere, NONE), /must be different/);
});

test('a folder with something in it is refused, and so is a call without databases', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'tropos-review-test-'));
  try { assert.equal(await refusal(A, B, dir, NONE), null); writeFileSync(path.join(dir, 'x'), ''); assert.match(await refusal(A, B, dir, NONE), /is not empty: choose a new folder/); } finally { rmSync(dir, { recursive: true, force: true }); }
  assert.match(await refusal(undefined, undefined, nowhere, NONE), /^usage/); assert.match(await refusal('one', 'two', nowhere, NONE), /postgres:\/\//);
});

test('the figure of a report is read as it is written, and a missing one is not zero', () => {
  assert.equal(generationIn('kpi,value,unit\nGeneration,"2,448.6",kWh\n'), 2448.6); assert.equal(generationIn('Generation,0,kWh'), 0);
  assert.equal(generationIn('Generation,—,kWh'), null); assert.equal(generationIn('Yield,4.1,kWh/kWp'), null);
});
