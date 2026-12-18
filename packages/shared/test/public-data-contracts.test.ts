// Phase 6.7.3: source-independent contracts and the NASA POWER adapter. SYNTHETIC fixtures only: the POWER responses
// below are invented values in the response shape the adapter assumes (not yet checked against the live
// documentation; see nasa-power.ts). No test contacts a network service.
import { describe, expect, it } from 'vitest';
import {
  buildPowerUrl, decideVersion, estimatePvYield, parsePowerResponse, POWER_POINTS, POWER_SNAPSHOT_RULES, safeFetch, sourceHealth, staleness,
  validateSnapshotBundle, withinTerritory, type VersionHistoryRow,
} from '../src/public-data';

// The shared package has no Node types: a deterministic stand-in hash (the function is injected, as in Core).
const sha = (x: string) => `h${x.length}:${[...x].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)}`;
export const powerFixture = (o: { lat?: number; lon?: number; unit?: string; fill?: number | null; values?: Record<string, unknown> } = {}) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon ?? -61.75, o.lat ?? 12.05, 30] },
  properties: { parameter: { ALLSKY_SFC_SW_DWN: o.values ?? { JAN: 5.1, FEB: 5.6, MAR: 6.2, APR: 6.4, MAY: 6.1, JUN: 5.7, JUL: 5.8, AUG: 5.9, SEP: 5.6, OCT: 5.3, NOV: 4.9, DEC: 4.8, ANN: -999 } } },
  header: { title: 'SYNTHETIC FIXTURE (not NASA data)', api: { version: 'synthetic' }, fill_value: o.fill === null ? undefined : o.fill ?? -999, start: 2001, end: 2020 },
  parameters: { ALLSKY_SFC_SW_DWN: { units: o.unit ?? 'kW-hr/m^2/day', longname: 'synthetic' } },
});

describe('decideVersion (shared by every source)', () => {
  const h = (rows: [number, string | null, string, boolean][]): VersionHistoryRow[] => rows.map(([id, value, version, current]) => ({ id, value, version, current }));
  it('first value inserts; same version again is idempotent; newer repeat confirms; newer change revises', () => {
    expect(decideVersion([], 'v1', 5)).toEqual({ kind: 'insert' });
    expect(decideVersion(h([[1, '5', 'v1', true]]), 'v1', 5)).toEqual({ kind: 'unchanged', confirm: null });
    expect(decideVersion(h([[1, '5', 'v1', true]]), 'v3', 5)).toEqual({ kind: 'unchanged', confirm: 1 });
    expect(decideVersion(h([[1, '5', 'v1', true]]), 'v3', 6)).toEqual({ kind: 'revise', supersede: 1 });
  });
  it('finding A: a late older version cannot replace a value confirmed by a newer one', () => {
    const hist = h([[1, '5', '2099-01-01', true], [1, '5', '2099-03-01', true]]); // published v1, confirmed v3
    expect(decideVersion(hist, '2099-02-01', 7)).toEqual({ kind: 'older' });
  });
  it('a different value for any recorded version is a conflict; null and 0 are different values', () => {
    const hist = h([[1, null, 'v1', false], [2, '0', 'v2', true]]);
    expect(decideVersion(hist, 'v1', 0)).toEqual({ kind: 'conflict', recorded: null });
    expect(decideVersion(hist, 'v2', null)).toEqual({ kind: 'conflict', recorded: '0' });
    expect(decideVersion(hist, 'v1', null)).toEqual({ kind: 'older' }); // the superseded version again
  });
});

describe('snapshot integrity, staleness, source health', () => {
  const url = buildPowerUrl({ temporal: 'climatology', pointId: 'gd-st-georges', parameters: ['ALLSKY_SFC_SW_DWN'] });
  const body = JSON.stringify(powerFixture());
  const bundle = (reqs: unknown[]) => ({ kind: 'tropos.public-data.snapshot', sourceId: 'nasa.power', createdAt: '2099-01-01T00:00:00Z', requests: reqs });
  const req = (u: string, b = body) => ({ url: u, status: 200, retrievedAt: '2099-01-01T00:00:00Z', sha256: sha(b), body: b });
  it('accepts a well-formed bundle and refuses tampering, foreign hosts, foreign paths, duplicates and the wrong source', () => {
    expect(validateSnapshotBundle(bundle([req(url)]), POWER_SNAPSHOT_RULES, sha)).toEqual({ fatal: [], errors: [] });
    expect(validateSnapshotBundle(bundle([{ ...req(url), body: body.replace('5.1', '9.9') }]), POWER_SNAPSHOT_RULES, sha).fatal[0]).toMatch(/SHA-256/);
    expect(validateSnapshotBundle(bundle([req(url.replace('power.larc.nasa.gov', 'evil.example.invalid'))]), POWER_SNAPSHOT_RULES, sha).fatal[0]).toMatch(/not allowed/);
    expect(validateSnapshotBundle(bundle([req(url.replace('/point?', '/regional?'))]), POWER_SNAPSHOT_RULES, sha).fatal[0]).toMatch(/path/);
    expect(validateSnapshotBundle(bundle([req(url), req(url)]), POWER_SNAPSHOT_RULES, sha).fatal[0]).toMatch(/duplicated/);
    expect(validateSnapshotBundle({ ...bundle([]), sourceId: 'worldbank.wdi' }, POWER_SNAPSHOT_RULES, sha).fatal[0]).toMatch(/not a nasa.power snapshot/);
    expect(validateSnapshotBundle(bundle([req(`${url}&callback=x`)]), POWER_SNAPSHOT_RULES, sha).errors[0]).toMatch(/unexpected query parameters callback/);
  });
  it('staleness needs a known time; health reflects failures and suspension', () => {
    const now = new Date('2099-06-01T00:00:00Z');
    expect(staleness('2099-05-30T00:00:00Z', now, 7)).toBe('fresh');
    expect(staleness('2099-01-01T00:00:00Z', now, 7)).toBe('stale');
    expect(staleness(null, now, 7)).toBe('unknown');
    expect(staleness('not a date', now, 7)).toBe('unknown');
    expect(sourceHealth([], false).state).toBe('never_ingested');
    expect(sourceHealth([{ status: 'succeeded', finishedAt: 'a' }], false).state).toBe('healthy');
    expect(sourceHealth([{ status: 'failed', finishedAt: 'b' }, { status: 'succeeded', finishedAt: 'a' }], false)).toMatchObject({ state: 'degraded', lastSuccessAt: 'a', consecutiveFailures: 1 });
    expect(sourceHealth([{ status: 'failed', finishedAt: null }, { status: 'refused', finishedAt: null }, { status: 'failed', finishedAt: null }, { status: 'succeeded', finishedAt: 'a' }], false).state).toBe('failing');
    expect(sourceHealth([{ status: 'succeeded', finishedAt: 'a' }], true).state).toBe('suspended');
  });
});

describe('safeFetch: allowlist, no redirects, timeouts, size limit, bounded retries', () => {
  const ok = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers });
  const opts = { allowedHosts: ['power.larc.nasa.gov'], sleep: async () => {} };
  it('refuses other hosts, plain HTTP and credentials in the URL, before any request', async () => {
    let calls = 0;
    const fetchImpl = (async () => { calls++; return ok('x'); }) as unknown as typeof fetch;
    await expect(safeFetch('https://evil.example.invalid/api', { ...opts, fetchImpl })).rejects.toThrow(/not an allowed host/);
    await expect(safeFetch('http://power.larc.nasa.gov/api', { ...opts, fetchImpl })).rejects.toThrow(/not an allowed host/);
    const withCreds = new URL('https://power.larc.nasa.gov/api'); withCreds.username = 'u'; withCreds.password = 'p';
    await expect(safeFetch(withCreds.href, { ...opts, fetchImpl })).rejects.toThrow(/credentials/);
    expect(calls).toBe(0);
  });
  it('retries timeouts and 5xx a bounded number of times, never 4xx; refuses redirects and oversized bodies', async () => {
    let calls = 0;
    const flaky = (async () => { calls++; return calls < 3 ? ok('busy', 503) : ok('{"ok":1}'); }) as unknown as typeof fetch;
    expect(await safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: flaky, retries: 2 })).toEqual({ status: 200, body: '{"ok":1}' });
    calls = 0;
    const down = (async () => { calls++; return ok('down', 500); }) as unknown as typeof fetch;
    await expect(safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: down, retries: 2 })).rejects.toThrow(/failed after 3 attempts: HTTP 500/);
    expect(calls).toBe(3);
    calls = 0;
    const notFound = (async () => { calls++; return ok('no', 404); }) as unknown as typeof fetch;
    expect((await safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: notFound })).status).toBe(404);
    expect(calls).toBe(1);
    const redirect = (async () => ok('', 302, { location: 'https://evil.example.invalid/' })) as unknown as typeof fetch;
    await expect(safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: redirect })).rejects.toThrow(/redirect/);
    const big = (async () => ok('x'.repeat(50))) as unknown as typeof fetch;
    await expect(safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: big, maxBytes: 10 })).rejects.toThrow(/larger than 10 bytes/);
    const hang = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as unknown as typeof fetch;
    await expect(safeFetch('https://power.larc.nasa.gov/api', { ...opts, fetchImpl: hang, timeoutMs: 5, retries: 1 })).rejects.toThrow(/failed after 2 attempts: timeout/);
  });
});

describe('NASA POWER adapter (synthetic fixtures)', () => {
  it('registered points lie inside their territory; requests are built only from registered values', () => {
    for (const p of POWER_POINTS) expect(withinTerritory(p.territory, p.latitude, p.longitude)).toBe(true);
    expect(withinTerritory('GD', 13.16, -61.22)).toBe(false); // Saint Vincent is not Grenada
    const u = new URL(buildPowerUrl({ temporal: 'monthly', pointId: 'gd-carriacou', parameters: ['ALLSKY_SFC_SW_DWN', 'T2M'], start: 2001, end: 2020 }));
    expect(u.host).toBe('power.larc.nasa.gov');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ parameters: 'ALLSKY_SFC_SW_DWN,T2M', community: 'RE', latitude: '12.48', longitude: '-61.45', start: '2001', end: '2020' });
    expect(() => buildPowerUrl({ temporal: 'climatology', pointId: 'anywhere', parameters: ['T2M'] })).toThrow(/unknown POWER point/);
    expect(() => buildPowerUrl({ temporal: 'climatology', pointId: 'gd-st-georges', parameters: ['T2M&evil=1'] })).toThrow(/unknown POWER parameter/);
    expect(() => buildPowerUrl({ temporal: 'monthly', pointId: 'gd-st-georges', parameters: ['T2M'] })).toThrow(/start\/end/);
  });
  it('parses climatology as modelled point values; the fill value is missing (null), never 0', () => {
    const p = parsePowerResponse(powerFixture(), { pointId: 'gd-st-georges', temporal: 'climatology' });
    expect(p.errors).toEqual([]);
    expect(p.records).toHaveLength(13);
    expect(p.records[0]).toEqual({ indicator: 'ALLSKY_SFC_SW_DWN', territory: 'GD', boundary: 'point', pointId: 'gd-st-georges', temporal: 'climatology', period: 'CLIM-01', value: 5.1, unit: 'kWh/m²/day', provenance: 'modelled', latitude: 12.05, longitude: -61.75, flags: [] });
    expect(p.records.find((r) => r.period === 'CLIM-ANN')).toMatchObject({ value: null, provenance: 'unavailable', flags: ['fill_value'] });
    expect(p.window).toBe('2001–2020');
  });
  it('rejects wrong units, out-of-range values, mismatched coordinates and malformed bodies', () => {
    expect(parsePowerResponse(powerFixture({ unit: 'MJ/m^2/day' }), { pointId: 'gd-st-georges', temporal: 'climatology' })).toMatchObject({ records: [], errors: [expect.stringMatching(/unit "MJ\/m\^2\/day" is not the expected/)] });
    const r = parsePowerResponse(powerFixture({ values: { JAN: 25, FEB: -3, MAR: 'x', APR: 6 } }), { pointId: 'gd-st-georges', temporal: 'climatology' });
    expect(r.records.map((x) => [x.period, x.value])).toEqual([['CLIM-03', null], ['CLIM-04', 6]]);
    expect(r.errors.join()).toMatch(/CLIM-01: 25 .*rejected.*CLIM-02: -3/);
    expect(parsePowerResponse(powerFixture({ lat: 13.16 }), { pointId: 'gd-st-georges', temporal: 'climatology' }).errors[0]).toMatch(/do not match point/);
    expect(parsePowerResponse({ messages: ['error'] }, { pointId: 'gd-st-georges', temporal: 'climatology' }).errors[0]).toMatch(/not a POWER point response/);
    const noFill = parsePowerResponse(powerFixture({ fill: null }), { pointId: 'gd-st-georges', temporal: 'climatology' });
    expect(noFill.errors[0]).toMatch(/fill_value missing/);
    expect(noFill.records.find((x) => x.period === 'CLIM-ANN')?.value).toBeNull();
  });
  it('monthly responses: YYYYMM keys become YYYY-MM; the month-13 annual roll-up is skipped', () => {
    const p = parsePowerResponse(powerFixture({ values: { '202001': 5, '202013': 5.5, '2020AB': 1 } }), { pointId: 'gd-st-georges', temporal: 'monthly' });
    expect(p.records.map((x) => [x.temporal, x.period])).toEqual([['monthly', '2020-01']]);
    expect(p.errors.join()).toMatch(/unexpected key 2020AB/);
  });
  it('preliminary PV estimate: kWp × peak sun hours × performance ratio, with its assumptions and input limits', () => {
    const e = estimatePvYield({ kWp: 10, peakSunHours: 5.5, performanceRatio: 0.75 });
    expect(e.dailyKwh).toBeCloseTo(41.25, 6);
    expect(e.annualKwh).toBeCloseTo(15056.25, 6);
    expect(e.assumptions.join(' ')).toMatch(/No tilt, orientation, shading/);
    expect(() => estimatePvYield({ kWp: 0, peakSunHours: 5, performanceRatio: 0.75 })).toThrow(/capacity/);
    expect(() => estimatePvYield({ kWp: 10, peakSunHours: 13, performanceRatio: 0.75 })).toThrow(/peak sun hours/);
    expect(() => estimatePvYield({ kWp: 10, peakSunHours: 5, performanceRatio: 1 })).toThrow(/performance ratio/);
    expect(() => estimatePvYield({ kWp: Number.NaN, peakSunHours: 5, performanceRatio: 0.8 })).toThrow(/capacity/);
  });
});

describe('Open Charge Map adapter (synthetic fixtures)', () => {
  it('builds a keyless request from registered values; the open-data filter is on and comments are excluded', async () => {
    const { buildOcmUrl } = await import('../src/public-data');
    const u = new URL(buildOcmUrl({ countryCode: 'GD' }));
    expect(u.host).toBe('api.openchargemap.io');
    expect(Object.fromEntries(u.searchParams)).toEqual({ output: 'json', countrycode: 'GD', maxresults: '500', compact: 'true', verbose: 'false', opendata: 'true', includecomments: 'false' });
    expect(u.href).not.toMatch(/key/i);
    expect(() => buildOcmUrl({ countryCode: 'gd&key=x' })).toThrow(/alpha-2/);
    expect(() => buildOcmUrl({ countryCode: 'GD', maxResults: 1e6 })).toThrow(/maxResults/);
  });
  it('parses only the fields Tropos needs; contact details, comments and photos are never read', async () => {
    const { parseOcmPois, connectorFamily, ocmRecordDisplayable, ALLOWED_PROVIDER_LICENCES } = await import('../src/public-data');
    const p = parseOcmPois([{ ID: 7, AddressInfo: { Title: 'X', Latitude: 12.05, Longitude: -61.75, Country: { ISOCode: 'GD' }, ContactTelephone1: '+1 473 555 0100' }, UserComments: [{ Comment: 'hello' }], MediaItems: [{ ItemURL: 'u' }],
      DataProvider: { ID: 1, Title: 'P', License: 'L' }, Connections: [{ ConnectionType: { Title: 'Type 2 (Socket Only)' }, PowerKW: 22 }, { ConnectionType: { Title: 'Mystery' }, PowerKW: -4 }] }], { countryCode: 'GD' });
    expect(p.errors).toEqual([]);
    expect(JSON.stringify(p.sites)).not.toMatch(/555 0100|hello|ItemURL/);
    expect(p.sites[0]!.connectors.map((c) => [connectorFamily(c.type), c.powerKw])).toEqual([['Type 2', 22], ['Other', null]]);
    expect(ALLOWED_PROVIDER_LICENCES).toEqual([]); // nothing verified yet: no record is displayable
    expect(ocmRecordDisplayable(p.sites[0]!)).toBe(false);
    expect(ocmRecordDisplayable(p.sites[0]!, ['L'])).toBe(true);
    expect(parseOcmPois({ error: 'x' }, { countryCode: 'GD' }).errors[0]).toMatch(/not a POI list/);
  });
});
