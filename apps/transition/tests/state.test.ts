// Phase 6.1 §9: authentication fails closed; stale answers never overwrite newer selections.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authUnreachable, createLatest, periodChoices, resolveAuth } from '../src/state';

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
