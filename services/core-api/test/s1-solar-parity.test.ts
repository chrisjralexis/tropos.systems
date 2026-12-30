// Stage 1, F03 and F04: the site page and the portfolio add up in the database, the indicators and the reports in the program. The two must be the
// same sums for any readings, or one facility has two figures again (C.11A). Random readings, not hand-picked ones: a battery or none, blank cells,
// suspect and missing marks on the row and on single channels, simulated ones, days that contradict themselves, and clocks that change.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SOLAR_SUMS, solarSums, solarUse, withheld, type Quarter } from '@tropos/shared';
import { performanceInterval } from '../src/modules/energy-services';
import { solarSumsOf } from '../src/services/solar-use-sql';
import { harness } from './helpers';

let db: Awaited<ReturnType<typeof harness>>['deps']['db']; beforeAll(async () => { db = (await harness()).deps.db; }); afterAll(() => db.close());
function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const COLS = ['generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh'], NAMES = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'];
const local = (zone: string) => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }); return (t: number) => { const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }; }; };

describe('the database and the program add up the same', () => {
  it.each([[1, 'America/Grenada', '2026-10-10T04:00:00Z', false], [2, 'America/Grenada', '2026-10-10T04:00:00Z', true], [3, 'America/New_York', '2026-10-30T04:00:00Z', true], [4, 'America/New_York', '2026-03-06T05:00:00Z', false], [5, 'Asia/Tokyo', '2026-12-29T15:00:00Z', true], [6, 'Asia/Kathmandu', '2026-05-01T18:15:00Z', true]] as const)('seed %i, %s from %s, battery %s', async (seed, zone, start, battery) => {
    const r = random(seed), at = local(zone), site = 'esite_harbour_cold', from = Date.parse(start), days = 5, rows: Record<string, unknown>[] = [];
    for (let n = 0; n < days * 96; n++) {
      const t = from + n * 900_000, { hour } = at(t), sun = hour >= 6 && hour < 18, kind = r(), x = (p: number, max: number) => (r() < p ? Math.round(r() * max * 1000) / 1000 : 0);
      const gen = sun ? x(0.95, 8) : 0, charge = battery ? x(0.2, 3) : 0, discharge = battery && !charge ? x(0.3, 3) : 0, cons = x(0.9, 5), net = gen + discharge - cons - charge;
      const v: (number | null)[] = [gen, cons, Math.max(0, -net), Math.max(0, net) + (Math.floor(n / 96) === 3 ? x(0.5, 4) : 0), battery ? charge : null, battery ? discharge : null].map((y) => (y == null || r() < 0.04 ? null : Math.round(y * 1000) / 1000));
      if (r() < 0.02) continue; // a row that never came
      const marks: Record<string, unknown> = {}; if (r() < 0.15) marks[NAMES[Math.floor(r() * 6)]!] = { source: 'reported', quality: ['suspect', 'missing', 'good', 'simulated'][Math.floor(r() * 4)], provider: 'csv_import' };
      rows.push({ interval_start: new Date(t).toISOString(), quality: kind < 0.03 ? 'suspect' : kind < 0.05 ? 'missing' : kind < 0.3 ? 'simulated' : 'good', source: 'measured', provider: 'test', channel_provenance: marks, ...Object.fromEntries(COLS.map((c, k) => [c, v[k]])) });
    }
    await db.sys(async (q) => {
      await q.query('DELETE FROM energy_intervals WHERE energy_site_id=$1', [site]);
      const tenant = (await q.query<{ tenant_id: string }>('SELECT tenant_id FROM energy_sites WHERE id=$1', [site])).rows[0]!.tenant_id;
      for (const x of rows) await q.query(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, ${COLS.join(', ')}, source, quality, provider, channel_provenance) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)`,
        [tenant, site, x.interval_start, ...COLS.map((c) => x[c]), x.source, x.quality, x.provider, JSON.stringify(x.channel_provenance)]);
    });
    const to = new Date(from + days * 86_400_000), sql = (await db.sys((q) => solarSumsOf(q, [{ id: site, from: new Date(from), to, timeZone: zone, battery }]))).get(site)!;
    const quarters: Quarter[] = rows.map(performanceInterval).map((i) => { const { day, hour } = at(i.t); const v = (k: 'gen' | 'cons' | 'imp' | 'exp' | 'bch' | 'bdis') => (i.missing ? null : i[k]); return { day, night: hour < 6 || hour >= 18, gen: v('gen'), cons: v('cons'), imp: v('imp'), exp: v('exp'), bch: v('bch'), bdis: v('bdis') }; });
    const ts = solarSums(quarters, battery); expect(ts.gen).toBeGreaterThan(50); expect(ts.d_out).toBeGreaterThan(0); expect(ts.g_pair).toBeGreaterThan(20); // the case is worth something
    for (const k of SOLAR_SUMS) expect(sql[k], k).toBeCloseTo(ts[k], 6);
    const say = (x: typeof ts) => JSON.stringify(solarUse(x, { battery, expected: { quarters: 480, daylight: 240 } }), (_k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)); expect(say(sql)).toBe(say(ts));
  });
  it('a facility without a reading has no sums, and a reading outside the period is in none', async () => {
    const got = await db.sys((q) => solarSumsOf(q, [{ id: 'esite_harbour_cold', from: new Date('2020-01-01'), to: new Date('2020-02-01'), timeZone: 'UTC', battery: false }])); expect(got.size).toBe(0);
    expect(withheld(solarUse(Object.fromEntries(SOLAR_SUMS.map((k) => [k, 0])) as never, { battery: false, expected: { quarters: 0, daylight: 0 } }).selfConsumption)).toBe(true);
  });
});
