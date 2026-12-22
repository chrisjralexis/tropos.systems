#!/usr/bin/env node
// Runs `npm test` in every workspace that has a test script, except those named with --exclude (repeatable).
// Used by CI's `checks` job so the Core API suite can run in its own job (core-api-pglite) without hand-maintaining
// a list of the other workspaces: a new workspace is picked up automatically. Exits non-zero on the first failure.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { npmCommand } from './platform.mjs';

export function workspacePackages(root = '.') {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const out = [];
  for (const pattern of pkg.workspaces ?? []) {
    if (!pattern.endsWith('/*')) throw new Error(`unsupported workspace pattern ${pattern}`);
    const dir = path.join(root, pattern.slice(0, -2));
    for (const name of readdirSync(dir).sort()) {
      const file = path.join(dir, name, 'package.json');
      if (!existsSync(file)) continue;
      const p = JSON.parse(readFileSync(file, 'utf8'));
      out.push({ name: p.name, dir: path.join(dir, name), hasTest: Boolean(p.scripts?.test) });
    }
  }
  return out;
}

export function selectWorkspaces(packages, exclude) {
  const names = new Set(packages.map((p) => p.name));
  for (const e of exclude) if (!names.has(e)) throw new Error(`--exclude ${e}: no such workspace`);
  return packages.filter((p) => p.hasTest && !exclude.includes(p.name));
}

// Compared as paths. As text it was never true on Windows, nor in a folder with a space in its name: no test ran, and
// the command reported success (B51).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const exclude = [];
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--exclude' && args[i + 1]) exclude.push(args[++i]);
    else { console.error(`usage: test-workspaces.mjs [--exclude <workspace>]...`); process.exit(2); }
  }
  const selected = selectWorkspaces(workspacePackages(), exclude);
  console.log(`testing ${selected.length} workspaces (excluded: ${exclude.join(', ') || 'none'})`);
  for (const w of selected) {
    console.log(`\n> npm test -w ${w.name}`);
    const r = spawnSync(...npmCommand(['test', '-w', w.name]), { stdio: 'inherit' });
    if (r.status !== 0) { console.error(`${w.name}: tests failed (exit ${r.status})`); process.exit(r.status || 1); }
  }
}
