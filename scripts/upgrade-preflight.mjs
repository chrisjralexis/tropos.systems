#!/usr/bin/env node
// Read-only pre-upgrade checks. Run against a database BEFORE applying new migrations to it.
//   DATABASE_URL=<address> node scripts/upgrade-preflight.mjs     (an argument works too, but others on the computer can read it)
// Exit 0: safe to migrate. Exit 1: a check found rows that would make a migration fail (it would roll back
// safely, but the release would stop). Each finding needs a finance or support decision; nothing is changed here.
import pg from 'pg';

const url = process.argv[2] ?? process.env.DATABASE_URL;
if (!url) { console.error('usage: DATABASE_URL=<address> upgrade-preflight.mjs'); process.exit(2); }

// Checks keyed by the migration that adds the constraint. A check is skipped once its migration is applied
// (the constraint then guarantees it) or when the table does not exist yet.
const CHECKS = [
  { migration: '0021_transaction_integrity.sql', table: 'charging_sessions', name: 'one active session per driver',
    sql: `SELECT user_id AS key, count(*)::int AS n FROM charging_sessions WHERE state IN ('requested','authorising','handshake','charging','suspended') GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'payments', name: 'one payment per charging session',
    sql: `SELECT session_id AS key, count(*)::int AS n FROM payments WHERE session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'ledger_entries', name: 'one charge debit per session',
    sql: `SELECT session_id AS key, count(*)::int AS n FROM ledger_entries WHERE kind = 'charge' AND session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
  { migration: '0021_transaction_integrity.sql', table: 'ledger_entries', name: 'one top-up credit per payment',
    sql: `SELECT payment_id AS key, count(*)::int AS n FROM ledger_entries WHERE kind = 'topup' AND payment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1` },
  // 0028 refuses to run on Transition data that breaks its jurisdiction and provenance rules.
  { migration: '0028_transition_integrity.sql', table: 'transition_observations', name: 'Transition rows in their dataset\'s jurisdiction',
    sql: `SELECT o.dataset_id AS key, count(*)::int AS n FROM transition_observations o JOIN transition_datasets d ON d.id=o.dataset_id WHERE o.jurisdiction <> d.jurisdiction GROUP BY 1` },
  { migration: '0028_transition_integrity.sql', table: 'transition_datasets', name: 'no jurisdiction mixes synthetic and real datasets',
    sql: `SELECT jurisdiction AS key, count(*)::int AS n FROM transition_datasets GROUP BY 1 HAVING bool_or(synthetic) AND bool_or(NOT synthetic)` },
  { migration: '0028_transition_integrity.sql', table: 'transition_observations', name: 'no simulated rows in a real Transition dataset',
    sql: `SELECT o.dataset_id AS key, count(*)::int AS n FROM transition_observations o JOIN transition_datasets d ON d.id=o.dataset_id WHERE NOT d.synthetic AND o.data_status='simulated' GROUP BY 1` },
  { migration: '0029_transition_mrv.sql', table: 'transition_observations', name: 'one Transition row per dataset, system, period, metric and technology',
    sql: `SELECT dataset_id || ' ' || coalesce(system_id,'') || ' ' || metric || ' ' || technology AS key, count(*)::int AS n FROM transition_observations GROUP BY dataset_id, system_id, period_label, metric, technology HAVING count(*) > 1` },
];

// Not a reason to stop, and nothing that could be corrected by a program (docs/114 §3). Until 1.0.0-rc.4, a file without a column gave that column's
// earlier values its own origin. The audit log holds that a file replaced readings, when and for which days, but not which columns it had. So these are
// the readings whose stated origin CANNOT BE PROVED for every channel; some of them are right.
const DOUBT = `SELECT i.energy_site_id AS site, min((i.interval_start AT TIME ZONE s.timezone)::date)::text AS first, max((i.interval_start AT TIME ZONE s.timezone)::date)::text AS last, count(*)::int AS n
  FROM energy_intervals i JOIN energy_sites s ON s.id = i.energy_site_id
  WHERE i.provider = 'csv_import' AND i.channel_provenance = '{}'::jsonb
    AND num_nonnulls(i.generation_kwh, i.consumption_kwh, i.grid_import_kwh, i.grid_export_kwh, i.battery_charge_kwh, i.battery_discharge_kwh, i.poa_irradiation_kwh_m2) > 1
    AND EXISTS (SELECT 1 FROM audit_events a WHERE a.action = 'energy.import.csv' AND a.target_id = i.energy_site_id AND (a.detail->>'corrected')::int > 0
      AND i.interval_start BETWEEN (a.detail->>'first')::timestamptz AND (a.detail->>'last')::timestamptz
      AND a.occurred_at < coalesce((SELECT applied_at FROM schema_migrations WHERE name = '0097_privacy_notice_acknowledgements.sql'), 'infinity'))
  GROUP BY 1 ORDER BY 1`;

const c = new pg.Client({ connectionString: url });
await c.connect();
let failed = 0;
try {
  const hasMigrations = (await c.query(`SELECT to_regclass('public.schema_migrations') IS NOT NULL AS ok`)).rows[0].ok;
  const applied = new Set(hasMigrations ? (await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name) : []);
  console.log(`schema: ${applied.size} migrations applied${applied.size ? ` (latest ${[...applied].sort().at(-1)})` : ''}`);
  for (const k of CHECKS) {
    if (applied.has(k.migration)) { console.log(`SKIP  ${k.name}: enforced by ${k.migration}`); continue; }
    const exists = (await c.query('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${k.table}`])).rows[0].ok;
    if (!exists) { console.log(`SKIP  ${k.name}: table ${k.table} does not exist yet`); continue; }
    const rows = (await c.query(k.sql)).rows;
    if (rows.length) {
      failed++;
      console.log(`FAIL  ${k.name}: ${rows.length} conflicting key(s), e.g. ${rows.slice(0, 5).map((r) => `${r.key}×${r.n}`).join(', ')}`);
    } else console.log(`PASS  ${k.name}`);
  }
  if (applied.has('0024_channel_provenance.sql')) {
    const rows = (await c.query(DOUBT)).rows;
    if (!rows.length) console.log('PASS  the origin of every imported reading can be relied on');
    for (const r of rows) console.log(`NOTE  ${r.site}: ${r.n} imported readings from ${r.first} to ${r.last} whose origin cannot be proved for every channel (docs/114 §3). Nothing is changed; it does not prevent the upgrade`);
  }
} finally { await c.end(); }
console.log(failed ? `preflight: ${failed} check(s) failed. Resolve them (finance or support decision) before migrating.` : 'preflight: safe to migrate');
process.exit(failed ? 1 : 0);
