// Phase C.3 DRV-01: a charging site from an operator network the Driver has no brand style for (any newly
// onboarded customer) crashed the map ("Cannot read properties of undefined (reading 'color')").
import { describe, expect, it } from 'vitest';
import { NETWORKS, networkIdOf } from '@tropos/shared/fixtures';
import { siteFromDto } from '../src/data/live';
import { buildHtml } from '../src/components/mapHtml';

describe('DRV-01: unknown operator networks never crash the Driver', () => {
  it('maps unknown codes to the neutral style and keeps known brands', () => {
    expect(networkIdOf('reap')).toBe('reap');
    expect(networkIdOf('C2QA')).toBe('other');
    expect(networkIdOf(undefined)).toBe('other');
    expect(NETWORKS[networkIdOf('C2QA')]).toMatchObject({ name: 'Other operator', color: expect.any(String), deep: expect.any(String) });
  });
  it('a live site from an unknown network is usable', () => {
    const s = siteFromDto({ id: 'c2-network-0', network: 'C2QA', name: 'SYNTHETIC', address: 'x', parish: 'St. George', lat: 12.05, lng: -61.75, access: 'public', lifecycle: 'live', hours: '24/7', amenities: [], chargers: [] } as any);
    expect(s.network).toBe('other');
  });
  it('the map page script embeds the neutral style and uses it for any unknown network (e.g. an old offline cache)', () => {
    const html = buildHtml();
    expect(html).toContain('"other":{"id":"other"');
    expect(html).not.toMatch(/var net = NETWORKS\[s\.network\];/); // every lookup has the fallback
    expect(html.match(/NETWORKS\[s\.network\] \|\| NETWORKS\.other/g)?.length).toBe(2);
  });
});
