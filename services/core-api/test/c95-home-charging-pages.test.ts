// C.9.5 Driver: the home-charging history was capped at 500 rows with totals summed over the loaded rows, and the
// app showed only 10. Now: keyset pages, totals and the monthly summary over the WHOLE selected period, never
// truncated; period boundaries in Grenada local time; private to the driver.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const get = (path: string, as = U.synth1) => h.req('GET', path, { as });
const N = 620; // more than the old 500-row cap

beforeAll(async () => {
  h = await harness();
  const [u] = await sys(`SELECT id FROM users WHERE email=$1`, [U.synth1]);
  // 620 entries, one per 12 h going back from 2026-11-30T12:00Z; every 10th has no cost; every 7th is in USD.
  await sys(`INSERT INTO home_charging_entries (id, user_id, started_at, energy_kwh, cost_minor, currency)
    SELECT 'hce_c95_' || g, $1, timestamptz '2026-11-30T12:00:00Z' - (g * interval '12 hours'), 10 + (g % 5),
           CASE WHEN g % 10 = 0 THEN NULL ELSE 1000 + g END, CASE WHEN g % 10 = 0 THEN NULL WHEN g % 7 = 0 THEN 'USD' ELSE 'XCD' END
      FROM generate_series(0, ${N - 1}) g`, [u.id]);
});
afterAll(async () => { await h.close(); });

describe('home charging history pages (C.9.5)', () => {
  it('totals cover every entry, beyond the old 500-row cap, and say so', async () => {
    const r = await get('/v1/me/home-charging');
    expect(r.status).toBe(200);
    expect(r.json.data).toHaveLength(20);
    const [db] = await sys(`SELECT count(*)::int n, sum(energy_kwh)::float8 kwh, count(*) FILTER (WHERE cost_minor IS NULL)::int unc FROM home_charging_entries WHERE id LIKE 'hce_c95_%'`);
    expect(r.json.totals).toMatchObject({ entries: N, energyKwh: db.kwh, uncostedEntries: db.unc, complete: true });
    const cur = await sys(`SELECT currency, count(*)::int n, sum(cost_minor)::int c FROM home_charging_entries WHERE id LIKE 'hce_c95_%' AND cost_minor IS NOT NULL GROUP BY 1 ORDER BY 1`);
    expect(r.json.totals.costByCurrency).toEqual(cur.map((x) => ({ currency: x.currency, entries: x.n, costMinor: x.c })));
    expect(r.json.basis).toMatch(/every entry in the period/);
  });

  it('keyset pages visit every entry exactly once, newest first', async () => {
    const seen: string[] = [];
    let cursor: string | null = null; let pages = 0; let prev = '9999';
    do {
      const r: any = await get(`/v1/me/home-charging?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
      expect(r.status).toBe(200);
      for (const e of r.json.data) { expect(e.startedAt <= prev).toBe(true); prev = e.startedAt; seen.push(e.id); }
      cursor = r.json.nextCursor; pages++;
    } while (cursor && pages < 20);
    expect(seen).toHaveLength(N);
    expect(new Set(seen).size).toBe(N);
    expect(pages).toBe(7);
    expect((await get('/v1/me/home-charging?limit=101')).status).toBe(400);
    expect((await get('/v1/me/home-charging?cursor=not-a-cursor')).status).toBe(400);
  });

  it('a period is inclusive local days in Grenada (UTC−4); months add up to the period total', async () => {
    // 2026-11-01 local = 2026-11-01T04:00Z … 2026-11-30 local ends 2026-12-01T04:00Z.
    const r = await get('/v1/me/home-charging?from=2026-11-01&to=2026-11-30&limit=5');
    const [db] = await sys(`SELECT count(*)::int n, sum(energy_kwh)::float8 kwh FROM home_charging_entries WHERE id LIKE 'hce_c95_%'
      AND started_at >= '2026-11-01T04:00:00Z' AND started_at < '2026-12-01T04:00:00Z'`);
    expect(r.json.period).toEqual({ from: '2026-11-01', to: '2026-11-30', timeZone: 'America/Grenada' });
    expect(r.json.totals.entries).toBe(db.n);
    expect(r.json.totals.energyKwh).toBe(db.kwh);
    expect(r.json.data).toHaveLength(5);
    expect(r.json.months.map((m: any) => m.month)).toEqual(['2026-11']);
    const all = (await get('/v1/me/home-charging?limit=1')).json;
    expect(all.months.reduce((a: number, m: any) => a + m.entries, 0)).toBe(N);
    expect(Math.round(all.months.reduce((a: number, m: any) => a + m.energyKwh, 0) * 1000) / 1000).toBe(all.totals.energyKwh);
    for (const m of all.months) expect(new Set(m.costByCurrency.map((c: any) => c.currency)).size).toBe(m.costByCurrency.length);
    expect((await get('/v1/me/home-charging?from=2026-11-30&to=2026-11-01')).status).toBe(400);
    expect((await get('/v1/me/home-charging?from=2026-13-01')).status).toBe(400);
  });

  it('an empty period has zero entries and no invented energy', async () => {
    const r = (await get('/v1/me/home-charging?from=2020-01-01&to=2020-01-31')).json;
    expect(r).toMatchObject({ data: [], nextCursor: null, totals: { entries: 0, energyKwh: null, costByCurrency: [] }, months: [] });
  });

  it('another driver sees none of these entries (cross-user negative); signed-out callers get 401', async () => {
    const r = (await get('/v1/me/home-charging', U.driver)).json;
    expect(r.data.some((e: any) => e.id.startsWith('hce_c95_'))).toBe(false);
    expect(r.totals.entries).toBeLessThan(N);
    expect((await h.req('GET', '/v1/me/home-charging')).status).toBe(401);
    expect((await h.req('POST', '/v1/me/home-charging/hce_c95_1/delete', { as: U.driver, body: {} })).status).toBe(404);
  });
});
