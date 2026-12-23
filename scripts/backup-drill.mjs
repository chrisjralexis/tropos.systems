#!/usr/bin/env node
// Backup → restore → verify drill covering database records AND uploaded files.
//   node scripts/backup-drill.mjs <source-db-url> <target-db-url (empty database)>
// Starts a sandbox API on the source database with local object storage, uploads documents through the API,
// then runs db-backup.sh + objects-backup.sh, restores both into fresh targets, and verifies with db-verify.sh
// and backup-verify.mjs. Synthetic data only.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';

const [src, dst] = process.argv.slice(2);
if (!src || !dst) { console.error('usage: backup-drill.mjs <source-db-url> <target-db-url>'); process.exit(2); }
const work = mkdtempSync(path.join(tmpdir(), 'tropos-drill-'));
const objects = path.join(work, 'objects'), restored = path.join(work, 'objects-restored'), backups = path.join(work, 'backups');
const port = 4791, base = `http://127.0.0.1:${port}`;
const env = { ...process.env, TROPOS_ENV: 'development', DATABASE_URL: src, PORT: String(port), OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: objects, AUTO_SEED: 'on', MIGRATE_ON_START: 'on', ENGINE: 'off', LOG_LEVEL: 'warn', RATE_LIMIT_PER_MIN: '100000' };
const sh = (cmd, args, extra = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...extra } });
// Spawn tsx directly in its own process group so the whole server tree is stopped afterwards.
const api = spawn(path.resolve('node_modules/.bin/tsx'), ['src/server.ts'], { cwd: 'services/core-api', env, stdio: ['ignore', 'ignore', 'inherit'], detached: true });
try {
  for (let i = 0; i < 90; i++) { try { if ((await fetch(`${base}/readyz`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
  const token = (await (await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'energy.manager@example.invalid' }) })).json()).token;
  const pdf = (n) => new TextEncoder().encode(`%PDF-1.4\n% Tropos backup drill document ${n}\n`);
  for (let n = 1; n <= 3; n++) {
    const r = await fetch(`${base}/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf', 'x-filename': `drill-${n}.pdf` }, body: pdf(n) });
    if (r.status !== 201) throw new Error(`upload ${n}: ${r.status} ${await r.text()}`);
  }
  console.log('uploaded 3 documents through the API');
} finally { try { process.kill(-api.pid, 'SIGTERM'); } catch { /* already gone */ } await new Promise((r) => setTimeout(r, 1500)); }
sh('scripts/db-backup.sh', [backups], { DATABASE_URL: src });
sh('scripts/objects-backup.sh', [backups], { OBJECT_STORAGE_DIR: objects });
const latest = (ext) => execFileSync('bash', ['-c', `ls -t ${backups}/*${ext} | head -1`]).toString().trim();
sh('scripts/db-restore.sh', [latest('.dump')], { TARGET_DATABASE_URL: dst });
sh('scripts/objects-restore.sh', [latest('.tar.gz'), restored]);
sh('scripts/db-verify.sh', [], { SOURCE_DATABASE_URL: src, TARGET_DATABASE_URL: dst });
sh('node', ['scripts/backup-verify.mjs', dst, restored]);
// C.10.8: and a copy in which one name differs must be found, or "verified" means nothing.
const c = new pg.Client({ connectionString: dst }); await c.connect();
await c.query(`UPDATE tenants SET name = name || ' x' WHERE id = (SELECT min(id) FROM tenants)`); await c.end();
let found = false; try { sh('scripts/db-verify.sh', [`${latest('.dump')}.manifest`], { TARGET_DATABASE_URL: dst }); } catch { found = true; }
if (!found) throw new Error('a changed copy was called verified');
console.log('backup drill: database and files restored and verified');
