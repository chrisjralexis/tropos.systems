import { describe, expect, it, vi } from 'vitest';
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
import { CHARGING_SITES } from '@tropos/shared/fixtures';
import { cacheAge, toCachedSites } from '../src/data/siteCache';

describe('offline charger cache', () => {
  it('never presents cached availability as current', () => {
    const cached = toCachedSites(CHARGING_SITES, '2026-12-01T10:00:00Z');
    const states = new Set(cached.flatMap((s) => s.connectors.map((k) => k.state)));
    expect(states.has('available')).toBe(false);
    expect(states.has('inuse')).toBe(false);
    const k = cached.flatMap((s) => s.connectors).find((x) => x.state === 'unknown')!;
    expect(k.note).toMatch(/at 2026-12-01 10:00 UTC\. Not current\./);
  });

  it('the bundled reference list is marked as never reported', () => {
    const k = toCachedSites(CHARGING_SITES, null).flatMap((s) => s.connectors).find((x) => x.state === 'unknown')!;
    expect(k.note).toBe('No current status: Tropos could not be reached.');
  });

  it('states the age of the copy', () => {
    const now = Date.parse('2026-12-02T12:00:00Z');
    expect(cacheAge('2026-12-02T11:48:00Z', now)).toBe('12 min');
    expect(cacheAge('2026-12-02T09:00:00Z', now)).toBe('3 h');
    expect(cacheAge('2026-11-28T12:00:00Z', now)).toBe('4 days');
  });
});
