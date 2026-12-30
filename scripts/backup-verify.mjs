#!/usr/bin/env node
// Cross-check a restored database against restored object storage: every stored document row must have its
// object, and the object's SHA-256 must equal the hash recorded at upload. Read-only.
//   node scripts/backup-verify.mjs <postgres-url> <objects-dir>
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const [url, dir] = process.argv.slice(2);
if (!url || !dir) { console.error('usage: backup-verify.mjs <postgres-url> <objects-dir>'); process.exit(2); }
const c = new pg.Client({ connectionString: url });
await c.connect();
const docs = (await c.query(`SELECT id, storage_ref, sha256 FROM documents WHERE state='stored' AND deleted_at IS NULL AND storage_ref ~ '^(local|s3)://'`)).rows;
const counts = (await c.query(`SELECT (SELECT count(*) FROM tenants) t, (SELECT count(*) FROM charging_sessions) s, (SELECT count(*) FROM payments) p, (SELECT count(*) FROM energy_intervals) e, (SELECT count(*) FROM audit_events) a,
  (SELECT count(*) FROM public_observations) po, (SELECT count(*) FROM public_observation_confirmations) pc, (SELECT count(*) FROM public_observations WHERE superseded_by IS NULL) pcur`)).rows[0];
await c.end();
let missing = 0, mismatch = 0;
for (const d of docs) {
  const f = path.join(dir, d.storage_ref.replace(/^(local|s3):\/\//, ''));
  if (!existsSync(f)) { missing++; console.error(`missing object for ${d.id}`); continue; }
  if (createHash('sha256').update(readFileSync(f)).digest('hex') !== d.sha256) { mismatch++; console.error(`hash mismatch for ${d.id}`); }
}
console.log(`rows: tenants ${counts.t}, sessions ${counts.s}, payments ${counts.p}, intervals ${counts.e}, audit ${counts.a}`);
// Public data (Phase 6.7.3): observations, their current rows and the version confirmations that decide which
// late snapshot may supersede them must all survive the restore.
console.log(`public data: observations ${counts.po} (current ${counts.pcur}), version confirmations ${counts.pc}`);
console.log(`documents: ${docs.length} checked, ${missing} missing, ${mismatch} mismatched`);
process.exit(missing || mismatch ? 1 : 0);
