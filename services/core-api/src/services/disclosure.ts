// Disclosure control for cross-product contributions (Phase C.6.0, revision control rebuilt in C.7.1). Pure: no database
// access, so every rule is unit tested on its own. Methodology, limits and open policy decisions:
// docs/75-cross-product-reporting.md §4.
//
// The unit of release is a fixed grid: one calendar year of one indicator for one jurisdiction, with a monthly breakdown.
// Every figure ever shown for that grid (preview or submission) is recorded in a release ledger, and each new release is
// checked against all earlier ones, because a figure is disclosed to its readers whether or not it is later accepted.
//
// Rules, in order (fail closed: when safety cannot be established, nothing is released):
//  1. Contributors are counted over the whole cell: a site that reports in eight months is one contributor to the year
//     (C.6.0 defect A), and sessions are counted once each.
//  2. Primary suppression of a cell (or the year): fewer than minRecords records, fewer than minOrganisations
//     organisations, or one organisation above maxShare of the value (dominance).
//  3. A small year suppresses everything.
//  4. Sticky suppression: a month hidden in any earlier release of the same grid stays hidden.
//  5. Revisions (C.7.1, defect C7-01). Two figures released for the same grid can be subtracted, so the DIFFERENCE is
//     itself a release. C.6 tested only the overall organisation set and the size of the record change, which let a
//     change made by one or two organisations through (30 → 35 sessions, all from one organisation). Now:
//       • `frozen` (the default until the methodology is approved): once a year has been released, a later release may
//         only repeat figures already shown. Anything that would show a different figure is withheld as a whole.
//       • `assessed`: the change is treated as a cell of its own. Using a per-organisation snapshot kept (never shown)
//         in the ledger, every changed figure — the year, each month shown, and the hidden months taken together — must
//         have its change made by at least minOrganisations organisations and minRecords changed records, with no
//         organisation above maxShare of the change (absolute changes, so additions, deletions and corrections all
//         count). A change in the year that fails withholds everything; a month whose change fails is hidden. An
//         earlier release without a snapshot (recorded before C.7) cannot be assessed: it is treated as frozen.
//     In both modes, an organisation set that differs from an earlier release by 1..minOrganisations-1 is withheld.
//  6. Complementary suppression, repeated until stable: the hidden months taken together must not themselves be small,
//     and (in `assessed` mode) their combined change since every earlier release must be safe; otherwise the smallest
//     visible month is hidden too.

export type RevisionMode = 'frozen' | 'assessed';
export interface DisclosurePolicy { minRecords: number; minOrganisations: number; maxShare: number; revisions?: RevisionMode }
/** One aggregate row: a month, an organisation, and a record key (a site id, or a session batch key). `n` records. */
export interface Unit { m: string; t: string; key: string; n: number; value: number }
/** Per organisation and month: records, value and (for distinct-record indicators) the record keys. Ledger-only. */
export type Snapshot = Record<string, Record<string, { n: number; value: number; keys?: string[] }>>;
export interface LedgerEntry { orgs: string[]; total: { records: number; value: number } | null; cells: { period: string; records: number; value: number }[]; hidden: string[]; snapshot?: Snapshot }
export interface Cell { period: string; value: number | null; records: number | null; status: 'published' | 'suppressed' | 'no_data' }
export type ReleaseStatus = 'published' | 'partly_suppressed' | 'suppressed' | 'no_data' | 'withheld_revision';
export interface Release { status: ReleaseStatus; total: Cell & { organisations: number | null }; cells: Cell[]; reasons: string[]; orgs: string[]; snapshot: Snapshot }

interface Group { period: string; records: number; value: number; orgs: number; maxShare: number }

/** `distinctKeys`: records are distinct keys (sites) rather than a sum of `n` (sessions). */
export function group(units: Unit[], period: string, distinctKeys: boolean): Group {
  const records = distinctKeys ? new Set(units.map((u) => u.key)).size : units.reduce((s, u) => s + u.n, 0);
  const value = units.reduce((s, u) => s + u.value, 0);
  const byOrg = new Map<string, number>();
  for (const u of units) byOrg.set(u.t, (byOrg.get(u.t) ?? 0) + (value > 0 ? u.value : u.n));
  const denom = value > 0 ? value : units.reduce((s, u) => s + u.n, 0);
  const maxShare = denom > 0 ? Math.max(...byOrg.values()) / denom : 0;
  return { period, records, value, orgs: byOrg.size, maxShare };
}

const isSmall = (g: Group, p: DisclosurePolicy) => g.records > 0 && (g.records < p.minRecords || g.orgs < p.minOrganisations || g.maxShare > p.maxShare);

export function snapshotOf(units: Unit[], distinctKeys: boolean): Snapshot {
  const s: Snapshot = {};
  for (const u of units) {
    const c = ((s[u.t] ??= {})[u.m] ??= { n: 0, value: 0, ...(distinctKeys ? { keys: [] } : {}) });
    c.n += u.n; c.value += u.value;
    if (distinctKeys && !c.keys!.includes(u.key)) c.keys!.push(u.key);
  }
  return s;
}

/** The change between two snapshots over a set of months, as a cell of its own. A record that changed value without
 *  the record count changing (a correction) counts as one changed record. */
export function changeOf(now: Snapshot, then: Snapshot, months: string[], distinctKeys: boolean, eps: number, recordsOnly = false) {
  const orgs = new Set([...Object.keys(now), ...Object.keys(then)]);
  let records = 0, value = 0, changed = 0, maxRec = 0, maxVal = 0;
  for (const t of orgs) {
    let dn: number, dv = 0;
    if (distinctKeys) {
      const a = new Set(months.flatMap((m) => now[t]?.[m]?.keys ?? [])), b = new Set(months.flatMap((m) => then[t]?.[m]?.keys ?? []));
      dn = [...a].filter((k) => !b.has(k)).length + [...b].filter((k) => !a.has(k)).length;
    } else dn = Math.abs(months.reduce((s, m) => s + (now[t]?.[m]?.n ?? 0) - (then[t]?.[m]?.n ?? 0), 0));
    dv = Math.abs(months.reduce((s, m) => s + (now[t]?.[m]?.value ?? 0) - (then[t]?.[m]?.value ?? 0), 0));
    if (dv <= eps || recordsOnly) dv = 0;
    if (dn === 0 && dv === 0) continue;
    const r = Math.max(dn, 1);
    changed++; records += r; value += dv; maxRec = Math.max(maxRec, r); maxVal = Math.max(maxVal, dv);
  }
  return { organisations: changed, records, value, maxShare: Math.max(records ? maxRec / records : 0, value ? maxVal / value : 0) };
}
const changeSafe = (ch: ReturnType<typeof changeOf>, p: DisclosurePolicy) =>
  ch.organisations === 0 || (ch.organisations >= p.minOrganisations && ch.records >= p.minRecords && ch.maxShare <= p.maxShare);

/** `linked`: releases of OTHER indicators over the same records (charging sessions and their metered energy). Their
 *  record counts are the same statistic, so they constrain this release on records, organisations and hidden months
 *  (C.7.1, C7-06: linked indicators). */
export function decideRelease(units: Unit[], months: string[], o: { policy: DisclosurePolicy; distinctKeys: boolean; ledger: LedgerEntry[]; linked?: LedgerEntry[]; round: (v: number) => number }): Release {
  const P = o.policy, mode: RevisionMode = P.revisions ?? 'frozen';
  const eps = 1e-9; // any change counts, even one that rounding would hide
  const orgs = [...new Set(units.filter((u) => u.n > 0).map((u) => u.t))].sort();
  const snapshot = snapshotOf(units, o.distinctKeys);
  const year = group(units, 'total', o.distinctKeys);
  const months0 = months.map((m) => group(units.filter((u) => u.m === m), m, o.distinctKeys));
  const reasons: string[] = [];
  // C.8 (C8-01): a month hidden in any earlier release never reads as "no data", even in a withheld response.
  const wasHidden = new Set([...o.ledger, ...(o.linked ?? [])].flatMap((L) => L.hidden));
  const nothing = (status: ReleaseStatus, why?: string): Release => {
    if (why) reasons.push(why);
    return { status, orgs, reasons, snapshot, total: { period: 'total', value: null, records: null, status: year.records ? 'suppressed' : 'no_data', organisations: null },
      cells: months0.map((g) => ({ period: g.period, value: null, records: null, status: g.records || wasHidden.has(g.period) ? 'suppressed' as const : 'no_data' as const })) };
  };
  if (year.records === 0) return nothing('no_data');
  if (isSmall(year, P)) return nothing('suppressed', 'the year is below the disclosure thresholds (records, organisations or dominance)');

  const linked = o.linked ?? [];
  const earlier = o.ledger.filter((L) => L.total); // only releases that showed figures constrain this one
  const earlierLinked = linked.filter((L) => L.total);
  for (const L of [...o.ledger, ...linked]) {
    const added = orgs.filter((t) => !L.orgs.includes(t)).length, removed = L.orgs.filter((t) => !orgs.includes(t)).length;
    if ((added > 0 && added < P.minOrganisations) || (removed > 0 && removed < P.minOrganisations))
      return nothing('withheld_revision', `the organisations differ from an earlier release of this year by fewer than ${P.minOrganisations}; comparing the two would isolate them`);
  }
  const yearValue = o.round(year.value);
  const frozenAgainst = (L: LedgerEntry) => mode === 'frozen' || !L.snapshot;
  for (const L of earlier) {
    const same = yearValue === L.total!.value && year.records === L.total!.records;
    if (same) continue;
    if (frozenAgainst(L)) return nothing('withheld_revision', 'figures for this year were already released and would now differ; under the frozen-release model (the default until the methodology is approved, DEC-C5-01) revised figures are withheld');
    if (!changeSafe(changeOf(snapshot, L.snapshot!, months, o.distinctKeys, eps), P))
      return nothing('withheld_revision', `the change since an earlier release of this year involves fewer than ${P.minOrganisations} organisations or ${P.minRecords} records, or is dominated by one organisation; comparing the two releases would isolate it`);
  }

  for (const L of earlierLinked) {
    if (year.records === L.total!.records) continue;
    if (frozenAgainst(L)) return nothing('withheld_revision', 'a linked indicator over the same records was released with a different record count; under the frozen-release model the difference is withheld');
    if (!changeSafe(changeOf(snapshot, L.snapshot!, months, o.distinctKeys, eps, true), P))
      return nothing('withheld_revision', 'the record count differs from a linked indicator\'s release by a change attributable to few organisations');
  }

  const hidden = new Set<string>();
  for (const g of months0) if (isSmall(g, P)) hidden.add(g.period); // 2. primary
  // 4. sticky. C.8 (C8-01): a month hidden earlier stays hidden even when it now has no data: showing it as "no data"
  // would itself reveal the earlier hidden figure's change to zero.
  for (const L of [...o.ledger, ...linked]) for (const m of L.hidden) if (months.includes(m)) hidden.add(m);
  // 5. revised months: a month whose shown figure would differ from an earlier release.
  for (const g of months0) {
    if (hidden.has(g.period)) continue;
    if (!g.records) {
      // C.8 (C8-01): "no data" is a figure too (zero). A month published earlier that is now empty has changed; in
      // assessed mode that change must be safe, otherwise the month is shown as withheld, never as "no data".
      for (const L of earlier) {
        if (!L.cells.some((x) => x.period === g.period)) continue;
        if (frozenAgainst(L) || !changeSafe(changeOf(snapshot, L.snapshot!, [g.period], o.distinctKeys, eps), P)) { hidden.add(g.period); break; }
      }
      continue;
    }
    for (const L of earlier) {
      const c = L.cells.find((x) => x.period === g.period);
      if (c && c.value === o.round(g.value) && c.records === g.records) continue;
      // Shown differently before, or not shown before (no data then): a change. Frozen ledgers allow no change; the
      // year-level check above already guarantees an unchanged total in that case, so the month is hidden.
      if (frozenAgainst(L) || !changeSafe(changeOf(snapshot, L.snapshot!, [g.period], o.distinctKeys, eps), P)) { hidden.add(g.period); break; }
    }
    for (const L of earlierLinked) {
      if (hidden.has(g.period)) break;
      const c = L.cells.find((x) => x.period === g.period);
      if (c && c.records === g.records) continue;
      if (frozenAgainst(L) || !changeSafe(changeOf(snapshot, L.snapshot!, [g.period], o.distinctKeys, eps, true), P)) hidden.add(g.period);
    }
  }
  // 6. Complementary suppression until the hidden months together are not small, and their combined change is safe.
  const hiddenUnsafe = () => {
    const H = [...hidden].filter((m) => months0.find((g) => g.period === m)!.records > 0);
    if (!H.length) return false;
    if (isSmall(group(units.filter((u) => hidden.has(u.m)), 'hidden', o.distinctKeys), P)) return true;
    return earlier.some((L) => L.snapshot && mode === 'assessed' && !changeSafe(changeOf(snapshot, L.snapshot, [...hidden], o.distinctKeys, eps), P))
      || earlierLinked.some((L) => L.snapshot && mode === 'assessed' && !changeSafe(changeOf(snapshot, L.snapshot, [...hidden], o.distinctKeys, eps, true), P));
  };
  while (hiddenUnsafe()) {
    const next = months0.filter((g) => g.records > 0 && !hidden.has(g.period)).sort((a, b) => a.records - b.records || a.period.localeCompare(b.period))[0];
    if (!next) break; // every month hidden: only the (checked) total is released
    hidden.add(next.period);
  }
  const cells: Cell[] = months0.map((g) => hidden.has(g.period) ? { period: g.period, value: null, records: null, status: 'suppressed' }
    : !g.records ? { period: g.period, value: null, records: null, status: 'no_data' } : { period: g.period, value: o.round(g.value), records: g.records, status: 'published' });
  // C.8 (C8-01): under the frozen model a release may only REPEAT an earlier one, cell by cell. Hiding a changed month
  // next to an unchanged total is not enough: the hidden month is deducible (total minus the visible months, with
  // "no data" months counting as zero), so any difference in a month's value, presence or status withholds the year.
  // Applies to frozen mode (against the latest release) and to pre-C.7 ledger entries without a snapshot.
  const vector = (cs: { period: string; value?: number | null; records?: number | null; status?: string }[], hiddenList: string[], recordsOnly = false) =>
    months.map((m) => { const c = cs.find((x) => x.period === m && (x.status === undefined || x.status === 'published'));
      return hiddenList.includes(m) ? 'h' : c ? (recordsOnly ? `r${c.records}` : `v${c.value}/${c.records}`) : '-'; }).join('|');
  const nowHidden = cells.filter((c) => c.status === 'suppressed').map((c) => c.period);
  const mustRepeat = mode === 'frozen' ? earlier.slice(-1) : earlier.filter((L) => !L.snapshot);
  for (const L of mustRepeat)
    if (vector(cells, nowHidden) !== vector(L.cells, L.hidden))
      return nothing('withheld_revision', 'figures for this year were already released; under the frozen-release model a later release may only repeat them exactly, month by month (DEC-C5-01, DEC-C7-01)');
  const linkedRepeat = mode === 'frozen' ? earlierLinked.slice(-1) : earlierLinked.filter((L) => !L.snapshot);
  for (const L of linkedRepeat) {
    // Linked indicators share record counts only; a month's record count (or its presence) must not differ where both
    // releases show it.
    const a = vector(cells, nowHidden, true).split('|'), b = vector(L.cells, L.hidden, true).split('|');
    if (a.some((x, i) => x !== 'h' && b[i] !== 'h' && x !== b[i]))
      return nothing('withheld_revision', 'a linked indicator over the same records was released with different monthly record counts; under the frozen-release model the difference is withheld');
  }
  if (hidden.size) reasons.push(`${hidden.size} month(s) withheld (small groups, dominance, earlier releases or complementary suppression)`);
  return { status: hidden.size ? 'partly_suppressed' : 'published', orgs, reasons, cells, snapshot,
    total: { period: 'total', value: yearValue, records: year.records, status: 'published', organisations: year.orgs } };
}

/** What a release adds to the ledger: what was shown, plus the per-organisation snapshot used to assess later changes
 *  (kept only in the ledger table, which has no application-role grant and is never returned). */
export function ledgerEntry(r: Omit<Release, 'snapshot'> & { snapshot?: Snapshot }): LedgerEntry {
  return { orgs: r.orgs, total: r.total.status === 'published' ? { records: r.total.records!, value: r.total.value! } : null,
    cells: r.cells.filter((c) => c.status === 'published').map((c) => ({ period: c.period, records: c.records!, value: c.value! })),
    hidden: r.cells.filter((c) => c.status === 'suppressed').map((c) => c.period), ...(r.snapshot ? { snapshot: r.snapshot } : {}) };
}
