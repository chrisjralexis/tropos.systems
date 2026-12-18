// C.6.0: the disclosure-control rules on their own (pure; no database).
import { describe, expect, it } from 'vitest';
import { decideRelease, ledgerEntry, type Unit } from '../src/services/disclosure';

const P = { minRecords: 5, minOrganisations: 3, maxShare: 0.75 };
const MONTHS = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
const round = (v: number) => Math.round(v * 1000) / 1000;
/** Sessions: `n` sessions of organisation t in month m (value = n). */
const s = (m: number, t: string, n: number): Unit => ({ m: MONTHS[m - 1]!, t, key: 's', n, value: n });
const run = (u: Unit[], ledger = [] as ReturnType<typeof ledgerEntry>[], distinctKeys = false) => decideRelease(u, MONTHS, { policy: P, distinctKeys, ledger, round });
const runA = (u: Unit[], ledger = [] as ReturnType<typeof ledgerEntry>[], distinctKeys = false) => decideRelease(u, MONTHS, { policy: { ...P, revisions: 'assessed' }, distinctKeys, ledger, round });
const shown = (r: ReturnType<typeof run>) => r.cells.filter((c) => c.value != null).reduce((a, c) => a + c.value!, 0);

describe('disclosure control (C.6.0)', () => {
  it('defect A: one site reporting in several months is one contributor to the year', () => {
    // Four sites, each reporting in two months (8 site-months), three organisations.
    const u: Unit[] = ['a1', 'a2', 'b1', 'c1'].flatMap((k) => [10, 11].map((m) => ({ m: MONTHS[m - 1]!, t: k[0]!, key: k, n: 1, value: 9 })));
    const r = run(u, [], true);
    expect(r.status).toBe('suppressed');
    expect(r.total.value).toBeNull();
    expect(r.cells.every((c) => c.value === null)).toBe(true);
    // With a fifth distinct site the year is released; months (4–5 sites each) stay hidden as a group.
    const r5 = run([...u, { m: MONTHS[9]!, t: 'c', key: 'c2', n: 1, value: 9 }], [], true);
    expect(r5.total).toMatchObject({ records: 5, status: 'published' });
  });

  it('defect C (reviewer numbers): annual 420 with a hidden month of 4 is not recoverable inside or across releases', () => {
    // 4 in August (hidden), 62 in September, the rest visible: 420 in all.
    const u = [s(8, 'a', 2), s(8, 'b', 2), s(9, 'a', 30), s(9, 'b', 20), s(9, 'c', 12),
      s(10, 'a', 60), s(10, 'b', 50), s(10, 'c', 40), s(11, 'a', 80), s(11, 'b', 70), s(11, 'c', 54)];
    const r = run(u);
    expect(r.total.value).toBe(420);
    const hidden = r.cells.filter((c) => c.status === 'suppressed').map((c) => c.period);
    expect(hidden).toContain('2026-08');
    expect(hidden.length).toBeGreaterThanOrEqual(2); // complementary suppression
    expect(r.total.value! - shown(r)).toBeGreaterThanOrEqual(P.minRecords); // what remains hidden is not a small group
    // A later release of the same year (one more organisation's worth of nothing changed) keeps August hidden (sticky).
    const r2 = run(u, [ledgerEntry(r)]);
    expect(r2.cells.find((c) => c.period === '2026-08')!.value).toBeNull();
    expect(r2.cells.filter((c) => c.status === 'suppressed').map((c) => c.period)).toEqual(expect.arrayContaining(hidden));
  });

  it('complementary suppression continues until the hidden months together are safe', () => {
    // Two small months (1 and 2 sessions) hidden together are still small (3): a third month must be hidden.
    const u = [s(1, 'a', 1), s(2, 'b', 2), s(3, 'a', 3), s(3, 'b', 3), s(3, 'c', 3), s(4, 'a', 40), s(4, 'b', 40), s(4, 'c', 40)];
    const r = run(u);
    expect(r.cells.filter((c) => c.status === 'suppressed').map((c) => c.period)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(r.total.value! - shown(r)).toBeGreaterThanOrEqual(5);
  });

  it('minimum organisations and dominance', () => {
    expect(run([s(10, 'a', 50), s(10, 'b', 50)]).status).toBe('suppressed'); // two organisations
    expect(run([s(10, 'a', 90), s(10, 'b', 5), s(10, 'c', 5)]).status).toBe('suppressed'); // one has 90%
    expect(run([s(10, 'a', 40), s(10, 'b', 30), s(10, 'c', 30)]).status).toBe('published');
    // A month dominated by one organisation is hidden even when the year is fine (and a complement is hidden with it).
    const r = run([s(9, 'a', 40), s(9, 'b', 2), s(9, 'c', 2), s(10, 'a', 30), s(10, 'b', 30), s(10, 'c', 30), s(11, 'a', 30), s(11, 'b', 30), s(11, 'c', 30)]);
    expect(r.cells.find((c) => c.period === '2026-09')!.status).toBe('suppressed');
  });

  it('revisions: a change of one or two organisations, or of a few records in the total, withholds everything', () => {
    const base = ['a', 'b', 'c', 'd'].flatMap((t) => [s(10, t, 20), s(11, t, 20)]);
    const first = run(base);
    expect(first.status).toBe('published');
    const L = [ledgerEntry(first)];
    // Organisation d leaves: comparing the two releases would give d's figure.
    expect(run(base.filter((x) => x.t !== 'd'), L).status).toBe('withheld_revision');
    // One organisation joins.
    expect(run([...base, s(10, 'e', 30), s(11, 'e', 30)], L).status).toBe('withheld_revision');
    // Two late sessions: the total moves by 2.
    expect(run([...base, s(11, 'a', 2)], L).status).toBe('withheld_revision');
    // C.7.1 (C7-01): C.6 released this one: six new sessions, but all from two organisations. Now withheld in both modes.
    expect(run([...base, s(10, 'a', 3), s(11, 'b', 3)], L).status).toBe('withheld_revision');
    expect(runA([...base, s(10, 'a', 3), s(11, 'b', 3)], L).status).toBe('withheld_revision');
    // Frozen (default): even a large, broad change is withheld once the year has been released; a repeat is not.
    expect(run([...base, ...['e', 'f', 'g'].flatMap((t) => [s(10, t, 10), s(11, t, 10)])], L).status).toBe('withheld_revision');
    expect(run(base, L)).toMatchObject({ status: 'published', total: first.total });
    // Assessed: three organisations joining at once, evenly, is a safe change.
    expect(runA([...base, ...['e', 'f', 'g'].flatMap((t) => [s(10, t, 10), s(11, t, 10)])], L).status).toBe('published');
  });

  it('no data and nothing to release are distinct, and nothing is zero-filled', () => {
    expect(run([]).status).toBe('no_data');
    expect(run([]).total.value).toBeNull();
    expect(run([s(3, 'a', 4)]).cells.find((c) => c.period === '2026-01')).toEqual({ period: '2026-01', value: null, records: null, status: 'no_data' });
  });
});
