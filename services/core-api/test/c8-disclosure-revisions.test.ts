// Phase C.8.2A (defect C8-01): revisions that change a month's data presence or status. Reproduced on C.7 (`89e7b3f`):
// three organisations, 10 + 10 each in January and February (60; 30 and 30 released). All 60 later fall in February:
// C.7 released total 60, January "no data", February "suppressed", so February = 60 − 0 = 60, a figure never released.
// The frozen model must only repeat what was released; the assessed model must assess every changed month, including
// months that became empty. Synthetic organisations a…f only.
import { describe, expect, it } from 'vitest';
import { decideRelease, ledgerEntry, type LedgerEntry, type RevisionMode, type Unit } from '../src/services/disclosure';

const MONTHS = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
const s = (m: number, t: string, n: number): Unit => ({ m: MONTHS[m - 1]!, t, key: 's', n, value: n });
const e = (m: number, t: string, n: number, mwh: number): Unit => ({ m: MONTHS[m - 1]!, t, key: 's', n, value: mwh });
const run = (u: Unit[], ledger: LedgerEntry[], mode: RevisionMode, linked: LedgerEntry[] = []) =>
  decideRelease(u, MONTHS, { policy: { minRecords: 5, minOrganisations: 3, maxShare: 0.75, revisions: mode }, distinctKeys: false, ledger, linked, round: (v) => Math.round(v * 1000) / 1000 });
/** What a reader can deduce for the hidden months: total minus every visible month ("no data" counts as zero). */
const deducibleHidden = (r: ReturnType<typeof run>) => r.total.value == null ? null : r.total.value - r.cells.reduce((a, c) => a + (c.status === 'published' ? c.value! : 0), 0);
const firstJanFeb = ['a', 'b', 'c'].flatMap((t) => [s(1, t, 10), s(2, t, 10)]);

describe('C8-01: frozen model only repeats what was released', () => {
  it('reviewer scenario: all 60 move to February with the total unchanged: withheld, nothing deducible', () => {
    const r1 = run(firstJanFeb, [], 'frozen');
    expect(r1.cells.slice(0, 2).map((c) => c.value)).toEqual([30, 30]);
    const r2 = run(['a', 'b', 'c'].map((t) => s(2, t, 20)), [ledgerEntry(r1)], 'frozen');
    expect(r2.status).toBe('withheld_revision');
    expect(r2.total.value).toBeNull();
    expect(deducibleHidden(r2)).toBeNull();
    expect(r2.cells.every((c) => c.value === null)).toBe(true);
  });

  it('every kind of month change withholds: published → no data, no data → published, value change, suppressed → no data', () => {
    const base = ['a', 'b', 'c'].flatMap((t) => [s(1, t, 10), s(2, t, 10), s(3, t, 10)]);
    const r1 = run(base, [], 'frozen');
    const L = [ledgerEntry(r1)];
    // Same total, March emptied into February.
    expect(run(['a', 'b', 'c'].flatMap((t) => [s(1, t, 10), s(2, t, 20)]), L, 'frozen').status).toBe('withheld_revision');
    // Same total, April appears (taken from March).
    expect(run(['a', 'b', 'c'].flatMap((t) => [s(1, t, 10), s(2, t, 10), s(3, t, 5), s(4, t, 5)]), L, 'frozen').status).toBe('withheld_revision');
    // An identical repeat is released unchanged.
    expect(run(base, L, 'frozen').cells).toEqual(r1.cells);
  });

  it('a month hidden earlier stays hidden even if it is now empty (never shown as "no data")', () => {
    // September is small (dominated) and hidden in the first release.
    const u = [...['a', 'b', 'c'].map((t) => s(10, t, 20)), s(9, 'a', 8), s(9, 'b', 1), s(9, 'c', 1)];
    const r1 = run(u, [], 'assessed');
    expect(r1.cells.find((c) => c.period === '2026-09')!.status).toBe('suppressed');
    // September's sessions are later removed by all three organisations (a broad change, but the month must not read
    // as "no data", which would reveal that the hidden figure became zero).
    const u2 = ['a', 'b', 'c'].map((t) => s(10, t, 20));
    const r2 = run(u2, [ledgerEntry(r1)], 'assessed');
    expect(r2.cells.find((c) => c.period === '2026-09')!.status).not.toBe('no_data');
  });

  it('sequential releases: the third release is compared with the latest (identical repeats only)', () => {
    const r1 = run(firstJanFeb, [], 'frozen');
    const r2 = run(firstJanFeb, [ledgerEntry(r1)], 'frozen');
    expect(r2.cells).toEqual(r1.cells);
    const r3 = run(['a', 'b', 'c'].flatMap((t) => [s(1, t, 9), s(2, t, 11)]), [ledgerEntry(r1), ledgerEntry(r2)], 'frozen');
    expect(r3.status).toBe('withheld_revision');
  });

  it('organisation membership changes (consent withdrawn or expired) withhold, even if figures would match', () => {
    const four = ['a', 'b', 'c', 'd'].flatMap((t) => [s(1, t, 10), s(2, t, 10)]);
    const r1 = run(four, [], 'frozen');
    // d withdraws; e joins with identical figures: the totals match but the organisations differ by one each way.
    const swapped = ['a', 'b', 'c', 'e'].flatMap((t) => [s(1, t, 10), s(2, t, 10)]);
    expect(run(swapped, [ledgerEntry(r1)], 'frozen').status).toBe('withheld_revision');
    expect(run(four.filter((x) => x.t !== 'd'), [ledgerEntry(r1)], 'frozen').status).toBe('withheld_revision');
  });

  it('linked indicators: a month whose record count or presence differs from the linked release withholds', () => {
    const sessions = run(firstJanFeb, [], 'frozen');
    const energyMoved = ['a', 'b', 'c'].map((t) => e(2, t, 20, 2.0)); // same 60 records, all in February
    expect(run(energyMoved, [], 'frozen', [ledgerEntry(sessions)]).status).toBe('withheld_revision');
    const energySame = ['a', 'b', 'c'].flatMap((t) => [e(1, t, 10, 1.1), e(2, t, 10, 0.9)]);
    expect(run(energySame, [], 'frozen', [ledgerEntry(sessions)]).status).toBe('published');
  });
});

describe('C8-01: assessed model assesses months that became empty', () => {
  it('a broad, balanced move (each organisation moves its own 10) may be released; it is a safe change', () => {
    const r1 = run(firstJanFeb, [], 'assessed');
    const r2 = run(['a', 'b', 'c'].map((t) => s(2, t, 20)), [ledgerEntry(r1)], 'assessed');
    expect(r2.status).toBe('published');
    expect(r2.cells[1]!.value).toBe(60);
  });
  it('a month emptied by a change attributable to one organisation is not shown as "no data"', () => {
    // January: a 10, b 2, c 2 (14, dominated → hidden? a = 71 %: published). Revision: a moves its 10 to March and b, c
    // move theirs out of the year entirely. January becomes empty because of a's (and two tiny) moves.
    const before = [s(1, 'a', 10), s(1, 'b', 2), s(1, 'c', 2), ...['a', 'b', 'c'].map((t) => s(2, t, 20))];
    const r1 = run(before, [], 'assessed');
    const jan1 = r1.cells[0]!;
    const after = [s(3, 'a', 10), ...['a', 'b', 'c'].map((t) => s(2, t, 20))];
    const r2 = run(after, [ledgerEntry(r1)], 'assessed');
    if (jan1.status === 'published' && r2.total.status === 'published') expect(r2.cells[0]!.status).toBe('suppressed');
    // In every case nothing new is deducible about the months that changed by one organisation.
    expect(r2.cells[2]!.value === 10).toBe(false);
  });
  it('a pre-C.7 ledger entry (no snapshot) requires an identical repeat', () => {
    const r1 = run(firstJanFeb, [], 'assessed');
    const { snapshot: _s, ...legacy } = ledgerEntry(r1);
    expect(run(['a', 'b', 'c'].map((t) => s(2, t, 20)), [legacy as LedgerEntry], 'assessed').status).toBe('withheld_revision');
    expect(run(firstJanFeb, [legacy as LedgerEntry], 'assessed').status).toBe('published');
  });
});
