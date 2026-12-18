import { describe, expect, it } from 'vitest';
import type { VehicleDto } from '@tropos/shared';
import { historyItem, ISSUE_ROUTING } from "../src/state/liveMapping";

const kona = { id: 'veh_kona', model: 'Kona Electric', plate: 'G 4182' } as unknown as VehicleDto;

describe('live history mapping', () => {
  it('uses the receipt number and the priced gross from Tropos Core', () => {
    const h = historyItem({ id: 'ses_1', siteId: 'reap-grand-anse', siteName: 'REAP Charge · Grand Anse', state: 'completed', vehicleId: 'veh_kona', requestedAt: '2026-11-29T12:00:00Z',
      startedAt: '2026-11-29T12:01:00Z', endedAt: '2026-11-29T12:40:00Z', energyKwh: 21.437, gross: { amountMinor: 3966, currency: 'XCD' }, receiptNumber: 'R-REAP-2026-000201', paymentStatus: 'captured', simulated: true }, [kona]);
    expect(h).toMatchObject({ id: 'R-REAP-2026-000201', sessionId: 'ses_1', vehicle: 'Kona Electric', kwh: '21.4', costXcd: 39.66, paymentStatus: 'captured' });
  });
  it('shows unknown energy as — and never invents a cost', () => {
    const h = historyItem({ id: 'ses_2', siteId: 's', siteName: 'S', state: 'failed', vehicleId: null, requestedAt: '2026-11-29T12:00:00Z', endedAt: null, energyKwh: null, gross: null, simulated: true }, []);
    expect(h.kwh).toBe('—');
    expect(h.costXcd).toBe(0);
    expect(h.id).toBe('ses_2');
  });
});

describe('issue routing', () => {
  it('routes billing reasons to refund requests and faults to the operator as cases', () => {
    expect(ISSUE_ROUTING.slice(0, 4)).toEqual(['refund', 'refund', 'refund', 'refund']);
    expect(ISSUE_ROUTING[4]).toBe('charger_fault');
    expect(ISSUE_ROUTING[5]).toBe('other');
  });
});

import { liveRetention, liveServices } from '../src/state/liveMapping';
describe('privacy screen in live mode shows only what Core holds', () => {
  it('lists active consents (never a fake "last read"), and the sandbox payments note', () => {
    const rows = liveServices({ consents: [
      { id: 'cns_1', vehicleId: 'veh_kona', provider: 'sim.oem', scopes: ['soc', 'charge_state'], grantedAt: '2026-11-01T10:00:00Z', revokedAt: null },
      { id: 'cns_2', vehicleId: 'veh_old', provider: 'sim.oem', scopes: ['soc'], grantedAt: '2026-10-01T10:00:00Z', revokedAt: '2026-10-05T10:00:00Z' },
    ] }, [{ id: 'veh_kona', model: 'Kona Electric' }]);
    expect(rows.map((r) => r.name)).toEqual(['Kona Electric · simulated vehicle data', 'Payments (beta sandbox)']);
    expect(rows[0]!.shares).toMatch(/battery level, charging status/);
    expect(JSON.stringify(rows)).not.toMatch(/LAST READ|Hyundai Bluelink|PCI/);
    expect(liveServices({ consents: [] }, [])[0]!.state).toBe('NOT CONNECTED');
  });
  it('retention periods come from the platform configuration', () => {
    const r = liveRetention({ retention: [
      { dataClass: 'vehicle_telemetry', retainDays: 395, action: 'delete' },
      { dataClass: 'payments', retainDays: null, action: 'keep' },
      { dataClass: 'jobs', retainDays: 30, action: 'delete' },
    ] });
    expect(r).toEqual([
      expect.objectContaining({ name: 'Vehicle telemetry', keep: '395 DAYS' }),
      expect.objectContaining({ name: 'Payments and receipts', keep: 'KEPT · PERIOD UNDER REVIEW' }),
    ]);
  });
});

import { initialsOf, lastChargedLine, monthSummary, type LiveHistoryItem } from '../src/state/liveMapping';
describe('home and history totals in live mode come from the driver\'s sessions', () => {
  const h = (at: string, kwh: string, cost: number, state = 'completed'): LiveHistoryItem => ({ id: at, sessionId: at, siteId: 's', site: 'REAP Charge · Grand Anse', date: '', vehicle: 'Kona', kwh, costXcd: cost, receiptNumber: null, paymentStatus: null, state, at, vehicleId: null, currency: 'XCD', grossMinor: Math.round(cost * 100) });
  const now = new Date('2026-11-30T15:00:00Z');
  it('sums only completed sessions in the current Grenada month', () => {
    const m = monthSummary([h('2026-11-29T12:00:00Z', '20.5', 41), h('2026-11-02T12:00:00Z', '10', 20), h('2026-10-31T12:00:00Z', '99', 99), h('2026-11-10T12:00:00Z', '5', 9, 'failed')], now);
    expect(m).toEqual({ label: 'NOVEMBER', kwh: '31', spendXcd: 61, sessions: '2' });
    expect(monthSummary([], now)).toMatchObject({ kwh: '0', sessions: '0', spendXcd: 0 });
  });
  it('last charged is derived, or says there is none', () => {
    expect(lastChargedLine([h('2026-11-28T12:00:00Z', '1', 1)], now)).toBe('Last charged 2 days ago · REAP Charge · Grand Anse');
    expect(lastChargedLine([], now)).toBe('No charging sessions yet');
    expect(initialsOf('Demo Driver')).toBe('DD');
  });
});
