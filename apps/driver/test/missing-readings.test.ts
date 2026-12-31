// A session without a meter reading or a price, as the driver sees it (docs/qa/c9-calculation-verification.md §5): not known, and not 0 or free.
import { describe, expect, it } from 'vitest';
import type { Spending } from '@tropos/api-client';
import { deliveredText, liveEvView, monthView, vehicleView } from '../src/state/liveMapping';

const bucket = (o: object = {}) => ({ sessions: 0, energyKwh: 0, sessionsMissingEnergy: 0, unpricedSessions: 0, grossMinor: 0, capturedMinor: 0, refundedMinor: 0, unpaidMinor: 0, unpaidSessions: 0, netMinor: 0, ...o });
const spending = (currencies: object[], vehicles: object[] = []) => ({ period: { from: '2026-11-01T04:00:00Z' }, currencies, vehicles }) as unknown as Spending;
const blind = { currency: 'unknown', personal: bucket({ sessions: 1, energyKwh: null, sessionsMissingEnergy: 1, unpricedSessions: 1 }), fleet: bucket() };
const paid = { currency: 'XCD', personal: bucket({ sessions: 2, energyKwh: 20, grossMinor: 3700, capturedMinor: 3700, netMinor: 3700 }), fleet: bucket() };

describe('missing readings in the app', () => {
  it('the page after a session', () => {
    const s = (state: string, startedAt: string | null, value: number | null, price?: { energyKwh: number }) => deliveredText({ state, startedAt, energyKwh: { value }, price: price ?? null });
    expect([s('completed', 'x', null), s('interrupted', 'x', null), s('failed', 'x', null), s('failed', null, null), s('completed', 'x', 0), s('completed', 'x', 3, { energyKwh: 4 })]).toEqual(['—', '—', '—', '0.0', '0.0', '4.0']);
  });
  it('the month: a dash, unless something is known; the currency is one that exists', () => {
    expect(monthView(spending([blind]), 'XCD')).toMatchObject({ spend: null, kwh: '—', sessions: '1' });
    expect(monthView(spending([blind, paid]), 'XCD')).toMatchObject({ spend: '37.00', kwh: '20', sessions: '3', currency: 'EC$', other: null });
    expect(monthView(spending([]), 'XCD')).toMatchObject({ spend: '0.00', kwh: '0', sessions: '0' });
  });
  it('one vehicle', () => {
    const s = spending([], [{ vehicleId: 'v', currency: 'unknown', paidBy: 'personal', ...bucket({ sessions: 1, energyKwh: null, sessionsMissingEnergy: 1, unpricedSessions: 1 }) }]);
    expect(vehicleView(s, 'v')).toEqual({ kwh: null, sessions: 1, spend: [] }); expect(vehicleView(s, 'other')).toEqual({ kwh: 0, sessions: 0, spend: [] });
    expect(liveEvView({ id: 'v', telematics: { linked: false, provider: null, consentId: null, scopes: [] } }, { history: [], spending: s, privacy: null })).toMatchObject({ monthKwh: '—', monthSpend: '—', monthSessions: '1' });
  });
});
