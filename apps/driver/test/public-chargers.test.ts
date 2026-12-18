// Phase 6.7.3: third-party listing labels never claim live status or bookability; unknowns say so.
import { describe, expect, it } from 'vitest';
import { publicChargerLabels, publicChargersPath, type PublicChargerItem } from '../src/state/publicChargers';

const item = (o: Partial<PublicChargerItem> = {}): PublicChargerItem => ({
  id: 'OCM-1', kind: 'public_third_party', controllable: false, bookable: false, payable: false, name: 'Synthetic', town: 'Town', latitude: 12, longitude: -61,
  connectors: [{ type: 'CCS (Type 2)', family: 'CCS', powerKw: 50, quantity: 1 }, { type: 'Type 2', family: 'Type 2', powerKw: 22, quantity: 2 }],
  access: { publicAccess: true }, operator: 'Op', dataProvider: { title: 'Prov', licence: 'Lic', url: null }, reportedStatus: 'reported_operational', lastVerified: '2099-01-01T00:00:00.000Z', freshness: 'fresh', ...o,
});

describe('third-party public charger labels (Phase 6.7.3)', () => {
  it('reported status is never presented as live; staleness and unknowns are explicit', () => {
    expect(publicChargerLabels(item())).toMatchObject({ status: 'Reported working (not live)', connectors: 'CCS / Type 2 · up to 50 kW', freshness: 'Verified 2099-01-01', provider: 'Op · listed by Prov (Lic)' });
    expect(publicChargerLabels(item({ reportedStatus: 'unknown', freshness: 'unknown', lastVerified: null })).status).toBe('Status unknown');
    expect(publicChargerLabels(item({ freshness: 'unknown' })).freshness).toBe('NEVER VERIFIED');
    expect(publicChargerLabels(item({ freshness: 'stale' })).freshness).toMatch(/^STALE/);
    expect(publicChargerLabels(item({ connectors: [{ type: null, family: 'Other', powerKw: null, quantity: null }] })).connectors).toBe('Other · power not reported');
    expect(publicChargerLabels(item({ name: null, town: null, connectors: [] }))).toMatchObject({ title: 'Unnamed listing', place: 'Location name not reported', connectors: 'Connectors not reported' });
  });
  it('builds the Core path with an encoded connector filter only when one is chosen', () => {
    expect(publicChargersPath('GD', 'All')).toBe('/v1/public-data/charging-sites?territory=GD');
    expect(publicChargersPath('GD', 'Type 2')).toBe('/v1/public-data/charging-sites?territory=GD&connector=Type%202');
  });
});
