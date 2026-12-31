// Phase 6 WS6: view-model helpers extracted from live.ts, tested without a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, dur, isoCurrency, kwhS, monthToDate, orgKind, pct, sumMoney } from '../src/model/format';
import { amountByDay } from '../src/model/sessions';

test('sumMoney never adds across currencies and never counts a missing amount as zero', () => {
  assert.deepEqual(sumMoney([{ amountMinor: 1000, currency: 'XCD' }, { amountMinor: 250, currency: 'XCD' }]), { total: 12.5, currency: 'XCD', missing: 0, mixed: false });
  assert.deepEqual(sumMoney([{ amountMinor: 1000, currency: 'XCD' }, { amountMinor: 500, currency: 'BBD' }]), { total: null, currency: null, missing: 0, mixed: true });
  const partial = sumMoney([{ amountMinor: 1000, currency: 'XCD' }, null]);
  assert.equal(partial.missing, 1); // the caller must say the total excludes a site
  assert.deepEqual(sumMoney([null, undefined]), { total: null, currency: null, missing: 2, mixed: false });
});
test('formatters', () => {
  assert.equal(kwhS(12345.6), '12,346 kWh');
  assert.equal(pct(null), '—');
  assert.equal(pct(0.1234), '12.3%');
  assert.equal(dur('2026-12-01T10:00:00Z', '2026-12-01T11:02:03Z'), '1:02:03');
  assert.equal(dur(null, null), '—');
  assert.equal(ago(null), 'never');
  assert.equal(ago('2026-12-01T10:00:00Z', Date.parse('2026-12-01T10:30:00Z')), '30 m');
  assert.equal(monthToDate('2026-12-01'), 'December 2026 to date');
});

test('C.9.6.1: the console currency label maps to the ISO code sessions carry, so EC$ revenue is charted', () => {
  assert.equal(isoCurrency('EC$'), 'XCD');
  assert.equal(isoCurrency('USD'), 'USD');
  const d = { days: [{ day: '2026-12-03', sessions: 1, energyKwh: 5, amounts: [{ sessions: 1, gross: { amountMinor: 1250, currency: 'XCD' } }], unpriced: 0 }] } as any;
  assert.deepEqual([amountByDay(d, isoCurrency('EC$')).values.at(-1), amountByDay(d, isoCurrency('EC$')).otherCurrency], [12.5, 0]);
  assert.equal(amountByDay(d, 'EC$').otherCurrency, 1); // the C.9.6 defect: the label never matched
});

test('what an organisation is, in words (stage 5)', () => {
  assert.deepEqual(['cpo', 'site_host', 'energy_client', 'fleet'].map(orgKind), ['charging operator', 'site host', 'energy client', 'fleet']);
});
