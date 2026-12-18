// C.9.6.1 (C961-09): the capture classifier rejects sign-in, rate-limit and error screens and accepts real pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCapture } from '../gallery-validate.mjs';

const ok = { id: 'energy-portfolio', product: 'energy', signOutVisible: true, apiStatuses: [200, 200], expect: 'Sites needing attention',
  text: 'TROPOS ENERGY Portfolio Operating capacity 223.2 kWp DC Sites needing attention 2 Open alarms 3 Sign out' };

test('a real signed-in page with its expected content is valid', () => {
  assert.deepEqual(classifyCapture(ok), { valid: true, reasons: [] });
});

test('the C.9.6 "before" defect: a sign-in screen with a too-many-requests toast is rejected', () => {
  const r = classifyCapture({ ...ok, signOutVisible: false, apiStatuses: [429],
    text: 'TROPOS ENERGY Sign in Development sandbox. Choose a synthetic account to see how access differs by role. REAP asset manager … too many requests (ref 2bcc8c76)' });
  assert.equal(r.valid, false);
  for (const why of ['rate limited', 'sign-in screen', 'API answered 429 while loading', 'not signed in (no "Sign out")', 'expected content missing: Sites needing attention']) assert.ok(r.reasons.includes(why), why);
});

test('error, unreachable, no-access, empty and Driver sign-in screens are rejected', () => {
  assert.ok(classifyCapture({ ...ok, text: ok.text + ' Tropos Core could not be reached.' }).reasons.includes('API unreachable'));
  assert.ok(classifyCapture({ ...ok, product: 'transition', expect: undefined, text: 'No Tropos Transition access … Sign out' }).reasons.includes('no access for this persona'));
  assert.ok(classifyCapture({ ...ok, apiStatuses: [200, 503] }).reasons.some((x) => /server error/.test(x)));
  assert.ok(classifyCapture({ ...ok, text: 'Sign out' }).reasons.includes('page is (almost) empty'));
  assert.ok(classifyCapture({ id: 'driver-home', product: 'driver', text: 'Welcome to Tropos. Sign in to start charging with your account.', signOutVisible: false, driverSignInVisible: true, apiStatuses: [] }).reasons.includes('Driver sign-in screen'));
  // Public pages need no sign-in.
  assert.equal(classifyCapture({ id: 'website-home', product: 'website', text: 'REAP Tropos — energy and mobility software for small island states', signOutVisible: false, apiStatuses: [] }).valid, true);
});

test('expected text is matched regardless of CSS upper-casing (innerText applies text-transform)', () => {
  assert.equal(classifyCapture({ ...ok, text: 'PORTFOLIO OPERATING CAPACITY 462.2 SITES NEEDING ATTENTION 1 Sign out' }).valid, true);
});
