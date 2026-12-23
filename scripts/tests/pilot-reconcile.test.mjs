// C.10.8: the fourteen-day comparison. It must never make a day look better than the two files say, and never explain one by itself.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { COLUMNS, midnight, parseCsv, reconcile, record, sentence } from '../pilot-reconcile.mjs';

const zone = 'America/Grenada', from = '2026-11-02';
const day = (i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
/** 14 days of 96 intervals, 100 kWh each; `change` edits one interval. */
const tropos = (change = (r) => r, z = zone) => Array.from({ length: 14 }, (_, d) => { const a = midnight(day(d), z), b = midnight(day(d + 1), z); return Array.from({ length: (b - a) / 900_000 }, (_, i) => change({ interval_start_utc: new Date(a + i * 900_000).toISOString(), generation_kwh: String(100 / 96), quality: 'good' }, d, i)); }).flat().filter(Boolean);
const reference = (kwh = () => '100') => Array.from({ length: 14 }, (_, i) => ({ local_date: day(i), kwh: kwh(i) }));
const go = (o = {}) => reconcile({ tropos: tropos(), reference: reference(), zone, from, ...o });

test('fourteen good days meet the criterion; the limit of 2 % itself is inside', () => {
  const r = go(); assert.equal(r.within, 14); assert.equal(r.met, true); assert.match(sentence(r), /^14 of 14 days within 2 % \(12 needed\), 0 explained, 0 open: the criterion is met; people decide/);
  assert.equal(go({ reference: reference(() => '98.03921569') }).within, 14); assert.equal(go({ reference: reference(() => '97.9') }).within, 0);
});
test('two days may differ, but only when a person has written why and who', () => {
  const ref = reference((i) => (i === 3 || i === 9 ? '80' : '100')), e = (i, reviewer = 'engineer') => ({ local_date: day(i), explanation: 'SYNTHETIC portal was away', reviewer });
  assert.equal(go({ reference: ref }).met, false); assert.equal(go({ reference: ref, explanations: [e(3), e(9)] }).met, true);
  assert.equal(go({ reference: ref, explanations: [e(3), e(9, '')] }).met, false); // nobody signed
  const three = go({ reference: reference((i) => (i < 3 ? '80' : '100')), explanations: [e(0), e(1), e(2)] }); assert.equal(three.open, 0); assert.equal(three.met, false); // explained, and still too many
});
test('missing readings stay missing: no figure is filled in, and the number of gaps is said', () => {
  const r = go({ tropos: tropos((x, d, i) => (d === 2 ? null : d === 4 && i < 20 ? { ...x, generation_kwh: '', quality: 'missing' } : x)) });
  assert.deepEqual([r.rows[2].own, r.rows[2].pct, r.rows[2].within], [null, null, null]); assert.match(r.rows[2].status, /^OPEN: not comparable/); assert.deepEqual(r.rows[4].notes, ['20 of 96 intervals missing in Tropos']); assert.equal(r.rows[4].within, false);
  const n = go({ reference: reference((i) => (i === 1 ? '' : '100')) }); assert.deepEqual(n.rows[1].notes, ['no value in the reference']); assert.equal(n.rows[1].diff, null);
  assert.equal(go({ reference: reference((i) => (i === 1 ? '0' : '100')) }).rows[1].pct, null); // no percentage of nothing
});
test('a day boundary in another time zone is noticed, not corrected', () => {
  // The portal cuts its days at midnight UTC: what is generated in the last four hours of a local day is in its next day.
  const own = (d) => 100 + (d % 2 ? 30 : -30), r = go({ tropos: tropos((x, d) => ({ ...x, generation_kwh: String(own(d) / 96) })), reference: reference(() => '100') });
  assert.match(r.rows[0].notes.join(), /day boundary or the time zone/); assert.equal(r.met, false);
});
test('days have 92 or 100 intervals when the clocks change', () => {
  const z = 'America/New_York', r = reconcile({ tropos: [], reference: [], zone: z, from: '2026-10-31', days: 3 }); assert.deepEqual(r.rows.map((x) => x.expected), [96, 100, 96]);
  assert.deepEqual(reconcile({ tropos: [], reference: [], zone: z, from: '2026-03-07', days: 3 }).rows.map((x) => x.expected), [96, 92, 96]);
});
test('the same interval twice is counted once and said', () => { const t = tropos(); const r = go({ tropos: [...t, t[5]] }); assert.equal(r.rows[0].twice, 1); assert.equal(Math.round(r.rows[0].own), 100); assert.equal(r.met, false); assert.match(sentence(r), /duplicate intervals present/); });
test('files that cannot be compared are refused', () => {
  assert.throws(() => go({ reference: reference(() => '1,5') }), /with a point for decimals/); assert.throws(() => go({ reference: [...reference(), { local_date: day(0), kwh: '1' }] }), /twice/);
  assert.throws(() => go({ reference: [{ when: 'x' }] }), /local_date and kwh/); assert.throws(() => go({ tropos: [{ interval_start_utc: 'x' }] }), /is it the export/);
});
test('the record has the columns of the template, says when it is synthetic, and holds no formula', () => {
  const template = readFileSync('docs/pilot/fourteen-day-reconciliation-template.csv', 'utf8').trim().split('\n').at(-1); assert.equal(COLUMNS.join(','), template);
  const text = record(go({ tropos: tropos((x) => ({ ...x, quality: 'simulated' })), explanations: [{ local_date: day(0), explanation: '=HYPERLINK("http://x")', reviewer: 'engineer' }] }), { site: 'esite_x', name: 'Roof, "north"', source: 'portal', zone });
  assert.match(text, /^# .*criterion is met/); assert.match(text, /# SYNTHETIC: .*validates no real installation/); assert.match(text, /"'=HYPERLINK\(""http:\/\/x""\)"/); assert.equal(parseCsv(text).length, 14); assert.equal(parseCsv(text)[0].site_name, 'Roof, "north"');
});

test('invalid evidence and nonsensical comparison settings cannot produce a pass', () => {
  for (const days of [0, -1, 0.5, NaN, Infinity, 367]) assert.throws(() => go({ days }), /days must/);
  for (const tolerance of [-1, NaN, Infinity]) assert.throws(() => go({ tolerance }), /tolerance must/);
  for (const generation_kwh of ['0x64', 'NaN', 'Infinity', '-1', '1,5', undefined, '9'.repeat(400)]) assert.throws(() => go({ tropos: [{ ...tropos()[0], generation_kwh }] }), /finite number/);
  assert.throws(() => go({ tropos: [{ ...tropos()[0], quality: 'unknown' }] }), /unknown quality/);
  assert.throws(() => go({ tropos: [{ ...tropos()[0], interval_start_utc: '2026-11-02T04:00:00.0001Z' }] }), /unreadable interval/);
  assert.throws(() => go({ tropos: [{ ...tropos()[0], interval_start_utc: '2026-11-31T04:00:00Z' }] }), /unreadable interval/);
  assert.throws(() => go({ reference: reference(() => '9'.repeat(400)) }), /finite number/);
  assert.match(sentence(go({ days: 1 })), /EXPLORATORY.*not the agreed fourteen-day pilot criterion/);
  assert.match(sentence(go({ tolerance: 50 })), /EXPLORATORY/);
  assert.equal(go({ reference: reference((i) => i === 0 ? '80' : '100'), explanations: [{ local_date: day(0), explanation: ' ', reviewer: ' ' }] }).met, false);
});
test('malformed CSV does not silently change a reference number', () => {
  for (const row of ['2026-11-02,1,5', '2026-11-02,1"2"', '2026-11-02,"1', '2026-11-02']) assert.throws(() => parseCsv('local_date,kwh\n' + row), /CSV/);
  assert.throws(() => parseCsv('local_date,kwh,kwh\n2026-11-02,1,2'), /duplicate CSV header/);
  assert.deepEqual(parseCsv('# note with "quotes"\r\nlocal_date,kwh,notes\r\n2026-11-02,1.5,"a, ""b""\r\nc"\r\n'), [{ local_date: '2026-11-02', kwh: '1.5', notes: 'a, "b"\r\nc' }]);
});
test('C.10.8A: a record that a spreadsheet has saved again is still read; an explanation is never lost without a word', () => {
  const signed = (r) => ({ explanation: 'SYNTHETIC portal was away', reviewer: 'engineer', ...r }), ref = reference((i) => (i === 3 ? '80' : '100'));
  assert.deepEqual(parseCsv('"# Tropos Energy: a comparison, with a comma",,\r\n# SYNTHETIC,,\r\nlocal_date,explanation,reviewer\r\n2026-11-02,late\r\n'), [{ local_date: '2026-11-02', explanation: 'late', reviewer: '' }]);
  assert.throws(() => go({ reference: ref, explanations: [signed({ local_date: '11/5/2026' })] }), /explanations: "11\/5\/2026" is not a date \(YYYY-MM-DD\)/);
  assert.throws(() => go({ reference: ref, explanations: [signed({ local_date: day(3) }), signed({ local_date: day(3), reviewer: 'someone else' })] }), /explanations: 2026-11-05 twice/);
  assert.throws(() => go({ reference: ref, explanations: [{ date: day(3), explanation: 'x' }] }), /need the columns local_date, explanation and reviewer/);
});
test('C.10.8A: the generation keeps its own quality where it differs from that of the row', () => {
  const own = (q) => go({ tropos: tropos((r) => ({ ...r, quality: 'good', channel_provenance: `consumption=reported/good/csv_import generation=reported/${q}/vendor` })) });
  assert.equal(own('good').met, true); assert.equal(own('suspect').met, false); assert.equal(own('suspect').rows[0].received, 0); assert.ok(own('simulated').simulated > 0);
});
