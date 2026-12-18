// C.9.2.2: the release gate trusts only the expected CI workflow, run in this repository for the exact commit, and the
// required jobs of that run's latest attempt. Similarly named checks from elsewhere cannot satisfy it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectRun, verifyJobs, requiredFrom, EXPECTED_WORKFLOW_PATH } from '../release-checks.mjs';

const REPO = 'reap/tropos', SHA = 'a'.repeat(40), OTHER = 'b'.repeat(40);
const workflow = { id: 77, path: EXPECTED_WORKFLOW_PATH };
const run = (o = {}) => ({ id: 1000, workflow_id: 77, path: EXPECTED_WORKFLOW_PATH, head_sha: SHA, status: 'completed', conclusion: 'success', run_attempt: 1,
  repository: { full_name: REPO }, head_repository: { full_name: REPO }, ...o });
const job = (name, o = {}) => ({ name, run_id: 1000, run_attempt: 1, head_sha: SHA, status: 'completed', conclusion: 'success', ...o });
const REQ = requiredFrom('Job A\nJob B\n');

test('the expected workflow run with every required job successful passes', () => {
  const { run: r, problems } = selectRun({ repo: REPO, sha: SHA, workflow, runs: { workflow_runs: [run()] } });
  assert.deepEqual(problems, []);
  assert.deepEqual(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [job('Job A'), job('Job B'), job('Extra', { conclusion: 'failure' })] }, required: REQ }), []);
});

test('runs of another workflow, another commit, or a fork never count, even with matching job names', () => {
  for (const r of [run({ workflow_id: 99, path: '.github/workflows/lookalike.yml' }), run({ head_sha: OTHER }),
    run({ head_repository: { full_name: 'attacker/tropos' } }), run({ repository: { full_name: 'attacker/tropos' } })]) {
    const { run: sel, problems } = selectRun({ repo: REPO, sha: SHA, workflow, runs: { workflow_runs: [r] } });
    assert.equal(sel, null); assert.match(problems[0], /no .* run/);
  }
  assert.match(selectRun({ repo: REPO, sha: SHA, workflow: { id: 1, path: '.github/workflows/other.yml' }, runs: { workflow_runs: [run()] } }).problems[0], /expected workflow/);
});

test('the newest run decides: a later failure is not hidden by an earlier success; a newer success counts', () => {
  assert.match(selectRun({ repo: REPO, sha: SHA, workflow, runs: { workflow_runs: [run({ id: 1 }), run({ id: 2, conclusion: 'failure' })] } }).problems[0], /failure/);
  assert.deepEqual(selectRun({ repo: REPO, sha: SHA, workflow, runs: { workflow_runs: [run({ id: 1, conclusion: 'failure' }), run({ id: 2 })] } }).problems, []);
  for (const [s, c, re] of [['in_progress', null, /not finished/], ['completed', 'cancelled', /cancelled/], ['completed', 'skipped', /skipped/]])
    assert.match(selectRun({ repo: REPO, sha: SHA, workflow, runs: { workflow_runs: [run({ status: s, conclusion: c })] } }).problems[0], re);
});

test('jobs must be in the selected attempt, for this commit, unique, completed and successful', () => {
  const r = run({ run_attempt: 2 });
  const ok = (n) => job(n, { run_attempt: 2 });
  assert.match(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [ok('Job A')] }, required: REQ })[0], /Job B: not in run/);
  assert.match(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [ok('Job A'), ok('Job B'), ok('Job B')] }, required: REQ })[0], /ambiguous/);
  assert.match(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [ok('Job A'), job('Job B', { run_attempt: 1 })] }, required: REQ }).join(), /not the selected run/);
  assert.match(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [ok('Job A'), ok('Job B'), job('X', { run_id: 5, run_attempt: 2 })] }, required: REQ }).join(), /not the selected run/);
  for (const [s, c, re] of [['in_progress', null, /not finished/], ['completed', 'failure', /failure/], ['completed', 'skipped', /skipped/], ['completed', 'cancelled', /cancelled/]])
    assert.match(verifyJobs({ sha: SHA, run: r, jobs: { jobs: [ok('Job A'), job('Job B', { run_attempt: 2, status: s, conclusion: c })] }, required: REQ })[0], re);
});
