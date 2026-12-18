// C.9.5: reporting periods for the home-charging log are inclusive local dates in America/Grenada, and an entry
// round-trips through the edit form without changing its values.
import { describe, expect, it } from 'vitest';
import { homeChargingFormOf, homeChargingRange, parseHomeChargingForm } from '../src/state/liveMapping';

describe('home-charging periods', () => {
  it('uses the Grenada calendar date, not UTC', () => {
    // 02:30 UTC on 1 Dec is still 30 Nov in Grenada (UTC−4).
    const now = new Date('2026-12-01T02:30:00Z');
    expect(homeChargingRange('month', now)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(homeChargingRange('3m', now)).toMatchObject({ from: '2026-09-01', to: '2026-11-30' });
    expect(homeChargingRange('12m', now)).toMatchObject({ from: '2025-12-01', to: '2026-11-30' });
    expect(homeChargingRange('all', now)).toEqual({ label: 'All time' });
  });
  it('crosses a year boundary', () => {
    expect(homeChargingRange('3m', new Date('2027-01-15T15:00:00Z'))).toMatchObject({ from: '2026-11-01', to: '2027-01-15' });
  });
  it('an entry round-trips through the edit form', () => {
    const e = { id: 'x', vehicleId: null, startedAt: new Date(2026, 10, 9, 22, 15).toISOString(), endedAt: new Date(2026, 10, 10, 5, 40).toISOString(), energyKwh: 18.4,
      tariffMinorPerKwh: null, costMinor: 1748, currency: 'XCD', note: 'off-peak', source: 'manual' as const, createdAt: '', updatedAt: '' };
    const f = homeChargingFormOf(e);
    expect(f).toMatchObject({ date: '2026-11-09', start: '22:15', end: '05:40', kwh: '18.4', cost: '17.48', currency: 'XCD', note: 'off-peak' });
    const back = parseHomeChargingForm(f, new Date(2026, 11, 1));
    expect(back).toEqual({ entry: { startedAt: e.startedAt, endedAt: e.endedAt, energyKwh: 18.4, costMinor: 1748, currency: 'XCD', note: 'off-peak' } });
  });
  it('an entry without a cost keeps the cost unknown, never zero', () => {
    const f = homeChargingFormOf({ id: 'y', vehicleId: null, startedAt: new Date(2026, 10, 9, 22, 0).toISOString(), endedAt: null, energyKwh: 7, tariffMinorPerKwh: null, costMinor: null, currency: null, note: null, source: 'manual', createdAt: '', updatedAt: '' });
    expect(f.cost).toBe('');
    const back = parseHomeChargingForm(f, new Date(2026, 11, 1));
    expect('entry' in back && back.entry.costMinor).toBe(null);
  });
});
