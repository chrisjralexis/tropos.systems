import { describe, expect, it } from 'vitest';
import { lastLocalDays, localDate, localPeriod, zoneOffsetMinutes } from '../src/domain/periods';

describe('local reporting periods', () => {
  it('Grenada (UTC−4, no DST): a local day starts at 04:00 UTC', () => {
    expect(zoneOffsetMinutes('America/Grenada', new Date('2026-12-02T12:00:00Z'))).toBe(-240);
    expect(localPeriod('2026-12-02', 'America/Grenada')).toMatchObject({ kind: 'day', from: '2026-12-02T04:00:00.000Z', to: '2026-12-03T04:00:00.000Z' });
  });
  it('a month and a year use local midnights, across the year boundary', () => {
    expect(localPeriod('2026-12', 'America/Grenada')).toMatchObject({ from: '2026-12-01T04:00:00.000Z', to: '2027-01-01T04:00:00.000Z' });
    expect(localPeriod('2026', 'America/Grenada')).toMatchObject({ from: '2026-01-01T04:00:00.000Z', to: '2027-01-01T04:00:00.000Z' });
  });
  it('an evening charge on 30 Nov in Grenada belongs to November, not December (the UTC-day bug)', () => {
    const at = new Date('2026-12-01T02:30:00Z'); // 22:30 on 30 Nov, Grenada
    expect(localDate(at, 'America/Grenada')).toBe('2026-11-30');
    const dec = localPeriod('2026-12', 'America/Grenada')!;
    expect(at.getTime() < Date.parse(dec.from)).toBe(true);
  });
  it('handles zones with daylight saving (New York, March change) and rejects bad input', () => {
    const mar = localPeriod('2026-03-08', 'America/New_York')!; // DST starts that day: 23-hour local day
    expect((Date.parse(mar.to) - Date.parse(mar.from)) / 3_600_000).toBe(23);
    expect(localPeriod('2026-13', 'America/Grenada')).toBeNull();
    expect(localPeriod('2026-02-30', 'America/Grenada')).toBeNull();
    expect(localPeriod('2026-12', 'Mars/Olympus')).toBeNull();
  });
  it('cached formatters never mix zones (alternating calls give each zone its own answer)', () => {
    const at = new Date('2026-07-01T02:30:00Z');
    for (let i = 0; i < 3; i++) {
      expect(localDate(at, 'America/Grenada')).toBe('2026-06-30');
      expect(localDate(at, 'Europe/London')).toBe('2026-07-01');
      expect(zoneOffsetMinutes('America/Grenada', at)).toBe(-240);
      expect(zoneOffsetMinutes('Europe/London', at)).toBe(60);
    }
    expect(localPeriod('2026-12', 'Mars/Olympus')).toBeNull(); // an invalid zone still fails after valid ones are cached
  });
});

describe('lastLocalDays (B47)', () => {
  it('steps by the local calendar, across months, years and a change to summer time', () => {
    expect(lastLocalDays(3, new Date('2027-01-01T03:30:00Z'), 'America/Grenada')).toEqual(['2026-12-29', '2026-12-30', '2026-12-31']);
    expect(lastLocalDays(2, new Date('2028-03-01T12:00:00Z'), 'America/Grenada')).toEqual(['2028-02-29', '2028-03-01']);
    expect(lastLocalDays(3, new Date('2026-03-09T03:30:00Z'), 'America/New_York')).toEqual(['2026-03-06', '2026-03-07', '2026-03-08']);
  });
});
