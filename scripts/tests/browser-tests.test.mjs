// A browser test that changes an answer on its way (route.fetch) lets go of its routes at the end. Otherwise a request that the page makes in the
// background can still be under way when the test ends, and a test that has passed is reported as failed (main, 24 December 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../tests/e2e/', import.meta.url);
test('every browser test that answers with route.fetch ends its routes', () => {
  const without = readdirSync(dir).filter((f) => f.endsWith('.spec.ts')).filter((f) => { const s = readFileSync(new URL(f, dir), 'utf8'); return /\br(?:oute)?\.fetch\(/.test(s) && !/test\.afterEach\([^\n]*unrouteAll\(/.test(s); });
  assert.deepEqual(without, []);
});
