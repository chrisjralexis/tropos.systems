// C.9.3 / C.9.4.6: charging summary display — unknown is "—", currencies never combined, bars scaled to the plot,
// sandbox sessions never tagged MEASURED, missing readings and prices explained rather than shown as zero.
import { describe, expect, it } from 'vitest';
import type { ChargingSummary } from '@tropos/api-client';
import { chargingSummaryView } from '../src/state/liveMapping';

const base: ChargingSummary = { period: { from: '', to: '', months: 12, timeZone: 'America/Grenada' }, basis: 'Measured: …',
  sessions: 0, sessionsWithEnergy: 0, sessionsMissingEnergy: 0, unpricedSessions: 0, simulatedSessions: 0, provenance: null,
  energyKwh: null, averageKwhPerSession: null, averageDurationMinutes: null, sessionsPerMonth: 0, spendByCurrency: [], monthly: [] };
const month = (i: number, kwh: number | null, extra: object = {}) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, partial: i === 11, sessions: kwh ? 1 : 0, energyKwh: kwh, sessionsMissingEnergy: 0, spendByCurrency: [], ...extra });

describe('chargingSummaryView', () => {
  it('shows "—" when the records could not be loaded', () => {
    const v = chargingSummaryView(null);
    expect(v.tiles[0]!.value).toBe('—');
    expect(v.tag).toBeNull();
  });
  it('lists each currency separately and scales every month of the period (C961-08: was a fixed six)', () => {
    const v = chargingSummaryView({ ...base, sessions: 4, sessionsWithEnergy: 4, provenance: 'measured', energyKwh: 80, averageKwhPerSession: 20, averageDurationMinutes: 42, sessionsPerMonth: 0.333,
      spendByCurrency: [{ currency: 'USD', sessions: 1, pricedSessions: 1, grossMinor: 1250, refundedMinor: 0 }, { currency: 'XCD', sessions: 3, pricedSessions: 3, grossMinor: 9000, refundedMinor: 500 }],
      monthly: Array.from({ length: 12 }, (_, i) => month(i, i === 11 ? 80 : i === 10 ? 40 : 0)) });
    expect(v.tag).toBe('MEASURED');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.value).toBe('USD 12.50 · XCD 90.00');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.note).toBe('Before refunds. Refunded: XCD 5.00');
    expect(v.bars).toHaveLength(12);
    expect(v.bars.at(-1)).toMatchObject({ label: 'Dec', fullLabel: 'Dec 2026', height: 84, current: true, partial: true, showLabel: true });
    expect(v.bars.at(-2)!.height).toBe(42);
    expect(v.quality).toContain('This month is still in progress.');
  });
  it('C961-08: 3, 12 and 24-month periods show 3, 12 and 24 bars with unique keys and legible labels', () => {
    const series = (n: number) => Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.UTC(2025, 0 + i, 1));
      return { month: d.toISOString().slice(0, 7), partial: i === n - 1, sessions: 1, energyKwh: 10 + i, sessionsMissingEnergy: 0, spendByCurrency: [] };
    });
    for (const n of [3, 6, 12, 24]) {
      const v = chargingSummaryView({ ...base, sessions: n, monthly: series(n) });
      expect(v.bars, `${n} months`).toHaveLength(n);
      expect(new Set(v.bars.map((b) => b.month)).size).toBe(n);
      expect(v.bars.at(-1)!.showLabel).toBe(true);
      expect(v.bars.filter((b) => b.showLabel).length).toBeLessThanOrEqual(6);
    }
    const two = chargingSummaryView({ ...base, sessions: 24, monthly: series(24) });
    expect(two.bars[0]!.fullLabel).toBe('Jan 2025');
    expect(two.bars.at(-1)!.label).toBe('Dec ’26');
    expect(chargingSummaryView({ ...base, monthly: series(24) }, 84, 6).bars).toHaveLength(6);
  });
  it('no sessions: average duration is "—", not 0', () => {
    const v = chargingSummaryView({ ...base });
    expect(v.tiles.find((t) => t.label === 'AVERAGE SESSION')!.value).toBe('—');
  });
  it('sandbox sessions are tagged SIMULATED, never MEASURED; missing readings and prices are explained, not zero', () => {
    const v = chargingSummaryView({ ...base, sessions: 3, sessionsWithEnergy: 2, sessionsMissingEnergy: 1, unpricedSessions: 1, simulatedSessions: 3, provenance: 'simulated',
      energyKwh: 40, averageKwhPerSession: 20, sessionsPerMonth: 0.25,
      spendByCurrency: [{ currency: 'XCD', sessions: 2, pricedSessions: 2, grossMinor: 3000, refundedMinor: 0 }],
      monthly: Array.from({ length: 12 }, (_, i) => month(i, i === 9 ? null : i === 11 ? 40 : 0, i === 9 ? { sessions: 1, sessionsMissingEnergy: 1 } : {})) });
    expect(v.tag).toBe('SIMULATED');
    expect(v.tiles.find((t) => t.label === 'ENERGY DELIVERED')!.note).toBe('20.0 kWh per metered session');
    expect(v.bars.find((b) => b.label === 'Oct')).toMatchObject({ kwh: null, height: 0 }); // unknown month is not a zero bar
    expect(v.quality.join(' ')).toMatch(/sandbox charging network/);
    expect(v.quality.join(' ')).toMatch(/1 session had no meter reading/);
    expect(v.quality.join(' ')).toMatch(/1 session had no recorded price/);
  });
  it('sessions with no meter readings at all: energy is "—", not 0 kWh', () => {
    const v = chargingSummaryView({ ...base, sessions: 2, sessionsMissingEnergy: 2, provenance: 'mixed', simulatedSessions: 1, sessionsPerMonth: 0.2 });
    expect(v.tiles.find((t) => t.label === 'ENERGY DELIVERED')).toMatchObject({ value: '—', note: 'No meter readings recorded yet' });
    expect(v.tag).toBe('MIXED');
    expect(v.tiles.find((t) => t.label === 'SPENT')!.value).toBe('—');
  });
});

import { parseHomeChargingForm } from '../src/state/liveMapping';
describe('parseHomeChargingForm (C.9.4.6)', () => {
  const now = new Date('2026-12-10T12:00:00');
  const f = { date: '2026-12-09', start: '22:00', end: '05:30', kwh: '18,5', cost: '', currency: 'XCD', note: '' };
  it('an overnight entry ends the next morning; an empty cost stays unknown, not 0', () => {
    const r = parseHomeChargingForm(f, now);
    if (!('entry' in r)) throw new Error(r.error);
    expect(r.entry.energyKwh).toBe(18.5);
    expect(new Date(r.entry.endedAt!).getTime() - new Date(r.entry.startedAt).getTime()).toBe(7.5 * 3600_000);
    expect(r.entry.costMinor).toBeNull();
    expect(r.entry.currency).toBeNull();
  });
  it('refuses future starts, bad energy and a cost without currency', () => {
    expect(parseHomeChargingForm({ ...f, date: '2026-12-11' }, now)).toHaveProperty('error');
    expect(parseHomeChargingForm({ ...f, kwh: '0' }, now)).toHaveProperty('error');
    expect(parseHomeChargingForm({ ...f, kwh: '' }, now)).toHaveProperty('error');
    expect(parseHomeChargingForm({ ...f, cost: '12.40', currency: '' }, now)).toHaveProperty('error');
    expect(parseHomeChargingForm({ ...f, date: '9/12/2026' }, now)).toHaveProperty('error');
    const ok = parseHomeChargingForm({ ...f, cost: '12.40', currency: 'xcd' }, now);
    expect(ok).toMatchObject({ entry: { costMinor: 1240, currency: 'XCD' } });
  });
});
