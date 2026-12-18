// Phase 6.7.3: Open Charge Map ingestion and the public charging-sites API. SYNTHETIC fixtures in the response shape
// the adapter assumes (not Open Charge Map data; the live API and terms were unreachable). Licence "reviews" are
// stand-ins passed as `terms` / `allowedLicences` to exercise the paths; production uses the register (AMBER) and an
// empty verified-licence list, so real data is refused.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOcmUrl, sourceById, type LicenceTerms } from '@tropos/shared';
import { ingestOcmBundle } from '../src/services/public-data-ocm';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const OPEN = 'Synthetic Open Licence (fixture)';
const poi = (id: number, o: Record<string, unknown> = {}) => ({
  ID: id, UUID: `uuid-${id}`, NumberOfPoints: 2, DateLastVerified: '2099-01-10T00:00:00Z', DateLastStatusUpdate: '2099-01-11T00:00:00Z',
  DataProvider: { ID: 1, Title: 'Synthetic provider', License: OPEN, WebsiteURL: 'https://provider.example.invalid' },
  OperatorInfo: { Title: 'Synthetic operator' }, UsageType: { Title: 'Public', IsPublicAccess: true, IsMembershipRequired: false, IsPayAtLocation: true },
  StatusType: { IsOperational: true },
  AddressInfo: { Title: `Synthetic site ${id}`, Town: "St George's", Latitude: 12.05, Longitude: -61.75, Country: { ISOCode: 'GD' }, ContactTelephone1: '+1 473 555 0100', ContactEmail: 'owner@example.invalid' },
  Connections: [{ ConnectionType: { Title: 'Type 2 (Socket Only)' }, PowerKW: 22, CurrentType: { Title: 'AC (Three-Phase)' }, Quantity: 2 }, { ConnectionType: { Title: 'CCS (Type 2)' }, PowerKW: 50, CurrentType: { Title: 'DC' }, Quantity: 1 }],
  UserComments: [{ Comment: 'private comment', UserName: 'Someone' }], MediaItems: [{ ItemURL: 'https://photo.example.invalid/1.jpg' }],
  ...o,
});
const req = (pois: unknown[], at = '2099-02-01T00:00:00.000Z', country = 'GD') => {
  const body = JSON.stringify(pois);
  return { url: buildOcmUrl({ countryCode: country }), status: 200, retrievedAt: at, sha256: sha(body), body };
};
const bundle = (requests: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'openchargemap', createdAt: '2099-02-01T00:00:00.000Z', requests });
const reviewed: LicenceTerms = { ...sourceById('openchargemap')!, status: 'green', licenceName: 'Synthetic review (test only)', commercialReuse: 'conditional', storageCaching: 'permitted', commercialDisplay: 'conditional', derivatives: 'unknown', redistribution: 'unknown', exportDownload: 'unknown', publicRepository: 'unknown' };
const ingest = (b: unknown, o: { terms?: LicenceTerms; allowedLicences?: string[] } = {}) => h.deps.db.sys((q) => ingestOcmBundle(q, b, { mode: 'fixture', ...o }));
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const list = (as = U.driver ?? U.ministry, qs = '') => h.req('GET', `/v1/public-data/charging-sites?territory=GD${qs}`, { as });

describe('Phase 6.7.3: Open Charge Map (synthetic fixtures)', () => {
  it('fails closed with the register as it is: nothing stored, nothing shown', async () => {
    const r = await ingest(bundle([req([poi(101)])]));
    expect(r.status).toBe('refused');
    expect(r.report.errors.join()).toMatch(/storage not permitted by the openchargemap licence/);
    expect((await list(U.ministry)).json).toMatchObject({ items: [], withheld: 0 });
  });

  it('stores listings without personal data; shows only records whose provider licence is verified; counts the rest', async () => {
    const r = await ingest(bundle([req([poi(101), poi(102, { DataProvider: { ID: 2, Title: 'Restricted provider', License: 'All rights reserved' } })])]), { terms: reviewed, allowedLicences: [OPEN] });
    expect(r).toMatchObject({ status: 'succeeded', inserted: 2 });
    const raw = JSON.stringify(await sys(`SELECT * FROM public_charging_sites`));
    expect(raw).not.toMatch(/555 0100|owner@example|private comment|Someone|photo\.example/);
    const res = await list(U.ministry);
    expect(res.status).toBe(200);
    expect(res.json.withheld).toBe(1);
    expect(res.json.items).toHaveLength(1);
    expect(res.json.items[0]).toMatchObject({
      id: 'OCM-101', kind: 'public_third_party', controllable: false, bookable: false, payable: false, reportedStatus: 'reported_operational',
      dataProvider: { title: 'Synthetic provider', licence: OPEN }, lastVerified: '2099-01-10T00:00:00.000Z',
    });
    expect(res.json.items[0].connectors.map((c: any) => [c.family, c.powerKw])).toEqual([['Type 2', 22], ['CCS', 50]]);
    expect(res.json.note).toMatch(/not live availability.*cannot start, reserve, pay for or control/);
    expect(res.json.attribution).toMatch(/Open Charge Map/);
    expect(JSON.stringify(res.json)).not.toContain('Restricted provider');
  });

  it('connector filter and validation; staleness from the verification date (unknown is never fresh)', async () => {
    await ingest(bundle([req([poi(101), poi(103, { Connections: [{ ConnectionType: { Title: 'CHAdeMO' }, PowerKW: 5000 }], DateLastVerified: null, AddressInfo: { Title: 'Old', Latitude: 12.1, Longitude: -61.7, Country: { ISOCode: 'GD' } } })], '2099-03-01T00:00:00.000Z')]), { terms: reviewed, allowedLicences: [OPEN] });
    expect((await list(U.ministry, '&connector=CHAdeMO')).json.items.map((x: any) => x.id)).toEqual(['OCM-103']);
    const old = (await list(U.ministry, '&connector=CHAdeMO')).json.items[0];
    expect(old.connectors[0].powerKw).toBeNull(); // 5000 kW is implausible: unknown, not clipped
    expect(old.freshness).toBe('unknown');
    expect((await list(U.ministry, '&connector=Plasma')).status).toBe(400);
    expect((await h.req('GET', '/v1/public-data/charging-sites?territory=ZZ', { as: U.ministry })).status).toBe(400);
    expect((await h.req('GET', '/v1/public-data/charging-sites?territory=GD')).status).toBe(401);
  });

  it('rejects records outside the country, malformed bodies and tampered bundles; versions follow the newest-confirmed rule', async () => {
    const r = await ingest(bundle([req([poi(201, { AddressInfo: { Latitude: 13.16, Longitude: -61.22, Country: { ISOCode: 'GD' } } }), poi(202, { AddressInfo: { Latitude: 12.05, Longitude: -61.75, Country: { ISOCode: 'VC' } } }), { nope: 1 }], '2099-03-02T00:00:00.000Z')]), { terms: reviewed, allowedLicences: [OPEN] });
    expect(r.report.errors.join('\n')).toMatch(/OCM-201: coordinates outside GD[\s\S]*OCM-202: country VC is not GD[\s\S]*record 3: no ID/);
    const good = req([poi(101)], '2099-03-03T00:00:00.000Z');
    expect((await ingest(bundle([{ ...good, body: good.body.replace('22', '23') }]), { terms: reviewed, allowedLicences: [OPEN] })).status).toBe('refused');
    // Unchanged later retrieval confirms; a late older retrieval with different content is ignored.
    expect(await ingest(bundle([req([poi(101)], '2099-04-01T00:00:00.000Z')]), { terms: reviewed, allowedLicences: [OPEN] })).toMatchObject({ unchanged: 1, inserted: 0 });
    expect(await ingest(bundle([req([poi(101, { NumberOfPoints: 9 })], '2099-03-15T00:00:00.000Z')]), { terms: reviewed, allowedLicences: [OPEN] })).toMatchObject({ older: 1, revised: 0 });
    expect(await ingest(bundle([req([poi(101, { NumberOfPoints: 9 })], '2099-05-01T00:00:00.000Z')]), { terms: reviewed, allowedLicences: [OPEN] })).toMatchObject({ revised: 1 });
  });

  it('public listings are never managed assets: no rows in sites/chargers, no control, session or payment route accepts them', async () => {
    const before = (await sys(`SELECT (SELECT count(*) FROM sites)::int AS s, (SELECT count(*) FROM chargers)::int AS c`))[0];
    const cols = await sys(`SELECT column_name FROM information_schema.columns WHERE table_name='public_charging_sites' AND column_name IN ('tenant_id','site_id','charger_id','ocpp_id')`);
    expect(cols).toEqual([]);
    for (const [m, path, body] of [
      ['POST', '/v1/chargers/OCM-101/remote-start', { connectorId: 1 }], ['POST', '/v1/chargers/OCM-101/reset', {}],
      ['POST', '/v1/driver/sessions', { chargerId: 'OCM-101', connectorId: 1 }], ['GET', '/v1/chargers/OCM-101', undefined],
    ] as const) {
      const r = await h.req(m, path, { as: U.operator, body });
      expect([400, 403, 404, 405, 422], `${m} ${path}`).toContain(r.status);
    }
    expect((await sys(`SELECT (SELECT count(*) FROM sites)::int AS s, (SELECT count(*) FROM chargers)::int AS c`))[0]).toEqual(before);
    await expect(sys(`DELETE FROM public_charging_sites`)).rejects.toThrow(/never deleted/);
    await expect(sys(`UPDATE public_charging_sites SET name='x'`)).rejects.toThrow(/immutable/);
  });

  it('cross-tenant: every organisation sees the same public listings and no tenant data; a suspended source shows nothing', async () => {
    const a = await list(U.operator); const b = await list(U.greenOp);
    expect(a.json).toEqual(b.json);
    expect(JSON.stringify(a.json)).not.toMatch(/ten_|@example\.invalid/); // no tenant ids or account e-mails
    await sys(`UPDATE public_data_sources SET suspended=true WHERE id='openchargemap'`);
    expect((await list(U.operator)).json.items).toEqual([]);
    await sys(`UPDATE public_data_sources SET suspended=false WHERE id='openchargemap'`);
  });
});
