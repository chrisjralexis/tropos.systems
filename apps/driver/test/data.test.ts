import { describe, expect, it } from 'vitest';
import type { SiteDto } from '@tropos/shared';
import { ALL_SITES, replaceSites, siteById, sitesVersion } from '../src/data/sites';
import { pickConnector, siteFromDto } from '../src/data/live';

describe('charger registry (demo mode)', () => {
  it('derives availability, pills and road-distance estimate', () => {
    const ga = siteById('reap-grand-anse');
    expect(ga.avail).toBe(2);
    expect(ga.bad).toBe(1);
    expect(ga.pill).toBe('60kW');
    expect(ga.km / ga.crow).toBeCloseTo(1.42);
    expect(siteById('reap-gouyave').pill).toBe('SOON');
    expect(siteById('gp-ariza').state).toBe('offline');
  });
  it('falls back to the first site for unknown ids', () => {
    expect(siteById('nope').id).toBe(ALL_SITES[0]!.id);
  });
});

const dto: SiteDto = {
  id: 'reap-test', network: 'reap', operatorTenantId: 'ten_reap', name: 'REAP Charge · Test', address: 'Somewhere', parish: 'St. George',
  lat: 12.05, lng: -61.75, access: 'public', lifecycle: 'live', hours: '24/7',
  priceDisplay: { amountMinor: 185, currency: 'XCD' }, idleFeeDisplay: { amountMinor: 50, currency: 'XCD' }, amenities: [], why: null, accessNote: null, dataSource: 'reported',
  chargers: [{ id: 'chg', ocppId: 'GND', protocol: 'sim', lastSeenAt: null, connectors: [
    { connectorNo: 1, standard: 'CHAdeMO', powerKw: 50, mode: 'DC', status: 'available', statusObservedAt: null, freshness: 'live', note: null },
    { connectorNo: 2, standard: 'CCS2', powerKw: 60, mode: 'DC', status: 'offline', statusObservedAt: null, freshness: 'stale', note: null },
    { connectorNo: 3, standard: 'Type 2', powerKw: 22, mode: 'AC', status: 'available', statusObservedAt: null, freshness: 'live', note: null },
  ] }],
};

describe('live mode mapping', () => {
  it('maps API sites to the registry shape with prices from minor units', () => {
    const s = siteFromDto(dto);
    expect(s.price).toBe(1.85);
    expect(s.idle).toBe(0.5);
    expect(s.photo).toBe('TEST');
    expect(s.connectors[1]!.note).toMatch(/Status unknown/);
  });
  it('picks the first free compatible connector, skipping incompatible ones', () => {
    const s = siteFromDto(dto);
    // Phase 5.4: the result is the physical charger and its own connector number (was a site-wide 1-based index).
    const at = (i: number) => ({ chargerId: s.connectors[i]!.chargerId, connectorNo: s.connectors[i]!.connectorNo });
    expect(pickConnector(s, 'CCS2')).toEqual(at(2)); // CHAdeMO incompatible, CCS2 offline, Type 2 OK
    expect(pickConnector(s, 'CHAdeMO+Type2')).toEqual(at(0));
    expect(pickConnector({ ...s, connectors: [] }, 'CCS2')).toBeNull();
  });
  it('replacing the registry bumps the version and re-derives', () => {
    const v = sitesVersion();
    expect(replaceSites([siteFromDto(dto)])).toBe(v + 1);
    expect(siteById('reap-test').maxKw).toBe(60);
  });
});
