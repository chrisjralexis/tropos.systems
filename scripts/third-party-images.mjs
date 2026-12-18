#!/usr/bin/env node
// C.9.6 §15.7: the third-party container images Tropos deploys or rehearses with, read from the compose files (the
// pinned digests are the source of truth), plus the upstream tags to compare against. Used by CI to produce a fresh
// vulnerability report against the actual digests. Prints one tab-separated line per image: ref, scope, role.
//   scope: staging   — part of the intended staging/production topology (our compose)
//          managed   — run by the hosting platform (Dokploy's Traefik), not our compose; we record and scan it
//          rehearsal — disposable local/CI database only, never deployed
//          upstream  — the current upstream tag, scanned for comparison (not deployed)
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const pinned = (file, variable) => {
  const m = new RegExp(`\\$\\{${variable}:-([^}\\s]+@sha256:[0-9a-f]{64})\\}`).exec(read(file));
  if (!m) throw new Error(`${file}: ${variable} has no pinned default digest`);
  return m[1];
};
const images = [
  [pinned('deploy/compose.staging.yml', 'API_LB_IMAGE'), 'staging', 'API load balancer (HAProxy)'],
  [pinned('deploy/compose.staging.yml', 'CLAMAV_IMAGE'), 'staging', 'Upload malware scanning (ClamAV)'],
  [pinned('deploy/compose.staging.local.yml', 'PG_REHEARSAL_IMAGE'), 'rehearsal', 'Rehearsal PostgreSQL (never deployed)'],
  ['traefik:v3.8', 'managed', 'Dokploy reverse proxy candidate (record the digest Dokploy runs at VM build)'],
  ['haproxy:3.2-alpine', 'upstream', 'Current upstream HAProxy 3.2 tag (comparison)'],
  ['clamav/clamav:stable', 'upstream', 'Current upstream ClamAV stable tag (comparison)'],
  ['postgres:16-alpine', 'upstream', 'Current upstream PostgreSQL 16 Alpine tag (comparison)'],
];
for (const [ref, scope, role] of images) process.stdout.write(`${ref}\t${scope}\t${role}\n`);
