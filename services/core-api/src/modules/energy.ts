// Tropos Energy API: solar/storage site summaries, performance, recommendations, EV balance and work orders.
//
// • Figures come from stored 15-minute intervals (energy_intervals) aggregated in the SITE's local time zone.
//   Missing intervals stay missing: a day is "complete" only above MIN_COVERAGE, expectedIntervals, and KPIs over incomplete data are
//   marked as such rather than scaled up. Every value carries its source (measured / reported / calculated /
//   estimated) and freshness (ADR-0008).
// • Performance ratio and expected generation use the site's DC capacity (kWp) and a reference yield; savings use
//   confirmed tariffs only (otherwise labelled unconfirmed). Units: kWh, kW, kWp, minor currency units.
// • Synthetic facilities are excluded from real portfolios outside demo (report-integrity tests).
// • Remote control (POST …/control) is refused: equipment control stays disabled until an authorised
//   integration-test plan exists (docs/06).
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  isCurrency,
  avoidedSolarKg, energyValueMinor, expectedBy, expectedGenerationKwh, hideMoney, money, performanceRatio, solarUse, withheld, type Figure,
  DAYLIGHT_HOURS, DAYLIGHT_INTERVALS, specificYield, underperformance, vendor, type EnergySiteSummaryDto, type EnergyTotals,
  MIN_COVERAGE, DEFAULT_TIMEZONE, expectedIntervals, idempotencyKey, localDate, serviceWindow, daylightWasRead, ONLY_NIGHT, totalNotes } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, createOnce, localRange, audit, body, iso, newId, num, queryParams, requireAuth, plausibleYear } from './common';
import { ctxFor, hasPerm, siteAllowed, type Principal, siteScope } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import type { Queryable } from '../db/db';
import { territoryFactor } from '../services/aggregate';
import { tariffRecord, tariffStanding } from '../services/energy-tariff';
import { batteryDays } from '../services/equipment';
import { solarDaysOf } from '../services/solar-use-sql';
import { keepFinding, mayOrderFor, oneAtATime, OutputFindingIn } from './evidence';
import { recentlyLow } from '../services/output-check';
import { channelsOf, countable, inService, originOf, qualityOf, RECEIVED, silentMeter, usable, WHOLE } from '../services/energy-basis';

type Row = Record<string, unknown>;
const Period = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });

/** Report periods are LOCAL calendar days in the site's (or, for a portfolio, the requested) time zone. */
export const DEFAULT_REPORT_ZONE = DEFAULT_TIMEZONE;
function period(deps: Deps, q: { from?: string; to?: string }, long = false, timeZone = DEFAULT_REPORT_ZONE) {
  const r = localRange(q, timeZone, deps.now());
  if (!(r.from < r.to)) throw new ApiError('bad_request', 'from must be before to');
  if (r.to.getTime() - r.from.getTime() > (long ? 3700 : 400) * 86_400_000) throw new ApiError('bad_request', `period too long (max ${long ? '10 years for monthly/annual' : '400 days'})`);
  return r;
}
const Zone = z.object({ timeZone: z.string().max(64).optional() });

/** Financial figures are limited to roles with tenant reporting (not O&M technicians). */
export function canSeeMoney(p: Principal) { return p.permissions.has('reports.tenant'); }

export function visibleSite(p: Principal, s: Row) {
  return siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string);
}

const dayOf = (v: unknown) => (v == null ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10));
/** When a facility was in service within [from, to), in its own calendar. */
export const serviceOf = (s: Row, from: Date, to: Date) => serviceWindow(from, to, String(s.timezone ?? DEFAULT_TIMEZONE), dayOf(s.commissioned_on), dayOf(s.closed_on));
/**
 * What a facility was at the end of a period, on its own calendar. A period that reaches today shows its present state. A period that
 * ended before the last day of operation still finds it operating: closing a facility does not rewrite the years before (C.10.7).
 */
export function lifecycleAt(s: Row, to: Date, now: Date): 'planned' | 'operating' | 'closed' {
  const last = localDate(new Date(Math.min(to.getTime() - 1, now.getTime())), String(s.timezone ?? DEFAULT_TIMEZONE)), commissioned = dayOf(s.commissioned_on), closed = dayOf(s.closed_on);
  if (closed && (closed < last || to > now)) return 'closed';
  return commissioned && commissioned <= last ? 'operating' : 'planned';
}

export async function summarise(q: Queryable, sites: Row[], from: Date, to: Date, now: Date): Promise<EnergySiteSummaryDto[]> {
  if (!sites.length) return [];
  const ids = sites.map((s) => s.id), service = sites.map((s) => serviceOf(s, from, to));
  // Each channel is summed independently over usable intervals; a channel with no data stays NULL (never 0).
  // What needs several channels at once (solar use, savings) is added up quarter hour by quarter hour in services/solar-use-sql.ts.
  // Any simulated interval behind a total makes it "simulated" (synthetic data must never read as measured).
  // Effective provenance of a channel: its own entry in channel_provenance (migration 0024), else the row's.
  // Which channel counts is decided for that channel (C.11A, services/energy-basis.ts); within a kind of row it is the same for every interval.
  const src = (col: string, n: string) => { const seen = `FILTER (WHERE ${n} > 0 AND ${countable(col)})`; return `CASE WHEN bool_or(${qualityOf(col)}='simulated') ${seen} THEN 'simulated'
      WHEN bool_or(${originOf(col)}='estimated') ${seen} THEN 'estimated'
      WHEN bool_or(${originOf(col)}='calculated') ${seen} THEN 'calculated'
      WHEN bool_or(${originOf(col)}='reported') ${seen} THEN 'reported'
      WHEN sum(${n}) ${seen} > 0 THEN 'measured' ELSE 'unavailable' END`; };
  const total = (names: string, ...cols: string[]) => names.split(' ').map((x) => `sum(${x}) FILTER (WHERE ${cols.map((c) => countable(c)).join(' AND ')}) ${x}`).join(', ');
  // Two steps (C.10.7): the intervals are added up once per site and kind of row (quality, source, provenance: a handful), and the kinds are
  // judged after that. Judging the provenance of every single interval took more than half of the time of a large portfolio.
  const agg = (await q.query<Row>(`SELECT energy_site_id, ${total('gen n_gen n_day', 'generation_kwh')}, ${total('cons n_cons', 'consumption_kwh')}, ${total('imp', 'grid_import_kwh')}, ${total('exp', 'grid_export_kwh')}, ${total('bch', 'battery_charge_kwh')}, ${total('bdis', 'battery_discharge_kwh')},
      ${total('poa_pg n_gp', 'generation_kwh', 'poa_irradiation_kwh_m2')},
      ${src('generation_kwh', 'n_gen')} src_gen, ${src('consumption_kwh', 'n_cons')} src_cons, ${src('grid_import_kwh', 'n_imp')} src_imp, ${src('grid_export_kwh', 'n_exp')} src_exp,
      sum(n) n, sum(n) FILTER (WHERE quality='missing') missing, sum(n_service) n_service, sum(n_service_day) n_service_day
    FROM (SELECT energy_site_id, quality, source, channel_provenance,
      sum(generation_kwh) gen, sum(consumption_kwh) cons, sum(grid_import_kwh) imp, sum(grid_export_kwh) exp, sum(battery_charge_kwh) bch, sum(battery_discharge_kwh) bdis,
      count(generation_kwh) n_gen, count(consumption_kwh) n_cons, count(grid_import_kwh) n_imp, count(grid_export_kwh) n_exp,
      sum(poa_irradiation_kwh_m2) FILTER (WHERE generation_kwh IS NOT NULL) poa_pg, count(*) FILTER (WHERE generation_kwh IS NOT NULL AND poa_irradiation_kwh_m2 IS NOT NULL) n_gp,
      count(*) FILTER (WHERE generation_kwh IS NOT NULL AND extract(hour FROM interval_start AT TIME ZONE w.zone) BETWEEN ${DAYLIGHT_HOURS.from} AND ${DAYLIGHT_HOURS.to - 1}) n_day,
      count(*) n, count(*) FILTER (WHERE ${RECEIVED}) n_service,
      count(*) FILTER (WHERE ${RECEIVED} AND extract(hour FROM interval_start AT TIME ZONE w.zone) BETWEEN ${DAYLIGHT_HOURS.from} AND ${DAYLIGHT_HOURS.to - 1}) n_service_day
      FROM energy_intervals JOIN unnest($4::text[], $5::timestamptz[], $6::timestamptz[], $7::text[]) AS w(service_site, service_from, service_to, zone) ON w.service_site = energy_site_id
      WHERE energy_site_id = ANY($1) AND interval_start >= $2 AND interval_start < $3 AND interval_start >= w.service_from AND interval_start < w.service_to GROUP BY 1, 2, 3, 4) kinds
    GROUP BY energy_site_id`,
    [ids, from.toISOString(), to.toISOString(), ids, service.map((w) => w.from.toISOString()), service.map((w) => w.to.toISOString()), sites.map((s) => String(s.timezone ?? DEFAULT_TIMEZONE))])).rows;
  const devices = (await q.query<Row>(`SELECT *, d.decommissioned_on::text AS last_day, d.installed_on::text AS first_day, (SELECT max(o.decommissioned_on)::text FROM energy_devices o WHERE o.replaced_by = d.id) AS replaced_on FROM energy_devices d WHERE energy_site_id = ANY($1) ORDER BY id`, [ids])).rows;
  const zoneOf = (s: Row) => String(s.timezone ?? DEFAULT_TIMEZONE);
  const battery = sites.map((s) => batteryDays(devices.filter((d) => d.energy_site_id === s.id)));
  const solar = await solarDaysOf(q, sites.map((s, at) => ({ id: s.id as string, from: service[at]!.from, to: service[at]!.to, timeZone: zoneOf(s), battery: battery[at]! })));
  // C.9.6.3 (C963-11): the latest received interval and its generation value, so "generating now", "zero output" and
  // "no recent data" are told apart (historical generation in the period is not evidence of current operation).
  // One step back along the index for each site; not a sort of every interval that was ever received (C.10.7).
  const latest = (await q.query<Row>(`SELECT l.* FROM unnest($1::text[]) AS wanted(id) CROSS JOIN LATERAL (
    SELECT energy_site_id, interval_start t, received_at r, ${usable('generation_kwh')} g, CASE WHEN ${qualityOf('generation_kwh')}='simulated' THEN 'simulated' ELSE ${originOf('generation_kwh')} END p, provider='csv_import' f FROM energy_intervals
    WHERE energy_site_id = wanted.id AND quality <> 'missing' AND interval_start <= $2 ORDER BY interval_start DESC LIMIT 1) l`, [ids, now.toISOString()])).rows; // a reading dated in the future says nothing about today
  const alarms = (await q.query<Row>('SELECT energy_site_id, count(*) n FROM alarms WHERE energy_site_id = ANY($1) AND cleared_at IS NULL GROUP BY 1', [ids])).rows;
  const integ = (await q.query<Row>('SELECT adapter, status FROM integration_connections WHERE tenant_id = ANY($1)', [[...new Set(sites.map((s) => s.tenant_id))]])).rows;
  return sites.map((s, at) => {
    // Territory configuration decides currency and grid factor (A-17); unknown territory → GD defaults are NOT assumed for money.
    const factor = territoryFactor(s.territory_factor as string | null); // never another territory's factor (Phase 6 WS3)
    const currency = isCurrency(s.territory_currency) ? s.territory_currency : null;
    // C.10.8: a facility that was not in service has no figures, whatever somebody has imported for it: the page and the reports have always said so.
    const planned = lifecycleAt(s, to, now) === 'planned', a = planned ? undefined : agg.find((x) => x.energy_site_id === s.id);
    const expectedIntervals = Math.round(service[at]!.days * 96); // only while it was in service
    const t: EnergyTotals = { generationKwh: num(a?.gen), consumptionKwh: num(a?.cons), gridImportKwh: num(a?.imp), gridExportKwh: num(a?.exp),
      batteryChargeKwh: num(a?.bch), batteryDischargeKwh: num(a?.bdis), 
      // C.10.8A: the irradiation of the intervals with generation, and only when all of them have it, as in the report (kpis.ts). A sum over
      // every interval set the irradiation of a day against a generation that was not known: a healthy plant had a performance ratio of 48 %.
      poaIrradiationKwhM2: num(a?.n_gen) > 0 && num(a?.n_gp) === num(a?.n_gen) ? num(a?.poa_pg) : null, intervals: num(a?.n), incompleteIntervals: num(a?.missing) };
    const orNull = (v: unknown) => (v == null ? null : num(v));
    const kwp = num(s.dc_kwp);
    // The expected-yield model only covers days with generation, counted in daylight as in the report (kpis.ts), so what is missing does not
    // masquerade as underperformance: not intervals that were imported empty either, and not the nights that a portal leaves out (C.10.8A).
    const coveredDays = num(a?.n_day) / DAYLIGHT_INTERVALS;
    const expected = expectedGenerationKwh(kwp, num(s.ref_yield_kwh_per_kwp_day) * coveredDays);
    const use = planned ? null : solarUse(solar.get(s.id as string) ?? [], { battery: battery[at]!, kwp, first: localDate(service[at]!.from, zoneOf(s)), expected: expectedBy(service[at]!, now, zoneOf(s)) });
    // No generation data → no yield, PR, underperformance or avoided emissions: missing is never zero (Phase 6 WS3). Of a day of which only the night
    // was read nothing is known either (stage 5).
    const onlyNight = a?.gen != null && !!use && !daylightWasRead(use.evidence, t.generationKwh), hasGen = a?.gen != null && !onlyNight, parts = use ? totalNotes(use.evidence) : null;
    const pr = hasGen ? performanceRatio(t.generationKwh, kwp, t.poaIrradiationKwhM2) : null;
    const prov = { generation: (a?.src_gen ?? 'unavailable') as Provenance, consumption: (a?.src_cons ?? 'unavailable') as Provenance, gridImport: (a?.src_imp ?? 'unavailable') as Provenance, gridExport: (a?.src_exp ?? 'unavailable') as Provenance };
    const [tariff, credit] = [s.import_tariff_minor_per_kwh, s.export_credit_minor_per_kwh], priced = currency && tariff != null && credit != null ? currency : null;
    const worth = (kwh: { usedKwh: number; exportedKwh: number } | null) => (priced && kwh ? money(energyValueMinor(kwh.usedKwh, kwh.exportedKwh, num(tariff), num(credit)), priced) : null);
    const shown = <T,>(f: Figure<T> | undefined): T | null => (f && !withheld(f) ? f.value : null), part = <T,>(f: Figure<T> | undefined): boolean => !!f && !withheld(f) && !!f.partial, said = <T,>(f: Figure<T> | undefined): string | null => (!f ? null : withheld(f) ? f.text : f.note ?? null);
    const whole = use?.battery ? shown(use.wholeSystem) : null, noTariff = use && !priced ? 'no tariff is recorded for this facility' : null;
    return {
      id: s.id as string, tenantId: s.tenant_id as string, name: s.name as string, portfolio: s.portfolio as string, segment: s.segment as string, dcKwp: kwp, parish: s.parish as string,
      commissionedOn: dayOf(s.commissioned_on), closedOn: dayOf(s.closed_on), lifecycle: lifecycleAt(s, to, now),
      chargingSiteId: (s.charging_site_id as string) ?? null,
      recordKind: (s.record_kind as 'client' | 'project' | 'synthetic') ?? 'client', acKw: s.ac_kw == null ? null : num(s.ac_kw), locationPrecision: (s.location_precision as 'surveyed' | 'approximate') ?? 'surveyed',
      period: { from: from.toISOString(), to: to.toISOString() },
      generationKwh: hasGen ? orNull(a?.gen) : null, consumptionKwh: orNull(a?.cons), gridImportKwh: orNull(a?.imp), gridExportKwh: orNull(a?.exp),
      provenance: prov as Record<keyof typeof prov, 'measured'>,
      timezone: String(s.timezone ?? 'UTC'),
      selfConsumption: shown(use?.selfConsumption), selfSufficiency: shown(use?.solarShare), specificYield: hasGen ? specificYield(t.generationKwh, kwp) : null, performanceRatio: pr,
      expectedKwh: expected, underperformance: hasGen ? underperformance(t.generationKwh, expected, pr) : null,
      avoidedKgCo2: hasGen && factor ? avoidedSolarKg(t.generationKwh, factor) : null, emissionFactorId: factor?.id ?? null,
      estimatedSavings: worth(shown(use?.solarEnergy)), systemSavings: worth(whole && { usedKwh: whole.avoidedImportKwh, exportedKwh: whole.exportedKwh }),
      figureNotes: { generation: onlyNight ? ONLY_NIGHT : hasGen ? parts?.generation ?? null : null, gridImport: a?.imp != null ? parts?.gridImport ?? null : null, gridExport: a?.exp != null ? parts?.gridExport ?? null : null,
        selfConsumption: said(use?.selfConsumption), selfSufficiency: said(use?.solarShare), estimatedSavings: said(use?.solarEnergy) ?? noTariff, systemSavings: use?.battery ? said(use.wholeSystem) ?? noTariff : null },
      partialFigures: [...(part(use?.selfConsumption) ? ['selfConsumption' as const] : []), ...(part(use?.solarShare) ? ['selfSufficiency' as const] : []), ...(part(use?.solarEnergy) ? ['estimatedSavings' as const] : []), ...(use?.battery && part(use.wholeSystem) ? ['systemSavings' as const] : [])],
      solarEvidence: use && solar.has(s.id as string) ? { battery: use.battery, ...use.evidence } : null,
      ...(({ confirmed, note }) => ({ tariffsConfirmed: confirmed, tariffNote: note }))(tariffStanding(s, service[at]!, zoneOf(s))),
      dataCompleteness: expectedIntervals ? Math.min(1, num(a?.n_service) / expectedIntervals) : null,
      daylightCompleteness: expectedIntervals ? Math.min(1, num(a?.n_service_day) / Math.max(1, Math.round(service[at]!.days * DAYLIGHT_INTERVALS))) : null, // C.10.9
      // Telemetry freshness: latest complete 15-min interval. live ≤ 2 h, stale beyond, unavailable if none.
      ...(() => { const l = latest.find((x) => x.energy_site_id === s.id); const at = l?.t ? new Date(l.t as string) : null;
        const ageH = at ? (Math.min(to.getTime(), now.getTime()) - at.getTime()) / 3_600_000 : null;
        return { latestIntervalAt: at ? at.toISOString() : null, telemetryFreshness: ageH == null ? 'unavailable' : ageH <= 2.25 ? 'live' : 'stale', latestGenerationKwh: l?.g == null ? null : num(l.g), latestProvenance: (l?.p as string | undefined) ?? null,
          dataByFile: l?.f === true }; })(),
      openAlarms: num(alarms.find((x) => x.energy_site_id === s.id)?.n),
      devices: devices.filter((d) => d.energy_site_id === s.id).map((d) => ({
        id: d.id as string, kind: d.kind as string, manufacturer: d.manufacturer as string, model: d.model as string, adapter: d.adapter as string,
        // C.9.4.4: a replaced device stays in the history, labelled, and is not part of the current equipment.
        decommissionedOn: d.decommissioned_on ? String(d.decommissioned_on instanceof Date ? (d.decommissioned_on as Date).toISOString() : d.decommissioned_on).slice(0, 10) : null, replacedBy: (d.replaced_by as string | null) ?? null,
        integrationStatus: d.adapter === 'none' ? 'no_telemetry' : (integ.find((i) => i.adapter === d.adapter)?.status as string) ?? 'not_connected',
      })),
      // The summary's overall source is its weakest channel (was hard-coded 'measured').
      source: weakest(Object.values(prov)) as 'measured',
    };
  });
}

type Provenance = 'simulated' | 'estimated' | 'calculated' | 'reported' | 'measured' | 'unavailable';
const ORDER: Provenance[] = ['simulated', 'estimated', 'calculated', 'reported', 'measured'];
/** Weakest provenance among channels that have data; 'unavailable' when none has. */
export function weakest(list: Provenance[]): Provenance {
  return ORDER.find((p) => list.includes(p)) ?? 'unavailable';
}

/** `estimatedSavings`: from solar energy alone, when every facility has that figure. `billChange`: what the bills of a portfolio changed by, of each facility the whole installation where it has a battery, otherwise its solar energy (without a battery
 *  the two are the same). A facility whose readings prove no figure is not zero, and one whose figure covers a part of the period is not whole: both are
 *  left out. How many are in the sum, and how many of these no other meter confirms, is always said beside it.
 *  Never across currencies. A planned facility saves nothing yet (C.11D). */
export function savingsOf(sites: Pick<EnergySiteSummaryDto, 'estimatedSavings' | 'systemSavings' | 'solarEvidence' | 'partialFigures'>[], money0: boolean) {
  const whole = (s: (typeof sites)[number], k: 'estimatedSavings' | 'systemSavings') => (s.partialFigures?.includes(k) ? null : s[k]);
  const each = sites.map((s) => whole(s, s.solarEvidence?.battery ? 'systemSavings' : 'estimatedSavings')), have = each.filter((m) => m != null), currencies = [...new Set(have.map((m) => m.currency))];
  if (!money0) return { estimatedSavings: null, billChange: null, billChangeSitesReporting: null, billChangeSites: null, billChangeSitesUnconfirmed: null };
  const total = (list: { amountMinor: number }[]) => money(list.reduce((a, m) => a + m.amountMinor, 0), currencies[0]!), solar = sites.map((s) => whole(s, 'estimatedSavings')).filter((m) => m != null);
  return { estimatedSavings: currencies.length === 1 && solar.length === sites.length ? total(solar) : null, billChange: currencies.length === 1 ? total(have) : null, billChangeSitesReporting: have.length, billChangeSites: sites.length,
    billChangeSitesUnconfirmed: sites.filter((s, n) => each[n] != null && s.solarEvidence!.comparison.notCompared >= 1).length };
}

export const SITE_SQL = `SELECT e.*, pf.name AS portfolio, (SELECT s.id FROM sites s WHERE s.energy_site_id=e.id LIMIT 1) AS charging_site_id,
    t.currency AS territory_currency, t.emission_factor_id AS territory_factor
    FROM energy_sites e JOIN portfolios pf ON pf.id=e.portfolio_id LEFT JOIN territories t ON t.code=e.territory`;

export function registerEnergy(app: Hono<Env>, deps: Deps) {
  const guard = (p: Principal) => { if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required'); };

  app.get('/v1/energy/sites', async (c) => {
    const p = requireAuth(c); guard(p);
    const per = period(deps, queryParams(c, Period), false, queryParams(c, Zone).timeZone ?? DEFAULT_REPORT_ZONE);
    // The portfolio's zone resolves the calendar dates; each site is then summed over those same dates in ITS OWN
    // zone, exactly as on its site page, so a site's figure is identical in both views (Phase 6 WS3).
    const all = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => {
      const sites = (await q.query<Row>(`${SITE_SQL} ORDER BY e.id`)).rows.filter((s) => visibleSite(p, s));
      const byZone = new Map<string, Row[]>();
      for (const s of sites) { const z = String(s.timezone ?? DEFAULT_REPORT_ZONE); byZone.set(z, [...(byZone.get(z) ?? []), s]); }
      const out: EnergySiteSummaryDto[] = [];
      for (const [zone, group] of byZone) {
        const zp = period(deps, { from: per.fromDate, to: per.toDate }, false, zone);
        out.push(...await summarise(q, group, zp.from, zp.to, deps.now()));
      }
      const row = new Map(sites.map((s) => [s.id as string, s])), low = await recentlyLow(q, out.map((s) => ({ row: row.get(s.id)!, latest: s.latestIntervalAt })), deps.now());
      return out.map((s) => ({ ...s, recentLow: low.get(s.id) ?? null })).sort((x, y) => x.id.localeCompare(y.id));
    });
    const money0 = canSeeMoney(p), data = money0 ? all : all.map(hideMoney);
    // Outside demo/test, synthetic (fictional) facilities are listed but never added to a real portfolio's totals
    // (Phase 6.1 §11, the same rule as institutional reports); the exclusion is counted.
    // A facility that was closed by the end of the period (B25) is no capacity, no site and no open alarm any more. What it generated
    // while it was in service stays in the totals of that time, and how many such facilities there are is said (C.10.7).
    const open = data.filter((s) => s.lifecycle !== 'closed'), counted = data.filter((s) => s.lifecycle !== 'closed' || s.closedOn! >= per.fromDate);
    const real = (list: EnergySiteSummaryDto[]) => (deps.cfg.REPORTS_INCLUDE_SYNTHETIC === 'on' ? list : list.filter((s) => s.recordKind !== 'synthetic'));
    const totalled = real(counted), operatingNow = real(open);
    const portfolio = {
      sites: open.length, dcKwp: open.reduce((a, s) => a + s.dcKwp, 0), closedSites: data.length - open.length,
      closedInPeriod: totalled.length - operatingNow.length, excludedSyntheticSites: open.length - operatingNow.length,
      // Totals cover only sites with data, and say how many: a site without data is never counted as zero.
      generationKwh: totalled.some((s) => s.generationKwh != null) ? totalled.reduce((a, s) => a + (s.generationKwh ?? 0), 0) : null,
      generationSitesReporting: operatingNow.filter((s) => s.generationKwh != null).length,
      avoidedKgCo2: totalled.some((s) => s.avoidedKgCo2 != null) ? totalled.reduce((a, s) => a + (s.avoidedKgCo2 ?? 0), 0) : null,
      avoidedSitesReporting: operatingNow.filter((s) => s.avoidedKgCo2 != null).length,
      openAlarms: open.reduce((a, s) => a + s.openAlarms, 0),
      ...savingsOf(totalled.filter((s) => s.lifecycle !== 'planned'), money0),
    };
    return c.json({ data, portfolio, period: { from: per.fromDate, to: per.toDate, timeZone: per.timeZone, basis: 'Calendar dates resolved in timeZone; each site is summed over those dates in its own time zone ("timezone"), as on its site page. "to" is exclusive.' },
      simulated: data.some((s) => Object.values(s.provenance).includes('simulated' as never)) });
  });

  app.get('/v1/energy/sites/:id', async (c) => {
    const p = requireAuth(c); guard(p);
    const long = ['month', 'year'].includes(c.req.query('bucket') ?? '');
    const pq = queryParams(c, Period);
    let per!: ReturnType<typeof period>;
    const out = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => {
      const s = (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [c.req.param('id')])).rows[0];
      if (!s || !visibleSite(p, s)) return null;
      per = period(deps, pq, long, String(s.timezone ?? DEFAULT_REPORT_ZONE)); // the site's own calendar
      const [summary] = await summarise(q, [s], per.from, per.to, deps.now()); summary!.recentLow = (await recentlyLow(q, [{ row: s, latest: summary!.latestIntervalAt }], deps.now())).get(summary!.id) ?? null;
      const bq = c.req.query('bucket');
      const bucket = bq === 'hour' || bq === 'month' || bq === 'year' ? bq : 'day'; // whitelisted before interpolation
      // Buckets follow the site's own time zone (parameter, never interpolated). They hold what the headline adds up: the same readings, by the same rule (C.11A).
      const planned = lifecycleAt(s, per.to, deps.now()) === 'planned', all = serviceOf(s, per.from, per.to), service = planned ? { from: per.from, to: per.from, days: 0 } : all;
      const series = (await q.query<Row>(`SELECT date_trunc('${bucket}', interval_start AT TIME ZONE $4) AS t,
          sum(${usable('generation_kwh')}) gen, sum(${usable('consumption_kwh')}) cons, sum(${usable('grid_import_kwh')}) imp, sum(${usable('grid_export_kwh')}) exp, avg(battery_soc_pct) FILTER (WHERE quality NOT IN ('missing','suspect')) soc,
          count(*) FILTER (WHERE ${WHOLE} AND NOT ${silentMeter(channelsOf(summary!.solarEvidence), 'extract(hour FROM interval_start AT TIME ZONE $4)')}) whole
        FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 GROUP BY 1 ORDER BY 1`, [s.id, service.from.toISOString(), service.to.toISOString(), String(s.timezone ?? 'UTC')])).rows;
      // Readings of the period from before or after the service: kept and exported, in no figure and in no bar.
      const outside = planned || service.days < (per.to.getTime() - per.from.getTime()) / 86_400_000 ? (await q.query<Row>(`SELECT count(*)::int n, min(interval_start) a, max(interval_start) b FROM energy_intervals
        WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 AND NOT (interval_start >= $4 AND interval_start < $5) AND quality <> 'missing'`, [s.id, per.from.toISOString(), per.to.toISOString(), service.from.toISOString(), service.to.toISOString()])).rows[0]! : { n: 0, a: null, b: null };
      const alarms = (await q.query<Row>(`SELECT a.*, w.id AS wo_id, w.title AS wo_title FROM alarms a
        LEFT JOIN LATERAL (SELECT id, title FROM work_orders WHERE alarm_id=a.id AND state NOT IN ('done','cancelled') ORDER BY created_at LIMIT 1) w ON true
        WHERE a.energy_site_id=$1 ORDER BY (a.cleared_at IS NOT NULL), a.raised_at DESC, a.id LIMIT 201`, [s.id])).rows;
      const workOrders = (await q.query<Row>(`SELECT * FROM work_orders WHERE energy_site_id=$1 ORDER BY (state IN ('done','cancelled')), created_at DESC, id LIMIT 201`, [s.id])).rows;
      const tariffs = { importMinorPerKwh: num(s.import_tariff_minor_per_kwh), exportCreditMinorPerKwh: num(s.export_credit_minor_per_kwh), currency: (s.territory_currency as string | null) ?? null, confirmed: !!s.tariffs_confirmed, ...tariffRecord(s) };
      return { summary, tariffs, refYieldPerDay: num(s.ref_yield_kwh_per_kwp_day), series, outside, bucket: bucket as 'hour' | 'day' | 'month' | 'year', zone: String(s.timezone ?? 'UTC'), life: serviceOf(s, new Date(0), new Date(8.64e14)), alarms: cut(alarms), workOrders: cut(workOrders) };
    });
    if (!out) throw notFound('energy site');
    if (!canSeeMoney(p)) out.summary = hideMoney(out.summary!);
    const assigns = siteAllowed(p, 'workorders.write', out.summary!.tenantId, out.summary!.id); // who does the job is said to those who may assign it
    return c.json({
      ...out.summary, tariffs: canSeeMoney(p) ? out.tariffs : null, // whoever confirms a rate has to see it (stage 5)
      refYieldPerDay: out.refYieldPerDay, // whoever changes it has to see it too
      bucket: ((b) => (b === 'hour' || b === 'month' || b === 'year' ? b : 'day'))(c.req.query('bucket')),
      reportPeriod: { from: per.fromDate, to: per.toDate, timeZone: per.timeZone, basis: 'Local calendar days in the site time zone; "to" is exclusive. Series buckets start at local midnight.' },
      series: out.series.map((r) => ({ t: String(r.t instanceof Date ? r.t.toISOString().slice(0, 19) : r.t), generationKwh: r.gen == null ? null : num(r.gen), consumptionKwh: r.cons == null ? null : num(r.cons), gridImportKwh: r.imp == null ? null : num(r.imp), gridExportKwh: r.exp == null ? null : num(r.exp),
        batterySocPct: r.soc == null ? null : Math.round(num(r.soc) * 10) / 10,
        // A bucket is complete only if every expected 15-min interval arrived (partial first/last days are flagged) and no meter was silent in one.
        complete: num(r.whole) > 0 && num(r.whole) === expectedIntervals(String(r.t instanceof Date ? r.t.toISOString() : r.t), out.bucket, out.zone, out.life) })),
      outsideService: { readings: num(out.outside.n), first: iso(out.outside.a), last: iso(out.outside.b) },
      alarmsTruncated: out.alarms.truncated, workOrdersTruncated: out.workOrders.truncated,
      alarms: out.alarms.rows.map((a) => ({ id: a.id, deviceId: a.device_id, severity: a.severity, message: a.message, source: a.source, raisedAt: iso(a.raised_at), clearedAt: iso(a.cleared_at),
        acknowledgedAt: iso(a.acknowledged_at), workOrder: a.wo_id ? { id: a.wo_id as string, title: a.wo_title as string } : null })),
      workOrders: out.workOrders.rows.map((w) => ({ id: w.id, kind: w.kind, title: w.title, state: w.state, dueOn: w.due_on instanceof Date ? w.due_on.toISOString().slice(0, 10) : w.due_on, alarmId: w.alarm_id, deviceId: w.device_id ?? null, assigneeUserId: assigns ? (w.assignee_user_id as string) ?? null : null, findings: w.findings ?? null, completedAt: iso(w.completed_at),
        customerAck: w.customer_ack_status ? { status: w.customer_ack_status as 'accepted' | 'disputed', at: iso(w.customer_ack_at), note: (w.customer_ack_note as string | null) ?? null } : null })),
      integrations: out.summary!.devices.map((d) => ({ deviceId: d.id, adapter: d.adapter, assessment: vendor(d.adapter) ?? null })),
    });
  });

  /**
   * Decision support for integrated solar + EV sites: recommend charging
   * windows from historical PV surplus. ADVISORY ONLY — no control is issued.
   */
  app.get('/v1/energy/sites/:id/recommendations', async (c) => {
    const p = requireAuth(c); guard(p);
    const per = period(deps, { });
    const rows = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => {
      const s = (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [c.req.param('id')])).rows[0];
      if (!s || !visibleSite(p, s)) return null;
      const hours = (await q.query<Row>(`SELECT extract(hour FROM interval_start AT TIME ZONE $3)::int h, avg(greatest(${usable('generation_kwh', 'i.')} - ${usable('consumption_kwh', 'i.')}, 0))*4 surplus_kw
        FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE i.energy_site_id=$1 AND interval_start >= $2 AND ${inService('i', 'e')} AND ${usable('generation_kwh', 'i.')} IS NOT NULL AND ${usable('consumption_kwh', 'i.')} IS NOT NULL GROUP BY 1 ORDER BY 1`, [s.id, per.from.toISOString(), String(s.timezone ?? 'UTC')])).rows;
      return { s, hours };
    });
    if (!rows) throw notFound('energy site');
    const ranked = rows.hours.map((h) => ({ hour: num(h.h), surplusKw: Math.round(num(h.surplus_kw) * 10) / 10 })).filter((h) => h.surplusKw > 0).sort((a, b) => b.surplusKw - a.surplusKw);
    const best = ranked.slice(0, 4).sort((a, b) => a.hour - b.hour);
    return c.json({
      mode: 'recommend', controlEnabled: false, methodology: 'tropos.energy.recommend.v1 (30-day mean PV surplus over site load, by local hour; surplus currently goes to battery or export)',
      chargingSiteId: rows.s.charging_site_id ?? null,
      recommendations: best.length ? [{
        kind: 'ev_charging_window', title: `Prefer EV/fleet charging ${String(best[0]!.hour).padStart(2, '0')}:00–${String(best[best.length - 1]!.hour + 1).padStart(2, '0')}:00`,
        rationale: `Average PV surplus over site load in those hours is ${best.map((b) => b.surplusKw).join(' / ')} kW — energy now sent to the battery or exported at the credit rate could charge vehicles directly.`,
        source: 'estimated',
      }] : [],
      hourly: ranked,
    });
  });

  // Workflow 7: EV charging energy at the linked charging site compared with site generation and demand.
  // Every channel carries its data class; nothing is filled in where data does not exist.
  app.get('/v1/energy/sites/:id/ev-balance', async (c) => {
    const p = requireAuth(c); guard(p);
    const per = period(deps, queryParams(c, Period));
    const out = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => {
      const s = (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [c.req.param('id')])).rows[0];
      if (!s || !visibleSite(p, s)) return null;
      const iv = (await q.query<Row>(`SELECT interval_start, ${usable('generation_kwh', 'i.')} generation_kwh, ${usable('consumption_kwh', 'i.')} consumption_kwh, i.quality FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id
        WHERE i.energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 AND ${inService('i', 'e')} ORDER BY interval_start`, [s.id, per.from.toISOString(), per.to.toISOString()])).rows;
      return { s, iv };
    });
    if (!out) throw notFound('energy site');
    const chargingSiteId = (out.s.charging_site_id as string) ?? null;
    // Charging sessions are read through the privileged path, aggregated only (no driver or vehicle fields).
    const sessions = chargingSiteId ? (await deps.db.sys((q) => q.query<Row>(`SELECT started_at, ended_at, (meter_stop_wh - meter_start_wh) wh FROM charging_sessions
      WHERE site_id=$1 AND state='completed' AND started_at IS NOT NULL AND ended_at > started_at AND ended_at >= $2 AND started_at < $3`, [chargingSiteId, per.from.toISOString(), per.to.toISOString()]))).rows : [];
    const Q = 900_000, unmetered = sessions.filter((x) => x.wh == null).length, life = serviceOf(out.s, per.from, per.to);
    const ev = new Map<number, number>(); // kWh per 15-min interval, spread evenly over each session (calculated)
    for (const x of sessions) {
      if (x.wh == null) continue; // a meter reading is missing: its energy is not known, and it was counted as 0
      const a = new Date(x.started_at as string).getTime(), b = new Date(x.ended_at as string).getTime();
      const kw = num(x.wh) / 1000 / ((b - a) / 3_600_000);
      for (let t = Math.floor(a / Q) * Q; t < b; t += Q) {
        const overlap = Math.min(b, t + Q) - Math.max(a, t);
        if (overlap > 0) ev.set(t, (ev.get(t) ?? 0) + (kw * overlap) / 3_600_000);
      }
    }
    let gen: number | null = null, load: number | null = null, evInSurplus = 0, missing = 0, compared = 0; // null: nobody knows; never 0 (C.11A)
    // The energy of the charging comes from the chargers. It used to be added up over the readings of the facility: without any, 3 sessions had 0 kWh.
    // It is compared up to the newest reading of the facility: what was charged after it is not a gap, because no reading is due yet.
    const newest = out.iv.length ? new Date(out.iv.at(-1)!.interval_start as string).getTime() : -Infinity; let evKwh = 0, evService = 0;
    for (const [t, e] of ev) { if (t < per.from.getTime() || t >= per.to.getTime()) continue; evKwh += e; if (t >= life.from.getTime() && t < life.to.getTime() && t <= newest) evService += e; }
    for (const r of out.iv) {
      const t = new Date(r.interval_start as string).getTime();
      const e = ev.get(t) ?? 0;
      if (r.generation_kwh == null) missing++; else gen = (gen ?? 0) + num(r.generation_kwh);
      if (r.consumption_kwh != null) load = (load ?? 0) + num(r.consumption_kwh);
      // A surplus needs both. Without the demand of the site, all of its generation used to count as surplus.
      if (r.generation_kwh == null || r.consumption_kwh == null) continue;
      compared += e;
      evInSurplus += Math.min(e, Math.max(0, num(r.generation_kwh) - num(r.consumption_kwh)));
    }
    const known = gen != null && load != null && !unmetered && evService - compared <= evService * (1 - MIN_COVERAGE) + 1e-9; // the share is said only when (nearly) all of the charging can be compared
    const r1 = (x: number) => Math.round(x * 10) / 10;
    const expected = Math.round(per.days * 96);
    const few = !!chargingSiteId && sessions.length > 0 && sessions.length < deps.cfg.HOST_REPORT_MIN_SESSIONS;
    return c.json({
      energySiteId: out.s.id, chargingSiteId, period: { from: per.from.toISOString(), to: per.to.toISOString() },
      generationKwh: { value: gen == null ? null : r1(gen), source: gen == null ? 'unavailable' : out.iv.some((r) => r.quality === 'simulated') ? 'simulated' : 'reported' },
      siteDemandKwh: { value: load == null ? null : r1(load), source: load == null ? 'unavailable' : out.iv.some((r) => r.quality === 'simulated') ? 'simulated' : 'reported' },
      evChargingKwh: !chargingSiteId ? { value: null, source: 'unavailable', note: 'no charging site is linked to this energy site' }
        : few ? { value: null, source: 'suppressed', note: `fewer than ${deps.cfg.HOST_REPORT_MIN_SESSIONS} sessions in the period` } : unmetered === sessions.length && unmetered ? { value: null, source: 'unavailable', sessions: sessions.length, note: 'no session of the period has both meter readings' }
        : { value: r1(evKwh), source: 'measured', sessions: sessions.length, ...(unmetered ? { note: `${unmetered} of ${sessions.length} sessions have no meter reading at their start or end; their energy is not in this figure` } : {}) },
      evFromSolarSurplusKwh: few ? { value: null, source: 'suppressed' } : chargingSiteId && !known ? { value: null, source: 'unavailable', note: unmetered ? 'needs the meter readings of every session' : 'needs generation and site demand for the same intervals' } : chargingSiteId ? { value: r1(evInSurplus), source: 'calculated', note: 'per 15-min interval: min(EV energy, PV surplus over site demand); assumes the charger is metered separately from site demand' } : { value: null, source: 'unavailable' },
      solarShareOfEv: few ? { value: null, source: 'suppressed' } : chargingSiteId && known && evService > 0 ? { value: Math.round((evInSurplus / evService) * 1000) / 1000, source: 'calculated' } : { value: null, source: 'unavailable' },
      completeness: { intervals: out.iv.length, expected, missing },
      gridImportKwh: { value: null, source: 'unavailable', note: 'no utility meter feed; import is not inferred' },
      mode: 'recommend', controlEnabled: false,
      advisory: !few && chargingSiteId && known && evService > 0 && evInSurplus / evService < 0.5
        ? 'Less than half of EV charging used solar surplus. Encourage daytime charging (see the charging-window recommendation); no equipment is controlled automatically.'
        : null,
    });
  });

  app.get('/v1/work-orders', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'workorders.read')) throw new ApiError('forbidden', 'workorders.read required');
    const scope = siteScope(p, 'workorders.read');
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => q.query<Row>(`SELECT w.*, d.manufacturer, d.model AS device_model, c.ocpp_id FROM work_orders w LEFT JOIN energy_devices d ON d.id=w.device_id LEFT JOIN chargers c ON c.id=w.charger_id
      WHERE ($1::text IS NULL OR w.energy_site_id=$1) AND ($2::text IS NULL OR w.charger_id=$2) AND ($3::text IS NULL OR w.assignee_user_id=$3) AND ($4 OR w.tenant_id = ANY($5::text[]) OR coalesce(w.energy_site_id, w.site_id) = ANY($6::text[]))
      ORDER BY (w.state IN ('done','cancelled')), w.created_at DESC, w.id LIMIT 201`,
      [c.req.query('energySiteId') ?? null, c.req.query('chargerId') ?? null, c.req.query('assignedTo') === 'me' ? p.userId : null, scope.all, scope.tenants, scope.sites]))).rows);
    return c.json({ truncated, data: rows.filter((w) => siteAllowed(p, 'workorders.read', w.tenant_id as string, (w.energy_site_id ?? w.site_id) as string)).map((w) => ({ id: w.id, tenantId: w.tenant_id, energySiteId: w.energy_site_id, siteId: w.site_id, chargerId: w.charger_id, chargerOcppId: w.ocpp_id ?? null,
      deviceId: w.device_id, device: w.device_id ? `${w.manufacturer} ${w.device_model}` : null, alarmId: w.alarm_id, kind: w.kind, title: w.title, state: w.state, findings: w.findings ?? null,
      assigneeUserId: w.assignee_user_id, dueOn: w.due_on instanceof Date ? w.due_on.toISOString().slice(0, 10) : w.due_on, completedAt: iso(w.completed_at), createdAt: iso(w.created_at),
      customerAck: w.customer_ack_status ? { status: w.customer_ack_status, at: iso(w.customer_ack_at), note: w.customer_ack_note ?? null } : null })) });
  });

  const WorkOrder = z.object({ energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/).optional(), chargerId: z.string().max(64).optional(), deviceId: z.string().max(64).optional(), kind: z.enum(['corrective', 'preventive', 'inspection', 'thermal_drone', 'power_quality', 'commissioning']), title: z.string().trim().min(3).max(200), dueOn: z.iso.date().optional(), alarmId: z.string().max(64).optional(),
    /** The job is ordered because of the output check (ADR-0013): Tropos calculates the finding again and keeps it with the order. */ outputFinding: OutputFindingIn.optional(),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional() });
  app.post('/v1/work-orders', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, WorkOrder);
    if (!req.energySiteId && !req.chargerId) throw new ApiError('bad_request', 'energySiteId or chargerId required');
    if (req.outputFinding && (!req.energySiteId || req.chargerId)) throw new ApiError('bad_request', 'a finding about the output belongs to an energy site');
    plausibleYear(req.dueOn, 'the due date');
    // Resolve the owning tenant and site from the asset — never trust a client-supplied tenant.
    let tenantId: string, energySiteId: string | null = null, siteId: string | null = null;
    if (req.chargerId) {
      const ch = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, site_id FROM chargers WHERE id=$1', [req.chargerId]))).rows[0];
      if (!ch || !siteAllowed(p, 'workorders.write', ch.tenant_id as string, ch.site_id as string)) throw notFound('charger');
      tenantId = ch.tenant_id as string; siteId = ch.site_id as string;
    } else {
      const s = (await deps.db.tx(ctxFor(p, 'workorders.write'), (q) => q.query<Row>('SELECT id, tenant_id FROM energy_sites WHERE id=$1', [req.energySiteId]))).rows[0];
      if (!s || !siteAllowed(p, 'workorders.write', s.tenant_id as string, s.id as string)) throw notFound('energy site');
      tenantId = s.tenant_id as string; energySiteId = s.id as string;
      if (req.deviceId) {
        const d = (await deps.db.sys((q) => q.query<Row>('SELECT 1 FROM energy_devices WHERE id=$1 AND energy_site_id=$2', [req.deviceId, energySiteId]))).rows[0];
        if (!d) throw notFound('device');
      }
    }
    // The alarm must belong to the same asset (Phase 5.5: was unchecked, so a foreign alarm id could be linked
    // and later cleared by closing this work order).
    if (req.alarmId) {
      const a = (await deps.db.sys((q) => q.query<Row>('SELECT energy_site_id, charger_id, tenant_id FROM alarms WHERE id=$1', [req.alarmId]))).rows[0];
      const sameAsset = a && a.tenant_id === tenantId && (energySiteId ? a.energy_site_id === energySiteId : a.charger_id === req.chargerId);
      if (!sameAsset) throw notFound('alarm');
    }
    if (req.outputFinding) await mayOrderFor(deps, p, { siteId: energySiteId!, tenantId, shareWith: req.outputFinding.shareWith });
    const answer = await createOnce(deps, p, { route: 'POST /v1/work-orders', key: req.idempotencyKey, request: req, ctx: { tenantIds: [tenantId], userId: p.userId }, create: async (q) => {
      const id = newId('wo'); let finding: string | null = null;
      // One open job for an alarm (C.10.7): two people who answer the same alarm do not send two technicians. Locked, so that both cannot be first.
      if (req.alarmId) {
        await q.query('SELECT 1 FROM alarms WHERE id=$1 FOR UPDATE', [req.alarmId]);
        const open = (await q.query<Row>(`SELECT id, title FROM work_orders WHERE alarm_id=$1 AND state NOT IN ('done','cancelled') LIMIT 1`, [req.alarmId])).rows[0];
        if (open) throw new ApiError('conflict', `this alarm already has an open work order: ${open.title as string}`, { reason: 'alarm_has_work_order', workOrderId: open.id });
      }
      if (req.outputFinding) await oneAtATime(q, energySiteId!);
      await q.query(`INSERT INTO work_orders (id,tenant_id,energy_site_id,site_id,charger_id,device_id,alarm_id,kind,title,due_on,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, tenantId, energySiteId, siteId, req.chargerId ?? null, req.deviceId ?? null, req.alarmId ?? null, req.kind, req.title, req.dueOn ?? null, p.userId]);
      if (req.outputFinding) finding = await keepFinding(deps, q, p, { siteId: energySiteId!, tenantId, workOrderId: id, asked: req.outputFinding });
      await audit(q, c, { tenantId, action: 'workorder.created', category: req.chargerId ? 'charger' : 'energy', targetType: 'work_order', targetId: id, detail: { chargerId: req.chargerId ?? null, deviceId: req.deviceId ?? null, ...(finding ? { finding } : {}) } });
      if (finding && req.outputFinding?.shareWith) await audit(q, c, { tenantId, action: 'energy.finding.shared', category: 'energy', targetType: 'work_order_evidence', targetId: finding, detail: { providerTenantId: req.outputFinding.shareWith } });
      return { id, state: 'open', tenantId, ...(finding ? { findingId: finding } : {}) };
    } });
    return c.json(answer, 201);
  });

  // Explicit refusal so clients can't assume control exists.
  app.post('/v1/energy/sites/:id/control', (c) => {
    requireAuth(c);
    throw new ApiError('forbidden', 'Energy equipment control is disabled platform-wide pending engineering, authorisation and validation.');
  });
}
