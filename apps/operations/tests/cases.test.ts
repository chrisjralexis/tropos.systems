// Phase 6.4 §7: dispute and support view models (extracted from live.ts; behaviour unchanged).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageLabel, caseAmount, caseRef, caseSla, disputeCounts, refundDecision, refundAmountMinor, supportChannel, supportCasesOf, supportState, type SupportCase } from '../src/model/cases';

const c = (o: Partial<SupportCase>): SupportCase => ({ id: 'sup_ab12', state: 'open', category: 'billing', channel: 'in_app', reporter: 'Driver', description: 'x', ageHours: 2,
  siteName: null, receiptNumber: null, currency: 'XCD', paidMinor: 5000, requestedAmountMinor: 2000, decision: null, evidence: null, ...o });

test('case references and ages', () => {
  assert.equal(caseRef('sup_ab12', 'CS'), 'CS-AB12');
  assert.equal(caseRef('sup_ab12', 'SP'), 'SP-AB12');
  assert.equal(ageLabel(5.4), '5h');
  assert.equal(ageLabel(23.6), '24h');
  assert.equal(ageLabel(50), '2d');
});

test('an amount is in the currency of its own payment, and "—" when nothing was paid (B57)', () => {
  assert.equal(caseAmount(c({}), 5000), 'EC$ 50.00');
  assert.equal(caseAmount(c({ currency: 'USD' }), 1850), 'US$ 18.50');
  assert.equal(caseAmount(c({}), null), '—');
  assert.equal(caseAmount(c({ currency: null, paidMinor: null }), 500), '—');
});

test('SLA: decision first, then waiting, then age over 24 h', () => {
  assert.equal(caseSla(c({ decision: 'refund', ageHours: 99 })), 'REFUNDED');
  assert.equal(caseSla(c({ decision: 'decline' })), 'DECLINED');
  assert.equal(caseSla(c({ state: 'waiting', ageHours: 99 })), 'AWAITING DRIVER');
  assert.equal(caseSla(c({ ageHours: 25 })), 'OPEN OVER 24 H');
  assert.equal(caseSla(c({ ageHours: 24 })), 'OPEN');
});

test('dispute counts consider only undecided cases', () => {
  assert.deepEqual(disputeCounts([c({}), c({ state: 'waiting' }), c({ ageHours: 30 }), c({ decision: 'refund', ageHours: 30 })]), { open: 3, waiting: 1, breaching: 1 });
});

test('refunds: full is the amount paid, partial the amount requested (paid if none), decline zero', () => {
  assert.equal(refundAmountMinor('full', c({})), 5000);
  assert.equal(refundAmountMinor('partial', c({})), 2000);
  assert.equal(refundAmountMinor('partial', c({ requestedAmountMinor: null })), 5000);
  assert.equal(refundAmountMinor('decline', c({})), 0);
  assert.equal(refundAmountMinor(null, c({ paidMinor: null })), 0);
  assert.deepEqual(refundDecision('decline', c({}), '  too late  '), { decision: 'decline', reason: 'too late' });
  assert.deepEqual(refundDecision('partial', c({}), ''), { decision: 'refund', amountMinor: 2000, reason: 'Partial refund — operator review of meter evidence' });
  assert.deepEqual(refundDecision('full', c({ paidMinor: null }), ''), { decision: 'refund', amountMinor: undefined, reason: 'Full refund — operator review of meter evidence' });
});

test('support inbox: billing cases with a requested amount are disputes, not support; unavailable stays null', () => {
  const cs = [c({ id: 'sup_1' }), c({ id: 'sup_2', category: 'charging' }), c({ id: 'sup_3', requestedAmountMinor: null })];
  assert.deepEqual(supportCasesOf(cs)!.map((x) => x.id), ['sup_2', 'sup_3']);
  assert.equal(supportCasesOf(null), null);
  assert.equal(supportChannel('whatsapp'), 'WhatsApp');
  assert.equal(supportChannel('email'), 'email');
  assert.equal(supportState('in_progress'), 'IN PROGRESS');
});
