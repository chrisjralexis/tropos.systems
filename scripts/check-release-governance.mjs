#!/usr/bin/env node
// C.9V VG-01: the required-check inventory (release/required-checks.json) is the single source of the CI jobs a release
// must pass. This check keeps it, the CI workflow and the release publication gate in step, and refuses weakening:
//   • every inventory entry is a job in .github/workflows/ci.yml with exactly that `name:` (no stale names);
//   • every CI job is in the inventory (a new job is required unless deliberately listed as optional, with a reason);
//   • the floor below — the seven jobs established by C.9R — can only be removed by editing this file (code-owner review);
//   • the publication workflow reads the inventory and embeds no list of its own (no second, drifting copy);
//   • with --base <ref>: nothing present in the base branch's inventory may disappear (a feature branch cannot weaken it).
//   node scripts/check-release-governance.mjs [--base origin/main]
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const INVENTORY = 'release/required-checks.json';
/** C.9R baseline: removing any of these needs a reviewed change to this file, not just to the inventory. */
export const FLOOR = ['checks', 'core-api-pglite', 'api-postgres', 'container', 'clamav-rehearsal', 'docker-transition', 'e2e', 'cross-browser'];

export function checkGovernance({ inventory, ciYaml, publishYaml, baseInventory, rulesetMain }) {
  const p = [];
  if (inventory?.schema !== 1 || !Array.isArray(inventory.checks)) return ['release/required-checks.json: unreadable (schema 1 with a checks array expected)'];
  if (inventory.workflow !== '.github/workflows/ci.yml') p.push(`inventory names workflow ${inventory.workflow}; the release gate trusts only .github/workflows/ci.yml`);
  const ci = parse(ciYaml);
  const jobs = new Map(Object.entries(ci?.jobs ?? {}).map(([k, j]) => [k, j?.name ?? k]));
  const seenJob = new Set(), seenName = new Set();
  for (const c of inventory.checks) {
    if (seenJob.has(c.job) || seenName.has(c.name)) p.push(`inventory lists ${c.job} / "${c.name}" twice`);
    seenJob.add(c.job); seenName.add(c.name);
    if (!jobs.has(c.job)) p.push(`inventory job ${c.job} does not exist in ci.yml (stale entry)`);
    else if (jobs.get(c.job) !== c.name) p.push(`inventory name for ${c.job} is "${c.name}" but ci.yml names it "${jobs.get(c.job)}" (stale check name)`);
  }
  const optional = new Map((inventory.optional ?? []).map((o) => [o.job, o.reason]));
  for (const [k, n] of jobs) if (!seenJob.has(k) && !(optional.get(k)?.length >= 20)) p.push(`ci.yml job ${k} ("${n}") is not in the inventory; add it, or list it under "optional" with a reason`);
  for (const f of FLOOR) if (!seenJob.has(f)) p.push(`required job ${f} was removed from the inventory (floor established by C.9R; needs a reviewed change to scripts/check-release-governance.mjs)`);
  for (const f of FLOOR) if (optional.has(f)) p.push(`required job ${f} cannot be optional`);
  if (publishYaml != null) {
    if (!publishYaml.includes(INVENTORY)) p.push(`publish workflow does not read ${INVENTORY}`);
    if (/REQUIRED_CHECKS:\s*\|/.test(publishYaml)) p.push('publish workflow embeds its own REQUIRED_CHECKS list; it must read the inventory');
    for (const c of inventory.checks) if (publishYaml.includes(c.name)) p.push(`publish workflow hard-codes the check name "${c.name}"`);
  }
  // C.9V: the GitHub ruleset for main (release/github/ruleset-main.json, applied by the owner) requires exactly the
  // inventory's checks, by exact name, so the enforced protection cannot drift from the release gate.
  if (rulesetMain) {
    const rule = (rulesetMain.rules ?? []).find((r) => r.type === 'required_status_checks');
    const ctx = (rule?.parameters?.required_status_checks ?? []).map((c) => c.context).sort();
    const want = inventory.checks.map((c) => c.name).sort();
    if (JSON.stringify(ctx) !== JSON.stringify(want)) p.push(`release/github/ruleset-main.json requires ${ctx.length} check(s) that differ from the inventory's ${want.length}`);
  }
  if (baseInventory?.checks) {
    const now = new Set(inventory.checks.map((c) => c.job));
    for (const c of baseInventory.checks) if (!now.has(c.job)) p.push(`required job ${c.job} ("${c.name}") is in the base branch's inventory but not here (weakening)`);
  }
  return p;
}

/** The checks the release gate enforces: the UNION of every inventory it is given (tagged commit, main, release branch). */
export function requiredUnion(...inventories) {
  const byName = new Map();
  for (const inv of inventories) for (const c of inv?.checks ?? []) byName.set(c.name, c);
  return [...byName.keys()];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const n = process.argv.indexOf(k); return n > 0 ? process.argv[n + 1] : undefined; };
  const read = (f) => readFileSync(f, 'utf8');
  const base = arg('--base');
  let baseInventory = null;
  if (base) { try { baseInventory = JSON.parse(execFileSync('git', ['show', `${base}:${INVENTORY}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { /* the base has no inventory yet */ } }
  const problems = checkGovernance({ inventory: JSON.parse(read(INVENTORY)), ciYaml: read('.github/workflows/ci.yml'),
    publishYaml: existsSync('deploy/publish-image-workflow.example.yml') ? read('deploy/publish-image-workflow.example.yml') : null, baseInventory,
    rulesetMain: existsSync('release/github/ruleset-main.json') ? JSON.parse(read('release/github/ruleset-main.json')) : null });
  if (problems.length) { for (const x of problems) console.error(`✗ ${x}`); process.exit(1); }
  console.log(`release governance: ${JSON.parse(read(INVENTORY)).checks.length} required CI jobs, consistent with ci.yml and the publication gate${baseInventory ? `; not weaker than ${base}` : ''}`);
}
