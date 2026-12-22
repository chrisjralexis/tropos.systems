// C.10.3C: what a report is about, what is sent, and what came back.
import { describe, expect, it } from 'vitest';
import { caseRef, caseView, earlierMayMatch, filterHistory, ledgerView, reportCall, reportNotice, reportTarget, siteTarget, type MyCase } from '../src/state/reports';
import { arrivalPct, liveEvView, type LiveHistoryItem } from '../src/state/liveMapping';
import { moneyText, paymentWord } from '../src/state/chargingFlow';
import { siteStatus } from '../src/state/siteStatus';
import { closestStation } from '../src/state/useStationFilters';
import type { DerivedSite } from '../src/data/sites';

const paid: LiveHistoryItem = { id: 'R-REAP-2026-000201', sessionId: 'ses_1', siteId: 'reap-grand-anse', site: 'REAP Charge · Grand Anse', date: '20 Dec, 14:46', vehicle: 'Kona', kwh: '21.4', costXcd: 39.66,
  receiptNumber: 'R-REAP-2026-000201', paymentStatus: 'captured', state: 'completed', vehicleId: 'veh_kona', currency: 'XCD', grossMinor: 3966, at: '2026-12-20T18:46:00Z' };

describe('a report names the driver\'s own session, a station, or nothing', () => {
  it('describes the session from what Tropos holds', () => {
    expect(reportTarget(paid)).toEqual({ sessionId: 'ses_1', siteId: 'reap-grand-anse', title: 'REAP Charge · Grand Anse', detail: '20 Dec, 14:46 · R-REAP-2026-000201 · 21.4 kWh · EC$ 39.66', refundableMinor: 3966, currency: 'XCD' });
  });
  it('says so when the energy or price is not known, and offers no refund of an unknown amount', () => {
    const t = reportTarget({ ...paid, kwh: '—', grossMinor: null, receiptNumber: null, paymentStatus: null });
    expect(t.detail).toBe('20 Dec, 14:46 · energy not known');
    expect(t.refundableMinor).toBeNull();
  });
  it.each(['failed', 'fleet_invoice', 'refunded', 'under_review', null])('does not ask money back for payment status %s', (paymentStatus) => {
    expect(reportTarget({ ...paid, paymentStatus }).refundableMinor).toBeNull();
  });
});

describe('what is sent', () => {
  const t = reportTarget(paid);
  it('a money reason about a paid session asks for exactly what was paid', () => {
    const c = reportCall(2, 'The amount looks wrong', ' 3 kWh too many ', t);
    expect(c).toEqual({ kind: 'refund', sessionId: 'ses_1', amountMinor: 3966, reason: 'The amount looks wrong. 3 kWh too many' });
    expect(reportNotice(c, t)).toMatch(/^You are asking for EC\$ 39\.66 back\./);
  });
  it('a damaged charger is a report, also when a paid session is attached', () => {
    expect(reportCall(4, 'The charger is damaged or unsafe', '', t)).toEqual({ kind: 'case', category: 'charger_fault', sessionId: 'ses_1', siteId: 'reap-grand-anse', description: 'The charger is damaged or unsafe' });
  });
  it('a station report carries the station and no session', () => {
    const s = siteTarget({ id: 'reap-true-blue', name: 'REAP Charge · True Blue', address: 'True Blue Bay' });
    const c = reportCall(4, 'The charger is damaged or unsafe', 'Cable cut', s);
    expect(c).toEqual({ kind: 'case', category: 'charger_fault', siteId: 'reap-true-blue', description: 'The charger is damaged or unsafe. Cable cut' });
    expect(reportNotice(c, s)).toMatch(/No charging session is attached/);
  });
  it('with nothing chosen, nothing is attached and the driver is told to name the charger', () => {
    const c = reportCall(0, 'Charging stopped before I expected', 'GND-GA-01', null);
    expect(c).toEqual({ kind: 'case', category: 'billing', description: 'Charging stopped before I expected. GND-GA-01' });
    expect(reportNotice(c, null)).toMatch(/Say in the note which charger/);
  });
});

describe('what came back', () => {
  const c: MyCase = { id: 'sup_ab12', category: 'billing', sessionId: 'ses_1', state: 'resolved', decision: 'refund', decisionReason: 'Meter agrees with you.', requestedAmountMinor: 3966, createdAt: '2026-12-21T12:00:00Z', updatedAt: '2026-12-21T13:00:00Z' };
  it('shows the decision, the reason and the amount in the session\'s currency', () => {
    expect(caseView(c, [paid])).toEqual({ id: 'sup_ab12', ref: 'CS-AB12', title: 'Refund request', about: 'Sent 21 Dec · REAP Charge · Grand Anse, 20 Dec, 14:46 · EC$ 39.66 back asked', status: 'REFUND APPROVED', tone: 'ok', outcome: 'Meter agrees with you.' });
    expect(caseView({ ...c, decision: 'decline' }, [paid])).toMatchObject({ status: 'DECLINED', tone: 'warn' });
  });
  it('uses the currency of the payment when Core names it, also for a session that is not in the list (B57)', () => {
    expect(caseView({ ...c, currency: 'USD' }, [paid]).about).toContain('US$ 39.66 back asked');
    expect(caseView({ ...c, currency: 'USD' }, []).about).toBe('Sent 21 Dec · US$ 39.66 back asked');
  });
  it('never gives an amount without a currency', () => {
    expect(caseView(c, []).about).toBe('Sent 21 Dec');
  });
  it('names each state in the driver\'s words', () => {
    const st = (state: string) => caseView({ ...c, decision: null, state }, []).status;
    expect(['open', 'in_progress', 'waiting', 'resolved'].map(st)).toEqual(['SENT', 'BEING HANDLED', 'ANSWERED', 'CLOSED']);
    expect(caseRef('sup_1')).toBe('CS-1');
  });
});

describe('history filters', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  const items = [{ at: '2026-12-20T10:00:00Z', vehicleId: 'a' }, { at: '2026-11-10T10:00:00Z', vehicleId: 'b' }, { at: '2026-06-01T10:00:00Z', vehicleId: 'a' }, { at: null, vehicleId: 'a' }];
  it('filters by period and vehicle; a session without a date is only under All', () => {
    expect(filterHistory(items, { period: '30d', vehicleId: null }, now)).toHaveLength(1);
    expect(filterHistory(items, { period: '90d', vehicleId: null }, now)).toHaveLength(2);
    expect(filterHistory(items, { period: 'all', vehicleId: 'a' }, now)).toHaveLength(3);
  });
  it('offers earlier sessions only while they can still match', () => {
    expect(earlierMayMatch(items.slice(0, 1), '30d', now)).toBe(true);
    expect(earlierMayMatch(items.slice(0, 2), '30d', now)).toBe(false);
    expect(earlierMayMatch(items, 'all', now)).toBe(true);
  });
});

describe('wallet activity', () => {
  const l = { sessionId: null, siteId: null, receiptNumber: null, createdAt: '2026-12-22T14:11:00Z', currency: 'XCD' };
  it('signs and names every movement in its own currency', () => {
    expect(ledgerView({ ...l, kind: 'topup', amountMinor: 10_000 }, 0, () => null)).toMatchObject({ title: 'Top-up', amount: '+EC$ 100.00', credit: true, detail: '22 Dec, 10:11' });
    expect(ledgerView({ ...l, kind: 'charge', amountMinor: -3966, siteId: 's', currency: 'BBD' }, 0, () => 'REAP Charge · Bridgetown')).toMatchObject({ title: 'Charging', amount: '−Bds$ 39.66', credit: false, detail: '22 Dec, 10:11 · REAP Charge · Bridgetown' });
  });
});

describe('the connected vehicle, from its own records', () => {
  const v = { id: 'veh_kona', telematics: { linked: true, provider: 'sim.oem', consentId: 'cns_1', scopes: ['soc', 'range'] } };
  const privacy = { consents: [{ id: 'cns_1', vehicleId: 'veh_kona', scopes: ['soc', 'range'], grantedAt: '2026-12-02T15:00:00Z', revokedAt: null }] };
  it('unknown is "—" before the data has loaded', () => {
    expect(liveEvView(v, { history: [], spending: null, privacy: null })).toMatchObject({ monthKwh: '—', monthSpend: '—', monthSessions: '—', lastSession: null, sharedSince: null });
  });
  it('shows the last session of this vehicle, the consent date and exactly the shared scopes', () => {
    const e = liveEvView(v, { history: [{ ...paid, vehicleId: 'veh_other', at: '2026-12-21T00:00:00Z' }, paid], spending: null, privacy });
    expect(e.lastSession).toBe('20 Dec · 21.4 kWh');
    expect(e.sharedSince).toBe('2 Dec 2026');
    expect(e.scopes.filter((x) => x.on).map((x) => x.id)).toEqual(['soc', 'range']);
  });
  it('without a consent nothing is shared', () => {
    expect(liveEvView({ ...v, telematics: { linked: false, provider: null, consentId: null, scopes: [] } }, { history: [], spending: null, privacy }).scopes.some((x) => x.on)).toBe(false);
  });
  it('estimates arrival from the car\'s own level and range, and is unknown without either', () => {
    expect(arrivalPct(50, 200, 40)).toBe(40);
    expect(arrivalPct(10, 30, 60)).toBe(0);
    for (const a of [[null, 200, 40], [50, null, 40], [50, 200, null], [0, 0, 40]] as const) expect(arrivalPct(a[0], a[1], a[2])).toBeNull();
  });
});

describe('small words that used to mislead', () => {
  it('writes money one way, and unknown money as —', () => {
    expect(moneyText(185, 'XCD')).toBe('EC$ 1.85');
    expect(moneyText(null, 'XCD')).toBe('—');
  });
  it('payment words', () => { expect([paymentWord('captured'), paymentWord('fleet_invoice'), paymentWord('failed'), paymentWord(null)]).toEqual(['PAID', 'BILLED TO FLEET', 'NOT TAKEN', 'NOTHING TAKEN']); });
  const site = (over: Partial<DerivedSite>) => ({ id: 'x', network: 'reap', status: 'live', access: 'public', state: 'available', avail: 1, connectors: [{}, {}], km: 1, ...over }) as DerivedSite;
  it('a station that is offline or silent is never "free"', () => {
    expect(siteStatus(site({ state: 'offline', avail: 0 })).text).toBe('Offline');
    expect(siteStatus(site({ state: 'unknown', avail: 0 })).text).toBe('Status unknown');
    expect(siteStatus(site({})).text).toBe('1 of 2 free');
  });
  it('Home\'s closest station ignores planned and fleet stations', () => {
    expect(closestStation([site({ id: 'planned', status: 'planned', km: 0.1 }), site({ id: 'fleet', access: 'restricted', km: 0.2 }), site({ id: 'far', km: 9 }), site({ id: 'near', km: 3 })]).id).toBe('near');
  });
});
