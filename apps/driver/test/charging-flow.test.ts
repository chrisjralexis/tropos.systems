import { describe, expect, it, vi } from 'vitest';
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('expo-file-system', () => ({ File: class {}, Paths: {} }));
import { TroposApiError } from '@tropos/api-client';
import { canStop, currencyLabel, estimateMinor, isTerminal, paymentLine, phaseOf, settlementOf, SETTLEMENT_HEADLINE, startProblem, stopProblem, taxLabel, topupIsOver, topupProblem } from '../src/state/chargingFlow';
import { pickConnector } from '../src/data/live';
import { cacheableSites } from '../src/data/siteCache';
import { vehicleMonth, type LiveHistoryItem } from '../src/state/liveMapping';

describe('charging phase comes only from the server state', () => {
  it('maps every server-confirmed state, including the ones the app used to ignore', () => {
    expect(phaseOf({ state: 'requested' })).toBe('authorising');
    expect(phaseOf({ state: 'authorising' })).toBe('authorising');
    expect(phaseOf({ state: 'handshake' })).toBe('connecting');
    expect(phaseOf({ state: 'charging' })).toBe('charging');
    expect(phaseOf({ state: 'suspended' })).toBe('suspended');
    expect(phaseOf({ state: 'finishing' })).toBe('finalising');
    expect(phaseOf({ state: 'interrupted' })).toBe('interrupted');
    expect(phaseOf({ state: 'completed' })).toBe('completed');
    expect(phaseOf({ state: 'failed' })).toBe('failed');
  });
  it('a stop the server has accepted but the charger has not confirmed is "stopping", not complete', () => {
    const p = phaseOf({ state: 'charging', stopRequestedAt: '2026-12-02T10:00:00Z' });
    expect(p).toBe('stopping');
    expect(isTerminal(p)).toBe(false);
    expect(canStop(p)).toBe(false);
  });
  it('a session still finalising is not terminal and cannot be stopped again', () => {
    expect(isTerminal('finalising')).toBe(false);
    expect(canStop('finalising')).toBe(false);
    expect(canStop('interrupted')).toBe(false);
  });
});

describe('completed charging is distinct from settled payment', () => {
  it('says PAID only when the payment was captured', () => {
    expect(settlementOf({ state: 'completed', paymentStatus: 'captured', paymentMethod: 'wallet' })).toBe('settled');
    expect(SETTLEMENT_HEADLINE.settled).toMatch(/PAID/);
  });
  it('a completed session whose wallet debit failed is UNPAID, with a recovery path', () => {
    const s = { state: 'completed', paymentStatus: 'failed', paymentMethod: 'wallet' } as const;
    expect(settlementOf(s)).toBe('payment_failed');
    expect(SETTLEMENT_HEADLINE.payment_failed).not.toMatch(/PAID$/);
    expect(paymentLine(s)).toMatchObject({ tag: 'UNPAID', tone: 'warn' });
  });
  it('declined card, fleet billing, refunds, pending and failed starts are each represented', () => {
    expect(settlementOf({ state: 'completed', paymentStatus: 'declined', paymentMethod: 'card_sandbox' })).toBe('payment_failed');
    expect(settlementOf({ state: 'completed', paymentStatus: 'captured', paymentMethod: 'fleet_account' })).toBe('fleet_account');
    expect(paymentLine({ state: 'completed', paymentStatus: 'refunded', paymentMethod: 'wallet' }).tag).toBe('REFUNDED');
    expect(paymentLine({ state: 'completed', paymentStatus: 'partially_refunded', paymentMethod: 'wallet' }).tag).toBe('PART REFUNDED');
    expect(settlementOf({ state: 'completed', paymentStatus: null })).toBe('pending');
    expect(settlementOf({ state: 'failed' })).toBe('not_charged');
  });
});

describe('money is shown in the transaction currency with the tariff tax rate', () => {
  it('labels currencies without converting them', () => {
    expect(currencyLabel('XCD')).toBe('EC$');
    expect(currencyLabel('BBD')).toBe('Bds$');
    expect(currencyLabel('USD')).toBe('US$');
    expect(currencyLabel(null)).toBe('—');
  });
  it('derives the tax label from the rate and territory', () => {
    expect(taxLabel(0.15, 'GD')).toBe('VAT 15%');
    expect(taxLabel(0.175, 'BB')).toBe('Tax 17.5%');
    expect(taxLabel(0, 'GD')).toBe('VAT 0%');
  });
  it('estimates cost from the session tariff, and gives no estimate without one', () => {
    const t = { id: 't', currency: 'XCD', energyPriceMinorPerKwh: 185, idleFeeMinorPerMin: 50, idleGraceMin: 10, sessionFeeMinor: 0, taxRate: 0.15 };
    expect(estimateMinor(10, t)).toBe(1850);
    expect(estimateMinor(null, t)).toBeNull();
    expect(estimateMinor(10, null)).toBeNull();
  });
});

describe('start and stop failures are never treated as success', () => {
  it('a timed-out start is "unconfirmed" (look for the session), not failed and not started', () => {
    expect(startProblem(new TroposApiError(0, 'timeout', 'x')).kind).toBe('unconfirmed');
    expect(startProblem(new TroposApiError(0, 'network', 'x')).kind).toBe('unconfirmed');
  });
  it('recognises insufficient balance, currency mismatch, an existing session and a changed tariff', () => {
    expect(startProblem(new TroposApiError(422, 'unprocessable', 'payment_declined: wallet balance below EC$20.00', undefined, { reason: 'insufficient_balance', minimumMinor: 2000 })))
      .toMatchObject({ kind: 'insufficient_balance', minimumMinor: 2000, message: 'wallet balance below EC$20.00' });
    expect(startProblem(new TroposApiError(422, 'unprocessable', 'payment_declined: wallet is held in XCD, this site charges in BBD', undefined, { reason: 'currency_mismatch' })).kind).toBe('currency_mismatch');
    expect(startProblem(new TroposApiError(409, 'conflict', 'x', undefined, { reason: 'active_session', sessionId: 'ses_1' }))).toMatchObject({ kind: 'active_session', sessionId: 'ses_1' });
    expect(startProblem(new TroposApiError(409, 'conflict', 'x', undefined, { reason: 'tariff_changed', tariffVersionId: 'trf_2' }))).toMatchObject({ kind: 'tariff_changed', tariffVersionId: 'trf_2' });
  });
  it('a failed or timed-out stop says charging may still be in progress', () => {
    expect(stopProblem(new TroposApiError(0, 'timeout', 'x'))).toMatch(/may still be in progress/);
    expect(stopProblem(new TroposApiError(503, 'upstream_unavailable', 'x'))).toMatch(/did not accept the stop/);
  });
});

describe('connector selection and offline cache', () => {
  const site = (connectors: any[]) => ({ id: 's', status: 'live', connectors } as any);
  it('picks the physical charger and its own connector number, not a site-wide index', () => {
    const s = site([
      { type: 'CCS2', state: 'inuse', chargerId: 'chg_a', connectorNo: 1 },
      { type: 'CHAdeMO', state: 'available', chargerId: 'chg_a', connectorNo: 2 },
      { type: 'CCS2', state: 'available', chargerId: 'chg_b', connectorNo: 1 },
    ]);
    expect(pickConnector(s, 'CCS2')).toEqual({ chargerId: 'chg_b', connectorNo: 1 });
  });
  it('never picks an incompatible, unknown or planned connector', () => {
    const s = site([
      { type: 'CHAdeMO', state: 'available', chargerId: 'chg_a', connectorNo: 1 },
      { type: 'CCS2', state: 'unknown', chargerId: 'chg_a', connectorNo: 2 },
      { type: 'CCS2', state: 'planned', chargerId: 'chg_b', connectorNo: 1 },
    ]);
    expect(pickConnector(s, 'CCS2')).toBeNull();
  });
  it('keeps only public sites in the offline copy', () => {
    const sites = [{ id: 'pub', access: 'public' }, { id: 'police', access: 'restricted' }] as any[];
    expect(cacheableSites(sites).map((x) => x.id)).toEqual(['pub']);
  });
});

describe('vehicle statistics are attributed by vehicle id, this month only', () => {
  const h = (vehicleId: string | null, at: string, kwh: string, grossMinor: number): LiveHistoryItem => ({ id: at, sessionId: at, siteId: 's', site: 'S', date: '', vehicle: 'Kona Electric', kwh, costXcd: grossMinor / 100,
    receiptNumber: null, paymentStatus: 'captured', state: 'completed', at, vehicleId, currency: 'XCD', grossMinor });
  it('two cars of the same model are counted separately', () => {
    const hist = [h('veh_a', '2026-12-01T12:00:00Z', '10', 1850), h('veh_b', '2026-12-01T13:00:00Z', '5', 925), h('veh_a', '2026-11-20T12:00:00Z', '99', 9999)];
    expect(vehicleMonth(hist, 'veh_a', new Date('2026-12-02T12:00:00Z'))).toEqual({ kwh: 10, grossMinor: 1850, sessions: 1 });
    expect(vehicleMonth(hist, 'veh_b', new Date('2026-12-02T12:00:00Z'))).toEqual({ kwh: 5, grossMinor: 925, sessions: 1 });
  });
});

import { historyItem } from '../src/state/liveMapping';
import { distanceText } from '../src/data/sites';
describe('regional settings', () => {
  const s = { id: 'ses_9', siteId: 'jm-site', siteName: 'Kingston', state: 'completed', vehicleId: null, requestedAt: '2026-12-02T15:00:00Z', startedAt: '2026-12-02T15:00:00Z', endedAt: '2026-12-02T15:30:00Z',
    energyKwh: 5, gross: { amountMinor: 1000, currency: 'JMD' }, receiptNumber: null, paymentStatus: 'captured', simulated: true } as any;
  it('shows session times in the charging site\'s own time zone', () => {
    expect(historyItem(s, [], () => 'America/Jamaica').date).toMatch(/10:30$/); // UTC−5
    expect(historyItem(s, [], () => null).date).toMatch(/11:30$/); // Grenada when unknown (UTC−4)
    expect(historyItem(s, []).currency).toBe('JMD');
  });
  it('says where distances are measured from when the device location is not used', () => {
    expect(distanceText(3.14, true)).toBe('3.1 km from Grand Anse');
    expect(distanceText(3.14, false)).toBe('3.1 km away');
  });
});

import { monthView, vehicleView } from '../src/state/liveMapping';
describe('monthly spending comes from the server summary, per currency', () => {
  const b = (sessions: number, grossMinor: number, extra: Record<string, number> = {}) => ({ sessions, energyKwh: sessions * 10, grossMinor, capturedMinor: grossMinor, refundedMinor: 0, unpaidMinor: 0, unpaidSessions: 0, ...extra });
  const s: any = {
    period: { kind: 'month', label: '2026-11', timeZone: 'America/Grenada', from: '2026-11-01T04:00:00.000Z', to: '2026-12-01T04:00:00.000Z' },
    currencies: [
      { currency: 'BBD', personal: { ...b(8, 9600), netMinor: 9600 }, fleet: b(0, 0) },
      { currency: 'XCD', personal: { ...b(61, 113000, { unpaidSessions: 5, unpaidMinor: 9250, capturedMinor: 103750 }), netMinor: 103250 }, fleet: b(4, 12000) },
    ],
    vehicles: [{ vehicleId: 'veh_a', currency: 'XCD', paidBy: 'personal', sessions: 3, energyKwh: 30, grossMinor: 5550 }, { vehicleId: 'veh_a', currency: 'BBD', paidBy: 'personal', sessions: 1, energyKwh: 10, grossMinor: 1200 }],
    basis: '',
  };
  it('shows the wallet currency first and other currencies separately, never summed', () => {
    const m = monthView(s, 'XCD');
    expect(m).toMatchObject({ label: 'NOVEMBER', spend: '1032.50', currency: 'EC$', other: '+ Bds$ 96.00', sessions: '73' });
    expect(m.fleetNote).toMatch(/4 sessions billed to your fleet/);
    expect(m.unpaidNote).toBe('5 unpaid (EC$ 92.50)');
  });
  it('shows "—" when the summary is unavailable (never 0)', () => {
    expect(monthView(null, 'XCD')).toMatchObject({ spend: null, kwh: '—', sessions: '—' });
  });
  it('per vehicle: energy and sessions add up; money stays per currency', () => {
    expect(vehicleView(s, 'veh_a')).toEqual({ kwh: 40, sessions: 4, spend: [{ currency: 'EC$', minor: 5550, paidBy: 'personal' }, { currency: 'Bds$', minor: 1200, paidBy: 'personal' }] });
  });
});

import { lastChargedLine } from '../src/state/liveMapping';
describe('"last charged" counts local calendar days', () => {
  it('23:56 on 30 Nov (Grenada) seen at 18:41 on 2 Dec is two days ago, not yesterday', () => {
    const h = [{ state: 'completed', at: '2026-12-01T03:56:28Z', site: 'REAP Charge · Grand Anse' }] as any;
    expect(lastChargedLine(h, new Date('2026-12-02T22:41:00Z'))).toBe('Last charged 2 days ago · REAP Charge · Grand Anse');
  });
});

// Phase 6.6: a disputed capture is neither "paid" nor "not taken"; the driver is told not to pay again.
import { paymentLine as pl66, settlementOf as so66, receiptAvailable } from '../src/state/chargingFlow';
describe('payment under review', () => {
  it('is its own settlement, explains the dispute, and never suggests a top-up or a second payment', () => {
    const s = { state: 'completed', paymentStatus: 'under_review', paymentMethod: 'card_sandbox' };
    expect(so66(s as never)).toBe('under_review');
    const line = pl66(s);
    expect(line.tag).toBe('UNDER REVIEW');
    expect(line.text).toMatch(/do not pay again/i);
    expect(line.suggestTopup).toBe(false);
    expect(pl66({ state: 'completed', paymentStatus: 'failed', paymentMethod: 'wallet' }).suggestTopup).toBe(true);
  });
  it('a receipt is offered only for a confirmed payment', () => {
    expect(receiptAvailable({ paymentStatus: 'captured', receiptNumber: 'R-1' })).toBe(true);
    expect(receiptAvailable({ paymentStatus: 'refunded', receiptNumber: 'R-1' })).toBe(true);
    for (const st of ['under_review', 'failed', 'declined', 'authorised', null]) expect(receiptAvailable({ paymentStatus: st, receiptNumber: null })).toBe(false);
    expect(receiptAvailable({ paymentStatus: 'under_review', receiptNumber: 'R-1' })).toBe(false);
  });
});

describe('a top-up that did not finish (C.10.7)', () => {
  const e = (status: number, code: string, reason?: string) => new TroposApiError(status, code as never, 'x', undefined, reason ? { reason } : undefined);
  it('only an answer that says nothing was taken makes the next attempt a new payment', () => {
    for (const x of [e(422, 'unprocessable', 'card_declined'), e(400, 'bad_request'), e(409, 'conflict', 'previous_attempt_unknown')]) expect(topupIsOver(x), JSON.stringify(x)).toBe(true);
    for (const x of [e(0, 'timeout'), e(0, 'network'), e(500, 'internal'), e(502, 'outcome_unknown', 'outcome_unknown'), e(409, 'conflict', 'request_in_progress'), e(429, 'rate_limited'), e(401, 'unauthenticated'), new Error('x')]) expect(topupIsOver(x), JSON.stringify(x)).toBe(false);
  });
  it('says in words what happened to the money', () => {
    expect(topupProblem(e(422, 'unprocessable', 'card_declined'))).toMatch(/declined.*nothing was charged/);
    expect(topupProblem(e(0, 'timeout'))).toMatch(/never taken twice/); expect(topupProblem(e(409, 'conflict', 'previous_attempt_unknown'))).toMatch(/Check your statement/);
    expect(topupProblem(e(503, 'unavailable'))).toBeNull();
  });
});
