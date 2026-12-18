// Phase 6.7.3: NASA POWER ingestion and the solar-resource API. SYNTHETIC fixtures in the response shape the adapter
// assumes (not NASA data; the official documentation was unreachable when this was written). The licence "review" in
// some tests is a stand-in passed as `terms`, to exercise the storage and display paths; production uses the code
// register, where NASA POWER is AMBER with every permission unknown.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPowerUrl, sourceById, type LicenceTerms } from '@tropos/shared';
import { ingestPowerBundle } from '../src/services/public-data-power';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const fixture = (lat: number, lon: number, ghi: number[], ann: number | null = -999) => JSON.stringify({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat, 30] },
  properties: { parameter: { ALLSKY_SFC_SW_DWN: { ...Object.fromEntries(MONTHS.map((m, i) => [m, ghi[i] ?? -999])), ANN: ann } } },
  header: { title: 'SYNTHETIC FIXTURE (not NASA data)', api: { version: 'synthetic' }, fill_value: -999, start: 2001, end: 2020 },
  parameters: { ALLSKY_SFC_SW_DWN: { units: 'kW-hr/m^2/day' } },
});
const req = (pointId: string, lat: number, lon: number, ghi: number[], at = '2099-01-01T00:00:00.000Z') => {
  const body = fixture(lat, lon, ghi);
  return { url: buildPowerUrl({ temporal: 'climatology', pointId, parameters: ['ALLSKY_SFC_SW_DWN'] }), status: 200, retrievedAt: at, sha256: sha(body), body };
};
const bundle = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'nasa.power', createdAt: '2099-01-01T00:00:00.000Z', requests });
const GHI = [5.1, 5.6, 6.2, 6.4, 6.1, 5.7, 5.8, 5.9, 5.6, 5.3, 4.9, 4.8];
const reviewed: LicenceTerms = { ...sourceById('nasa.power')!, status: 'green', licenceName: 'Synthetic review (test only)', commercialReuse: 'conditional', storageCaching: 'permitted', commercialDisplay: 'conditional', derivatives: 'conditional', redistribution: 'unknown', exportDownload: 'unknown', publicRepository: 'unknown' };
const ingest = (b: unknown, terms?: LicenceTerms) => h.deps.db.sys((q) => ingestPowerBundle(q, b, { mode: 'fixture', terms }));
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);

describe('Phase 6.7.3: NASA POWER (synthetic fixtures)', () => {
  it('fails closed: with the register as it is (AMBER, storage unconfirmed) nothing is stored and the run says why', async () => {
    const r = await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI)]));
    expect(r.status).toBe('refused');
    expect(r.report.errors.join()).toMatch(/storage not permitted by the nasa.power licence/);
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations WHERE source_id='nasa.power'`))[0].n).toBe(0);
    const api = await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges', { as: U.ministry });
    expect(api.status).toBe(200);
    expect(api.json.parameters).toEqual([]);
    expect(api.json.restricted.map((x: any) => x.code)).toContain('ALLSKY_SFC_SW_DWN');
    expect(api.json.restricted[0].reason).toMatch(/AMBER/);
  });

  it('with a (synthetic) review: stores modelled point values with coordinates; the fill value is missing, never 0', async () => {
    const r = await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI)]), reviewed);
    expect(r).toMatchObject({ status: 'succeeded', inserted: 13 });
    const rows = await sys(`SELECT period, value::text AS v, provenance, boundary, point_id, temporal, latitude::text AS lat, longitude::text AS lon FROM public_observations WHERE source_id='nasa.power' ORDER BY period`);
    expect(rows[0]).toEqual({ period: 'CLIM-01', v: '5.1', provenance: 'modelled', boundary: 'point', point_id: 'gd-st-georges', temporal: 'climatology', lat: '12.05', lon: '-61.75' });
    expect(rows.find((x: any) => x.period === 'CLIM-ANN')).toMatchObject({ v: null, provenance: 'unavailable' });
    // Idempotent; a later retrieval with the same values confirms them; a late older retrieval cannot change them.
    expect(await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI)]), reviewed)).toMatchObject({ inserted: 0, unchanged: 13 });
    expect(await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI, '2099-03-01T00:00:00.000Z')]), reviewed)).toMatchObject({ unchanged: 13 });
    expect(await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI.map((x) => x + 1), '2099-02-01T00:00:00.000Z')]), reviewed)).toMatchObject({ older: 13, revised: 0 });
  });

  it('refuses tampered bundles, foreign hosts and unregistered coordinates', async () => {
    const good = req('gd-carriacou', 12.48, -61.45, GHI);
    expect((await ingest(bundle([{ ...good, body: good.body.replace('5.1', '9.1') }]), reviewed)).status).toBe('refused');
    expect((await ingest(bundle([{ ...good, url: good.url.replace('power.larc.nasa.gov', 'evil.example.invalid') }]), reviewed)).status).toBe('refused');
    const moved = { ...good, url: good.url.replace('latitude=12.48', 'latitude=12.5') };
    const r = await ingest(bundle([moved]), reviewed);
    expect(r.report.errors.join()).toMatch(/not a registered point/);
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations WHERE point_id='gd-carriacou'`))[0].n).toBe(0);
  });

  it('the API: values only for display-cleared parameters, with point, limitations and attribution; derive gates estimates', async () => {
    // The ingest above recorded flags from the synthetic review (display and derive confirmed, API and export not).
    const r = await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges', { as: U.ministry });
    const ghi = r.json.parameters.find((p: any) => p.code === 'ALLSKY_SFC_SW_DWN');
    expect(ghi).toMatchObject({ unit: 'kWh/m²/day', uses: { display: true, api: false, export: false, derive: true }, verifiedAgainstDocs: false });
    expect(ghi.climatology[0]).toEqual({ period: 'CLIM-01', value: 5.1, provenance: 'modelled' });
    expect(ghi.climatology.find((x: any) => x.period === 'CLIM-ANN')).toEqual({ period: 'CLIM-ANN', value: null, provenance: 'unavailable' });
    expect(r.json).toMatchObject({ quality: 'modelled_resource', point: { id: 'gd-st-georges', territory: 'GD', latitude: 12.05 } });
    expect(r.json.limitations.join(' ')).toMatch(/not measured at any site.*does not represent the whole territory/);
    expect(r.json.source.attribution).toMatch(/NASA Langley Research Center/);
    expect((await h.req('GET', '/v1/public-data/solar-resource?point=https://evil.example.invalid', { as: U.ministry })).status).toBe(400);
    expect((await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges')).status).toBe(401);
  });

  it('point data never appears in national statistics routes (profile, compare, CSV, quality counts)', async () => {
    for (const path of ['/v1/public-data/profile?territory=GD&history=1', '/v1/public-data/observations?territory=GD&history=1', '/v1/public-data/observations.csv?territory=GD']) {
      expect(JSON.stringify((await h.req('GET', path, { as: U.ministry })).json), path).not.toMatch(/ALLSKY|CLIM-/);
    }
    expect((await h.req('GET', '/v1/public-data/compare?indicator=ALLSKY_SFC_SW_DWN&territories=GD', { as: U.ministry })).status).toBe(404);
    const q = await h.req('GET', '/v1/public-data/quality', { as: U.ministry });
    expect(JSON.stringify(q.json.territories)).not.toMatch(/gd-/);
  });

  it('cross-tenant: every organisation sees the same public resource data and no tenant data; measured telemetry is untouched', async () => {
    const before = (await sys(`SELECT count(*)::int AS n FROM energy_intervals`))[0].n;
    const a = await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges', { as: U.operator });
    const b = await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges', { as: U.greenOp });
    expect(a.json).toEqual(b.json);
    expect(JSON.stringify(a.json)).not.toMatch(/ten_|example\.invalid|site_/);
    expect((await sys(`SELECT count(*)::int AS n FROM energy_intervals`))[0].n).toBe(before);
  });

  it('a licence downgrade (back to the register) hides the values everywhere on the next run, history kept', async () => {
    await ingest(bundle([req('gd-st-georges', 12.05, -61.75, GHI, '2099-04-01T00:00:00.000Z')])); // register terms: refused, but flags re-synced
    const r = await h.req('GET', '/v1/public-data/solar-resource?point=gd-st-georges', { as: U.ministry });
    expect(r.json.parameters).toEqual([]);
    expect(JSON.stringify(r.json)).not.toContain('5.1');
    expect((await sys(`SELECT count(*)::int AS n FROM public_observations WHERE source_id='nasa.power'`))[0].n).toBe(13);
  });
});
