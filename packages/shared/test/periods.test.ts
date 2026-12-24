import { describe, expect, it } from 'vitest';
import { expectedIntervals, lastLocalDays, localDate, localPeriod, todayHere, zoneOffsetMinutes } from '../src/domain/periods';
import { delegationPeriod, delegationState, suggestedDelegationDays } from '../src/field-edge';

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

describe('C.11A: how many 15-minute readings a complete bucket has', () => {
  const NY = 'America/New_York', GD = 'America/Grenada';
  it('a day has 96 of them, 92 when the clocks go forward and 100 when they go back', () => {
    expect(expectedIntervals('2026-08-01T00:00:00', 'day', GD)).toBe(96); expect(expectedIntervals('2026-11-01T00:00:00', 'day', GD)).toBe(96); // Grenada keeps its clocks
    expect([expectedIntervals('2026-03-08', 'day', NY), expectedIntervals('2026-11-01', 'day', NY)]).toEqual([92, 100]);
    expect([expectedIntervals('2026-10-04', 'day', 'Australia/Lord_Howe'), expectedIntervals('2026-04-05', 'day', 'Australia/Lord_Howe')]).toEqual([94, 98]); // half an hour
  });
  it('an hour that exists twice has 8, an hour that does not exist has none', () => {
    expect([expectedIntervals('2026-11-01T01:00:00', 'hour', NY), expectedIntervals('2026-11-01T02:00:00', 'hour', NY), expectedIntervals('2026-03-08T02:00:00', 'hour', NY)]).toEqual([8, 4, 0]);
  });
  it('months and years follow, leap years included', () => {
    expect(expectedIntervals('2026-03-01', 'month', NY)).toBe(31 * 96 - 4); expect(expectedIntervals('2026-11-01', 'month', NY)).toBe(30 * 96 + 4); expect(expectedIntervals('2028-02-01', 'month', GD)).toBe(29 * 96);
    expect(expectedIntervals('2026-01-01', 'year', NY)).toBe(365 * 96); expect(expectedIntervals('2028-01-01', 'year', GD)).toBe(366 * 96);
  });
  it('only while the facility was in service', () => {
    const w = { from: new Date('2026-08-16T04:00:00Z'), to: new Date('2026-08-21T04:00:00Z') }; // 16 to 20 August in Grenada
    expect(expectedIntervals('2026-08-01', 'month', GD, w)).toBe(5 * 96); expect(expectedIntervals('2026-08-15', 'day', GD, w)).toBe(0); expect(expectedIntervals('2026-08-16', 'day', GD, w)).toBe(96); expect(expectedIntervals('2026-08-15T10', 'hour', GD, w)).toBe(0);
  });
});

describe('the days of a service delegation (C.11A)', () => {
  const inForce = (d: { from: string; to: string }, now: Date) => delegationState({ status: 'active', ...delegationPeriod(d.from, d.to)! }, now);
  // Before C.11A the first day was the date in UTC: a request made after 20:00 in Grenada started tomorrow, and the approved job could not be found.
  it.each(['2026-12-24T03:59:59Z', '2026-12-24T00:30:00Z', '2026-12-23T23:59:00Z', '2026-12-24T04:00:00Z', '2026-12-24T12:00:00Z', '2027-01-01T01:00:00Z', '2028-02-29T02:00:00Z'])('a request made at %s with the suggested days is in force at once', (t) => {
    const now = new Date(t), days = suggestedDelegationDays(now);
    expect(days.from).toBe(todayHere(now)); expect(inForce(days, now)).toBe('active');
  });
  it('a day is a day in Grenada, first and last included, on a computer with any clock', () => {
    const p = delegationPeriod('2026-12-23', '2026-12-24')!;
    expect(p).toEqual({ effectiveFrom: '2026-12-23T04:00:00.000Z', expiresAt: '2026-12-25T03:59:59.000Z' });
    const at = (t: string) => delegationState({ status: 'active', ...p }, new Date(t));
    expect(['2026-12-23T03:59:59Z', '2026-12-23T04:00:00Z', '2026-12-25T03:59:58Z', '2026-12-25T03:59:59Z'].map(at)).toEqual(['scheduled', 'active', 'active', 'expired']);
  });
  it('a later first day stays later, and what is no day is no period', () => {
    expect(inForce({ from: '2026-12-25', to: '2027-01-25' }, new Date('2026-12-24T23:00:00Z'))).toBe('scheduled');
    expect(delegationPeriod('', '2026-12-24')).toBeNull(); expect(delegationPeriod('2026-12', '2026-12-24')).toBeNull(); expect(delegationPeriod('2026-02-30', '2026-12-24')).toBeNull();
  });
});
