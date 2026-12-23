import { describe, expect, it, vi } from 'vitest';
import { endOfList, localHour, todayHere } from '../src/index';

describe('C.10.7', () => {
  it('today is the day in Grenada, also in the four hours before midnight and at the end of a year', () => {
    expect(todayHere(new Date('2026-12-01T01:00:00Z'))).toBe('2026-11-30');
    expect(todayHere(new Date('2027-01-01T03:59:59Z'))).toBe('2026-12-31'); expect(todayHere(new Date('2027-01-01T04:00:00Z'))).toBe('2027-01-01');
  });
  it('a list says whether what is open is all there', () => {
    expect(endOfList({ truncated: false }, 200, 200)).toBeNull(); expect(endOfList(null, 0, 0)).toBeNull();
    expect(endOfList({ truncated: true }, 200, 12)).toMatch(/^Everything that is open is listed/); expect(endOfList({ truncated: true }, 200, 200)).toBe('More than 200 are open. The newest 200 are listed.');
  });
  it('the hour of thousands of readings is read with one formatter for a zone: making one for each took most of the time of a facility', () => {
    const made = vi.spyOn(Intl, 'DateTimeFormat');
    const start = Date.parse('2026-11-01T04:00:00Z'), hours = Array.from({ length: 2880 }, (_, i) => localHour(start + i * 900_000, 'America/Grenada'));
    expect(made.mock.calls.length).toBeLessThanOrEqual(1); made.mockRestore();
    expect(hours.slice(0, 5)).toEqual([0, 0, 0, 0, 1]); expect(hours[95]).toBe(23); expect(hours[96]).toBe(0);
  });
});
