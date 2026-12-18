// Phase C.7.1, defect C7-01: disclosure through a change attributable to few organisations. Adversarial matrix
// (docs/qa/c7-disclosure-assurance-matrix.md). Every case releases a first figure, changes the data, and asks for a
// second release; the attacker subtracts. Each case runs under both revision modes: `frozen` (default) and `assessed`.
// Synthetic organisations a…h only.
import { describe, expect, it } from 'vitest';
import { changeOf, decideRelease, ledgerEntry, snapshotOf, type LedgerEntry, type RevisionMode, type Unit } from '../src/services/disclosure';

const BASE = { minRecords: 5, minOrganisations: 3, maxShare: 0.75 };
const MONTHS = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** n sessions of organisation t in month m, value = n (sessions indicator). */
const s = (m: number, t: string, n: number): Unit => ({ m: MONTHS[m - 1]!, t, key: 's', n, value: n });
/** n sessions with `mwh` metered energy (charging-energy indicator: records are sessions, value is MWh). */
const e = (m: number, t: string, n: number, mwh: number): Unit => ({ m: MONTHS[m - 1]!, t, key: 's', n, value: mwh });
/** One monitored site (distinct record) of organisation t generating `mwh` in month m. */
const g = (m: number, t: string, site: string, mwh: number): Unit => ({ m: MONTHS[m - 1]!, t, key: site, n: 1, value: mwh });

function rel(u: Unit[], ledger: LedgerEntry[], mode: RevisionMode, distinctKeys = false, round = Math.round) {
  return decideRelease(u, MONTHS, { policy: { ...BASE, revisions: mode }, distinctKeys, ledger, round });
}
/** Release `before`, then `after`; return the second release and what an attacker learns by subtraction. */
function attack(before: Unit[], after: Unit[], mode: RevisionMode, distinctKeys = false, round = Math.round) {
  const first = rel(before, [], mode, distinctKeys, round);
  expect(first.total.status, 'the first release must be publishable for the attack to matter').toBe('published');
  const second = rel(after, [ledgerEntry(first)], mode, distinctKeys, round);
  const diff = second.total.value == null ? null : round(second.total.value - first.total.value!);
  return { first, second, diff };
}
const sessionsBase = ['a', 'b', 'c'].map((t) => s(10, t, 10));
const four = ['a', 'b', 'c', 'd'].flatMap((t) => [s(10, t, 20), s(11, t, 20)]);

describe.each(['frozen', 'assessed'] as const)('C7-01 adversarial revisions (%s)', (mode) => {
  it('scenario A: 30 → 35 sessions, the whole difference from organisation a, is withheld', () => {
    const { second, diff } = attack(sessionsBase, [...sessionsBase, s(10, 'a', 5)], mode);
    expect(second.status).toBe('withheld_revision');
    expect(diff).toBeNull();
    expect(second.cells.every((c) => c.value === null)).toBe(true);
  });

  it('scenario B: six more sessions from two organisations (others unchanged) are withheld', () => {
    expect(attack(four, [...four, s(10, 'a', 3), s(11, 'b', 3)], mode).second.status).toBe('withheld_revision');
    expect(attack(four, [...four, s(10, 'a', 30), s(11, 'b', 30)], mode).second.status).toBe('withheld_revision'); // large, still two
  });

  it('scenario C: three organisations change but one accounts for nearly all of it', () => {
    expect(attack(four, [...four, s(10, 'a', 18), s(10, 'b', 1), s(10, 'c', 1)], mode).second.status).toBe('withheld_revision');
  });

  it('deletions: one organisation removes sessions (others unchanged)', () => {
    const after = four.map((u) => (u.t === 'a' && u.m === MONTHS[9] ? { ...u, n: 12, value: 12 } : u));
    expect(attack(four, after, mode).second.status).toBe('withheld_revision');
  });

  it('additions and deletions that cancel in the total still cannot leak through a month', () => {
    // a moves 6 sessions from October to November: the year is unchanged, the months are not.
    const after = four.map((u) => (u.t === 'a' ? { ...u, n: u.m === MONTHS[9] ? 14 : 26, value: u.m === MONTHS[9] ? 14 : 26 } : u));
    const { second } = attack(four, after, mode);
    for (const c of second.cells.filter((x) => x.status === 'published')) expect([80]).toContain(c.value); // only unchanged months
    expect(second.cells.find((c) => c.period === '2026-10')!.value).toBeNull();
    expect(second.cells.find((c) => c.period === '2026-11')!.value).toBeNull();
  });

  it('charging energy (MWh): a correction by one organisation without new sessions is withheld', () => {
    const before = ['a', 'b', 'c', 'd'].map((t) => e(10, t, 20, 1.5));
    const after = before.map((u) => (u.t === 'b' ? { ...u, value: 1.9 } : u)); // meter correction, same session count
    const { second, diff } = attack(before, after, mode, false, r3);
    expect(second.status).toBe('withheld_revision');
    expect(diff).toBeNull();
  });

  it('energy generation (distinct sites): one organisation adds sites, or one site is corrected', () => {
    const sites = ['a', 'b', 'c', 'd'].flatMap((t) => [1, 2].map((i) => g(10, t, `${t}${i}`, 10)));
    const plusA = [...sites, ...[3, 4, 5, 6, 7].map((i) => g(10, 'a', `a${i}`, 10))];
    expect(attack(sites, plusA, mode, true, r3).second.status).toBe('withheld_revision');
    const corrected = sites.map((u) => (u.key === 'c1' ? { ...u, value: 14 } : u));
    expect(attack(sites, corrected, mode, true, r3).second.status).toBe('withheld_revision');
    // A site reporting in one more month: distinct sites unchanged, value changed by one organisation.
    expect(attack(sites, [...sites, g(11, 'd', 'd1', 10)], mode, true, r3).second.status).toBe('withheld_revision');
  });

  it('monthly cells: a later month added by two organisations while the earlier months stay as released', () => {
    const before = ['a', 'b', 'c', 'd'].map((t) => s(10, t, 20));
    const after = [...before, s(11, 'a', 10), s(11, 'b', 10)];
    const { second } = attack(before, after, mode);
    // The year changes by 20 from two organisations: withheld as a whole.
    expect(second.status).toBe('withheld_revision');
  });

  it('multiple historical releases: each later release is checked against every earlier one', () => {
    const r1 = rel(four, [], mode);
    // The data return to a state that differs from r1 only by organisation a.
    const v2 = [...four, ...['e', 'f', 'g'].flatMap((t) => [s(10, t, 10), s(11, t, 10)])];
    const r2 = rel(v2, [ledgerEntry(r1)], mode);
    const L = [ledgerEntry(r1), ledgerEntry(r2)];
    const v3 = [...v2, s(10, 'a', 7)]; // differs from r2 (and r1) by a alone
    expect(rel(v3, L, mode).status).toBe('withheld_revision');
  });

  it('a repeat of exactly the released figures is allowed (nothing new is shown)', () => {
    const { second, first } = attack(four, four, mode);
    expect(second.total).toEqual(first.total);
    expect(second.cells).toEqual(first.cells);
  });
});

describe('C7-01: frozen and assessed differ only on broad, balanced changes', () => {
  const broad = [...four, ...['e', 'f', 'g'].flatMap((t) => [s(10, t, 10), s(11, t, 10)])];
  it('frozen withholds any change after the year has been released (default until DEC-C5-01)', () => {
    expect(attack(four, broad, 'frozen').second).toMatchObject({ status: 'withheld_revision', reasons: [expect.stringMatching(/frozen/)] });
  });
  it('assessed releases a change made evenly by three new organisations with enough records', () => {
    const { second, diff } = attack(four, broad, 'assessed');
    expect(second.status).toBe('published');
    expect(diff).toBe(60); // e, f, g: 20 each; no organisation above 75 % of the change
  });
  it('assessed: the hidden months taken together must also be a safe change (complementary)', () => {
    // Three organisations add 2 sessions each to different months; each month's change is small, so each is hidden. The
    // hidden months together would still be a change of three organisations and 6 records: safe, and the year is safe.
    const after = [...four, s(1, 'e', 2), s(2, 'f', 2), s(3, 'g', 2)];
    const { second } = attack(four, after, 'assessed');
    if (second.total.status === 'published') {
      const hidden = second.cells.filter((c) => c.status === 'suppressed').map((c) => c.period);
      const ch = changeOf(snapshotOf(after, false), snapshotOf(four, false), hidden, false, 1e-9);
      expect(ch.organisations === 0 || (ch.organisations >= 3 && ch.records >= 5)).toBe(true);
    }
  });
  it('a pre-C.7 ledger entry (no snapshot) cannot be assessed and is treated as frozen', () => {
    const first = rel(four, [], 'assessed');
    const { snapshot: _s, ...legacy } = ledgerEntry(first);
    expect(rel(broad, [legacy as LedgerEntry], 'assessed').status).toBe('withheld_revision');
  });
  it('the per-organisation snapshot is kept for the ledger only', () => {
    const r = rel(four, [], 'frozen');
    expect(ledgerEntry(r).snapshot).toBeDefined();
    expect(Object.keys(r.snapshot).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('C7-06: linked indicators (sessions and metered energy share their records)', () => {
  it('a later energy release cannot show a session count that differs from the sessions release by one organisation', () => {
    const sess = ['a', 'b', 'c', 'd'].map((t) => s(10, t, 20));
    const L = ledgerEntry(rel(sess, [], 'assessed'));
    const energyAfter = [...['a', 'b', 'c', 'd'].map((t) => e(10, t, 20, 1.2)), e(10, 'a', 3, 0.2)];
    for (const mode of ['frozen', 'assessed'] as const)
      expect(decideRelease(energyAfter, MONTHS, { policy: { ...BASE, revisions: mode }, distinctKeys: false, ledger: [], linked: [L], round: r3 }).status).toBe('withheld_revision');
    // Same records, any energy values: released (records are the shared statistic, MWh is not).
    const energySame = ['a', 'b', 'c', 'd'].map((t) => e(10, t, 20, 1.2));
    expect(decideRelease(energySame, MONTHS, { policy: BASE, distinctKeys: false, ledger: [], linked: [L], round: r3 }).status).toBe('published');
  });
  it('a month hidden in the linked release stays hidden here', () => {
    const sess = [...['a', 'b', 'c'].map((t) => s(10, t, 20)), s(9, 'a', 8), s(9, 'b', 1), s(9, 'c', 1)]; // September dominated by a (80 %)
    const L = ledgerEntry(rel(sess, [], 'frozen'));
    expect(L.hidden).toContain('2026-09');
    const energy = [...['a', 'b', 'c'].map((t) => e(10, t, 20, 2)), e(9, 'a', 8, 0.1), e(9, 'b', 1, 0.1), e(9, 'c', 1, 0.1)]; // not dominated by MWh
    const r = decideRelease(energy, MONTHS, { policy: BASE, distinctKeys: false, ledger: [], linked: [L], round: r3 });
    expect(r.cells.find((c) => c.period === '2026-09')!.value).toBeNull();
  });
});
