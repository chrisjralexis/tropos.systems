// C.9.6.1 (package B), C.9.6.3 (C963-11): "Site at a glance" answers — planned is not applicable, unknown is not zero,
// in service ≠ generating now ≠ generated in the period, the first applicable action is named, and financial figures
// are hidden when the role may not see them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceState, outsideNote, readingsFrom, siteAnswers, workToDo } from '../src/SiteStatus';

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

test('C.10.9: only the nights are missing: the figure stays, the reason is said, and nobody is sent to a connection that works', () => {
  const a = by(siteAnswers({ ...base, dataCompleteness: 0.5, daylightCompleteness: 1 }, NOW));
  assert.equal(a['Is the data reliable?']!.a, '50 % complete'); assert.equal(a['Is the data reliable?']!.tone, 'info');
  assert.match(a['Is the data reliable?']!.detail, /all readings of the day \(06:00–18:00\), none at night: consumption at night is not known/);
  assert.equal(a['What should I do?']!.a, 'No action needed');
  const gap = by(siteAnswers({ ...base, dataCompleteness: 0.5, daylightCompleteness: 0.6 }, NOW));
  assert.equal(gap['What should I do?']!.a, 'Check the data connection'); assert.doesNotMatch(gap['Is the data reliable?']!.detail, /night/);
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

test('a period in which the facility was not in service yet has no share of data, neither 0 % nor complete (C.10.7)', () => {
  const a = by(siteAnswers({ ...base, dataCompleteness: null, generationKwh: null, underperformance: null }, NOW))['Is the data reliable?']!;
  assert.deepEqual([a.a, a.detail], ['Not applicable', 'Not in service in this period']);
});

test('savings hidden from the role read "—", not zero', () => {
  assert.equal(by(siteAnswers({ ...base, estimatedSavings: null }, NOW))['What is the financial impact?']!.a, '—');
});

// ── C.10.3A: work that waits for somebody is part of "What should I do?" ──
const order = (state: string, dueOn: string | null = null, customerAck: unknown = null) => ({ state, dueOn, customerAck });
const act = (orders: ReturnType<typeof order>[], mine: boolean, over = {}) => by(siteAnswers({ ...base, ...over }, NOW, workToDo(orders, '2026-11-20', mine)))['What should I do?']!;

test('the service provider is told of open and overdue work; "No action needed" never stands above it', () => {
  assert.deepEqual([act([order('open')], true).a, act([order('open')], true).tab], ['See to 1 open job', 'maintenance']);
  const late = act([order('open', '2026-11-19'), order('scheduled', '2026-11-20')], true); // due today is not late
  assert.equal(late.a, 'See to overdue work'); assert.equal(late.detail, '1 job past the due date'); assert.equal(late.tone, 'danger');
  assert.equal(act([order('done', '2026-11-01'), order('cancelled', '2026-11-01')], true).a, 'No action needed');
  assert.match(act([order('done')], true).detail, /1 finished job waits for the customer to confirm/);
  // A fault still comes first.
  assert.equal(act([order('open', '2026-11-01')], true, { openAlarms: 2 }).a, 'Resolve open alarms');
});

test('a customer is asked only for what a customer can do', () => {
  const confirm = act([order('done'), order('done', null, { status: 'accepted' })], false);
  assert.equal(confirm.a, 'Confirm finished work'); assert.equal(confirm.detail, '1 finished job waits for you to confirm or dispute');
  const open = act([order('open', '2026-11-01'), order('open')], false);
  assert.equal(open.a, 'No action needed'); assert.equal(open.detail, 'Your service provider has 2 open jobs here, 1 past the due date');
  assert.equal(act([], false).detail, 'No alarms, data gaps, low output or open work');
});

// ── C.10.8: a facility whose readings come by file, as in the first pilot ──
const file = { dataByFile: true, telemetryFreshness: 'stale' as const, latestIntervalAt: '2026-11-11T03:45:00Z', latestProvenance: 'reported', dataCompleteness: 20 / 30,
  period: { from: '2026-10-22T04:00:00Z', to: '2026-11-21T04:00:00Z' } }; // the last file ended on 10 November, 23:45 in Grenada
test('readings by file: no connection to check, and the days after the last file are not a gap', () => {
  const a = by(siteAnswers({ ...base, ...file }, NOW));
  assert.deepEqual([a['Is it generating now?']!.a, a['Is it generating now?']!.tone, a['Is it generating now?']!.detail], ['Not known from a file', 'neutral', 'Readings come by file, up to 10 Nov 2026']);
  assert.deepEqual([a['Is the data reliable?']!.a, a['Is the data reliable?']!.detail], ['100 % complete', 'share of expected 15-minute intervals received up to the last file, 10 Nov 2026']);
  assert.deepEqual([a['Does it need attention?']!.a, a['What should I do?']!.a, a['What should I do?']!.detail], ['No alarms recorded', 'Import the next file', 'Readings end on 10 Nov 2026']);
  assert.ok(!Object.values(a).some((x) => /connection|stale/i.test(x.a)));
  assert.equal(by(siteAnswers({ ...base, ...file, dataCompleteness: 15 / 30 }, NOW))['Is the data reliable?']!.a, '75 % complete'); // five days inside the files are missing
});
test('readings by file: overdue work and low output are told, not hidden behind the data', () => {
  assert.equal(act([order('open', '2026-11-19')], true, file).a, 'See to overdue work');
  assert.equal(act([], true, { ...file, underperformance: { ratio: 0.7, severity: 'investigate', basis: 'expected-yield' } }).a, 'Investigate performance');
  assert.equal(act([order('done')], false, file).a, 'Confirm finished work');
  assert.deepEqual([act([], false, file).a, act([], false, file).detail], ['No action needed', 'No alarms, data gaps, low output or open work up to 10 Nov 2026']);
});

test('C.10.9: a real inverter without a connection is not called simulated; an invented one is', () => {
  const inverter = { status: 'in_service', adapter: 'huawei.fusionsolar' };
  assert.equal(deviceState(inverter, false, false), 'NOT CONNECTED');
  assert.equal(deviceState(inverter, false, true), 'SIMULATED');
  assert.equal(deviceState({ ...inverter, adapter: 'none' }, false, false), 'NO TELEMETRY');
  assert.equal(deviceState({ ...inverter, status: 'faulted' }, false, false), 'FAULTED');
  assert.equal(deviceState(inverter, true, false), 'PLANNED');
});

test('C.11A: readings from outside the time of operation are named, and only when there are some', () => {
  assert.equal(outsideNote(0, true), null); assert.equal(outsideNote(undefined, false), null);
  assert.match(outsideNote(1, true)!, /^1 reading is kept from before this facility is in service\..*no figure/);
  assert.match(outsideNote(1200, false)!, /^1,200 readings of this period are from before or after the time of operation/);
});

test('C.11E: only readings of a meter or device are called telemetry', () => {
  assert.deepEqual(['measured', 'simulated', 'reported', null].map((p) => readingsFrom(p)), ['telemetry', 'simulated readings', 'reported readings', 'telemetry']);
});
test('stage 6A: when the last seven days were low, the page says so with their figure, beside the one of the whole period', () => {
  const recentLow = { ratio: 0.6551, basis: 'expected-yield', severity: 'investigate' as const, firstDay: '2026-10-05', lastDay: '2026-10-11' };
  const a = by(siteAnswers({ ...base, recentLow }, NOW));
  assert.equal(a['Is it performing?']!.a, 'Last 7 days: 65 % of expected'); assert.equal(a['Is it performing?']!.tone, 'danger');
  assert.match(a['Is it performing?']!.detail, /5 Oct 2026 to 11 Oct 2026\. Over the whole period: 90 % of expected/);
  assert.equal(a['What should I do?']!.a, 'Investigate performance'); assert.equal(a['What should I do?']!.tab, 'performance');
  const customer = by(siteAnswers({ ...base, recentLow }, NOW, { overdue: 0, open: 0, awaiting: 0, mine: false })); assert.equal(customer['What should I do?']!.a, 'See why the output is low');
  assert.equal(by(siteAnswers({ ...base, lifecycle: 'planned', recentLow }, NOW))['What should I do?']!.a, 'Complete commissioning');
});
