// Phase 6.4 §6: console periods are local (Grenada, UTC-4), not UTC.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consolePeriods, localDayOf } from '../src/model/periods';

test('just before local midnight: still the local day, month, quarter and year', () => {
  // 23:30 on 31 Dec 2026 in Grenada = 03:30 on 1 Jan 2027 UTC
  const p = consolePeriods(new Date('2027-01-01T03:30:00Z'));
  assert.deepEqual(p, { today: '2026-12-31', monthStart: '2026-12-01', quarterStart: '2026-10-01', yearStart: '2026-01-01', previousYearStart: '2025-01-01', timeZone: 'America/Grenada' });
  // month-end: 21:00 on 31 March local is 1 April UTC
  assert.equal(consolePeriods(new Date('2027-04-01T01:00:00Z')).monthStart, '2027-03-01');
  assert.equal(consolePeriods(new Date('2027-04-01T01:00:00Z')).quarterStart, '2027-01-01');
  // just after local midnight
  assert.equal(consolePeriods(new Date('2027-01-01T04:30:00Z')).yearStart, '2027-01-01');
  // another territory's zone
  assert.equal(consolePeriods(new Date('2027-01-01T04:30:00Z'), 'America/Jamaica').today, '2026-12-31');
});

test('the local day of an instant, and of none', () => {
  assert.equal(localDayOf('2027-01-01T03:30:00Z'), '2026-12-31');
  assert.equal(localDayOf(null), '');
});

test('Phase 6.6: the display zone follows the selected organisation (another regional zone)', async () => {
  const { setDisplayZone, getDisplayZone, hm, dayHm } = await import('../src/model/format');
  try {
    setDisplayZone('America/Jamaica');                                     // UTC−5
    assert.equal(getDisplayZone(), 'America/Jamaica');
    assert.equal(hm('2027-01-01T04:30:00Z'), '23:30');                       // 23:30 on 31 Dec in Jamaica
    assert.match(dayHm('2027-01-01T04:30:00Z'), /31 Dec/);
    assert.equal(consolePeriods(new Date('2027-01-01T04:30:00Z')).yearStart, '2026-01-01');
    setDisplayZone('Not/AZone');                                           // an invalid zone falls back to Grenada
    assert.equal(getDisplayZone(), 'America/Grenada');
    assert.equal(hm('2027-01-01T04:30:00Z'), '00:30');
  } finally { setDisplayZone(null); }
});
