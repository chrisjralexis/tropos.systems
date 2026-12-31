// Phase 6.1 §9: authentication fails closed; stale answers never overwrite newer selections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authUnreachable, comparisonHash, comparisonPeriods, completeChoice, countryOrder, createLatest, DEFAULT_MEASURES, periodChoices, plainReason, readComparison, resolveAuth, toGo } from '../src/state';

test('demonstration sign-in only when the API says development mode', () => {
  assert.equal(resolveAuth({ authMode: 'dev' }, 'https://x').mode, 'dev');
  const o = resolveAuth({ authMode: 'oidc', auth: { issuer: 'https://idp.example.invalid', clientId: 'c' } }, 'https://x');
  assert.equal(o.mode, 'oidc');
  assert.equal(o.oidc?.redirectUri, 'https://x/');
});

test('fails closed when the mode cannot be determined', () => {
  for (const meta of [undefined, null, {}, { authMode: 'something-else' }, { authMode: 'DEV' }]) {
    const a = resolveAuth(meta, 'https://x');
    assert.equal(a.mode, null, JSON.stringify(meta));
    assert.match(a.error, /sign-in is unavailable/);
  }
  assert.equal(authUnreachable().mode, null);
  assert.equal(authUnreachable().retryable, true);
  const misconfigured = resolveAuth({ authMode: 'oidc', auth: {} }, 'https://x');
  assert.equal(misconfigured.mode, null);
  assert.match(misconfigured.error, /not configured/);
});

test('only the newest request may write its result', () => {
  const l = createLatest();
  const grenada = l.next();
  const islandA = l.next();            // user switched country before Grenada answered
  assert.equal(l.isCurrent(grenada), false);
  assert.equal(l.isCurrent(islandA), true);
  l.cancel();                          // signed out
  assert.equal(l.isCurrent(islandA), false);
});

test('period choices list years then months, newest first', () => {
  assert.deepEqual(periodChoices({ annual: ['2024', '2025'], monthly: ['2027-01', '2027-02'] }).map((x) => x.value), ['2025', '2024', '2027-02', '2027-01']);
  assert.deepEqual(periodChoices(undefined), []);
});

// ── C.10.3C: the choice of a regional comparison ──
const COUNTRIES = [['BB', true], ['GD', true], ['JM', true], ['LC', true], ['XA', true], ['XB', false]].map(([code, shared]) => ({ code: code as string, shared: shared as boolean }));
const PERIODS = [{ period: '2023', granularity: 'annual', countries: ['BB', 'GD', 'LC'] }, { period: '2025', granularity: 'annual', countries: ['BB', 'GD', 'JM', 'LC', 'XA'] }, { period: '2025-06', granularity: 'monthly', countries: ['GD'] }];
const KNOWN = [...DEFAULT_MEASURES, 'storage_capacity'];
const complete = (hash: string) => completeChoice(readComparison(hash), COUNTRIES, PERIODS, KNOWN, '2025');

test('a comparison opens with four countries that share data, the home country first, never by value', () => {
  const c = complete('#/regional/GD');
  assert.deepEqual(c, { countries: ['GD', 'BB', 'JM', 'LC'], period: '2025', measures: DEFAULT_MEASURES, reference: 'GD' });
  assert.deepEqual(countryOrder(COUNTRIES).map((x) => x.code), ['GD', 'BB', 'JM', 'LC', 'XA', 'XB']);
});
test('the address holds the whole choice and gives it back', () => {
  const c = { countries: ['BB', 'JM'], period: '2023', measures: ['ev_stock', 'storage_capacity'], reference: 'JM' };
  assert.deepEqual(readComparison(comparisonHash(c)), c);
  assert.deepEqual(complete(comparisonHash(c)), c);
});
test('a wrong address is corrected, never guessed into a country that does not share', () => {
  assert.deepEqual(complete('#/regional?c=XB,ZZ,gd&p=20x5&i=<b>,ranking&r=XB').countries, ['GD', 'BB', 'JM', 'LC']);
  assert.equal(complete('#/regional?p=1999').period, '2025');
  assert.deepEqual(complete('#/regional?i=ranking').measures, DEFAULT_MEASURES);
  assert.deepEqual(complete('#/regional?c=JM').countries, ['GD', 'JM']); // one is not a comparison: a second is added
  assert.equal(readComparison('#/regional?c=GD,BB,LC,JM,XA').countries.length, 4);
  assert.equal(complete('#/regional?c=BB,LC&r=GD').reference, 'BB'); // the reference is one of the chosen countries
});
test('a period says how many of the chosen countries it can fill; one that none has is not offered', () => {
  assert.deepEqual(comparisonPeriods(PERIODS, ['BB', 'JM']), [{ value: '2025', label: '2025 (year) · 2 of 2 countries' }, { value: '2023', label: '2023 (year) · 1 of 2 countries' }]);
});
test('a missing emission factor is explained in words; any other reason is left as it is', () => {
  assert.match(plainReason('hfo generation reported without fuel data or a factor: diesel-only emissions are not the power sector'), /^Heavy fuel oil is burned for electricity, but its fuel use or an emission factor for it is not on record/);
  assert.equal(plainReason('GD-PM: diesel (not declared)'), 'GD-PM: diesel (not declared)');
});

test('the way to a target: percentage points for a share, grouped digits, downwards too, and never "met" (stage 5)', () => {
  assert.equal(toGo({ gap: 41.6, unit: '%', progressPct: 12 }), '41.6 percentage points to go');
  assert.equal(toGo({ gap: 1843, unit: 'vehicles', progressPct: null }), '1,843 vehicles to go');
  assert.equal(toGo({ gap: -12.5, unit: 'GWh', progressPct: 40 }), '12.5 GWh to go');
  assert.equal(toGo({ gap: -3, unit: '%', progressPct: 104 }), 'at or beyond the target value');
});
