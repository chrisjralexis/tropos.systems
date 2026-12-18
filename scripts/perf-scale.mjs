#!/usr/bin/env node
// Synthetic scale test for the database layer (PostgreSQL only; never production).
//   node scripts/perf-scale.mjs <postgres-url-of-a-DISPOSABLE-database> <tier: s|m|l> [out.md]
// Seeds synthetic tenants/sites/chargers/drivers/sessions/payments/intervals/messages at the tier's size on top of
// the migrated schema, then runs EXPLAIN (ANALYZE, BUFFERS) on the hot queries and prints plan type and timing.
// Results describe THIS machine and THIS synthetic data only — they are not production capacity figures.
import pg from 'pg';
import { writeFileSync } from 'node:fs';

const [url, tierArg = 's', out] = process.argv.slice(2);
if (!url || !/\/tropos_perf/.test(url)) { console.error('usage: perf-scale.mjs postgres://…/tropos_perf_<x> s|m|l|x [out.md]  (database name must start with tropos_perf)'); process.exit(2); }
const TIERS = {
  s: { tenants: 5, sites: 10, chargers: 10, drivers: 100, sessionsPerDriver: 10, energySites: 10, days: 30, messages: 20_000 },
  m: { tenants: 20, sites: 100, chargers: 100, drivers: 1_000, sessionsPerDriver: 10, energySites: 100, days: 14, messages: 100_000 },
  l: { tenants: 50, sites: 500, chargers: 500, drivers: 10_000, sessionsPerDriver: 10, energySites: 1_000, days: 7, messages: 500_000 },
  // C.9.0.7: the brief's reference scale: 1,000 chargers, 10,000 fleet vehicles, 1,000 energy sites.
  x: { tenants: 50, sites: 1_000, chargers: 1_000, drivers: 10_000, sessionsPerDriver: 10, energySites: 1_000, days: 7, messages: 500_000, vehicles: 10_000 },
};
const T = TIERS[tierArg];
const c = new pg.Client({ connectionString: url });
await c.connect();
const t0 = Date.now();
const q = (sql, args) => c.query(sql, args);
const SKIP = process.env.PERF_SKIP_SEED === '1'; // re-measure existing data (e.g. after adding indexes)

if (!SKIP) {
// ── Seed (set-based SQL; synthetic identifiers only) ─────────────────────────────────────────
await q(`INSERT INTO tenants (id, slug, name, kind, territory, plan_id, products)
  SELECT 'ten_p' || g, 'p' || g, 'Perf tenant ' || g, 'cpo', 'GD', 'cpo_per_charger', ARRAY['operations'] FROM generate_series(1, ${T.tenants}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO tenants (id, slug, name, kind, territory, plan_id, products) VALUES ('ten_public','public','Public','consumer','GD','consumer',ARRAY['driver']) ON CONFLICT DO NOTHING`);
await q(`INSERT INTO users (id, email, display_name) SELECT 'usr_p' || g, 'perf' || g || '@example.invalid', 'Perf driver ' || g FROM generate_series(1, ${T.drivers}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO sites (id, tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours)
  SELECT 'perf-site-' || g, 'ten_p' || (1 + g % ${T.tenants}), 'perf', 'Perf site ' || g, 'Synthetic', 'St. George', 12.05, -61.75, 'public', 'live', '24h' FROM generate_series(1, ${T.sites}) g ON CONFLICT DO NOTHING`).catch((e) => { throw new Error(`sites seed: ${e.message}`); });
await q(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, last_seen_at)
  SELECT 'chg_perf_' || g, 'ten_p' || (1 + (g % ${T.sites}) % ${T.tenants}), 'perf-site-' || (1 + g % ${T.sites}), 'PERF-' || g, 'ocpp1.6j', now() FROM generate_series(1, ${T.chargers}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO connectors (charger_id, connector_no, tenant_id, standard, power_kw, mode, status)
  SELECT id, 1, tenant_id, 'CCS2', 50, 'DC', 'available' FROM chargers WHERE id LIKE 'chg_perf_%' ON CONFLICT DO NOTHING`);
await q(`INSERT INTO tariff_versions (id, tenant_id, site_id, currency, energy_price_minor_per_kwh, idle_fee_minor_per_min, idle_grace_min, session_fee_minor, tax_rate, effective_from)
  SELECT 'trf_perf_' || g, 'ten_p' || (1 + g % ${T.tenants}), 'perf-site-' || g, 'XCD', 120, 0, 10, 0, 0.15, now() - interval '400 days' FROM generate_series(1, ${T.sites}) g ON CONFLICT DO NOTHING`);
const nSes = T.drivers * T.sessionsPerDriver;
await q(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, requested_at, started_at, ended_at, gross_minor, net_minor, tax_minor, currency, simulated)
  SELECT 'ses_perf_' || g, ch.tenant_id, 'ten_public', 'usr_p' || (1 + g % ${T.drivers}), ch.site_id, ch.id, 1, 'completed', 'trf_perf_' || (1 + (substr(ch.site_id, 11)::int - 1) % ${T.sites}), 'card_sandbox',
    0, 10000 + g % 30000, ts, ts + interval '2 minutes', ts + interval '50 minutes', 1380, 1200, 180, 'XCD', true
  FROM generate_series(1, ${nSes}) g
  CROSS JOIN LATERAL (SELECT now() - (g % 86400) * interval '90 seconds' AS ts) t
  JOIN chargers ch ON ch.id = 'chg_perf_' || (1 + g % ${T.chargers}) ON CONFLICT DO NOTHING`);
await q(`INSERT INTO payments (id, tenant_id, session_id, user_id, provider, provider_ref, amount_minor, currency, status, created_at)
  SELECT 'pay_perf_' || substr(id, 10), tenant_id, id, user_id, 'pay.sandbox', 'ref_perf_' || substr(id, 10), gross_minor, 'XCD', 'captured', ended_at FROM charging_sessions WHERE id LIKE 'ses_perf_%' ON CONFLICT DO NOTHING`);
await q(`INSERT INTO portfolios (id, tenant_id, name) SELECT 'pf_perf_' || g, 'ten_p' || g, 'Perf portfolio ' || g FROM generate_series(1, ${T.tenants}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO energy_sites (id, tenant_id, portfolio_id, name, segment, parish, lat, lng, dc_kwp, commissioned_on, commissioning_basis, record_kind, ref_yield_kwh_per_kwp_day)
  SELECT 'esite_perf_' || g, 'ten_p' || (1 + g % ${T.tenants}), 'pf_perf_' || (1 + g % ${T.tenants}), 'Perf PV ' || g, 'commercial', 'St. George', 12.05, -61.75, 100, '2025-01-01', 'legacy_unverified', 'synthetic', 4.4 FROM generate_series(1, ${T.energySites}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, source, quality, provider)
  SELECT e.tenant_id, e.id, date_trunc('day', now()) - (i * interval '15 minutes'), greatest(0, 20 * sin(pi() * ((i % 96) / 96.0))), 8, 'measured', 'simulated', 'perf'
  FROM energy_sites e CROSS JOIN generate_series(1, ${T.days * 96}) i WHERE e.id LIKE 'esite_perf_%' ON CONFLICT DO NOTHING`);
await q(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state)
  SELECT 'doc_perf_' || g, 'ten_p' || (1 + g % ${T.tenants}), 'energy_site', 'esite_perf_' || (1 + g % ${T.energySites}), 'datasheet', 'local://x', repeat('a', 64), 'stored' FROM generate_series(1, ${T.energySites * 5}) g ON CONFLICT DO NOTHING`);
await q(`INSERT INTO csms_messages (source, station_id, tenant_id, charger_id, event, origin, frame_kind, msg_id, action, raw, outcome, received_at)
  SELECT 'citrineos', 'PERF-' || (1 + g % ${T.chargers}), 'ten_p' || (1 + (g % ${T.chargers}) % ${T.tenants}), 'chg_perf_' || (1 + g % ${T.chargers}), 'message', 'cs', 'call', 'm' || g, 'MeterValues', '[2]', 'applied', now() - g * interval '1 second'
  FROM generate_series(1, ${T.messages}) g`);
if (T.vehicles) await q(`INSERT INTO vehicles (id, tenant_id, make, model, plate, battery_kwh, inlet, km_per_kwh, depot)
  SELECT 'veh_perf_' || g, 'ten_p' || (1 + g % ${T.tenants}), 'Synthetic', 'EV ' || (g % 7), 'PERF' || g, 60, 'CCS2', 6.5, 'Depot ' || (g % 20) FROM generate_series(1, ${T.vehicles}) g ON CONFLICT DO NOTHING`);
}
await q('ANALYZE');
const seedS = ((Date.now() - t0) / 1000).toFixed(1);

// ── Hot queries ──────────────────────────────────────────────────────────────────────────────
const one = async (sql) => (await q(sql)).rows[0];
const site = (await one(`SELECT site_id FROM charging_sessions WHERE id LIKE 'ses_perf_%' LIMIT 1`)).site_id;
const QUERIES = [
  ['Driver history (user, recent 20)', `SELECT id FROM charging_sessions WHERE user_id='usr_p7' ORDER BY requested_at DESC LIMIT 20`],
  ['Operator sessions (tenant, 30 days)', `SELECT id FROM charging_sessions WHERE tenant_id='ten_p3' AND requested_at > now() - interval '30 days' ORDER BY requested_at DESC LIMIT 100`],
  ['Site sessions by end time (host statement)', `SELECT count(*), sum(gross_minor) FROM charging_sessions WHERE site_id='${site}' AND ended_at >= now() - interval '30 days'`],
  ['Active sessions (engine tick)', `SELECT id FROM charging_sessions WHERE state = ANY(ARRAY['requested','authorising','handshake','charging','suspended','finishing'])`],
  ['Payment by session (receipt)', `SELECT id FROM payments WHERE session_id='ses_perf_42'`],
  ['Payment by provider ref (webhook)', `SELECT id FROM payments WHERE provider='pay.sandbox' AND provider_ref='ref_perf_42'`],
  ['Documents by owner', `SELECT id FROM documents WHERE owner_type='energy_site' AND owner_id='esite_perf_3' AND deleted_at IS NULL`],
  ['Energy intervals, one site, 7 days', `SELECT sum(generation_kwh) FROM energy_intervals WHERE energy_site_id='esite_perf_3' AND interval_start >= now() - interval '7 days'`],
  ['Portfolio aggregation, one tenant, 7 days', `SELECT energy_site_id, sum(generation_kwh) FROM energy_intervals WHERE tenant_id='ten_p3' AND interval_start >= now() - interval '7 days' GROUP BY 1`],
  ['CSMS dedupe lookup', `SELECT 1 FROM csms_messages WHERE source='citrineos' AND station_id='PERF-5' AND origin='cs' AND msg_id='m5' AND frame_kind='call' AND outcome<>'duplicate' LIMIT 1`],
  ['Charger message log', `SELECT id FROM csms_messages WHERE charger_id='chg_perf_5' ORDER BY id DESC LIMIT 200`],
  // C.9.0.7 additions
  ['Fleet vehicles of one tenant (list)', `SELECT id, plate FROM vehicles WHERE tenant_id='ten_p3' ORDER BY plate LIMIT 200`],
  ['Chargers of one tenant with connector status', `SELECT c.id, k.status FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.tenant_id='ten_p3'`],
  ['Outbox: queued messages due', `SELECT id FROM outbound_messages WHERE state='queued' ORDER BY created_at LIMIT 50`],
  ['AI month-to-date use (budget check)', `SELECT coalesce(sum(cost_micros),0) FROM ai_usage WHERE period=to_char(now(),'YYYY-MM') AND product='energy' AND tenant_id='ten_p3'`],
];
const rows = [];
for (const [name, sql] of QUERIES) {
  const plan = (await q(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`)).rows[0]['QUERY PLAN'][0];
  const nodes = [];
  const walk = (n) => { nodes.push(n['Node Type'] + (n['Index Name'] ? ` (${n['Index Name']})` : n['Relation Name'] ? ` on ${n['Relation Name']}` : '')); (n.Plans ?? []).forEach(walk); };
  walk(plan.Plan);
  rows.push({ name, ms: plan['Execution Time'].toFixed(2), scan: nodes.filter((x) => /Scan/.test(x)).join('; ') });
}
const counts = Object.fromEntries(await Promise.all(['charging_sessions', 'payments', 'energy_intervals', 'csms_messages', 'documents'].map(async (t) => [t, Number((await one(`SELECT count(*) n FROM ${t}`)).n)])));
const md = [`### Tier ${tierArg.toUpperCase()} — ${JSON.stringify(T)}`, '', `Row counts: ${Object.entries(counts).map(([k, v]) => `${k} ${v.toLocaleString('en-GB')}`).join(' · ')} · seed ${seedS} s`, '',
  '| Query | Execution (ms) | Scans |', '|---|---:|---|', ...rows.map((r) => `| ${r.name} | ${r.ms} | ${r.scan} |`), ''].join('\n');
console.log(md);
if (out) writeFileSync(out, md + '\n', { flag: 'a' });
await c.end();
