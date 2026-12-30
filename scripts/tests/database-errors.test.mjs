// A test that swallows an error of the database proves less than its title says. In seven places one did: a sort by a column that does not exist was never
// noticed, and a rule of the database that refused the set-up made another case out of the test (independent audit of 30 December 2026, Stage 5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../services/core-api/test/', import.meta.url);
/** sys(…).catch(() => …), sql(…).catch(async () => …): the error is not even looked at. A handler that names the error may still assert on it. */
export const swallows = (s) => /\b(?:sys|sql|query)(?:<[^>]*>)?\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)\s*\.catch\(\s*(?:async\s*)?\(\s*\)\s*=>/.test(s);

test('no API test swallows an error of the database', () => {
  const found = readdirSync(dir).filter((f) => f.endsWith('.ts')).filter((f) => readFileSync(new URL(f, dir), 'utf8').split('\n').some(swallows));
  assert.deepEqual(found, []);
});

test('the search finds the ways in which it was done', () => {
  for (const s of ["await sys('GRANT ALL ON x TO PUBLIC').catch(() => {});", "(await s.sys(`SELECT a FROM t WHERE id=$1 ORDER BY b, id`, [x.w.id]).catch(async () => s.sys('SELECT a')))", "j.sys('UPDATE t SET a=$1', [b.at(-120)]).catch(() => null)", "await sql(`INSERT INTO t VALUES ($1, coalesce($2, now()))`, [id]).catch(() => [])"]) assert.equal(swallows(s), true, s);
  for (const s of ["await db.sys((q) => q.query('SELECT 1')).catch((x) => x)", "await expect(sys('DELETE FROM t')).rejects.toThrow(/no/)", "await r.json().catch(() => null)", "await page.click().catch(() => {})"]) assert.equal(swallows(s), false, s);
});
