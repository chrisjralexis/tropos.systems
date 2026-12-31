// Database commands of a deployment: migrate, seed, first administrator, verify, recovery mode, public statistics. What production and staging refuse is decided here.
import { loadConfig } from '../config';
import { openDb } from './db';
import { migrate } from './migrate';
import { seed } from './seed';
import { bootstrapAdmin, bootstrapMessage, lockSyntheticAccounts } from './bootstrap';
import { profileOf } from '../config';

const cmd = process.argv[2];
const cfg = loadConfig();
const profile = profileOf(cfg);
if (profile === 'production' && !['migrate', 'bootstrap-admin', 'verify', 'documents-verify', 'public-data-ingest', 'recovery'].includes(cmd ?? '')) throw new Error(`refusing to ${cmd} a production database`);
if (profile === 'staging' && cmd === 'reset') throw new Error('refusing to reset a staging database (restore from backup instead: scripts/db-restore.sh)');
const db = await openDb(cfg);
if (cmd === 'verify') {
  // Read-only deployment verification (Phase 6 WS2): does NOT migrate or seed. docs/67-deployment-runbook.md
  const { verifyEnvironment, formatChecks } = await import('../ops/verify-env');
  const { createObjectStore } = await import('../storage/objects');
  const { createClamAvScanner, createNoScanner } = await import('../storage/scanner');
  const { createAlertSink, createLogger } = await import('../obs/log');
  const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const r = await verifyEnvironment({ cfg, db, objects: createObjectStore(cfg), scanner: cfg.UPLOAD_SCANNER === 'clamav' ? createClamAvScanner(cfg.CLAMAV_HOST, cfg.CLAMAV_PORT) : createNoScanner(),
    alerts: createAlertSink(cfg, createLogger(cfg.LOG_LEVEL as Parameters<typeof createLogger>[0])) }, { url: arg('--url'), sendTestAlert: process.argv.includes('--send-test-alert') });
  console.log(formatChecks(r.checks));
  console.log(r.ok ? 'verify: all required checks passed' : 'verify: FAILED (see FAIL lines)');
  await db.close();
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'recovery') {
  // Read-only. scripts/db-restore.sh asks this of the release that will run on the copy: one that does not know recovery mode does not answer like this.
  const s = await (await import('../services/recovery')).createRecovery(db).last();
  console.log(`recovery mode: ${!s ? 'off (this database was not restored from a backup)' : s.accepted ? `off (restoration ${s.id} was accepted)` : s.phase === 'restoring' ? `ON, and the restoration has not come to its end (${s.id}): nobody is let in` : `ON (${s.id}): only platform administrators, no background work, until one of them has accepted it (docs/58 §3)`}`);
  await db.close();
  process.exit(0);
}
if (cmd === 'documents-verify') {
  const { verifyDocuments, formatDocuments } = await import('../ops/documents-verify');
  const { createObjectStore } = await import('../storage/objects');
  const r = await verifyDocuments(db, createObjectStore(cfg));
  console.log(formatDocuments(r));
  await db.close();
  process.exit(r.ok ? 0 : 1);
}
if (cmd === 'public-data-ingest') {
  // Phase 6.7: record a public-data snapshot bundle (scripts/public-data/fetch-*.mts: World Bank, NASA POWER). Adds versioned rows only;
  // never deletes or overwrites history. Licence checks decide what is stored and what users may see.
  const file = process.argv[3];
  if (!file) throw new Error('usage: npm run public-data:ingest -w @tropos/core-api -- <bundle.json> [--expect-sha256 <hex>]');
  const { readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { ingestWorldBankBundle } = await import('../services/public-data');
  const { ingestPowerBundle } = await import('../services/public-data-power');
  const { ingestOcmBundle } = await import('../services/public-data-ocm');
  // --expect-sha256 <hex>: refuse the file unless it is byte-for-byte the published snapshot (e.g. the GitHub artifact).
  const ei = process.argv.indexOf('--expect-sha256');
  const expectSha256 = ei > 0 ? process.argv[ei + 1] : undefined;
  const raw = readFileSync(file, 'utf8');
  const sha = createHash('sha256').update(raw).digest('hex');
  console.log(`file SHA-256 ${sha}`);
  await migrate(db);
  const bundle = JSON.parse(raw) as { sourceId?: string };
  // The bundle names its source; each source has its own adapter (and refuses bundles of another source).
  const ingest = bundle.sourceId === 'nasa.power' ? ingestPowerBundle : bundle.sourceId === 'openchargemap' ? ingestOcmBundle : ingestWorldBankBundle;
  const r = await db.sys((q) => ingest(q, bundle, { mode: 'snapshot', sha256: sha, expectSha256 }));
  console.log(`public-data ingest run ${r.runId}: ${r.status}; seen ${r.seen}, inserted ${r.inserted}, unchanged ${r.unchanged}, revised ${r.revised}, older ignored ${r.older}, conflicts ${r.conflicts}, rejected ${r.rejected}`);
  for (const [code, i] of Object.entries(r.report.indicators)) console.log(`  ${code}: ${i.licence.toUpperCase()} display=${i.customerVisible} api=${i.api} export=${i.exportable} derive=${i.derive} (${i.evidence})`);
  for (const e of r.report.errors.slice(0, 20)) console.log(`  ! ${e}`);
  await db.close();
  process.exit(r.status === 'succeeded' || r.status === 'partial' ? 0 : 1);
}
if (cmd === 'reset') {
  await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
}
if (!cfg.DATABASE_URL && !cfg.PGLITE_DIR && ['migrate', 'seed', 'reset'].includes(cmd ?? 'migrate')) console.log('NOTE: neither DATABASE_URL nor PGLITE_DIR is set. This runs in a database in memory, and nothing of it is kept.');
const applied = await migrate(db);
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'schema up to date');
if (cmd === 'seed' || cmd === 'reset') {
  console.log('seeded', await seed(db, { unconfirmedDemoPayment: true, localPublicData: true }));
  if (profile !== 'demo') console.log('synthetic accounts locked:', await lockSyntheticAccounts(db));
}
if (cmd === 'bootstrap-admin') {
  const email = process.argv[3];
  if (!email) throw new Error('usage: npm run db:bootstrap-admin -w @tropos/core-api -- <email>');
  const r = await bootstrapAdmin(db, email);
  console.log(bootstrapMessage(r, email, cfg.WEB_URL_OPERATIONS));
}
await db.close();
