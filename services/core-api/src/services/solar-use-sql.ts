// The sums behind solar use and savings, added up by the database for the site page and the portfolio (packages/shared/src/domain/solar-use.ts has
// the rules, and the same sums for the indicators; test/s1-solar-parity.test.ts compares the two over random readings). Only the adding up is here:
// what can be shown is decided in one place, solarUse().
import { DAYLIGHT_HOURS, SOLAR_POLICY, SOLAR_SUMS, type SolarSums } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { usable } from './energy-basis';

export interface SolarSite { id: string; from: Date; to: Date; timeZone: string; battery: boolean }
const P = SOLAR_POLICY;
/** A usable reading as a number, or NULL. A row that is all of one kind is read without looking into its provenance: most are. */
const reading = (col: string) => `CASE WHEN NOT (${col} >= 0) THEN NULL WHEN plain THEN CASE WHEN sound THEN ${col}::float8 END ELSE ${usable(col)}::float8 END`;
// Each step is a subquery with OFFSET 0: without it the planner writes the expressions of one step into the next, and evaluates them many times.
const READ = `SELECT site, battery, t, day, night, ${reading('generation_kwh')} gr, ${reading('consumption_kwh')} l, ${reading('grid_import_kwh')} i, ${reading('grid_export_kwh')} er, ${reading('battery_charge_kwh')} cr, ${reading('battery_discharge_kwh')} dr FROM (
    SELECT w.site, w.battery, e.*, e.interval_start t, channel_provenance = '{}'::jsonb AS plain, quality NOT IN ('missing','suspect') AS sound, (e.interval_start AT TIME ZONE w.zone)::date AS day,
      extract(hour FROM e.interval_start AT TIME ZONE w.zone) NOT BETWEEN ${DAYLIGHT_HOURS.from} AND ${DAYLIGHT_HOURS.to - 1} AS night
    FROM unnest($1::text[], $2::timestamptz[], $3::timestamptz[], $4::text[], $5::boolean[]) AS w(site, since, until, zone, battery)
    JOIN energy_intervals e ON e.energy_site_id = w.site AND e.interval_start >= w.since AND e.interval_start < w.until OFFSET 0) raw OFFSET 0`;
const SURE = `SELECT r.*, coalesce(gr, CASE WHEN night THEN 0 END) g, CASE WHEN battery THEN cr ELSE 0 END c, CASE WHEN battery THEN dr ELSE 0 END b FROM (${READ}) r OFFSET 0`;
const WITH_EXPORT = `SELECT q.*, coalesce(er, CASE WHEN g = 0 AND b = 0 THEN 0 END) e FROM (${SURE}) q OFFSET 0`;
/** `into_site` is NULL as soon as one of its three readings is: then nothing can be compared, and the quarter hour does not contradict itself. */
const FLOWS = `SELECT x.*, g IS NOT NULL AND e IS NOT NULL AND c IS NOT NULL AND b IS NOT NULL AS sees, g + i + b AS into_site, l + e + c AS out_of_site, e - g - b AS beyond FROM (${WITH_EXPORT}) x OFFSET 0`;
const PATHS = `SELECT f.*, into_site - out_of_site AS remains, CASE WHEN c > 0 OR b > 0 THEN greatest(0, g - e - c) ELSE g - e - c END AS straight, CASE WHEN b > 0 AND e > 0 THEN least(g, e, b) ELSE 0 END AS mixed,
    sum(into_site - out_of_site) OVER day_so_far AS run, sum(beyond) OVER day_so_far AS over FROM (${FLOWS}) f WINDOW day_so_far AS (PARTITION BY site, day ORDER BY t) OFFSET 0`;
const RUNS = `SELECT p.*, over - least(0, min(over) OVER (PARTITION BY site, day ORDER BY t)) AS rise FROM (${PATHS}) p OFFSET 0`;
const PAIR = 'sees AND (g > 0 OR NOT battery)', LOAD = 'l IS NOT NULL AND CASE WHEN battery THEN g = 0 OR sees ELSE i IS NOT NULL END', BILL = 'l IS NOT NULL AND i IS NOT NULL AND e IS NOT NULL';
const HIDDEN_IMPORT = 'coalesce(l, 0) + coalesce(c, 0)', HIDDEN_EXPORT = 'coalesce(g, 0) + coalesce(b, 0)';
type Name = keyof SolarSums;
/** Of one day. The names on the right of `BY_DAY` are those of the day that contradicts itself. */
const DAY: Partial<Record<Name, string>> = {
  n_gen: 'count(gr)', n_cons: 'count(l)', n_imp: 'count(i)', n_exp: 'count(er)', n_bch: 'count(cr)', n_bdis: 'count(dr)', n_day: 'count(gr) FILTER (WHERE NOT night)', gen: 'sum(gr)', cons: 'sum(l)', exp: 'sum(er)', bdis: 'sum(dr)',
  dark: 'sum(greatest(0, l + coalesce(er, 0) + coalesce(c, 0) - i - coalesce(b, 0))) FILTER (WHERE gr IS NULL AND NOT night AND l IS NOT NULL AND i IS NOT NULL)',
  through: 'sum(greatest(into_site, out_of_site)) FILTER (WHERE remains IS NOT NULL)', net: 'sum(remains)', x_all: 'sum(g + e) FILTER (WHERE beyond IS NOT NULL)', x_net: 'sum(beyond)',
  b_imp: `sum(${HIDDEN_IMPORT})`, b_exp: `sum(${HIDDEN_EXPORT})`,
};
/** Of one day as well; a day that contradicts itself does not enter them. */
const JUDGED: Partial<Record<Name, string>> = {
  pairs: `count(*) FILTER (WHERE ${PAIR})`, g_pair: `sum(g) FILTER (WHERE ${PAIR})`, direct: `sum(straight) FILTER (WHERE ${PAIR})`, credited: `sum(CASE WHEN b > 0 THEN least(e, g) ELSE e END) FILTER (WHERE ${PAIR})`,
  stored: `sum(least(g, c)) FILTER (WHERE ${PAIR})`, split: `sum(mixed) FILTER (WHERE ${PAIR})`,
  l_pair: `sum(l) FILTER (WHERE ${LOAD})`, l_solar: `sum(CASE WHEN NOT battery THEN l - i WHEN g > 0 THEN straight ELSE 0 END) FILTER (WHERE ${LOAD})`,
  l_stored: `sum(least(g, c)) FILTER (WHERE ${LOAD} AND battery AND g > 0)`, l_vague: `sum(mixed + CASE WHEN i = 0 THEN 0 WHEN i IS NULL THEN least(g, c) ELSE least(g, c, i) END) FILTER (WHERE ${LOAD} AND battery AND g > 0)`,
  l_battery: `sum(CASE WHEN b IS NULL THEN l WHEN b > 0 THEN least(l, greatest(0, b - greatest(0, coalesce(e, 0) - g))) ELSE 0 END) FILTER (WHERE ${LOAD} AND battery)`,
  b_avoided: `sum(l - i) FILTER (WHERE ${BILL})`, b_exported: `sum(e) FILTER (WHERE ${BILL})`, b_imp_known: `sum(${HIDDEN_IMPORT}) FILTER (WHERE i IS NOT NULL)`, b_exp_known: `sum(${HIDDEN_EXPORT}) FILTER (WHERE e IS NOT NULL)`,
};
const list = (o: Partial<Record<Name, string>>) => Object.entries(o).map(([k, v]) => `coalesce(${v}, 0) AS ${k}`).join(', ');
const DAYS = `SELECT site, day, greatest(0, max(run)) - least(0, min(run)) AS wander, coalesce(max(rise), 0) AS rise, ${list(DAY)}, ${list(JUDGED)} FROM (${RUNS}) t GROUP BY site, day`;
const BY_DAY = `SELECT z.*, coalesce(wander, 0) > greatest(${P.dayKwh}, ${P.dayShare} * through) + 1e-9 AS contradicts, rise > greatest(${P.exportKwh}, ${P.exportShare} * gen) + 1e-9 AS above FROM (${DAYS}) z OFFSET 0`;
const TOTAL = (k: Name): string => (k in JUDGED ? `sum(${k}) FILTER (WHERE NOT (contradicts OR above))` : k in DAY ? `sum(${k})`
  : ({ failed: 'sum(through) FILTER (WHERE contradicts)', x_failed: 'sum(x_all) FILTER (WHERE above)', d_out: 'count(*) FILTER (WHERE contradicts OR above)', d_gen: 'count(*) FILTER (WHERE n_day > 0)' } as Partial<Record<Name, string>>)[k]!);
const SQL = `SELECT site, ${SOLAR_SUMS.map((k) => `coalesce(${TOTAL(k)}, 0)::float8 AS ${k}`).join(', ')} FROM (${BY_DAY}) y GROUP BY site`;

/** The sums of each facility over its own days in service. A facility without a reading has none. */
export async function solarSumsOf(q: Queryable, sites: SolarSite[]): Promise<Map<string, SolarSums>> {
  if (!sites.length) return new Map();
  const rows = (await q.query<Record<string, unknown>>(SQL, [sites.map((s) => s.id), sites.map((s) => s.from.toISOString()), sites.map((s) => s.to.toISOString()), sites.map((s) => s.timeZone), sites.map((s) => s.battery)])).rows;
  return new Map(rows.map((r) => [String(r.site), Object.fromEntries(SOLAR_SUMS.map((k) => [k, Number(r[k])])) as unknown as SolarSums]));
}
