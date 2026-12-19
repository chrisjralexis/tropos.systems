import test from 'node:test';
import assert from 'node:assert/strict';
import { workspacePackages, selectWorkspaces } from '../test-workspaces.mjs';

test('CI workspace runner: Core API is excluded, every other tested workspace is kept', () => {
  const all = workspacePackages();
  const selected = selectWorkspaces(all, ['@tropos/core-api']).map((p) => p.name);
  assert.ok(!selected.includes('@tropos/core-api'));
  for (const p of all.filter((p) => p.hasTest && p.name !== '@tropos/core-api')) assert.ok(selected.includes(p.name), p.name);
  assert.ok(selected.includes('@tropos/edge-agent'));
});

test('CI workspace runner: an unknown --exclude is refused (a typo cannot silently skip nothing or everything)', () => {
  assert.throws(() => selectWorkspaces(workspacePackages(), ['@tropos/core-apii']), /no such workspace/);
});
