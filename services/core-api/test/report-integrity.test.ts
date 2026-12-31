// Phase 6 WS3: data-integrity findings from the independent ecosystem evaluation, reproduced before fixing.
//  1. Institutional reports labelled simulated data "measured"/"reported", and hard-coded provenance text.
//  2. Synthetic data entered institutional reports in every profile.
//  3. An unknown territory emission factor silently fell back to Grenada's.
//  4. Energy portfolio: hard-coded `simulated: true` / `source: 'measured'`; a site without data showed 0 avoided
//     emissions and 0 specific yield (missing became zero).
//  5. Portfolio vs site: the same dates gave different totals for a site outside the portfolio's zone.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

type H = Awaited<ReturnType<typeof harness>>;
const sys = (h: H, sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows);

describe('institutional reports: provenance and synthetic data (demo/test profile includes synthetic, labelled)', () => {
  let h: H;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('national report: all-simulated sessions are labelled simulated, and the report says it is not official', async () => {
    const r = await h.req('GET', '/v1/reports/national?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.status).toBe(200);
    expect(r.json.utilisation.source).toBe('simulated');
    expect(r.json.dataBasis).toMatchObject({ synthetic: 'included', official: false });
    expect(r.json.dataBasis.reasons.join(' ')).toMatch(/synthetic/i);
  });

  it('emissions report: rows reflect the data (simulated), with no build-specific text in the basis', async () => {
    const r = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    const row = (k: string) => r.json.rows.find((x: any) => x.key === k);
    expect(row('energy').source).toBe('simulated');
    expect(row('renewable').source).toBe('simulated');
    expect(row('energy').basis).not.toMatch(/in this build/);
    expect(r.json.dataBasis.official).toBe(false);
  });

  it('grid report: source states the actual data basis, not a fixed string', async () => {
    const r = await h.req('GET', '/v1/reports/grid?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.source).toBe('simulated');
    expect(r.json.dataBasis.synthetic).toBe('included');
  });

  it('a mix of simulated and measured solar intervals is never labelled "reported" or "measured"', async () => {
    // One real (non-simulated) interval among the simulated ones of a Grenada site.
    const site = (await sys(h, `SELECT id, tenant_id FROM energy_sites WHERE territory='GD' ORDER BY id LIMIT 1`))[0];
    await sys(h, `INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, source, quality, provider, received_at)
      VALUES ($1,$2,'2026-10-01T16:00:00Z',3.2,'measured','good','test.meter',now()) ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET quality='good', provider='test.meter'`, [site.tenant_id, site.id]);
    const r = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.rows.find((x: any) => x.key === 'renewable').source).toBe('simulated');
  });
});

describe('institutional reports exclude synthetic data when REPORTS_INCLUDE_SYNTHETIC=off (staging/production)', () => {
  let h: H;
  beforeAll(async () => { h = await harness({ REPORTS_INCLUDE_SYNTHETIC: 'off' }); });
  afterAll(async () => { await h.close(); });

  it('simulated sessions and intervals are excluded and counted, never mixed into the figures', async () => {
    const sim = (await sys(h, `SELECT count(*)::int n FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.simulated AND cs.ended_at >= '2026-09-01T04:00:00Z' AND cs.ended_at < '2026-11-21T04:00:00Z' AND s.territory='GD'`))[0].n;
    expect(sim).toBeGreaterThan(0);
    const r = await h.req('GET', '/v1/reports/national?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.dataBasis).toMatchObject({ synthetic: 'excluded', excludedSyntheticSessions: sim });
    expect(r.json.utilisation.sessions ?? 0).toBe(0); // every seeded session is synthetic
    expect(r.json.utilisation.simulated).toBe(false);
    const e = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(e.json.rows.find((x: any) => x.key === 'energy').source).not.toBe('simulated');
    expect(e.json.dataBasis.excludedSyntheticIntervals).toBeGreaterThan(0);
  });

  it('production refuses REPORTS_INCLUDE_SYNTHETIC=on', async () => {
    const { loadConfig } = await import('../src/config');
    const prod = { TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: 'x'.repeat(40), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' };
    expect(loadConfig(prod as never).REPORTS_INCLUDE_SYNTHETIC).toBe('off'); // the default outside demo/test
    expect(() => loadConfig({ ...prod, REPORTS_INCLUDE_SYNTHETIC: 'on' } as never)).toThrow(/REPORTS_INCLUDE_SYNTHETIC/);
    const { loadConfig: lc } = await import('../src/config');
    expect(lc({ TROPOS_ENV: 'test' } as never).REPORTS_INCLUDE_SYNTHETIC).toBe('on'); // demo/test default: included, labelled
  });
});

describe('emission factors are never substituted silently', () => {
  let h: H;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('an unknown territory factor gives unavailable avoided emissions, not Grenada\'s factor', async () => {
    await sys(h, `UPDATE territories SET emission_factor_id='xx-unknown-factor' WHERE code='GD'`);
    const r = await h.req('GET', '/v1/reports/national?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.emissions.avoidedKgCo2 ?? null).toBeNull();
    expect(r.json.emissions.source).toBe('unavailable');
    expect(r.json.emissions.emissionFactorId).toBeNull();
    const e = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(e.json.rows.find((x: any) => x.key === 'avoided').value).toBeNull();
    const s = await h.req('GET', '/v1/energy/sites?from=2026-11-10&to=2026-11-15', { as: U.energyMgr });
    for (const site of s.json.data) expect(site.avoidedKgCo2).toBeNull();
    await sys(h, `UPDATE territories SET emission_factor_id='gd-grid-cm-2014' WHERE code='GD'`);
  });

  it('a factor still marked "verify" makes the report non-official and says why', async () => {
    const r = await h.req('GET', '/v1/reports/national?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.emissions.factorStatus).toBe('verify');
    expect(r.json.dataBasis.reasons.join(' ')).toMatch(/emission factor .* not approved/i);
  });
});

describe('Energy portfolio and site figures: no hard-coded provenance, missing is never zero, one calendar rule', () => {
  let h: H;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('portfolio "simulated" and per-site "source" follow the data', async () => {
    const withData = await h.req('GET', '/v1/energy/sites?from=2026-11-10&to=2026-11-15', { as: U.energyMgr });
    expect(withData.json.simulated).toBe(true);
    expect(withData.json.data.find((s: any) => s.generationKwh != null).source).toBe('simulated');
    const empty = await h.req('GET', '/v1/energy/sites?from=2020-01-01&to=2020-01-31', { as: U.energyMgr });
    expect(empty.json.simulated).toBe(false);
    for (const s of empty.json.data) expect(s.source).toBe('unavailable');
  });

  it('a site without data has null (not zero) avoided emissions and specific yield; the portfolio total is null', async () => {
    const r = await h.req('GET', '/v1/energy/sites?from=2020-01-01&to=2020-01-31', { as: U.energyMgr });
    for (const s of r.json.data) {
      expect(s.generationKwh).toBeNull();
      expect(s.avoidedKgCo2).toBeNull();
      expect(s.specificYield).toBeNull();
    }
    expect(r.json.portfolio.generationKwh).toBeNull();
    expect(r.json.portfolio.avoidedKgCo2).toBeNull();
  });

  it('the portfolio total covers only sites with data and says how many sites report', async () => {
    const r = await h.req('GET', '/v1/energy/sites?from=2026-11-10&to=2026-11-15', { as: U.energyMgr });
    const reporting = r.json.data.filter((s: any) => s.generationKwh != null);
    expect(r.json.portfolio.generationSitesReporting).toBe(reporting.length);
    expect(r.json.portfolio.sites).toBe(r.json.data.length);
  });

  it('a site in another time zone has the same total in the portfolio as on its own page for the same dates', async () => {
    const id = (await sys(h, `SELECT id FROM energy_sites WHERE commissioned_on IS NOT NULL ORDER BY id LIMIT 1`))[0].id;
    await sys(h, `UPDATE energy_sites SET timezone='Pacific/Auckland' WHERE id=$1`, [id]);
    const q = 'from=2026-11-10&to=2026-11-12';
    const port = (await h.req('GET', `/v1/energy/sites?${q}`, { as: U.energyMgr })).json.data.find((s: any) => s.id === id);
    const site = (await h.req('GET', `/v1/energy/sites/${id}?${q}`, { as: U.energyMgr })).json;
    expect(site.generationKwh).not.toBeNull();
    expect(port.generationKwh).toBe(site.generationKwh);
    expect(port.period).toEqual(site.period);
  });
});

describe('Phase 6.1 §11: synthetic facilities never enter a real client portfolio total outside demo', () => {
  it('with REPORTS_INCLUDE_SYNTHETIC=off, synthetic sites are listed but excluded from totals, and the exclusion is counted', async () => {
    const off = await harness({ REPORTS_INCLUDE_SYNTHETIC: 'off' });
    try {
      const r = await off.req('GET', '/v1/energy/sites?from=2026-11-10&to=2026-11-15', { as: U.energyMgr });
      const synthetic = r.json.data.filter((s: any) => s.recordKind === 'synthetic');
      expect(synthetic.length).toBeGreaterThan(0);
      expect(synthetic.some((s: any) => s.generationKwh != null)).toBe(true);     // they have (simulated) data …
      expect(r.json.portfolio).toMatchObject({ generationKwh: null, generationSitesReporting: 0, avoidedKgCo2: null, excludedSyntheticSites: synthetic.length }); // … that is not totalled
      expect(r.json.portfolio.sites).toBe(r.json.data.length);
    } finally { await off.close(); }
    // In demo/test the totals include them, and say so.
    const on = await harness();
    try {
      const demo = await on.req('GET', '/v1/energy/sites?from=2026-11-10&to=2026-11-15', { as: U.energyMgr });
      expect(demo.json.portfolio.generationKwh).not.toBeNull();
      expect(demo.json.portfolio.excludedSyntheticSites).toBe(0);
    } finally { await on.close(); }
  });
});
