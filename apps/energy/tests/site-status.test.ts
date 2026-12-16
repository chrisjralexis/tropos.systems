// C.9.6.1 (package B): "Site at a glance" answers — planned is not applicable, unknown is not zero, the first
// applicable action is named, and financial figures are hidden when the role may not see them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siteAnswers } from '../src/SiteStatus';

const base = { id: 'esite_x', lifecycle: 'operating' as const, generationKwh: 900, expectedKwh: 1000, underperformance: { ratio: 0.9, severity: 'none', basis: 'expected-yield' },
  dataCompleteness: 0.99, openAlarms: 0, estimatedSavings: { amountMinor: 12345, currency: 'XCD' }, provenance: { generation: 'measured' } as any, commissionedOn: '2024-01-01' };
const by = (a: ReturnType<typeof siteAnswers>) => Object.fromEntries(a.map((x) => [x.q, x]));

test('a healthy operating site: yes, within model, no alarms, complete data, no action, estimated savings', () => {
  const a = by(siteAnswers(base));
  assert.equal(a['Is it operating?']!.a, 'Yes');
  assert.equal(a['Is it performing?']!.a, '90 % of expected');
  assert.equal(a['Is it performing?']!.tone, 'ok');
  assert.equal(a['What should I do?']!.a, 'No action needed');
  assert.match(a['What is the financial impact?']!.detail, /not invoiced/);
});

test('alarms come first; underperformance is flagged with its basis; PR shown as PR', () => {
  const a = by(siteAnswers({ ...base, openAlarms: 2, underperformance: { ratio: 0.7, severity: 'investigate', basis: 'expected-yield' } }));
  assert.equal(a['Does it need attention?']!.a, '2 open alarms');
  assert.equal(a['Is it performing?']!.tone, 'danger');
  assert.equal(a['What should I do?']!.a, 'Resolve open alarms');
  const pr = by(siteAnswers({ ...base, underperformance: { ratio: 0.71, severity: 'watch', basis: 'irradiance-adjusted' } }));
  assert.equal(pr['Is it performing?']!.a, 'PR 71 %');
  assert.equal(pr['What should I do?']!.a, 'Investigate performance');
});

test('no generation data: operating unknown, performance not assessed, check the data connection', () => {
  const a = by(siteAnswers({ ...base, generationKwh: null, underperformance: null, dataCompleteness: 0 }));
  assert.equal(a['Is it operating?']!.a, 'Unknown');
  assert.match(a['Is it operating?']!.detail, /not zero/);
  assert.equal(a['Is it performing?']!.a, '—');
  assert.equal(a['What should I do?']!.a, 'Check the data connection');
});

test('a planned facility (REAP Conference) is not applicable throughout and points to commissioning', () => {
  const a = by(siteAnswers({ ...base, lifecycle: 'planned', generationKwh: 0, expectedKwh: 0, underperformance: null, dataCompleteness: 0, estimatedSavings: null, commissionedOn: '2027-03-31' }));
  assert.equal(a['Is it operating?']!.a, 'Planned');
  for (const q of ['Is it performing?', 'Is the data reliable?', 'What is the financial impact?']) assert.equal(a[q]!.a, 'Not applicable', q);
  assert.equal(a['What should I do?']!.a, 'Complete commissioning');
  assert.ok(!Object.values(a).some((x) => /\b0 kWh\b|^0 %/.test(x.a)));
});

test('savings hidden from the role read "—", not zero', () => {
  assert.equal(by(siteAnswers({ ...base, estimatedSavings: null }))['What is the financial impact?']!.a, '—');
});
