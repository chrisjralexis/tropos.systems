// The Experience Centre's port table (apps/operations/public/start.js) must match the ports .replit exposes,
// and the handbook's Replit table (docs/handbook/04-local-setup.md §4.8). Phase 6.4 found Transition unmapped in start.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const replit = Object.fromEntries([...read('.replit').matchAll(/localPort\s*=\s*(\d+)\s*\nexternalPort\s*=\s*(\d+)/g)].map((m) => [m[1], m[2]]));

test('every app port in the Experience Centre is exposed by .replit, with the same external port', () => {
  const js = read('apps/operations/public/start.js');
  const [, ext, local] = js.match(/replit \? \{([^}]*)\} : \{([^}]*)\}/);
  const parse = (b) => Object.fromEntries([...b.matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], m[2]]));
  const e = parse(ext), l = parse(local);
  assert.deepEqual(Object.keys(e).sort(), Object.keys(l).sort());
  for (const app of Object.keys(l)) assert.equal(e[app], replit[l[app]], `${app}: local ${l[app]} is exposed as ${replit[l[app]]} in .replit, start.js says ${e[app]}`);
  assert.equal(replit['3000'], '80'); // Operations and the Experience Centre
});

// External ports a Replit workspace can expose (Replit "Ports" documentation). Phase 6.7: 3004 was in .replit but is not
// on this list, and Transition could not be opened in the owner's private Replit workspace; 5176 → 4200 was tested
// there and works. Keeping files consistent is not enough: each external port must be one Replit supports.
const REPLIT_SUPPORTED = new Set(['80', '3000', '3001', '3002', '3003', '4200', '5000', '5173', '6000', '6800', '8000', '8008', '8080', '8081', '9000']);

test('every external port in .replit is one Replit supports, and no two apps share one', () => {
  const ext = Object.values(replit);
  for (const [local, e] of Object.entries(replit)) assert.ok(REPLIT_SUPPORTED.has(e), `local ${local} → external ${e}: not a port Replit can expose`);
  assert.equal(new Set(ext).size, ext.length, 'two apps share an external port');
  assert.equal(replit['5176'], '4200'); // Transition, as tested in the owner's Replit workspace
});

test('the handbook Replit table matches .replit', () => {
  const md = read('docs/handbook/04-local-setup.md');
  const rows = Object.fromEntries([...md.matchAll(/^\| (\d{4}) \| (\d+) \|/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(rows, replit);
});

test('the Energy browser-test listener is explicitly local-only', () => {
  // A localPort without externalPort opts this test server out of automatic
  // forwarding. Deleting the entire entry lets Replit rediscover and expose it.
  const block = read('.replit').split('[[ports]]').find((part) => /^\s*localPort\s*=\s*5175\s*$/m.test(part));
  assert.ok(block, 'reserve the browser-test port as local-only');
  assert.doesNotMatch(block, /^\s*externalPort\s*=/m, 'do not externally forward the Energy test server');
});
