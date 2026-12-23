import { describe, expect, it } from 'vitest';
import { endOfList, todayHere } from '../src/index';

describe('C.10.7', () => {
  it('today is the day in Grenada, also in the four hours before midnight and at the end of a year', () => {
    expect(todayHere(new Date('2026-12-01T01:00:00Z'))).toBe('2026-11-30');
    expect(todayHere(new Date('2027-01-01T03:59:59Z'))).toBe('2026-12-31'); expect(todayHere(new Date('2027-01-01T04:00:00Z'))).toBe('2027-01-01');
  });
  it('a list says whether what is open is all there', () => {
    expect(endOfList({ truncated: false }, 200, 200)).toBeNull(); expect(endOfList(null, 0, 0)).toBeNull();
    expect(endOfList({ truncated: true }, 200, 12)).toMatch(/^Everything that is open is listed/); expect(endOfList({ truncated: true }, 200, 200)).toBe('More than 200 are open. The newest 200 are listed.');
  });
});
