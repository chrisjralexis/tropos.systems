// Reports of the charging business: operator, sessions per day, statement for the host of a site, and national totals with small groups withheld.
import type { Hono } from 'hono';
import { z } from 'zod';
import { avoidedTransportKg, CURRENCY_MINOR_DIGITS, factorNote, fromMinor, lastLocalDays, MIN_AGGREGATE_GROUP, money, type CurrencyCode, type Money, csvCell } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, num, queryParams, requireAuth, localEndOfToday, localStart, localMonthStart, REPORT_ZONE } from './common';
import { ctxFor, hasPerm, siteCondition } from '../auth/principal';
import { ApiError } from '../http/errors';
import { ACTIVE_STATES } from '../services/charging';
import { inService, usable } from '../services/energy-basis';
import { dataBasis, reportBasis, sourceOf, suppressGroups, territoryFactor, territoryScope } from '../services/aggregate';

type Row = Record<string, unknown>;
const Q = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });
// Displaced ICE assumptions (from the Operations prototype; VERIFY with ministry before publication).
const ICE_L_PER_100KM = 8.1;
const FLEET_KM_PER_KWH = 6.1;

/** Money for one site row. The currency comes from the sessions themselves, else the site's territory.
 *  Rows mixing currencies are never summed into one figure: the amounts are null and `mixedCurrency` is set. */
export function siteMoney<K extends string>(r: Row, keys: K[]): { currency: CurrencyCode | null; mixedCurrency: boolean } & Record<K, Money | null> {
  const mixed = num(r.ncur) > 1;
  const cur = ((r.cur ?? r.tcur) as CurrencyCode | null) ?? null;
  const out = { currency: mixed ? null : cur, mixedCurrency: mixed } as { currency: CurrencyCode | null; mixedCurrency: boolean } & Record<K, Money | null>;
  // Sessions without any price have no amount: that is not 0. A site without a session has earned nothing, and that is.
  for (const k of keys) (out as Record<K, Money | null>)[k] = mixed || !cur || (r[k] == null && num(r.n) > 0) ? null : money(num(r[k]), cur);
  return out;
}

/** What a row of completed sessions does not contain. The figures beside it cover the other sessions; nothing that is missing is added as zero. */
const MISSING_SQL = 'count(cs.id) - count(cs.meter_stop_wh - cs.meter_start_wh) no_energy, count(cs.id) - count(cs.gross_minor) no_price, count(cs.id) - count(cs.ended_at - cs.started_at) no_time';
const missingOf = (r: Row) => ({ energy: num(r.no_energy), price: num(r.no_price), duration: num(r.no_time) });
/** null when there were sessions and not one of them has what the figure needs. */
const unlessAll = (r: Row, missing: unknown, value: number) => (num(r.n) > 0 && num(missing) === num(r.n) ? null : value);
/** For aggregates across organisations: whether every session is in the energy, and no number of those that are not. */
const PART_NOTE = 'Some sessions have no meter reading at their start or end. They are counted, and their energy is not in the figures.';

export function registerReports(app: Hono<Env>, deps: Deps) {
  const period = (q: { from?: string; to?: string }) => {
    const to = q.to ? localStart(q.to) : deps.now();
    const from = q.from ? localStart(q.from) : new Date(to.getTime() - 60 * 86_400_000);
    if (!(from < to)) throw new ApiError('bad_request', 'from must be before to');
    return { from, to };
  };

  /**
   * National / utility intelligence. Cross-tenant AGGREGATES ONLY:
   *  - no user, vehicle, plate or session identifiers are ever returned
   *  - groups with fewer than MIN_AGGREGATE_GROUP sessions are suppressed
   */
  app.get('/v1/reports/national', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.aggregate')) throw new ApiError('forbidden', 'reports.aggregate required');
    const { from, to } = period(queryParams(c, Q));
    const terr = await territoryScope(deps, p, c.req.query('territory'));
    const args = [from.toISOString(), to.toISOString(), terr.code];
    const b = reportBasis(deps);
    const inTerrAll = `cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND s.territory = $3`;
    const inTerr = `${inTerrAll} AND ${b.sessions('cs')}`;
    const r = await deps.db.sys(async (q) => ({
      totals: (await q.query<Row>(`SELECT count(*) n, count(*) - count(cs.meter_stop_wh - cs.meter_start_wh) silent, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh, bool_or(cs.simulated) sim FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${inTerr}`, args)).rows[0]!,
      parish: (await q.query<Row>(`SELECT s.parish, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${inTerr} GROUP BY 1 ORDER BY 1`, args)).rows,
      network: (await q.query<Row>(`SELECT s.network, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${inTerr} GROUP BY 1 ORDER BY 1`, args)).rows,
      hourly: (await q.query<Row>(`SELECT extract(hour FROM cs.started_at AT TIME ZONE $4)::int h, count(*) n, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh
        FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${inTerr} GROUP BY 1 ORDER BY 1`, [...args, terr.timezone])).rows,
      infra: (await q.query<Row>(`SELECT count(DISTINCT s.id) FILTER (WHERE s.lifecycle='live') live_sites, count(DISTINCT s.id) FILTER (WHERE s.lifecycle='planned') planned_sites,
        count(k.*) FILTER (WHERE s.lifecycle='live') connectors, count(k.*) FILTER (WHERE s.lifecycle='live' AND k.mode='DC') dc_connectors,
        sum(k.power_kw) FILTER (WHERE s.lifecycle='live') installed_kw
        FROM sites s LEFT JOIN chargers c ON c.site_id=s.id LEFT JOIN connectors k ON k.charger_id=c.id WHERE s.territory = $1`, [terr.code])).rows[0]!,
      vehicles: (await q.query<Row>(`SELECT count(*) n FROM vehicles v JOIN tenants t ON t.id=v.tenant_id WHERE t.territory = $1 AND v.archived_at IS NULL`, [terr.code])).rows[0]!,
      // Any simulated interval makes the total simulated (bool_or: a mix is never "reported").
      solarGen: (await q.query<Row>(`SELECT sum(${usable('generation_kwh', 'i.')}) kwh, count(DISTINCT i.energy_site_id) n, bool_or(i.quality='simulated') sim
        FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE i.interval_start >= $1 AND i.interval_start < $2 AND e.territory = $3 AND ${b.intervals('i')} AND ${inService('i', 'e')}`, args)).rows[0]!,
      excluded: b.includeSynthetic ? null : (await q.query<Row>(`SELECT
          (SELECT count(*) FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${inTerrAll} AND cs.simulated) sessions,
          (SELECT count(*) FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE i.interval_start >= $1 AND i.interval_start < $2 AND e.territory = $3 AND i.quality='simulated') intervals`, args)).rows[0]!,
    }));
    await deps.db.sys((q) => audit(q, c, { tenantId: p.memberships[0]?.tenantId ?? null, action: 'report.national.generated', category: 'data_access', detail: { from: from.toISOString(), to: to.toISOString(), territory: terr.code } }));
    const factor = territoryFactor(terr.emissionFactorId);
    const days = (to.getTime() - from.getTime()) / 86_400_000;
    const simSessions = !!r.totals.sim, simSolar = !!r.solarGen.sim;
    const sessions = num(r.totals.n);
    const totalSuppressed = sessions > 0 && sessions < MIN_AGGREGATE_GROUP;
    const kwhOf = (x: Row) => (x.kwh == null ? null : num(x.kwh)), r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
    const groups = (rows: Row[], key: string) => suppressGroups(rows.map((x) => ({ key: x[key], n: num(x.n), kwh: kwhOf(x) })))
      .map((g) => (g.suppressed || totalSuppressed ? { [key]: g.key, sessions: null, energyKwh: null, suppressed: true } : { [key]: g.key, sessions: g.n, energyKwh: r1(g.kwh), suppressed: false }));
    const hours = suppressGroups(r.hourly.map((h) => ({ hour: num(h.h), n: num(h.n), kwh: kwhOf(h) })));
    const kwh = kwhOf(r.totals) ?? (sessions ? null : 0), energyComplete = !num(r.totals.silent), part = energyComplete ? {} : { energyNote: PART_NOTE };
    const solarN = num(r.solarGen.n);
    return c.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      territory: { code: terr.code, name: terr.name, timezone: terr.timezone },
      disclosure: { minGroupSize: MIN_AGGREGATE_GROUP, secondarySuppression: true, personalData: 'none',
        scope: `Tropos-connected chargers in ${terr.name} only — not a census of all chargers, and not national utility or grid data` },
      infrastructure: { liveSites: num(r.infra.live_sites), plannedSites: num(r.infra.planned_sites), connectors: num(r.infra.connectors), dcConnectors: num(r.infra.dc_connectors), installedKw: num(r.infra.installed_kw), source: 'reported' },
      utilisation: totalSuppressed ? { sessions: null, energyKwh: null, energyComplete: null, suppressed: true, source: sourceOf(simSessions, 'measured'), simulated: simSessions }
        : { sessions, energyKwh: r1(kwh), energyComplete, ...part, suppressed: false, source: kwh == null ? 'unavailable' : sourceOf(simSessions, 'measured'), simulated: simSessions },
      byParish: groups(r.parish, 'parish'),
      byNetwork: groups(r.network, 'network'),
      loadProfile: {
        source: 'calculated', scope: 'Tropos charging sessions only — this is not grid or national demand',
        methodology: 'session energy attributed to local start hour, averaged per day (upper-bound proxy for charging peak); hours with fewer than the minimum group are withheld',
        hours: hours.map((h) => ({ hour: h.hour, avgKw: h.suppressed || totalSuppressed || h.kwh == null ? null : Math.round((h.kwh / days) * 10) / 10, suppressed: h.suppressed || totalSuppressed })),
      },
      emissions: !factor ? { avoidedKgCo2: null, suppressed: totalSuppressed, source: 'unavailable', emissionFactorId: null, factorStatus: null, factorNote: null, note: `No emission factor is configured for ${terr.name}; no other territory's factor is substituted.` }
        : totalSuppressed ? { avoidedKgCo2: null, suppressed: true, source: 'estimated', emissionFactorId: factor.id, factorStatus: factor.status, factorNote: factorNote(factor) } : {
        avoidedKgCo2: kwh == null ? null : Math.round(avoidedTransportKg(kwh, FLEET_KM_PER_KWH, ICE_L_PER_100KM, factor)), ...part, source: kwh == null ? 'unavailable' : 'estimated', inputSource: sourceOf(simSessions, 'measured'), emissionFactorId: factor.id, factorStatus: factor.status, factorNote: factorNote(factor),
        assumptions: { kmPerKwh: FLEET_KM_PER_KWH, iceLitresPer100km: ICE_L_PER_100KM, gridKgCo2PerKwh: factor.gridKgCo2PerKwh },
      },
      adoption: { tropoRegisteredEvs: num(r.vehicles.n), source: 'reported', note: 'Vehicles registered on Tropos — not the national vehicle registry' },
      renewables: solarN === 0 ? { suppressed: false, monitoredSites: 0, generationKwh: null, avoidedKgCo2: null, source: 'unavailable', note: 'No Tropos-monitored installations in this territory and period' }
        : solarN < MIN_AGGREGATE_GROUP
          ? { suppressed: true, note: `Fewer than ${MIN_AGGREGATE_GROUP} monitored sites — figures withheld to protect individual clients` }
          : { suppressed: false, monitoredSites: solarN, generationKwh: r.solarGen.kwh == null ? null : Math.round(num(r.solarGen.kwh)), avoidedKgCo2: r.solarGen.kwh == null || !factor ? null : Math.round(num(r.solarGen.kwh) * factor.gridKgCo2PerKwh),
              source: sourceOf(simSolar, 'reported'), emissionSource: factor ? 'estimated' : 'unavailable', note: 'Tropos-monitored installations only, not national generation' },
      dataBasis: dataBasis(b, { containsSynthetic: simSessions || simSolar, excludedSyntheticSessions: num(r.excluded?.sessions), excludedSyntheticIntervals: num(r.excluded?.intervals), factor }),
    });
  });

  app.get('/v1/reports/operator', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.tenant')) throw new ApiError('forbidden', 'reports.tenant required');
    const { from, to } = period(queryParams(c, Q));
    // Whoever is limited to some sites gets a report about these sites only.
    const at = [from.toISOString(), to.toISOString()], a1: unknown[] = [...at], a2: unknown[] = [...at], a3: unknown[] = [...at];
    const ofSites = siteCondition(p, 'reports.tenant', a1, 'cs.site_id', 'cs.tenant_id', 's.host_tenant_id'), ofRefunds = siteCondition(p, 'payments.refund', a2, 'cs.site_id', 'r.tenant_id'), ofFailed = siteCondition(p, 'reports.tenant', a3, 'cs.site_id', 'y.tenant_id');
    const { rows, refunds, failed } = await deps.db.tx(ctxFor(p, 'reports.tenant'), async (q) => ({ rows: (await q.query<Row>(`SELECT cs.site_id, s.name, count(*) n, ${MISSING_SQL}, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh,
        sum(cs.gross_minor) gross, sum(cs.net_minor) net, sum(cs.tax_minor) tax,
        min(cs.currency) cur, count(DISTINCT cs.currency) ncur, (SELECT t.currency FROM territories t WHERE t.code=s.territory) tcur,
        sum(extract(epoch FROM cs.ended_at - cs.started_at))/3600.0 hours,
        (SELECT count(*) FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=cs.site_id) connectors
      FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND (tropos_visible(cs.tenant_id) OR tropos_visible(s.host_tenant_id)) AND ${ofSites}
      GROUP BY 1,2,s.territory ORDER BY 1`, a1)).rows,
      // C.10.1: refunds DECIDED in the period and processed, per currency (VAT-inclusive). The console used to add up the
      // refunds of the latest 200 payments, of any month, and subtract them from this month's revenue. A refund may
      // concern a session of an earlier period. Only for those who decide refunds; otherwise null, never an empty list that would read as "none".
      refunds: !hasPerm(p, 'payments.refund') ? null : (await q.query<Row>(`SELECT p.currency cur, count(*) n, sum(r.amount_minor) minor
        FROM refunds r JOIN payments p ON p.id=r.payment_id JOIN charging_sessions cs ON cs.id=p.session_id
        WHERE r.state='processed' AND r.created_at >= $1 AND r.created_at < $2 AND tropos_visible(r.tenant_id) AND ${ofRefunds} GROUP BY 1 ORDER BY 1`, a2)).rows,
      failed: num((await q.query<Row>(`SELECT count(*) n FROM payments y LEFT JOIN charging_sessions cs ON cs.id=y.session_id WHERE y.status IN ('failed','declined') AND y.created_at >= $1 AND y.created_at < $2 AND tropos_visible(y.tenant_id) AND ${ofFailed}`, a3)).rows[0]!.n) }));
    const hours = (to.getTime() - from.getTime()) / 3_600_000;
    return c.json({
      period: { from: from.toISOString(), to: to.toISOString() },
      sites: rows.map((x) => ({ siteId: x.site_id, name: x.name, sessions: num(x.n), energyKwh: unlessAll(x, x.no_energy, Math.round(num(x.kwh) * 10) / 10), missing: missingOf(x),
        ...siteMoney(x, ['gross', 'net', 'tax']),
        utilisation: num(x.connectors) ? unlessAll(x, x.no_time, Math.round((num(x.hours) / (num(x.connectors) * hours)) * 1000) / 1000) : null })),
      failedPayments: failed,
      refunds: refunds && refunds.map((x) => ({ count: num(x.n), amount: money(num(x.minor), x.cur as CurrencyCode) })),
      methodology: 'Revenue from priced, completed sessions (tropos.pricing.v1); utilisation = charging hours / (connectors × period hours); refunds = decided in the period and processed, VAT-inclusive, per currency. `missing`: sessions without both meter readings, without a price and without both times; they are counted in `sessions` and add nothing to the figure.',
    });
  });
}

/**
 * Completed charging per local day, over the whole period, added up by the database (B47). The console used to read the
 * latest 500 sessions and add those up, so a busy network's older days were too low.
 *  - `side=network`: sessions at the organisation's operated or hosted sites, as in /v1/reports/operator;
 *    `side=payer`: sessions the organisation pays for (a fleet). Never the caller's own private sessions.
 *  - Days are the organisation's local days; a day without sessions is listed with 0.
 *  - Amounts per currency, never added across currencies. A session without a price is counted in `unpriced`.
 */
export function registerDailySessions(app: Hono<Env>, deps: Deps) {
  const Daily = z.object({ days: z.coerce.number().int().min(1).max(92).default(14), side: z.enum(['network', 'payer']).default('network') });
  app.get('/v1/reports/sessions-daily', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sessions.read')) throw new ApiError('forbidden', 'sessions.read required');
    const { days, side } = queryParams(c, Daily);
    const zones = [...new Set(p.memberships.map((m) => m.timezone ?? REPORT_ZONE))];
    const timeZone = zones.length === 1 ? zones[0]! : REPORT_ZONE; // several organisations at once: the reporting zone
    const keys = lastLocalDays(days, deps.now(), timeZone);
    const from = localStart(keys[0]!, timeZone).toISOString(), to = localEndOfToday(deps.now(), timeZone).toISOString();
    const a1: unknown[] = [from, to, timeZone], a2: unknown[] = [ACTIVE_STATES], orgs = side === 'payer' ? ['cs.driver_tenant_id'] : ['cs.tenant_id', 's.host_tenant_id'];
    const own = `(${orgs.map((o) => `tropos_visible(${o})`).join(' OR ')})`, ofDays = siteCondition(p, 'sessions.read', a1, 'cs.site_id', ...orgs), ofNow = siteCondition(p, 'sessions.read', a2, 'cs.site_id', ...orgs);
    const r = await deps.db.tx(ctxFor(p, 'sessions.read'), async (q) => ({
      rows: (await q.query<Row>(`SELECT to_char(cs.ended_at AT TIME ZONE $3, 'YYYY-MM-DD') AS day, CASE WHEN cs.gross_minor IS NULL THEN NULL ELSE cs.currency END AS cur, count(*) n,
          count(*) - count(cs.meter_stop_wh - cs.meter_start_wh) silent, sum(cs.meter_stop_wh - cs.meter_start_wh) wh, sum(cs.gross_minor) gross
        FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND ${own} AND ${ofDays} GROUP BY 1,2 ORDER BY 1,2`, a1)).rows,
      now: (await q.query<Row>(`SELECT count(*) FILTER (WHERE cs.state = ANY($1)) active, count(DISTINCT cs.site_id) FILTER (WHERE cs.state = ANY($1)) sites, count(*) FILTER (WHERE cs.state='interrupted') interrupted
        FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE (cs.state = ANY($1) OR cs.state='interrupted') AND ${own} AND ${ofNow}`, a2)).rows[0]!,
    }));
    return c.json({
      period: { from: keys[0]!, to: keys.at(-1)!, timeZone }, side,
      days: keys.map((day) => { const x = r.rows.filter((y) => y.day === day), sessions = x.reduce((a, y) => a + num(y.n), 0), missingEnergy = x.reduce((a, y) => a + num(y.silent), 0); return {
        day, sessions, energyKwh: sessions && missingEnergy === sessions ? null : Math.round(x.reduce((a, y) => a + num(y.wh), 0) / 100) / 10, missingEnergy,
        amounts: x.filter((y) => y.cur).map((y) => ({ sessions: num(y.n), gross: money(num(y.gross), y.cur as CurrencyCode) })), unpriced: x.filter((y) => !y.cur).reduce((a, y) => a + num(y.n), 0) }; }),
      now: { active: num(r.now.active), activeSites: num(r.now.sites), interrupted: num(r.now.interrupted) },
      methodology: 'Completed sessions by the local day they ended; gross including VAT, per currency; energy from the meter readings of each session. A session without both readings is counted in `missingEnergy` and adds no energy.',
    });
  });
}

/** Host statement: revenue at hosted sites and the host's share under the site agreement. */
export function registerHostReports(app: Hono<Env>, deps: Deps) {
  const Q2 = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), format: z.enum(['json', 'csv']).default('json') });
  app.get('/v1/reports/host-statement', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.tenant')) throw new ApiError('forbidden', 'reports.tenant required');
    const rq = queryParams(c, Q2);
    const to = rq.to ? localStart(rq.to) : deps.now();
    const from = rq.from ? localStart(rq.from) : localMonthStart(to);
    // Site owners see their own hosted sites; platform staff only with an approved support grant (reports.tenant).
    const hostTenants = [...new Set([...p.memberships.filter((m) => m.role === 'site_owner').map((m) => m.tenantId), ...(p.grants ?? []).filter((g) => g.permissions.includes('reports.tenant')).map((g) => g.tenantId)])];
    if (!hostTenants.length) throw new ApiError('forbidden', 'site owners only');
    const args: unknown[] = [from.toISOString(), to.toISOString(), hostTenants], ofSites = siteCondition(p, 'reports.tenant', args, 's.id', 'a.host_tenant_id');
    const rows = (await deps.db.sys((q) => q.query<Row>(
      `SELECT s.id, s.name, a.host_share_bps, a.agreement_ref, count(cs.id) n, ${MISSING_SQL}, coalesce(sum(cs.meter_stop_wh - cs.meter_start_wh),0) wh,
         sum(cs.gross_minor) gross, sum(cs.net_minor) net, sum(cs.tax_minor) tax,
         coalesce(sum(extract(epoch FROM cs.ended_at - cs.started_at)),0) secs,
         min(cs.currency) cur, count(DISTINCT cs.currency) ncur, (SELECT t.currency FROM territories t WHERE t.code=s.territory) tcur,
         (SELECT count(*) FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=s.id) conns
       FROM sites s JOIN site_agreements a ON a.site_id=s.id
       LEFT JOIN charging_sessions cs ON cs.site_id=s.id AND cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2
       WHERE a.host_tenant_id = ANY($3) AND ${ofSites} GROUP BY s.id, s.name, s.territory, a.host_share_bps, a.agreement_ref ORDER BY s.id`, args))).rows;
    const hours = (to.getTime() - from.getTime()) / 3_600_000;
    const sites = rows.map((r) => {
      const share = r.net == null ? null : Math.round((num(r.net) * num(r.host_share_bps)) / 10_000); // share of NET (ex-VAT) revenue
      // Small counts could reveal one driver's charging pattern: suppress operational detail below the threshold.
      // Amounts owed to the host stay visible — they are the host's contractual entitlement.
      const k = deps.cfg.HOST_REPORT_MIN_SESSIONS;
      const suppressed = num(r.n) > 0 && num(r.n) < k;
      return { siteId: r.id, name: r.name, agreementRef: r.agreement_ref, hostSharePct: num(r.host_share_bps) / 100,
        sessions: suppressed ? null : num(r.n), energyKwh: suppressed ? null : unlessAll(r, r.no_energy, Math.round(num(r.wh) / 100) / 10), missing: suppressed ? null : missingOf(r),
        /** false: a session has no price, so the amounts and the share are not the whole. Said also when the number of sessions is withheld. */ amountsComplete: num(r.no_price) === 0, suppressed, suppressionThreshold: k,
        ...siteMoney({ ...r, hostShare: share }, ['gross', 'net', 'tax', 'hostShare']),
        utilisation: suppressed ? null : num(r.conns) ? unlessAll(r, r.no_time, Math.round((num(r.secs) / 3600 / (num(r.conns) * hours)) * 1000) / 1000) : null };
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: hostTenants[0] ?? null, action: `report.host_statement.${rq.format}`, category: 'data_access' }));
    const body0 = { period: { from: from.toISOString(), to: to.toISOString() }, sites,
      methodology: 'Host share = agreed percentage × net (ex-VAT) charging revenue at the hosted site. Net + VAT = gross per row. A session without a price is in no amount (amountsComplete = false). Statement, not a tax invoice.' };
    if (rq.format === 'csv') {
      // Amounts in the site's own currency (column `currency`); a row mixing currencies says so instead of summing.
      const amt = (m: unknown, mixed: unknown) => (m ? fromMinor(m as Money).toFixed(CURRENCY_MINOR_DIGITS[(m as Money).currency]) : mixed ? 'mixed currency' : '');
      const head = ['site_id', 'site', 'agreement', 'sessions', 'energy_kwh', 'currency', 'gross', 'net', 'vat', 'host_share_pct', 'host_share', 'amounts_complete'];
      const csv = [head, ...sites.map((s) => [s.siteId, s.name, s.agreementRef, s.sessions ?? `<${s.suppressionThreshold}`, s.energyKwh ?? (s.suppressed ? 'suppressed' : ''), s.currency ?? '', amt(s.gross, s.mixedCurrency), amt(s.net, s.mixedCurrency), amt(s.tax, s.mixedCurrency), s.hostSharePct, amt(s.hostShare, s.mixedCurrency), s.amountsComplete ? 'yes' : 'no'])]
        .map((l) => l.map(csvCell).join(',')).join('\r\n'); // Phase 6.6: quoting alone did not stop formulas
      return c.body('\ufeff' + csv + '\r\n', 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="host-statement-${from.toISOString().slice(0, 10)}.csv"` });
    }
    return c.json(body0);
  });
}
