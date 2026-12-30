// Synthetic development seed. Idempotent: wipes and reloads fixture tenants.
// Single source: @tropos/shared/fixtures (the same data the Driver app ships).
import { CHARGING_SITES, ENERGY_SITES, FLEET_ASSIGNMENTS, NETWORK_TENANT, SITE_AGREEMENTS, TENANTS, TRANSITION_AGENCIES, TRANSITION_GUEST, TRANSITION_DATASETS, TRANSITION_MONTHLY_DATASETS, TRANSITION_JURISDICTIONS, TRANSITION_OPT_IN, TRANSITION_SYSTEMS, TRANSITION_USERS, USERS, VEHICLES } from '@tropos/shared/fixtures';
import { pathToFileURL } from 'node:url';
import { insertObservation, writeManifest } from '../services/transition-data';
import { priceSession, tariffFromDecimal, validateSubmission, METHOD_REGISTER_VERSION } from '@tropos/shared';
import type { Db, Queryable } from './db';
import { generateIntervals, SYNTHETIC_SCENARIOS } from '../integrations/energy/synthetic';

async function insertMany(q: Queryable, table: string, cols: string[], rows: unknown[][], chunk = 400) {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(',')})`).join(',');
    await q.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${values}`, params);
  }
}

const OCPP_ABBR = (id: string) => id.replace(/^(reap|gp|gog)-/, '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);

export interface SeedOptions { now?: Date; energyDays?: number;
  /** Demo/e2e only: leave one recent anonymous card payment with an UNKNOWN provider outcome (status 'authorised', no
   *  provider reference, no receipt) for the reconciliation-case journey. API test harnesses leave it off. */
  unconfirmedDemoPayment?: boolean;
  /** Also load approved public-data snapshots kept on this machine (data/public-local/worldbank, or PUBLIC_DATA_DIR).
   *  The demo server and the seed CLI set it; test harnesses leave it off so test runs match CI. */
  localPublicData?: boolean;
  /** C.9.0: demo only, when AI_PROVIDER=mock (the free in-process test model). Small SYNTHETIC budgets so the Energy
   *  Copilot can be demonstrated. Never set by tests or real deployments, where nobody is entitled until a platform
   *  administrator sets a budget. */
  demoAiBudgets?: boolean }

export async function seed(db: Db, opts: SeedOptions = {}) {
  const now = opts.now ?? new Date();
  const energyDays = opts.energyDays ?? 35;
  await db.sys(async (q) => {
    await q.query(`TRUNCATE tenants, users, memberships, departments, audit_events, idempotency_keys, sites, chargers, connectors,
      tariff_versions, vehicles, vehicle_assignments, consents, charging_sessions, charger_commands, wallets, ledger_entries, payments,
      refunds, support_cases, portfolios, energy_sites, energy_devices, integration_connections, alarms, work_orders, documents,
      energy_intervals, device_readings, session_meter_values, vehicle_telemetry, invitations, site_agreements, case_events,
      receipt_sequences, payment_operations, telemetry_raw, auth_sessions, auth_refresh_history, rate_limit_buckets, jobs,
      privacy_preferences, data_requests, notifications, push_tokens, maintenance_plans, report_schedules, payment_webhooks,
      depots, charging_plans, fleet_plan_items, fleet_plans, transition_jurisdictions, transition_agencies CASCADE`);

    await insertMany(q, 'tenants', ['id', 'slug', 'name', 'kind', 'territory', 'plan_id', 'products'],
      TENANTS.map((t) => [t.id, t.slug, t.name, t.kind, t.territory, t.plan, t.products]));
    await q.query(`UPDATE tenants SET billing_class='internal' WHERE plan_id='internal'`);
    await insertMany(q, 'users', ['id', 'email', 'display_name', 'mfa_enrolled'],
      USERS.map((u) => [u.id, u.email, u.displayName, u.memberships.some((m) => m.role === 'platform_admin')]));
    await insertMany(q, 'memberships', ['tenant_id', 'user_id', 'role', 'site_ids'],
      USERS.flatMap((u) => u.memberships.map((m) => [m.tenantId, u.id, m.role, m.siteIds ?? null])));
    await insertMany(q, 'departments', ['id', 'tenant_id', 'name', 'budget_minor'], [
      ['dep_gog_health', 'ten_gog', 'Ministry of Health', 1_200_000], ['dep_gog_infra', 'ten_gog', 'Ministry of Infrastructure', 900_000],
      ['dep_gog_police', 'ten_gog', 'Royal Grenada Police Force', 1_500_000],
    ]);

    // ── Energy (sites first: charging sites reference them) ─────────────
    const portfolios = [...new Map(ENERGY_SITES.map((s) => [`${s.tenantId}|${s.portfolio}`, s])).values()];
    await insertMany(q, 'portfolios', ['id', 'tenant_id', 'name'],
      portfolios.map((s, i) => [`pf_${i + 1}`, s.tenantId, s.portfolio]));
    const pfId = (s: (typeof ENERGY_SITES)[number]) => `pf_${portfolios.findIndex((p) => p.tenantId === s.tenantId && p.portfolio === s.portfolio) + 1}`;
    await insertMany(q, 'energy_sites', ['id', 'tenant_id', 'portfolio_id', 'name', 'segment', 'parish', 'lat', 'lng', 'dc_kwp', 'commissioned_on', 'commissioning_basis', 'ref_yield_kwh_per_kwp_day', 'record_kind', 'ac_kw', 'location_precision'],
      ENERGY_SITES.map((s) => [s.id, s.tenantId, pfId(s), s.name, s.segment, s.parish, s.lat, s.lng, s.dcKwp, s.commissionedOn, s.commissionedOn ? 'legacy_unverified' : null, s.refYieldPerDay, s.recordKind ?? 'synthetic', s.acKw ?? null, s.locationPrecision ?? 'surveyed']));
    await insertMany(q, 'energy_devices', ['id', 'tenant_id', 'energy_site_id', 'kind', 'manufacturer', 'model', 'serial', 'rated_kw', 'capacity_kwh', 'dc_kwp', 'adapter', 'warranty_until', 'status'],
      ENERGY_SITES.flatMap((s) => s.devices.map((d) => [d.id, s.tenantId, s.id, d.kind, d.manufacturer, d.model, d.serial, d.ratedKw ?? null, d.capacityKwh ?? null, d.dcKwp ?? null, d.adapter, d.warrantyUntil ?? null, s.lifecycle === 'planned' ? 'maintenance' : 'in_service'])));
    const adapters = ENERGY_SITES.flatMap((s) => [...new Set(s.devices.map((d) => d.adapter).filter((a) => a !== 'none'))].map((a) => [s, a] as const));
    await insertMany(q, 'integration_connections', ['id', 'tenant_id', 'adapter', 'scope_ref', 'status'],
      adapters.map(([s, a], i) => [`int_${i + 1}`, s.tenantId, a, `SIM-${s.id}`, 'simulated']));

    const intervals = ENERGY_SITES.filter((s) => s.lifecycle !== 'planned').flatMap((s) => generateIntervals(s, { days: energyDays, end: now }));
    await insertMany(q, 'energy_intervals',
      ['tenant_id', 'energy_site_id', 'interval_start', 'generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'battery_soc_pct', 'poa_irradiation_kwh_m2', 'source', 'quality', 'provider'],
      intervals.map((r) => [r.tenant_id, r.energy_site_id, r.interval_start, r.generation_kwh, r.consumption_kwh, r.grid_import_kwh, r.grid_export_kwh, r.battery_charge_kwh, r.battery_discharge_kwh, r.battery_soc_pct, r.poa_irradiation_kwh_m2, 'measured', r.quality, r.provider]), 300);

    const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
    const trip = SYNTHETIC_SCENARIOS.harbourInverterTrip;
    await insertMany(q, 'alarms', ['id', 'tenant_id', 'energy_site_id', 'device_id', 'vendor_code', 'severity', 'message', 'source', 'raised_at', 'cleared_at'], [
      ['alm_1', 'ten_harbour', 'esite_harbour_cold', 'edev_harbour_inv3', 'SIM-2032', 'major', 'Inverter offline — grid over-voltage trip (simulated)', 'reported', ago(trip.fromDaysAgo), ago(trip.toDaysAgo)],
      ['alm_2', 'ten_reap', 'esite_res_morne', 'edev_res_inv', 'SIM-COMMS', 'minor', 'Monitoring gateway offline for 6 h (simulated)', 'calculated', ago(3), ago(2.7)],
      ['alm_3', 'ten_coral', 'esite_coral_resort', 'edev_coral_inv1', 'SIM-STR4', 'minor', 'String 4 current 18% below peers — possible soiling/shading (simulated)', 'calculated', ago(2), null],
    ]);
    await insertMany(q, 'work_orders', ['id', 'tenant_id', 'energy_site_id', 'alarm_id', 'kind', 'title', 'state', 'assignee_user_id', 'due_on', 'created_by'], [
      ['wo_1', 'ten_harbour', 'esite_harbour_cold', 'alm_1', 'corrective', 'Investigate SG50CX over-voltage trips; check utility voltage logs', 'done', 'usr_tech', ago(9).slice(0, 10), 'usr_energymgr'],
      ['wo_2', 'ten_coral', 'esite_coral_resort', 'alm_3', 'thermal_drone', 'Thermal drone inspection — array block B (string 4)', 'scheduled', null, ago(-5).slice(0, 10), 'usr_energymgr'],
      ['wo_3', 'ten_harbour', 'esite_harbour_cold', null, 'preventive', 'Quarterly module cleaning and torque check', 'open', 'usr_tech', ago(-14).slice(0, 10), 'usr_energymgr'],
      // C.9.6.3 (B34): a SYNTHETIC overdue corrective job, so the maintenance attention queue has something to show.
      ['wo_4', 'ten_reap', 'esite_res_morne', 'alm_2', 'corrective', 'Restore monitoring gateway; confirm data backfill (synthetic)', 'in_progress', null, ago(2).slice(0, 10), 'usr_energymgr'],
    ]);

    // ── Charging network ────────────────────────────────────────────────
    const energyBySite = new Map(ENERGY_SITES.filter((e) => e.chargingSiteId).map((e) => [e.chargingSiteId!, e]));
    await insertMany(q, 'sites', ['id', 'tenant_id', 'host_tenant_id', 'network', 'name', 'address', 'parish', 'lat', 'lng', 'access', 'lifecycle', 'hours', 'amenities', 'why', 'access_note', 'energy_site_id', 'data_source'],
      CHARGING_SITES.map((s) => {
        const e = energyBySite.get(s.id);
        return [s.id, NETWORK_TENANT[s.network], e?.tenantId ?? null, s.network, s.name, s.address, s.parish, s.lat, s.lng, s.access, s.status, s.hours, s.amenities, s.why ?? null, s.accessNote ?? null, e?.id ?? null, 'reported'];
      }));
    await insertMany(q, 'chargers', ['id', 'tenant_id', 'site_id', 'ocpp_id', 'protocol', 'adapter', 'vendor', 'model', 'last_seen_at'],
      CHARGING_SITES.map((s) => {
        const allOffline = s.connectors.every((c) => c.state === 'offline' || c.state === 'planned');
        return [`chg_${s.id.replace(/-/g, '_')}`, NETWORK_TENANT[s.network], s.id, `GND-${s.network.toUpperCase()}-${OCPP_ABBR(s.id)}-01`, 'sim', 'sim.ocpp16', 'Simulated', s.connectors.some((c) => c.mode === 'DC') ? 'Sim DC 60' : 'Sim AC 22',
          s.status === 'planned' ? null : allOffline ? ago(0.3) : now.toISOString()];
      }));
    await insertMany(q, 'connectors', ['charger_id', 'connector_no', 'tenant_id', 'standard', 'power_kw', 'mode', 'status', 'status_observed_at', 'note'],
      CHARGING_SITES.flatMap((s) => s.connectors.map((c, i) => [`chg_${s.id.replace(/-/g, '_')}`, i + 1, NETWORK_TENANT[s.network], c.type, c.kw, c.mode, c.state,
        s.status === 'planned' ? null : now.toISOString(), c.note ?? null])));

    const tariffs = CHARGING_SITES.map((s) => tariffFromDecimal(`trf_${s.id.replace(/-/g, '_')}_v1`, s.price ?? 0, s.idle, { effectiveFrom: '2026-01-01T00:00:00Z' }));
    await insertMany(q, 'tariff_versions', ['id', 'tenant_id', 'site_id', 'currency', 'energy_price_minor_per_kwh', 'idle_fee_minor_per_min', 'idle_grace_min', 'session_fee_minor', 'tax_rate', 'effective_from'],
      tariffs.map((t, i) => [t.id, NETWORK_TENANT[CHARGING_SITES[i]!.network], CHARGING_SITES[i]!.id, t.currency, t.energyPriceMinorPerKwh, t.idleFeeMinorPerMin, t.idleGraceMin, t.sessionFeeMinor, t.taxRate, t.effectiveFrom]));

    // ── Vehicles, consent, wallet ───────────────────────────────────────
    await insertMany(q, 'vehicles', ['id', 'tenant_id', 'owner_user_id', 'make', 'model', 'plate', 'battery_kwh', 'inlet', 'km_per_kwh', 'depot', 'telematics', 'department_id'],
      VEHICLES.map((v) => [v.id, v.tenantId, v.ownerUserId, v.make, v.model, v.plate, v.batteryKwh, v.inlet, v.kmPerKwh, v.depot ?? null, v.telematics, v.departmentId ?? null]));
    // Depots named on fleet vehicles. Connection capacity and bay counts are NOT known for the
    // synthetic fleets, so they stay NULL (shown as "not recorded"); Coral Cove links to its charging site.
    const depotRows = [...new Map(VEHICLES.filter((v) => v.depot && !v.ownerUserId).map((v) => [`${v.tenantId}|${v.depot}`, v])).values()]
      .map((v) => [`dpt_${v.depot!.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, v.tenantId, v.depot!, v.depot === 'Coral Cove' ? 'reap-grand-anse' : null, null, null]);
    await insertMany(q, 'depots', ['id', 'tenant_id', 'name', 'site_id', 'capacity_kw', 'bays'], depotRows);
    // Next departure at the given local (AST, UTC−4) time.
    const nextLocal = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); let t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h! + 4, m!); while (t <= now.getTime()) t += 86_400_000; return new Date(t).toISOString(); };
    await insertMany(q, 'vehicle_assignments', ['vehicle_id', 'user_id', 'tenant_id', 'valid_from', 'departure_at', 'required_soc_pct', 'note', 'assigned_by'],
      FLEET_ASSIGNMENTS.map((a) => [a.vehicleId, a.userId, a.tenantId, ago(30), nextLocal(a.departureLocal), a.requiredSocPct, a.note ?? null, a.tenantId === 'ten_gog' ? 'usr_fleetmgr' : 'usr_siteowner']));
    await insertMany(q, 'consents', ['id', 'tenant_id', 'subject_user_id', 'vehicle_id', 'purpose', 'provider', 'scopes', 'notice_version', 'granted_at'], [
      ['cns_kona', 'ten_public', 'usr_driver', 'veh_kona', 'vehicle_telemetry', 'sim.oem', ['soc', 'range', 'charge_state'], 'privacy-notice-2026-11', ago(20)],
    ]);
    await insertMany(q, 'vehicle_telemetry', ['tenant_id', 'vehicle_id', 'consent_id', 'observed_at', 'soc_pct', 'range_km', 'charging', 'provider'], [
      ['ten_public', 'veh_kona', 'cns_kona', new Date(now.getTime() - 2 * 60_000).toISOString(), 42, 158, false, 'sim.oem'],
    ]);
    // Organisation-level telematics authorisation for fleet vehicles (no location scope).
    const fleetConnected = VEHICLES.filter((v) => v.ownerUserId == null && v.telematics === 'sim.oem');
    const mgr = (t: string) => (t === 'ten_gog' ? 'usr_fleetmgr' : 'usr_siteowner');
    await insertMany(q, 'consents', ['id', 'tenant_id', 'subject_user_id', 'vehicle_id', 'purpose', 'provider', 'scopes', 'notice_version', 'granted_at'],
      fleetConnected.map((v) => [`cns_${v.id.slice(4)}`, v.tenantId, mgr(v.tenantId), v.id, 'fleet_telematics', 'sim.oem', ['soc', 'range', 'charge_state'], 'fleet-notice-2026-11', ago(60)]));
    const staleMin: Record<string, number> = { veh_gog_002: 75, veh_gog_005: 200 };
    await insertMany(q, 'vehicle_telemetry', ['tenant_id', 'vehicle_id', 'consent_id', 'observed_at', 'soc_pct', 'range_km', 'charging', 'provider'],
      fleetConnected.map((v, i) => { const soc = [91, 42, 19, 78, 64, 33, 57, 12, 55, 38][i % 10]!; return [v.tenantId, v.id, `cns_${v.id.slice(4)}`, new Date(now.getTime() - (staleMin[v.id] ?? 1 + (i % 4)) * 60_000).toISOString(), soc, Math.round((soc / 100) * v.batteryKwh * v.kmPerKwh), false, 'sim.oem']; }));
    const synth = USERS.filter((u) => u.id.startsWith('usr_drv_')).map((u) => u.id);
    await insertMany(q, 'wallets', ['user_id', 'tenant_id', 'currency', 'balance_minor'], [['usr_driver', 'ten_public', 'XCD', 18_640], ['usr_fleetdriver', 'ten_public', 'XCD', 0], ['usr_shuttle', 'ten_public', 'XCD', 0], ...synth.map((u) => [u, 'ten_public', 'XCD', 50_000])]);
    await insertMany(q, 'ledger_entries', ['tenant_id', 'user_id', 'kind', 'amount_minor', 'currency'], [['ten_public', 'usr_driver', 'topup', 18_640, 'XCD'], ...synth.map((u) => ['ten_public', u, 'topup', 50_000, 'XCD'])]);

    // ── Historical sessions (priced from tariffs — never hard-coded totals) ─
    const live = CHARGING_SITES.filter((s) => s.status === 'live' && s.price != null);
    const rnd = (() => { let x = 42; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); })();
    const sessions: unknown[][] = [];
    const payments: unknown[][] = [];
    const fleet = VEHICLES.filter((v) => v.tenantId === 'ten_gog');
    for (let i = 0; i < 420; i++) {
      const site = live[Math.floor(rnd() * live.length)]!;
      const t = tariffs[CHARGING_SITES.indexOf(site)]!;
      const coral = site.id === 'reap-grand-anse' && rnd() < 0.3;
      const isFleet = coral || rnd() < 0.35;
      const fleetPool = coral ? VEHICLES.filter((v) => v.tenantId === 'ten_coral') : fleet;
      const veh = isFleet ? fleetPool[Math.floor(rnd() * fleetPool.length)]! : rnd() < 0.08 ? VEHICLES[0]! : null;
      const wh = Math.round((8 + rnd() * 38) * 1000);
      const start = Math.round(rnd() * 5_000_000_000);
      const startedAt = new Date(now.getTime() - (1 + rnd() * 58) * 86_400_000);
      const endedAt = new Date(startedAt.getTime() + (20 + rnd() * 70) * 60_000);
      const p = priceSession(t, start, start + wh, Math.floor(rnd() * 14));
      const id = `ses_h${String(i).padStart(4, '0')}`;
      const userId = veh?.id === 'veh_kona' ? 'usr_driver' : !isFleet && i % 7 === 0 ? synth[(i / 7) % synth.length]! : null;
      sessions.push([id, NETWORK_TENANT[site.network], isFleet ? veh!.tenantId : 'ten_public', userId, veh?.id ?? null, site.id, `chg_${site.id.replace(/-/g, '_')}`, 1, 'completed', t.id,
        isFleet ? 'fleet_account' : 'wallet', start, start + wh, startedAt.toISOString(), startedAt.toISOString(), endedAt.toISOString(), p.gross.amountMinor, p.net.amountMinor, p.tax.amountMinor, 'XCD', true]);
      payments.push([`pay_h${String(i).padStart(4, '0')}`, NETWORK_TENANT[site.network], id, userId, isFleet ? 'fleet_invoice' : userId ? 'wallet' : 'pay.sandbox', isFleet || userId ? null : `SBX-${i}`, p.gross.amountMinor, 'XCD', 'captured', endedAt.toISOString()]);
    }
    await insertMany(q, 'charging_sessions', ['id', 'tenant_id', 'driver_tenant_id', 'user_id', 'vehicle_id', 'site_id', 'charger_id', 'connector_no', 'state', 'tariff_version_id', 'payment_method',
      'meter_start_wh', 'meter_stop_wh', 'requested_at', 'started_at', 'ended_at', 'gross_minor', 'net_minor', 'tax_minor', 'currency', 'simulated'], sessions, 200);
    if (opts.unconfirmedDemoPayment) {
      const last = [...payments].reverse().find((x) => x[1] === 'ten_reap' && x[4] === 'pay.sandbox');
      if (last) { last[5] = null; last[8] = 'authorised'; }
    }
    await insertMany(q, 'payments', ['id', 'tenant_id', 'session_id', 'user_id', 'provider', 'provider_ref', 'amount_minor', 'currency', 'status', 'created_at'], payments, 300);

    // Gap-free receipt numbers for historical captured payments, then continue the sequences.
    await q.query(`WITH n AS (SELECT id, tenant_id, extract(year FROM created_at)::int y, row_number() OVER (PARTITION BY tenant_id, extract(year FROM created_at) ORDER BY created_at, id) rn FROM payments WHERE status='captured')
      UPDATE payments p SET receipt_number = 'R-' || upper(substr(n.tenant_id, 5, 8)) || '-' || n.y || '-' || lpad(n.rn::text, 6, '0') FROM n WHERE n.id=p.id`);
    await q.query(`INSERT INTO receipt_sequences (tenant_id, year, next_no) SELECT tenant_id, extract(year FROM created_at)::int, count(*) + 1 FROM payments WHERE receipt_number IS NOT NULL GROUP BY 1,2`);
    await insertMany(q, 'site_agreements', ['site_id', 'tenant_id', 'host_tenant_id', 'host_share_bps', 'agreement_ref', 'effective_from'], SITE_AGREEMENTS.map((a) => [a.siteId, a.operator, a.host, a.shareBps, a.ref, a.from]));

    // Support inbox and disputes (synthetic drivers, real session/payment links).
    const drvSessions = (await q.query<{ id: string; tenant_id: string; site_id: string; user_id: string; gross_minor: string; pay: string }>(
      `SELECT s.id, s.tenant_id, s.site_id, s.user_id, s.gross_minor, p.id AS pay FROM charging_sessions s JOIN payments p ON p.session_id=s.id WHERE s.user_id LIKE 'usr_drv_%' AND s.tenant_id='ten_reap' ORDER BY s.ended_at DESC LIMIT 5`)).rows;
    const reasons = ['Charging stopped at 41% but I was billed for the full time', 'Session never started, but the payment went through', 'Idle fee disputed — the car was unplugged on time', 'Charged twice for one session', 'Billed energy looks higher than my car reported'];
    const channels = ['in_app', 'whatsapp', 'in_app', 'phone', 'in_app'];
    const cases = drvSessions.map((r, i) => [`sup_d${i + 1}`, r.tenant_id, r.user_id, 'billing', r.site_id, r.id, r.pay, reasons[i]!, Math.max(100, Math.round(Number(r.gross_minor) * (i === 2 ? 0.25 : i === 4 ? 0.3 : 1))), channels[i]!, i === 2 ? 'waiting' : 'open', ago(i === 0 ? 1.3 : 0.2 + i * 0.3)]);
    await insertMany(q, 'support_cases', ['id', 'tenant_id', 'reporter_user_id', 'category', 'site_id', 'session_id', 'payment_id', 'description', 'requested_amount_minor', 'channel', 'state', 'created_at'], cases);
    await insertMany(q, 'support_cases', ['id', 'tenant_id', 'reporter_user_id', 'category', 'site_id', 'description', 'state', 'channel', 'created_at'], [
      ['sup_1', 'ten_reap', 'usr_driver', 'charger_fault', 'reap-grand-anse', 'CHAdeMO connector locked after session (synthetic case).', 'in_progress', 'in_app', ago(0.4)],
      ['sup_2', 'ten_reap', 'usr_drv_02', 'access', 'reap-airport', 'Cannot start with my RFID tag (synthetic case).', 'open', 'whatsapp', ago(0.05)],
      ['sup_3', 'ten_green', 'usr_drv_04', 'app', 'gp-spiceland', 'Receipt not received by email (synthetic case).', 'waiting', 'in_app', ago(0.2)],
    ]);
    await q.query(`INSERT INTO case_events (case_id, tenant_id, actor_user_id, kind, body, created_at) SELECT id, tenant_id, reporter_user_id, 'created', description, created_at FROM support_cases`);
    await seedTransition(q, now);
    await seedPublicData(q, !!opts.localPublicData);
  });
  if (opts.demoAiBudgets) await db.sys(async (q) => {
    const t = now.toISOString();
    const rows: [string, string, string | null, string | null, number][] = [['aib_demo_platform', 'platform', null, null, 50], ['aib_demo_energy', 'product', 'energy', null, 25], ['aib_demo_field', 'product', 'field', null, 25],
      ...TENANTS.filter((x) => x.products.includes('energy')).flatMap((x) => [[`aib_demo_${x.id}`, 'tenant', 'energy', x.id, 5], [`aib_demo_field_${x.id}`, 'tenant', 'field', x.id, 5]] as [string, string, string | null, string | null, number][])];
    for (const [id, scope, product, tenant, usd] of rows)
      await q.query(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [id, scope, product, tenant, usd * 1_000_000, t]);
  });
  return { energyIntervals: (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM energy_intervals')).rows[0]!.n };
}

/** Tropos Transition demonstration data: entirely synthetic (packages/shared/src/fixtures/transition.ts). Every dataset
 *  goes through the same validator as a real submission, and published ones get a contributor → reviewer → publisher
 *  history so the workflow is visible. */
async function seedTransition(q: Queryable, now: Date) {
  const at = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  // Every fixture jurisdiction is a DEMONSTRATION jurisdiction: the database then accepts only synthetic data there.
  await insertMany(q, 'transition_jurisdictions', ['code', 'name', 'hosting_note', 'regional_opt_in', 'demonstration'],
    TRANSITION_JURISDICTIONS.map((j) => [j.code, j.name, j.hostingNote, (TRANSITION_OPT_IN as readonly string[]).includes(j.code), true]));
  await insertMany(q, 'transition_systems', ['id', 'jurisdiction', 'name', 'boundary_note'], TRANSITION_SYSTEMS.map((x) => [x.id, x.jurisdiction, x.name, x.boundaryNote]));
  await insertMany(q, 'transition_agencies', ['id', 'jurisdiction', 'name', 'kind'], TRANSITION_AGENCIES.map((a) => [a.id, a.jurisdiction, a.name, a.kind]));
  await insertMany(q, 'users', ['id', 'email', 'display_name', 'mfa_enrolled'], TRANSITION_USERS.map((u) => [u.id, u.email, u.displayName, false]));
  await insertMany(q, 'transition_members', ['user_id', 'jurisdiction', 'agency_id', 'role'],
    TRANSITION_USERS.flatMap((u) => (u.jurisdiction ? u.roles.map((r) => [u.id, u.jurisdiction, u.agency, r]) : [])));
  await insertMany(q, 'users', ['id', 'email', 'display_name', 'mfa_enrolled'], [[TRANSITION_GUEST.id, TRANSITION_GUEST.email, TRANSITION_GUEST.displayName, false]]);
  await insertMany(q, 'transition_members', ['user_id', 'jurisdiction', 'agency_id', 'role'], TRANSITION_GUEST.memberships.map((m) => [TRANSITION_GUEST.id, m.jurisdiction, m.agency, 'viewer']));
  await insertMany(q, 'transition_regional_members', ['user_id', 'agency_id'], TRANSITION_USERS.filter((u) => !u.jurisdiction).map((u) => [u.id, u.agency]));
  const reviewer = (j: string) => TRANSITION_USERS.find((u) => u.jurisdiction === j && (u.roles as readonly string[]).includes('reviewer'))!.id;
  const publisher = (j: string) => TRANSITION_USERS.find((u) => u.jurisdiction === j && (u.roles as readonly string[]).includes('publisher'))!.id;
  // SYNTHETIC per-jurisdiction methodology approvals (Grenada only; Island A has none, so nothing carries over).
  // Proposed by the regulator analyst, confirmed by the ministry director: two different people.
  for (const [subject, version] of [['re_generation_share', '2.0'], ['re_capacity_share', '1.0']] as const) {
    const id = (await q.query<{ id: number }>(`INSERT INTO transition_method_decisions (jurisdiction,subject_kind,subject,version,decision,institution,reference,evidence_ref,decided_on,effective_from,applicability,limitations,synthetic,proposed_by,created_at)
      VALUES ('GD','method',$1,$2,'approved','Ministry responsible for energy (synthetic account)',$3,'synthetic demonstration — no real decision exists','2026-06-30','2023',
      'National reporting of the electricity sector, all three electricity systems','Synthetic demonstration approval: not a decision of the Government of Grenada',true,'usr_tr_review',$4) RETURNING id`,
      [subject, version, `SYNTHETIC-APPROVAL-${subject.toUpperCase()}`, at(300)])).rows[0]!.id;
    await q.query(`INSERT INTO transition_method_confirmations (decision_id,jurisdiction,confirmed_by,confirmed_at) VALUES ($1,'GD','usr_tr_publish',$2)`, [id, at(299)]);
  }
  for (const [i, d] of [...TRANSITION_DATASETS, ...TRANSITION_MONTHLY_DATASETS].entries()) {
    const systems = TRANSITION_SYSTEMS.filter((x) => x.jurisdiction === d.jurisdiction).map((x) => x.id);
    const v = validateSubmission(d.kind, d.csv, { systems, period: d.period, synthetic: true });
    if (!v.ok || !v.parsed) throw new Error(`synthetic Transition dataset ${d.id} is invalid: ${v.issues.map((x) => `${x.line}: ${x.message}`).join('; ')}`);
    const series = `${d.jurisdiction}|${d.kind}|${d.period}`;
    // The seed follows the same state machine the database enforces (migration 0028): insert as submitted, write
    // the rows, then each transition with its decision record.
    const steps: [string | null, string, string, string][] = [[null, 'submitted', d.submittedBy, 'contributor'], ['submitted', 'validated', d.submittedBy, 'system']];
    if (d.state === 'published') steps.push(['validated', 'reviewed', reviewer(d.jurisdiction), 'reviewer'], ['reviewed', 'approved', publisher(d.jurisdiction), 'publisher'], ['approved', 'published', publisher(d.jurisdiction), 'publisher']);
    const record = (k: number) => { const [from, to, actor, role] = steps[k]!; return q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [d.id, d.jurisdiction, from, to, actor, role, to === 'validated' ? 'automatic validation passed' : null, at(200 - i - k * 0.1)]); };
    await q.query(`INSERT INTO transition_datasets (id,jurisdiction,agency_id,kind,title,period_label,methodology_version,series_key,version,state,synthetic,source_statement,evidence_ref,validation,submitted_by,created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$13,$7,$8,'submitted',true,$9,'synthetic demonstration data',$10,$11,$12)`,
      [d.id, d.jurisdiction, d.agency, d.kind, d.title, d.period, series, d.version, 'SYNTHETIC demonstration data generated for Tropos; not supplied by any government, utility or regulator',
        JSON.stringify({ ok: true, rows: v.rowCount, issues: [] }), d.submittedBy, at(200 - i), METHOD_REGISTER_VERSION]);
    await record(0);
    const p = v.parsed;
    if (p.kind === 'observations') for (const o of p.rows) await insertObservation(q, d.id, d.jurisdiction, o);
    if (p.kind === 'projects') for (const o of p.rows) await q.query(`INSERT INTO transition_projects (dataset_id,jurisdiction,system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status,responsible_org,planned_commissioning,milestones) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [d.id, d.jurisdiction, o.systemId, o.name, o.technology, o.segment, o.status, o.acMw, o.dcMwp, o.storageMw, o.storageMwh, o.commissionedYear, o.dataStatus, o.responsibleOrg, o.plannedCommissioning, o.milestones ? JSON.stringify(o.milestones) : null]);
      if (p.kind === 'policy') for (const o of p.rows) await q.query(`INSERT INTO transition_policy_items (dataset_id,jurisdiction,record_type,ref,target_code,title,item_date,period_label,value,unit,status,responsible,evidence_ref,conditionality,policy_version,scenario,note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [d.id, d.jurisdiction, o.recordType, o.ref, o.targetCode, o.title, o.date, o.period, o.value, o.unit, o.status, o.responsible, o.evidenceRef, o.conditionality, o.policyVersion, o.scenario, o.note]);

    if (p.kind === 'ndc') for (const o of p.rows) await q.query(`INSERT INTO transition_ndc_targets (dataset_id,jurisdiction,ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref,baseline_value,target_direction) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [d.id, d.jurisdiction, o.ndcVersion, o.code, o.scope, o.description, o.conditionality, o.baselineYear, o.targetYear, o.indicator, o.targetValue, o.unit, o.responsibleAgency, o.implementationStatus, o.evidenceRef, o.baselineValue, o.targetDirection]);
    for (let k = 1; k < steps.length; k++) {
      await q.query('UPDATE transition_datasets SET state=$2 WHERE id=$1', [d.id, steps[k]![1]]);
      await record(k);
    }
    // A published release always has its manifest (migration 0030), written in the publishing transaction.
    if (d.state === 'published') {
      const row = (await q.query<Record<string, unknown>>('SELECT * FROM transition_datasets WHERE id=$1', [d.id])).rows[0]!;
      await writeManifest(q, row, publisher(d.jurisdiction), at(200 - i - 0.5));
    }
  }
}

/**
 * Phase 6.7: load approved public-data snapshots (real World Bank data) into demo and test databases.
 *   data/public/worldbank/        committed files; `npm run check` refuses any whose rights are not cleared for the
 *                                 public repository (none are today)
 *   data/public-local/worldbank/  gitignored: an approved snapshot kept on this machine only (or PUBLIC_DATA_DIR)
 * Public data is NOT synthetic and is not truncated by the seed: re-seeding re-ingests idempotently, so the data
 * survives demo restarts without touching synthetic operational records. Missing directories = nothing to load;
 * production loads snapshots with `npm run public-data:ingest`.
 */
async function seedPublicData(q: Queryable, includeLocal: boolean) {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { createHash } = await import('node:crypto');
  const { ingestWorldBankBundle, syncRegister } = await import('../services/public-data');
  const { syncPowerIndicators } = await import('../services/public-data-power');
  // The register and the NASA POWER parameters exist from the start, so screens can say "not cleared" before any
  // ingestion (no values: the source is AMBER and nothing is ingested by the seed).
  await syncRegister(q);
  await syncPowerIndicators(q);
  // Test runs stay deterministic (same as CI): the machine-local folder is read only when the caller asks for it.
  const local = !includeLocal ? null : process.env.PUBLIC_DATA_DIR ? pathToFileURL(`${process.env.PUBLIC_DATA_DIR}/`)
    : new URL('../../../../data/public-local/worldbank/', import.meta.url);
  const dirs = [new URL('../../../../data/public/worldbank/', import.meta.url), ...(local ? [local] : [])];
  for (const dir of dirs) {
    let files: string[] = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { continue; }
    for (const f of files) {
      const raw = readFileSync(new URL(f, dir), 'utf8');
      await ingestWorldBankBundle(q, JSON.parse(raw), { mode: 'snapshot', sha256: createHash('sha256').update(raw).digest('hex') });
    }
  }
}

