// Phase C.6.0: regression tests for the three independently reproduced cross-product reporting defects.
//  A. Distinct contributors: an annual figure over 4 distinct sites (8 site-months) must not pass a 5-site threshold.
//  B. Restricted charging: a public charging indicator must exclude sessions at restricted (non-public) sites.
//  C. Differencing: a suppressed month must not be recoverable from the annual total and other separately retrievable
//     figures (other periods, other queries, revisions).
// Each expectation is computed independently from the database, not from the module under test.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const CONTRIB = 'transition.contributor@example.invalid';
const SESSIONS = 'ops.charging_sessions', GEN = 'energy.monitored_generation_mwh';
const preview = (indicator: string, period: string) => h.req('POST', '/v1/transition/jurisdictions/GD/contributions/preview', { as: CONTRIB, body: { indicator, period } });
const grant = (tenant: string, indicator: string) => sys(`INSERT INTO ecosystem_consents (tenant_id,jurisdiction,indicator,granted_by,granted_at) VALUES ($1,'GD',$2,'usr_admin',now())`, [tenant, indicator]);

beforeAll(async () => { h = await harness({ CROSS_PRODUCT_REPORTING: 'on' }); });
afterAll(async () => { await h.close(); });

describe('C.6.0 reporting defects', () => {
  it('A: distinct contributors are counted over the whole period (4 sites reporting in 2 months are 4, not 8)', async () => {
    for (const t of ['ten_reap', 'ten_coral', 'ten_harbour']) await grant(t, GEN);
    const sites = (await sys(`SELECT count(DISTINCT e.id)::int n, count(DISTINCT (e.id, to_char(i.interval_start AT TIME ZONE 'America/Grenada','YYYY-MM')))::int sm
      FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE e.territory='GD' AND e.tenant_id IN ('ten_reap','ten_coral','ten_harbour')
      AND i.interval_start >= '2026-01-01T04:00:00Z' AND i.interval_start < '2027-01-01T04:00:00Z'`))[0];
    expect(sites.n).toBe(4); // independent: four distinct sites …
    expect(sites.sm).toBeGreaterThanOrEqual(8); // … reporting in at least two months each
    const r = (await preview(GEN, '2026')).json;
    expect(r.total).toMatchObject({ value: null, status: 'suppressed' });
    expect(r.cells.every((c: any) => c.value === null)).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/"value":\d/);
  });

  it('B: the public charging indicator excludes sessions at restricted sites', async () => {
    for (const t of ['ten_reap', 'ten_green', 'ten_gog']) await grant(t, SESSIONS);
    // Eight synthetic sessions at a restricted (non-public) site, as in the independent reproduction.
    const ch = (await sys(`SELECT id FROM chargers WHERE site_id='gog-parliament' LIMIT 1`))[0]?.id ?? null;
    const moved = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.tenant_id='ten_gog' AND s.access='public' ORDER BY cs.id LIMIT 8`)).map((r) => r.id);
    expect(moved).toHaveLength(8);
    await sys(`UPDATE charging_sessions SET site_id='gog-parliament', charger_id=coalesce($2, charger_id) WHERE id = ANY($1)`, [moved, ch]);
    const count = async (access: string | null) => Number((await sys(`SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.simulated AND s.territory='GD' AND s.tenant_id IN ('ten_reap','ten_green','ten_gog') AND ($1::text IS NULL OR s.access=$1)
      AND cs.meter_start_wh IS NOT NULL AND cs.meter_stop_wh IS NOT NULL
      AND cs.ended_at >= '2026-01-01T04:00:00Z' AND cs.ended_at < '2027-01-01T04:00:00Z'`, [access]))[0].n);
    const pub = await count('public'), all = await count(null);
    expect(all - pub).toBe(8);
    const r = (await preview(SESSIONS, '2026')).json;
    expect(r.indicator.scope).toMatch(/public/i);
    // The total equals the public-only count whenever it is released; it never equals the count including restricted sites.
    expect(r.total.status).toBe('published');
    expect(r.total.value).toBe(pub);
    expect(r.total.value).not.toBe(all);
    // The same exclusion applies to charging energy (MWh), which counts sessions (not one record per unit of energy).
    for (const t of ['ten_reap', 'ten_green', 'ten_gog']) await grant(t, 'ops.charging_energy_mwh');
    const mwh = Number((await sys(`SELECT round(sum(cs.meter_stop_wh - cs.meter_start_wh) / 1e6, 3) v FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.simulated AND s.territory='GD' AND s.access='public' AND s.tenant_id IN ('ten_reap','ten_green','ten_gog')
      AND cs.ended_at >= '2026-01-01T04:00:00Z' AND cs.ended_at < '2027-01-01T04:00:00Z'`))[0].v);
    const e = (await preview('ops.charging_energy_mwh', '2026')).json;
    expect(e.total).toMatchObject({ status: 'published', records: pub, value: mwh });
    const restricted = (await sys(`SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.territory='GD' AND s.access='restricted'`))[0].n;
    expect(restricted).toBeGreaterThan(0);
  });

  it('C: a suppressed month cannot be reconstructed from the annual total and a separately retrieved month', async () => {
    // Make one month small: four public REAP sessions moved into August (synthetic data, this harness only).
    const ids = (await sys(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE cs.state='completed' AND s.access='public' AND s.tenant_id='ten_reap'
      AND to_char(cs.ended_at AT TIME ZONE 'America/Grenada','YYYY-MM')='2026-10' ORDER BY cs.id LIMIT 4`)).map((r) => r.id);
    await sys(`UPDATE charging_sessions SET started_at='2026-08-15T14:00:00Z', ended_at='2026-08-15T15:00:00Z' WHERE id = ANY($1)`, [ids]);
    const year = (await preview(SESSIONS, '2026')).json;
    expect(year.cells.find((c: any) => c.period === '2026-08')).toMatchObject({ value: null, status: 'suppressed' });
    const visible = year.cells.filter((c: any) => c.value != null).reduce((s: number, c: any) => s + c.value, 0);
    // Attempt: retrieve every hidden month separately and subtract.
    const hidden = year.cells.filter((c: any) => c.status === 'suppressed').map((c: any) => c.period);
    let recovered = 0;
    for (const m of hidden) {
      const r = await preview(SESSIONS, m);
      expect(r.status, `separate query for ${m}`).toBe(400); // fixed granularity: annual releases only
      recovered += r.json?.total?.value ?? 0;
    }
    if (year.total.value != null) {
      const reconstructed = year.total.value - visible - recovered;
      // With fewer than two hidden cells, or a hidden value derivable, the release is unsafe.
      expect(hidden.length === 0 || hidden.length >= 2).toBe(true);
      expect(reconstructed).not.toBe(4);
    }
  });
});
