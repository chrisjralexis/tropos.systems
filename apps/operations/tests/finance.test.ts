// Phase 6.2 §11: finance and reconciliation view models.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { caseEventText, parseTariffMinor, reconExceptions, resolutionHint, revenueSummary, type CaseEvent } from '../src/model/finance';

const X = (m: number) => ({ amountMinor: m, currency: 'XCD' });
const site = (g: number, n: number, t: number) => ({ gross: X(g), net: X(n), tax: X(t), energyKwh: 10 });

test('refunds are never added across currencies (live.ts summed every refund as one figure)', () => {
  const r = revenueSummary([site(11500, 10000, 1500)], [{ refunded: X(500) }, { refunded: { amountMinor: 300, currency: 'BBD' } }, { refunded: null }]);
  assert.equal(r.refunds, null);
  assert.equal(r.refundsMixed, true);
  assert.equal(r.grossAfterRefunds, null);
});

test('VAT-inclusive refunds are subtracted from gross only, never from the ex-VAT net', () => {
  const r = revenueSummary([site(11500, 10000, 1500)], [{ refunded: X(1150) }]);
  assert.equal(r.net, 100);                  // ex-VAT net unchanged by refunds
  assert.equal(r.refunds, 11.5);
  assert.equal(r.grossAfterRefunds, 103.5);  // 115.00 − 11.50, both VAT-inclusive
});

test('mixed site currencies give no total', () => {
  const r = revenueSummary([site(100, 90, 10), { gross: { amountMinor: 100, currency: 'BBD' }, net: null, tax: null, energyKwh: 5 }], []);
  assert.deepEqual([r.complete, r.gross, r.energyKwh], [false, null, 15]);
});

test('C.2 a missing net amount never becomes a partial financial total', () => {
  const r = revenueSummary([site(11500, 10000, 1500), { gross: X(23000), net: null, tax: X(3000), energyKwh: 20 }], []);
  assert.deepEqual([r.complete, r.net, r.grossAfterRefunds], [false, null, null]);
});

test('C.2 a missing tax amount never becomes a partial financial total', () => {
  const r = revenueSummary([site(11500, 10000, 1500), { gross: X(23000), net: X(20000), tax: null, energyKwh: 20 }], []);
  assert.deepEqual([r.complete, r.tax, r.grossAfterRefunds], [false, null, null]);
});

test('C.2 inconsistent component currencies never become a financial total', () => {
  const r = revenueSummary([{ gross: X(11500), net: { amountMinor: 10000, currency: 'BBD' }, tax: X(1500), energyKwh: 10 }], []);
  assert.equal(r.complete, false);
  assert.equal(r.grossAfterRefunds, null);
});

test('C.2 tariff input is an entire decimal amount, not a numeric prefix or silently rounded fraction', () => {
  for (const input of ['9.87invalid', '1.999', '1e1', '', ' ', '-1', '10.01', '1.2.3']) assert.equal(parseTariffMinor(input), null, input);
  assert.deepEqual(['0', '1.25', '1,25', '.50', '10.00'].map(parseTariffMinor), [0, 125, 125, 50, 1000]);
});

test('reconciliation exceptions include unknown outcomes with the action to take', () => {
  const rows = reconExceptions({ matched: 1, balanced: false, missingAtProvider: [], missingInTropos: [{ providerRef: 'SBX-1', amountMinor: 500 }], amountMismatches: [], refundMismatches: [],
    unconfirmed: [{ paymentId: 'pay_1', sessionId: 's1', amountMinor: 500, currency: 'XCD', createdAt: '2026-11-20T00:00:00Z' }] });
  assert.deepEqual(rows.map((r) => [r.kind, r.action]), [['Missing in Tropos', 'Match it to an unconfirmed payment through a reconciliation case'], ['Outcome unknown', 'Open a reconciliation case']]);
});

test('resolution hints: evidence first, no discrepancy, four eyes, outcome decides the resolution', () => {
  const ev = (detail: object, actorIsYou = false): CaseEvent => ({ kind: 'evidence', actorIsYou, at: '', detail });
  assert.match(resolutionHint('open', []).reason, /operator statement is not evidence/);
  assert.match(resolutionHint('open', [ev({ providerStatus: 'captured', discrepancy: ['amount'] })]).reason, /escalate/);
  assert.match(resolutionHint('open', [ev({ providerStatus: 'captured', discrepancy: [] }, true)]).reason, /Four eyes/);
  assert.equal(resolutionHint('open', [ev({ providerStatus: 'captured', discrepancy: [] })]).resolution, 'capture_confirmed');
  assert.equal(resolutionHint('escalated', [ev({ providerStatus: 'not_found', discrepancy: [] })]).resolution, 'not_captured_confirmed');
  assert.equal(resolutionHint('open', [ev({ providerStatus: 'unknown', discrepancy: [] })]).canResolve, false);
  assert.match(caseEventText(ev({ source: 'simulated_provider', simulated: true, providerStatus: 'captured', amountMinor: 1500, currency: 'XCD' })), /SIMULATED\): captured 15.00 XCD/);
});
