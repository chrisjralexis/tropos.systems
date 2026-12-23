// C.10.9: the reviewer sees the rows of a dataset, with the note that the contributor wrote beside a value. Unknown stays "—", never 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_HEADERS, DATASET_KINDS } from '@tropos/shared';
import { submissionColumns } from '../src/submission-rows';

const row = (kind: string, r: Record<string, unknown>) => Object.fromEntries(submissionColumns(kind).map((c) => [c.header, c.cell(r)]));

test('an observation: value, status, coverage, and the note first', () => {
  assert.deepEqual(row('generation', { system_id: 'gd-main', period_label: '2025-06', metric: 'generation_mwh', technology: 'solar_utility', value: '1234.5', data_status: 'estimated', coverage: 'partial', coverage_pct: '80', note: 'Meter changed on 12 June', estimation_method: 'engineering_estimate', uncertainty_pct: '5' }),
    { System: 'gd-main', Period: '2025-06', Metric: 'generation mwh', Technology: row('generation', { technology: 'solar_utility' }).Technology, Value: '1,234.5', Status: 'estimated', Coverage: 'partial, 80 %', Note: 'Meter changed on 12 June; estimated: engineering estimate; ± 5 %' });
});
test('unknown is not zero, and zero is not unknown', () => {
  assert.equal(row('generation', { value: null, missing_reason: 'not_reported' }).Value, '—');
  assert.equal(row('generation', { value: null, missing_reason: 'not_reported' }).Note, 'missing: not reported');
  assert.equal(row('generation', { value: '0' }).Value, '0');
  assert.equal(row('projects', { ac_mw: '0', dc_mwp: null }).AC, '0 MW'); assert.equal(row('projects', { ac_mw: '0', dc_mwp: null }).DC, '—');
});
test('policy records show their note; targets their value, unit and baseline', () => {
  assert.equal(row('policy', { record_type: 'legislation', note: 'Second reading in March', item_date: '2025-03-01T00:00:00.000Z' }).Note, 'Second reading in March');
  assert.equal(row('policy', { item_date: '2025-03-01T00:00:00.000Z' })['Date or period'], '2025-03-01');
  assert.equal(row('ndc', { target_value: '30', unit: '%', baseline_value: '10', baseline_year: 2010 }).Value, '30 %');
  assert.equal(row('ndc', { target_value: '30', unit: '%', baseline_value: '10', baseline_year: 2010 }).Baseline, '10 % (2010)');
});
test('every kind of dataset has columns, and a kind that accepts a note shows it', () => {
  for (const kind of DATASET_KINDS) { const headers = submissionColumns(kind).map((c) => c.header); assert.ok(headers.length >= 8, kind); if (CSV_HEADERS[kind].includes('note')) assert.ok(headers.includes('Note'), kind); }
});
