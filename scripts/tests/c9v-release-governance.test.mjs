// C.9V VG-01 / VG-06: version management, the required-check inventory and the release gate's use of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkVersions, checkTag, checkDriverBump, channelOf, oldestCompatible, readInputs, SEMVER } from '../check-versions.mjs';
import { checkGovernance, requiredUnion, FLOOR } from '../check-release-governance.mjs';
import { floorMissing } from '../release-checks.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
const real = readInputs();
const eco = real.manifest.ecosystem.version; // the candidate in the working tree, so that a new version needs no change here
const with_ = (fn) => { const i = clone({ ...real, openapi: undefined, changelog: undefined }); i.openapi = real.openapi; i.changelog = real.changelog; fn(i); return checkVersions(i).join('\n'); };

test('the repository as committed is consistent', () => {
  assert.deepEqual(checkVersions(real), []);
});

test('Semantic Versioning and channels', () => {
  for (const v of ['1.0.0', '1.0.0-rc.1', '0.1.0-alpha.1', '1.1.0-beta.2', '10.20.30']) assert.ok(SEMVER.test(v), v);
  for (const v of ['1.0', '01.0.0', '1.0.0-', 'v1.0.0', '1.0.0+build.1', '1.0.0-rc.01']) assert.ok(!SEMVER.test(v), v);
  assert.equal(channelOf('1.0.0-rc.1'), 'release-candidate');
  assert.equal(channelOf('1.1.0-alpha.1'), 'alpha');
  assert.equal(channelOf('1.0.0'), 'stable');
  assert.equal(channelOf('1.0.0-weird'), null);
  assert.match(with_((i) => { i.manifest.ecosystem.channel = 'stable'; }), /implies release-candidate/);
  assert.match(with_((i) => { i.manifest.ecosystem.version = '1.0'; }), /not Semantic Versioning/);
});

test('package, lockfile and manifest versions must agree; every package is listed', () => {
  assert.match(with_((i) => { i.packages['apps/energy'].version = '0.2.0'; }), /package-lock.json has 0.1.0, package.json has 0.2.0/);
  assert.match(with_((i) => { i.manifest.components.energy.version = '0.9.0'; }), /components.energy.version 0.9.0 ≠/);
  assert.match(with_((i) => { delete i.manifest.components.operations; }), /apps\/operations .* is not in release\/compatibility.json/);
  assert.match(with_((i) => { i.root.version = '1.0.0'; }), /root package.json version 1.0.0 ≠ ecosystem.version/);
  assert.match(with_((i) => { i.manifest.components.future = { path: null, version: '0.1.0', status: 'planned' }; }), /without a package cannot carry a version/);
});

test('changes that need a compatibility review are detected: migrations, API contract, renderer', () => {
  assert.match(with_((i) => { i.migrations.push('0069_future.sql'); }), /database.head .* ≠ newest migration 0069_future.sql/);
  assert.match(with_((i) => { i.openapi += '\n# changed'; }), /openapi.yaml changed .*review backward compatibility/);
  assert.match(with_((i) => { i.rendererVersion = 'tropos.energy.report/99.0'; }), /reportRenderer/);
  assert.match(with_((i) => { i.manifest.database.minimumCompatibleSchema = '0099_none.sql'; }), /is not a migration/);
});

test('rc.2: the oldest build that runs on this schema is worked out from the migrations, not typed in', () => {
  const m = ['0001_a.sql', '0002_b.sql', '0003_c.sql', '0004_d.sql'];
  assert.equal(oldestCompatible(m, {}), '0004_d.sql');                                                                     // nothing declared: only this build
  assert.equal(oldestCompatible(m, { '0004_d.sql': '0002_b.sql', '0003_c.sql': '0002_b.sql' }), '0002_b.sql');
  assert.equal(oldestCompatible(m, { '0004_d.sql': '0003_c.sql', '0003_c.sql': '0001_a.sql', '0002_b.sql': '0001_a.sql' }), '0003_c.sql'); // one later migration needs 0003
  assert.equal(oldestCompatible(m, { '0004_d.sql': '0001_a.sql', '0002_b.sql': '0001_a.sql' }), '0003_c.sql');              // 0003 is not declared: breaking
  assert.match(with_((i) => { i.manifest.database.minimumCompatibleSchema = '0067_report_customer_notices.sql'; }), /minimumCompatibleSchema 0067_.* ≠ 0080_edge_gateways.sql/);
  assert.match(with_((i) => { delete i.schemaCompat['0083_edge_gateway_signals.sql']; }), /minimumCompatibleSchema .* ≠ 0083_edge_gateway_signals.sql/);
});

test('incompatible component combinations are refused', () => {
  assert.match(with_((i) => { i.manifest.components.driver.api = 'v2'; }), /requires API v2, which the Core API does not support/);
  assert.match(with_((i) => { i.manifest.protocols.edgeTelemetry = { status: 'established', version: 2, minSupported: 3 }; }), /minSupported must be an integer ≤ version/);
});

test('the changelog must describe the ecosystem version', () => {
  assert.match(with_((i) => { i.changelog = '# Changelog\n'; }), new RegExp(`CHANGELOG.md has no "## \\[${eco}\\]"`));
});

test('Driver: own version, integer build numbers, identifiers match; build numbers increase on change', () => {
  assert.match(with_((i) => { i.driverApp.expo.ios.buildNumber = '1.0'; }), /buildNumber must be a positive integer/);
  assert.match(with_((i) => { i.driverApp.expo.android.versionCode = 0; }), /versionCode must be a positive integer/);
  assert.match(with_((i) => { i.driverApp.expo.ios.bundleIdentifier = 'gd.reap.tropos.field'; }), /identifiers differ/);
  const b = real.driverApp, h = clone(b);
  assert.deepEqual(checkDriverBump(b, h), []);
  h.expo.version = '1.0.1';
  assert.match(checkDriverBump(b, h).join('\n'), /buildNumber must increase.*\n.*versionCode must increase/);
  h.expo.ios.buildNumber = '2'; h.expo.android.versionCode = 2;
  assert.deepEqual(checkDriverBump(b, h), []);
  h.expo.android.package = 'gd.reap.tropos.field';
  assert.match(checkDriverBump(b, h).join(), /identity .* changed/);
});

test('tags name exactly the ecosystem version', () => {
  assert.deepEqual(checkTag(`v${eco}`, real.manifest), []);
  assert.match(checkTag('v1.0.0', real.manifest).join(), new RegExp(`≠ v${eco}`));
  assert.match(checkTag(eco, real.manifest).join(), /must be v/);
  assert.match(checkTag('v1.0.0-rc.99', real.manifest).join(), /≠/);
  // An earlier candidate's tag can never name a later commit.
  if (eco !== '1.0.0-rc.1') assert.match(checkTag('v1.0.0-rc.1', real.manifest).join(), /≠/);
});

const inventory = JSON.parse(readFileSync('release/required-checks.json', 'utf8'));
const ciYaml = readFileSync('.github/workflows/ci.yml', 'utf8');
const publishYaml = readFileSync('deploy/publish-image-workflow.example.yml', 'utf8');
const MALWARE = 'Malware scanner rehearsal (ClamAV candidate digest, EICAR, fail closed, restart)';

test('VG-01: the inventory, ci.yml and the publication workflow agree (eight jobs, malware rehearsal included)', () => {
  assert.deepEqual(checkGovernance({ inventory, ciYaml, publishYaml }), []);
  assert.equal(inventory.checks.length, 8);
  assert.ok(inventory.checks.some((c) => c.name === MALWARE));
  assert.deepEqual(FLOOR.length, 8);
});

test('VG-01: a missing malware rehearsal, a stale name, an unlisted CI job or an embedded list are refused', () => {
  const inv = clone(inventory);
  inv.checks = inv.checks.filter((c) => c.job !== 'clamav-rehearsal');
  const p = checkGovernance({ inventory: inv, ciYaml, publishYaml }).join('\n');
  assert.match(p, /ci.yml job clamav-rehearsal .* is not in the inventory/);
  assert.match(p, /required job clamav-rehearsal was removed .*floor/);
  const stale = clone(inventory); stale.checks[0].name = 'Secrets, types, unit tests';
  assert.match(checkGovernance({ inventory: stale, ciYaml, publishYaml }).join(), /stale check name/);
  const ghost = clone(inventory); ghost.checks.push({ job: 'gone', name: 'A job that no longer exists' });
  assert.match(checkGovernance({ inventory: ghost, ciYaml, publishYaml }).join(), /does not exist in ci.yml/);
  const sixList = publishYaml.replace('# C.9V VG-01:', `REQUIRED_CHECKS: |\n    ${inventory.checks[0].name}\n  # C.9V VG-01:`);
  assert.match(checkGovernance({ inventory, ciYaml, publishYaml: sixList }).join('\n'), /embeds its own REQUIRED_CHECKS/);
  const opt = clone(inventory); opt.optional = [{ job: 'e2e', reason: 'flaky so we would like to skip it for now' }];
  assert.match(checkGovernance({ inventory: opt, ciYaml, publishYaml }).join(), /required job e2e cannot be optional/);
});

test('VG-01: a feature branch cannot weaken the inventory of its base', () => {
  const weaker = clone(inventory); weaker.checks = weaker.checks.filter((c) => c.job !== 'cross-browser');
  const ciWithout = ciYaml; // even if the job were deleted from CI too, the base comparison still refuses
  assert.match(checkGovernance({ inventory: weaker, ciYaml: ciWithout, publishYaml, baseInventory: inventory }).join(), /cross-browser .* in the base branch's inventory but not here \(weakening\)/);
});

test('VG-01: the gate enforces the union of inventories and the floor', () => {
  const weaker = clone(inventory); weaker.checks = weaker.checks.filter((c) => c.job !== 'clamav-rehearsal');
  assert.ok(requiredUnion(weaker, inventory).includes(MALWARE));            // the protected copy restores it
  assert.deepEqual(floorMissing([weaker, inventory]), []);
  assert.match(floorMissing([weaker]).join(), /clamav-rehearsal is missing from every inventory/);
  assert.match(floorMissing([]).join(), /missing or unreadable/);
});

test('VG-01: release-checks verify refuses a run without the malware scanner rehearsal job (exact commit)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'c9v-gate-'));
  const SHA = 'a'.repeat(40), REPO = 'reap/tropos';
  const w = (f, o) => { writeFileSync(path.join(dir, f), JSON.stringify(o)); return path.join(dir, f); };
  const wf = w('workflow.json', { id: 7, path: '.github/workflows/ci.yml' });
  const rn = w('runs.json', { workflow_runs: [{ id: 50, workflow_id: 7, path: '.github/workflows/ci.yml', head_sha: SHA, status: 'completed', conclusion: 'success', run_attempt: 1, repository: { full_name: REPO }, head_repository: { full_name: REPO } }] });
  const job = (name) => ({ name, run_id: 50, run_attempt: 1, head_sha: SHA, status: 'completed', conclusion: 'success' });
  const six = w('six.json', { jobs: inventory.checks.filter((c) => c.name !== MALWARE).map((c) => job(c.name)) });
  const seven = w('seven.json', { jobs: inventory.checks.map((c) => job(c.name)) });
  const inv = w('inv.json', inventory);
  const run = (jobs) => spawnSync(process.execPath, ['scripts/release-checks.mjs', 'verify', REPO, SHA, wf, rn, jobs, '--inventory', inv], { encoding: 'utf8', env: { ...process.env, REQUIRED_CHECKS: '' } });
  const bad = run(six);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Malware scanner rehearsal .*: not in run 50/);
  const good = run(seven);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /all 8 required jobs passed/);
  const weakInv = w('weak.json', { ...inventory, checks: inventory.checks.filter((c) => c.job !== 'clamav-rehearsal') });
  const r = spawnSync(process.execPath, ['scripts/release-checks.mjs', 'verify', REPO, SHA, wf, rn, six, '--inventory', weakInv], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /clamav-rehearsal is missing from every inventory \(refusing to publish\)/);
});

test('C.9V: the main ruleset to apply in GitHub requires exactly the inventory checks', () => {
  const ruleset = JSON.parse(readFileSync('release/github/ruleset-main.json', 'utf8'));
  assert.deepEqual(checkGovernance({ inventory, ciYaml, publishYaml, rulesetMain: ruleset }), []);
  const six = clone(ruleset);
  six.rules.find((r) => r.type === 'required_status_checks').parameters.required_status_checks = inventory.checks.filter((c) => c.name !== MALWARE).map((c) => ({ context: c.name }));
  assert.match(checkGovernance({ inventory, ciYaml, publishYaml, rulesetMain: six }).join(), new RegExp(`ruleset-main.json requires ${inventory.checks.length - 1} check\\(s\\) that differ`));
  const pr = ruleset.rules.find((r) => r.type === 'pull_request').parameters;
  assert.equal(pr.required_approving_review_count, 0);          // owner-only development: no second reviewer exists yet
  assert.equal(pr.require_code_owner_review, false);            // an author cannot approve their own PR
  assert.deepEqual(pr.allowed_merge_methods, ['squash']);
  assert.deepEqual(ruleset.bypass_actors, []);
  const tags = JSON.parse(readFileSync('release/github/ruleset-version-tags.json', 'utf8'));
  assert.deepEqual(tags.rules.map((r) => r.type).sort(), ['deletion', 'update']);
});
