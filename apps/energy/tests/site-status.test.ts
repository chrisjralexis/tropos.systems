// C.9.6.1 (package B), C.9.6.3 (C963-11): "Site at a glance" answers — planned is not applicable, unknown is not zero,
// in service ≠ generating now ≠ generated in the period, the first applicable action is named, and financial figures
// are hidden when the role may not see them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siteAnswers } from '../src/SiteStatus';

const NOW = Date.parse('2026-11-20T15:00:00Z'); // 11:00 in Grenada (UTC-4): daylight
const recent = new Date(NOW - 30 * 60_000).toISOString();
const base = { id: 'esite_x', lifecycle: 'operating' as const, generationKwh: 900, expectedKwh: 1000, underperformance: { ratio: 0.9, severity: 'none', basis: 'expected-yield' },
  dataCompleteness: 0.99, openAlarms: 0, estimatedSavings: { amountMinor: 12345, currency: 'XCD' }, provenance: { generation: 'measured' } as any, commissionedOn: '2024-01-01',
  timezone: 'America/Grenada', latestIntervalAt: recent, telemetryFreshness: 'live' as const, latestGenerationKwh: 12.5, latestProvenance: 'measured' };
const by = (a: ReturnType<typeof siteAnswers>) => Object.fromEntries(a.map((x) => [x.q, x]));

test('a healthy operating site: commissioned, generating now, within model, no alarms, complete data, no action', () => {
  const a = by(siteAnswers(base, NOW));
  assert.equal(a['Is it in service?']!.a, 'Commissioned');
  assert.equal(a['Is it generating now?']!.a, 'Generating');
  assert.match(a['Is it generating now?']!.detail, /50\.0 kW/);
  assert.equal(a['Is it performing?']!.a, '90 % of expected');
  assert.equal(a['What should I do?']!.a, 'No action needed');
  assert.match(a['What is the financial impact?']!.detail, /not invoiced/);
});

test('C963-11 reproduced: generation earlier in the period is not evidence of operation now', () => {
  const stale = by(siteAnswers({ ...base, telemetryFreshness: 'stale', latestIntervalAt: new Date(NOW - 3 * 86_400_000).toISOString() }, NOW));
  assert.equal(stale['Is it generating now?']!.a, 'Unknown — data stale');
  assert.match(stale['Is it generating now?']!.detail, /3 days ago/);
  assert.equal(stale['Is it performing?']!.a, '90 % of expected'); // the period is still reported, separately
  assert.equal(stale['Does it need attention?']!.a, 'No alarms received');
  assert.equal(stale['What should I do?']!.a, 'Check the data connection');
  const none = by(siteAnswers({ ...base, telemetryFreshness: 'unavailable', latestIntervalAt: null, latestGenerationKwh: null }, NOW));
  assert.equal(none['Is it generating now?']!.a, 'Unknown — no telemetry');
});

test('a measured zero in daylight is a fault signal; a night-time zero is expected; a missing channel is not zero', () => {
  const zeroDay = by(siteAnswers({ ...base, latestGenerationKwh: 0 }, NOW));
  assert.equal(zeroDay['Is it generating now?']!.a, 'Zero output in daylight');
  assert.equal(zeroDay['What should I do?']!.a, 'Investigate zero output');
  const night = Date.parse('2026-11-21T03:00:00Z'); // 23:00 in Grenada
  const zeroNight = by(siteAnswers({ ...base, latestGenerationKwh: 0, latestIntervalAt: new Date(night - 15 * 60_000).toISOString() }, night));
  assert.equal(zeroNight['Is it generating now?']!.a, 'Night — none expected');
  assert.equal(zeroNight['What should I do?']!.a, 'No action needed');
  const missing = by(siteAnswers({ ...base, latestGenerationKwh: null }, NOW));
  assert.equal(missing['Is it generating now?']!.a, 'No generation channel');
});

test('simulated data is labelled as such in the current-operation answer', () => {
  const a = by(siteAnswers({ ...base, latestProvenance: 'simulated' }, NOW));
  assert.match(a['Is it generating now?']!.detail, /^simulated data/);
});

test('alarms come first; underperformance is flagged with its basis; PR shown as PR', () => {
  const a = by(siteAnswers({ ...base, openAlarms: 2, underperformance: { ratio: 0.7, severity: 'investigate', basis: 'expected-yield' } }, NOW));
  assert.equal(a['Does it need attention?']!.a, '2 open alarms');
  assert.equal(a['Is it performing?']!.tone, 'danger');
  assert.equal(a['What should I do?']!.a, 'Resolve open alarms');
  const pr = by(siteAnswers({ ...base, underperformance: { ratio: 0.71, severity: 'watch', basis: 'irradiance-adjusted' } }, NOW));
  assert.equal(pr['Is it performing?']!.a, 'PR 71 %');
  assert.equal(pr['What should I do?']!.a, 'Investigate performance');
});

test('no generation data in the period: performance not assessed, not zero', () => {
  const a = by(siteAnswers({ ...base, generationKwh: null, underperformance: null, dataCompleteness: 0 }, NOW));
  assert.equal(a['Is it performing?']!.a, '—');
  assert.match(a['Is it performing?']!.detail, /not zero/);
  assert.equal(a['What should I do?']!.a, 'Check the data connection');
});

test('a planned facility (REAP Conference) is not applicable throughout and points to commissioning', () => {
  const a = by(siteAnswers({ ...base, lifecycle: 'planned', generationKwh: 0, expectedKwh: 0, underperformance: null, dataCompleteness: 0, estimatedSavings: null, commissionedOn: '2027-03-31',
    latestIntervalAt: null, telemetryFreshness: 'unavailable', latestGenerationKwh: null }, NOW));
  assert.equal(a['Is it in service?']!.a, 'Planned');
  assert.match(a['Is it in service?']!.detail, /a plan, not a date of operation/);
  for (const q of ['Is it generating now?', 'Is it performing?', 'Is the data reliable?', 'What is the financial impact?']) assert.equal(a[q]!.a, 'Not applicable', q);
  assert.equal(a['What should I do?']!.a, 'Complete commissioning');
  assert.ok(!Object.values(a).some((x) => /\b0 kWh\b|^0 %/.test(x.a)));
});

test('savings hidden from the role read "—", not zero', () => {
  assert.equal(by(siteAnswers({ ...base, estimatedSavings: null }, NOW))['What is the financial impact?']!.a, '—');
});
