// The parts of the Core API suite: nothing that failed, and nothing that was not run, counts as passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { verdict } from '../test-core-api.mjs';

const ran = (...names) => ({ code: 0, report: { numFailedTests: 0, testResults: names.map((name) => ({ name: `/x/services/core-api/test/${name}` })) } });
const FILES = ['a.test.ts', 'b.test.ts', 'c.test.ts'];

test('every file once, and no part failed', () => assert.deepEqual(verdict(FILES, [ran('a.test.ts', 'c.test.ts'), ran('b.test.ts')]), []));
test('a part that fails fails the whole, also when its report shows no failed test', () => {
  assert.deepEqual(verdict(FILES, [ran('a.test.ts', 'c.test.ts'), { ...ran('b.test.ts'), code: 1 }]), ['part 2 ended with 1']);
  assert.deepEqual(verdict(FILES, [{ ...ran('a.test.ts', 'c.test.ts'), code: 'SIGKILL' }, ran('b.test.ts')]), ['part 1 ended with SIGKILL']);
});
test('a failed test is a failure whatever the exit code was', () => {
  const failed = ran('b.test.ts'); failed.report.numFailedTests = 2;
  assert.deepEqual(verdict(FILES, [ran('a.test.ts', 'c.test.ts'), failed]), ['part 2: 2 failed']);
});
test('a file that no part ran is named; so is a part without a report', () => {
  assert.deepEqual(verdict(FILES, [ran('a.test.ts'), ran('b.test.ts')]), ['not run: c.test.ts']);
  assert.deepEqual(verdict(FILES, [ran('a.test.ts', 'c.test.ts'), { code: 0, report: null }]), ['part 2 left no report', 'not run: b.test.ts']);
});
test('a file that ran twice is not two files', () => assert.deepEqual(verdict(FILES, [ran('a.test.ts', 'c.test.ts'), ran('b.test.ts', 'a.test.ts')]), ['run more than once: a.test.ts']));
test('an empty folder is not a passed suite', () => assert.deepEqual(verdict([], [ran()]), ['no test file was found']));
test('all test files lie where the runner looks for them', () => {
  const root = new URL('../../services/core-api/test/', import.meta.url), all = readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.test.ts'));
  assert.ok(all.length > 200); assert.deepEqual(all.filter((f) => /[\\/]/.test(f)), []);
});
test('in CI each part of the PostgreSQL suite has a server of its own', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'), job = ci.slice(ci.indexOf('\n  api-postgres:'), ci.indexOf('\n  container:'));
  const used = [...job.matchAll(/^\s+postgres:\/\/tropos_owner:devpass@localhost:(\d+)\/tropos_test\s*\\?$/gm)].map((m) => m[1]), served = [...job.matchAll(/ports: \['(\d+):5432'\]/g)].map((m) => m[1]);
  assert.ok(used.length >= 2); assert.deepEqual([...used].sort(), [...served].sort()); assert.equal(new Set(used).size, used.length);
  // The certificate goes to the server that the next steps ask, and not to whichever container is found first.
  assert.match(job, /PG_CONTAINER: '\$\{\{ job\.services\.postgres\.id \}\}'/); assert.match(job, /ci-postgres-tls\.sh "\$RUNNER_TEMP\/pgtls" "\$PG_CONTAINER"/);
});
