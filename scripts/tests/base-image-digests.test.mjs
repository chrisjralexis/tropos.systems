// C.10.8: a Node.js behind a security release is found although no scanner reports it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { missedSecurityReleases, pins } from '../base-image-digests.mjs';

const INDEX = [ // the shape of https://nodejs.org/dist/index.json
  { version: 'v26.15.0', date: '2026-12-07', security: true }, { version: 'v24.24.0', date: '2026-12-07', security: true },
  { version: 'v22.25.0', date: '2027-01-12', security: false }, { version: 'v22.24.0', date: '2026-12-07', security: true },
  { version: 'v22.23.5', date: '2026-11-11', security: true }, { version: 'v22.9.0', date: '2024-09-17', security: false },
];
test('a Node.js behind a security release of its own line is named, with the release and its date', () => {
  assert.deepEqual(missedSecurityReleases('v22.23.5', INDEX), [{ version: 'v22.24.0', date: '2026-12-07' }]); // what 1.0.0-rc.3 carries
  assert.deepEqual(missedSecurityReleases('v22.9.0', INDEX).map((r) => r.version), ['v22.24.0', 'v22.23.5']);  // 9 is older than 23
  assert.deepEqual(missedSecurityReleases('v22.24.0', INDEX), []);                                             // 22.25.0 corrects nothing
  assert.deepEqual(missedSecurityReleases('v26.15.0', INDEX), []);
});
test('what cannot be judged is an error, not a pass', () => {
  assert.throws(() => missedSecurityReleases('22', INDEX), /not a Node\.js version/);
  assert.throws(() => missedSecurityReleases('v18.20.0', INDEX), /lists no release/);
  assert.throws(() => missedSecurityReleases('v22.24.0', []), /lists no release/);
});
test('every pinned image of the Dockerfile and the compose files is found, with file, tag and digest', () => {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  const found = pins({ 'deploy/Dockerfile': read('deploy/Dockerfile'), 'deploy/compose.staging.yml': read('deploy/compose.staging.yml') });
  assert.deepEqual(found.map((p) => `${p.image}:${p.tag}`).sort(), ['clamav/clamav:stable', 'debian:trixie-slim', 'gcr.io/distroless/nodejs22-debian13:nonroot', 'haproxy:3.2-alpine', 'node:22-bookworm-slim']);
  assert.ok(found.every((p) => /^sha256:[0-9a-f]{64}$/.test(p.digest)));
  assert.deepEqual(pins({ x: '# FROM haproxy:3.2-alpine@sha256:' + 'a'.repeat(64) }), []); // a comment is not a pin
});
test('a release refuses a Node.js that is not current; the scan alone cannot see it', () => {
  const sh = readFileSync(new URL('../release-dry-run.sh', import.meta.url), 'utf8');
  assert.match(sh, /set -euo pipefail/);
  assert.match(sh, /base-image-digests\.mjs --image "\$IMAGE:\$SHA" --strict/);
  assert.ok(sh.indexOf('base-image-digests.mjs') < sh.indexOf('trivy image'), 'before the scan, so that a clean scan cannot be mistaken for a clean image');
});
