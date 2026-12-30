// The sums behind solar use and savings, added up by the database for the site page and the portfolio (packages/shared/src/domain/solar-use.ts has the
// rules, and the same sums for the indicators; test/s1-solar-parity.test.ts compares the two over random readings). Only the adding up of a day is
// here. What the days prove is decided in one place, solarUse(), and nothing of that is written a second time in SQL.
import { DAYLIGHT_HOURS, SOLAR_SUMS, type BatterySpan, type SolarDay, type SolarSums } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { usable } from './energy-basis';

/** `battery`: the local days on which the register has one (services/equipment.ts). */
export interface SolarSite { id: string; from: Date; to: Date; timeZone: string; battery: readonly BatterySpan[] }
/** The battery is read before anything else: a day on which one was at work has one, whatever the register says. */
const AT_WORK = 'cr > 0 OR dr > 0';
/** A usable reading as a number, or NULL. A row that is all of one kind is read without looking into its provenance: most are. */
const reading = (col: string) => `CASE WHEN NOT (${col} >= 0) THEN NULL WHEN plain THEN CASE WHEN sound THEN ${col}::float8 END ELSE ${usable(col)}::float8 END`;
const RAW = ['gr', 'l', 'i', 'er', 'cr', 'dr'];
// Each step is a subquery with OFFSET 0: without it the planner writes the expressions of one step into the next, and evaluates them many times.
const READ = `SELECT site, recorded::datemultirange AS recorded, t, day, night, ${reading('generation_kwh')} gr, ${reading('consumption_kwh')} l, ${reading('grid_import_kwh')} i, ${reading('grid_export_kwh')} er, ${reading('battery_charge_kwh')} cr, ${reading('battery_discharge_kwh')} dr FROM (
    SELECT w.site, w.recorded, e.*, e.interval_start t, channel_provenance = '{}'::jsonb AS plain, quality NOT IN ('missing','suspect') AS sound, (e.interval_start AT TIME ZONE w.zone)::date AS day,
      extract(hour FROM e.interval_start AT TIME ZONE w.zone) NOT BETWEEN ${DAYLIGHT_HOURS.from} AND ${DAYLIGHT_HOURS.to - 1} AS night
    FROM unnest($1::text[], $2::timestamptz[], $3::timestamptz[], $4::text[], $5::text[]) AS w(site, since, until, zone, recorded)
    JOIN energy_intervals e ON e.energy_site_id = w.site AND e.interval_start >= w.since AND e.interval_start < w.until OFFSET 0) raw OFFSET 0`;
const DAYTIME = `SELECT r.*, day <@ recorded OR bool_or(${AT_WORK}) OVER (PARTITION BY site, day) IS TRUE AS battery FROM (${READ}) r OFFSET 0`;
const FLOWS = `SELECT r.*, CASE WHEN battery THEN cr ELSE 0 END c, CASE WHEN battery THEN dr ELSE 0 END b, greatest(${RAW.map((x) => `abs(${x} * 10 - round(${x} * 10))`).join(', ')}) > 1e-6 AS finer FROM (${DAYTIME}) r OFFSET 0`;
const SURE = `SELECT q.*, coalesce(gr, CASE WHEN night AND (coalesce(er, 0) = 0 OR er <= b) THEN 0 END) g FROM (${FLOWS}) q OFFSET 0`;
/** `greatest` and `least` leave a NULL out: a way of the energy that was not read says nothing about what the gap hides. */
const WITH_EXPORT = `SELECT s.*, coalesce(er, CASE WHEN g = 0 AND b = 0 THEN 0 END) e, CASE WHEN g IS NULL THEN greatest(0, er - coalesce(b, 0), CASE WHEN battery THEN c - coalesce(i, 0) END, coalesce(l, 0) + coalesce(er, 0) + coalesce(c, 0) - i - b) ELSE 0 END gap FROM (${SURE}) s OFFSET 0`;
/** `beyond` and `remains` are NULL as soon as one of their readings is: then nothing can be compared. */
const PATHS = `SELECT x.*, g + e + c + b IS NOT NULL AS sees, e - g - b AS beyond, g + i + b - l - e - c AS remains, CASE WHEN c > 0 OR b > 0 THEN greatest(0, g - e - c) ELSE g - e - c END AS straight, CASE WHEN b > 0 AND e > 0 THEN least(g, e, b) ELSE 0 END AS mixed,
    coalesce(g, 0) + coalesce(c, 0) + coalesce(b, 0) + gap AS moved FROM (${WITH_EXPORT}) x OFFSET 0`;
const JUDGED = `SELECT p.*, sees OR (l + i + e IS NOT NULL AND NOT (night AND gap > 0)) AS billed, sum(beyond) OVER (PARTITION BY site, day ORDER BY t) AS over FROM (${PATHS}) p OFFSET 0`;
const RUNS = `SELECT j.*, over - least(0, min(over) OVER (PARTITION BY site, day ORDER BY t)) AS rise FROM (${JUDGED}) j OFFSET 0`;
const PAIR = 'sees AND (g > 0 OR NOT battery)', LOAD = 'l IS NOT NULL AND CASE WHEN battery THEN g = 0 OR sees ELSE i IS NOT NULL END', SUNLIT = '(g > 0 OR NOT night)', LIT = `remains IS NOT NULL AND ${SUNLIT}`, REST = 'remains IS NOT NULL AND night AND g = 0 AND e = 0 AND c = 0 AND b = 0';
const HIDDEN_IMPORT = 'coalesce(l, 0) + coalesce(c, 0)', HIDDEN_EXPORT = 'coalesce(g, 0) + coalesce(b, 0)', NO_CHARGE = 'battery AND cr IS NULL', NO_DISCHARGE = 'battery AND dr IS NULL';
/** Of one day, in the words of SOLAR_SUMS. */
const DAY: Record<keyof SolarSums, string> = {
  n: 'count(*)', n_gen: 'count(gr)', n_cons: 'count(l)', n_imp: 'count(i)', n_exp: 'count(er)', n_bch: 'count(cr)', n_bdis: 'count(dr)', n_day: 'count(gr) FILTER (WHERE NOT night)', fine: 'count(*) FILTER (WHERE finer)', gen: 'sum(gr)', cons: 'sum(l)', unseen: 'sum(gap)',
  x_all: 'sum(g + e) FILTER (WHERE beyond IS NOT NULL)', x_net: 'sum(beyond)', x_rise: 'max(rise)', x_dark: 'sum(e) FILTER (WHERE beyond IS NOT NULL AND NOT battery AND g = 0)',
  chk_n: `count(*) FILTER (WHERE ${LIT})`, pair_n: `count(*) FILTER (WHERE sees AND ${SUNLIT})`, chk_g: `sum(g) FILTER (WHERE ${LIT})`, chk_r: `sum(remains) FILTER (WHERE ${LIT})`, chk_w: `sum(l + c) FILTER (WHERE ${LIT})`, night_l: `sum(l) FILTER (WHERE ${REST})`, night_m: `sum(i - l) FILTER (WHERE ${REST})`,
  pairs: `count(*) FILTER (WHERE ${PAIR})`, g_pair: `sum(g) FILTER (WHERE ${PAIR})`, direct: `sum(straight) FILTER (WHERE ${PAIR})`, credited: `sum(CASE WHEN b > 0 THEN least(e, g) ELSE e END) FILTER (WHERE ${PAIR})`,
  stored: `sum(least(g, c)) FILTER (WHERE ${PAIR})`, split: `sum(mixed) FILTER (WHERE ${PAIR})`,
  l_pair: `sum(l) FILTER (WHERE ${LOAD})`, l_solar: `sum(CASE WHEN NOT battery THEN CASE WHEN sees THEN straight ELSE l - i END WHEN g > 0 THEN straight ELSE 0 END) FILTER (WHERE ${LOAD})`,
  l_vague: `sum(mixed + CASE WHEN i = 0 THEN 0 WHEN i IS NULL THEN least(g, c) ELSE least(g, c, i) END) FILTER (WHERE ${LOAD} AND battery AND g > 0)`, l_stored: `sum(least(g, c)) FILTER (WHERE ${LOAD} AND battery AND g > 0)`,
  l_battery: `sum(CASE WHEN b IS NULL THEN l WHEN b > 0 THEN least(l, greatest(0, b - greatest(0, coalesce(e, 0) - g))) ELSE 0 END) FILTER (WHERE ${LOAD} AND battery)`,
  n_bill: 'count(*) FILTER (WHERE billed)', b_avoided: 'sum(CASE WHEN sees THEN g + b - c - e ELSE l - i END) FILTER (WHERE billed)', b_exported: 'sum(e) FILTER (WHERE billed)', b_moved: 'sum(moved)', b_read: 'sum(moved) FILTER (WHERE billed)', b_open: 'count(*) FILTER (WHERE NOT billed AND (c IS NULL OR b IS NULL))',
  b_imp: `sum(${HIDDEN_IMPORT})`, b_imp_known: `sum(${HIDDEN_IMPORT}) FILTER (WHERE i IS NOT NULL)`, b_exp: `sum(${HIDDEN_EXPORT})`, b_exp_known: `sum(${HIDDEN_EXPORT}) FILTER (WHERE e IS NOT NULL)`,
  ch: 'sum(cr) FILTER (WHERE battery)', dis: 'sum(dr) FILTER (WHERE battery)', max_c: 'max(cr) FILTER (WHERE battery)', max_d: 'max(dr) FILTER (WHERE battery)', max_i: 'max(i)',
  hide_c: `sum(greatest(0, least(g + i, g + i + dr - coalesce(l, 0) - coalesce(er, 0)))) FILTER (WHERE ${NO_CHARGE} AND g IS NOT NULL AND i IS NOT NULL)`, open_c: `count(*) FILTER (WHERE ${NO_CHARGE} AND (g IS NULL OR i IS NULL))`,
  hide_d: `sum(greatest(0, least(l + er, l + er + cr - g - i))) FILTER (WHERE ${NO_DISCHARGE} AND l IS NOT NULL AND er IS NOT NULL)`, open_d: `count(*) FILTER (WHERE ${NO_DISCHARGE} AND (l IS NULL OR er IS NULL))`,
};
const SQL = `SELECT site, day::text AS day, bool_or(battery) AS battery, ${SOLAR_SUMS.map((k) => `coalesce(${DAY[k]}, 0)::float8 AS ${k}`).join(', ')} FROM (${RUNS}) z GROUP BY site, day ORDER BY site, day`;
const range = (spans: readonly BatterySpan[]) => `{${spans.filter((s) => s.from == null || s.until == null || s.from < s.until).map((s) => `[${s.from ?? ''},${s.until ?? ''})`).join(',')}}`;

/** The days of each facility while it was in service. A facility without a reading has none. */
export async function solarDaysOf(q: Queryable, sites: SolarSite[]): Promise<Map<string, SolarDay[]>> {
  const days = new Map<string, SolarDay[]>(); if (!sites.length) return days;
  const rows = (await q.query<Record<string, unknown>>(SQL, [sites.map((s) => s.id), sites.map((s) => s.from.toISOString()), sites.map((s) => s.to.toISOString()), sites.map((s) => s.timeZone), sites.map((s) => range(s.battery))])).rows;
  for (const { site, day, battery, ...sums } of rows) { const id = String(site), list = days.get(id) ?? []; list.push({ ...(sums as unknown as SolarSums), day: String(day), battery: battery === true }); days.set(id, list); }
  return days;
}
