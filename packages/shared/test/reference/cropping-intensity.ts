// REFERENCE ONLY, NOT PRODUCTION (C.11E, ADR-0012, docs/116). One indicator of a future programme-level MRV, worked out in full to try the contract
// of docs/116 §3 before anything is built: cropping intensity on land irrigated by solar pumps.
//
//   programme value = 100 × Σ gross cropped area ÷ Σ net command area
//
// It lives under test/, so no application, API or build contains it. NOT AN APPROVED METHOD: the definition was given by the owner on 26 December 2026
// and was not compared with the source document, which could not be opened (docs/116 §1). An agricultural specialist and the authority approve it.
//
// Assumptions, each of them tested:
//  A1 One observation is one site in one reporting period. Its areas are in hectares, as decimal numbers with at most four decimals (1 m²).
//  A2 Gross cropped area counts a plot once for every crop grown in the period, so a value above 100 % is right. Net command area counts it once.
//  A3 An area that is not known is null. Zero is a statement: gross 0 is a fallow year; net 0 cannot be divided by and is no command area.
//  A4 Nothing is converted, filled in or averaged. What does not fit together gives no value and says why.
//  A5 A programme value rests on every site that belongs to the programme in the period. If one is missing, the value is withheld, and the part that is
//     known is given separately under another name with its coverage. It must not be shown as the programme's value.
//  A6 Land shared by two sites is counted once: the sites name the same command area, and the calculation stops until somebody has decided.
//  A7 Rounding is the last step: one decimal, half away from zero, on whole square metres, so every computer gives the same result.

export const METHOD = { indicator: 'cropping_intensity', version: '0.1-reference', unit: '%', decimals: 1, status: 'draft' } as const;
export type Unit = 'ha';
export interface Observation {
  /** The key of a repeated import: the same id with the same content is the same observation. */
  id: string; siteId: string; /** The land itself. Two sites with the same command area share it. */ commandAreaId: string;
  period: string; methodVersion: string; unit: string;
  grossCroppedArea: number | null; netCommandArea: number | null;
  /** A correction is a higher revision and names its reason. Nothing is overwritten. */
  revision: number; reason?: string;
  source: 'measured' | 'reported' | 'estimated' | 'simulated'; evidence: string | null;
}
export interface Programme { id: string; period: string; /** every site that belongs to the programme in this period */ sites: readonly string[] }
export type Problem = { code: 'missing_site' | 'missing_gross' | 'missing_net' | 'zero_net' | 'invalid_area' | 'period' | 'method' | 'unit' | 'conflict' | 'shared_land' | 'unknown_site'; siteId: string; text: string };
export interface Result {
  indicator: string; methodVersion: string; programmeId: string; period: string;
  /** null: no value. Never zero in place of "not known". */
  value: number | null;
  /** The sites that are known, when some are missing. Not the programme's value. */
  partial: { value: number; sites: number } | null;
  grossM2: number | null; netM2: number | null;
  coverage: { sites: number; of: number }; sources: string[]; inputs: { id: string; revision: number }[]; problems: Problem[];
}

/** Hectares to whole square metres. null when it is not an area: negative, not a number, or finer than one square metre. */
const m2 = (ha: number): number | null => { const v = ha * 10_000, r = Math.round(v); return Number.isFinite(ha) && ha >= 0 && Math.abs(v - r) < 1e-6 && Number.isSafeInteger(r) ? r : null; };
/** 100 × a ÷ b with one decimal, half away from zero, in whole numbers only. */
export function percent(a: number, b: number): number { const n = BigInt(a) * 1000n, d = BigInt(b); return Number((2n * n + d) / (2n * d)) / 10; }

/** One observation per site: the highest revision. The same import twice is one observation; two different contents under that revision are a conflict. */
function current(observations: readonly Observation[]): { rows: Map<string, Observation>; problems: Problem[] } {
  const rows = new Map<string, Observation>(), problems: Problem[] = [], content = (o: Observation) => JSON.stringify([o.commandAreaId, o.period, o.methodVersion, o.unit, o.grossCroppedArea, o.netCommandArea, o.source, o.evidence]);
  for (const siteId of new Set(observations.map((o) => o.siteId))) {
    const all = observations.filter((o) => o.siteId === siteId), revision = Math.max(...all.map((o) => o.revision)), newest = all.filter((o) => o.revision === revision);
    rows.set(siteId, newest[0]!);
    if (new Set(newest.map(content)).size > 1) problems.push({ code: 'conflict', siteId, text: `two different observations carry revision ${revision}` });
  }
  return { rows, problems };
}

export function croppingIntensity(programme: Programme, observations: readonly Observation[]): Result {
  const { rows, problems } = current(observations), add = (code: Problem['code'], siteId: string, text: string) => problems.push({ code, siteId, text });
  const members = new Set(programme.sites), usable: { o: Observation; gross: number; net: number }[] = [];
  for (const siteId of [...rows.keys()].sort()) if (!members.has(siteId)) add('unknown_site', siteId, 'not a site of this programme in this period');
  for (const siteId of [...members].sort()) {
    const o = rows.get(siteId);
    if (!o) { add('missing_site', siteId, 'no observation'); continue; }
    if (problems.some((p) => p.code === 'conflict' && p.siteId === siteId)) continue;
    if (o.period !== programme.period) { add('period', siteId, `period ${o.period}, the programme reports ${programme.period}`); continue; }
    if (o.methodVersion !== METHOD.version) { add('method', siteId, `method ${o.methodVersion}, this is ${METHOD.version}`); continue; }
    if (o.unit !== 'ha') { add('unit', siteId, `unit ${o.unit}; nothing is converted`); continue; }
    if (o.grossCroppedArea === null) add('missing_gross', siteId, 'gross cropped area is not known');
    if (o.netCommandArea === null) add('missing_net', siteId, 'net command area is not known');
    if (o.grossCroppedArea === null || o.netCommandArea === null) continue;
    const gross = m2(o.grossCroppedArea), net = m2(o.netCommandArea);
    if (gross === null || net === null) { add('invalid_area', siteId, 'negative, not a number, or finer than one square metre'); continue; }
    if (net === 0) { add('zero_net', siteId, 'net command area is zero'); continue; }
    usable.push({ o, gross, net });
  }
  const land = new Map<string, string>();
  for (const u of usable) { const first = land.get(u.o.commandAreaId); if (first) add('shared_land', u.o.siteId, `the same land as ${first} (${u.o.commandAreaId}); it would count twice`); else land.set(u.o.commandAreaId, u.o.siteId); }

  const sum = (k: 'gross' | 'net') => usable.reduce((a, u) => a + u[k], 0);
  // Only gaps leave a part that can be given. Anything contradictory gives nothing at all.
  const gaps: Problem['code'][] = ['missing_site', 'missing_gross', 'missing_net'], contradictory = problems.some((p) => !gaps.includes(p.code));
  const whole = problems.length === 0 && usable.length > 0, value = whole ? percent(sum('gross'), sum('net')) : null;
  return { indicator: METHOD.indicator, methodVersion: METHOD.version, programmeId: programme.id, period: programme.period, value,
    partial: !whole && !contradictory && usable.length ? { value: percent(sum('gross'), sum('net')), sites: usable.length } : null,
    grossM2: whole ? sum('gross') : null, netM2: whole ? sum('net') : null, coverage: { sites: usable.length, of: members.size },
    sources: [...new Set(usable.map((u) => u.o.source))].sort(), inputs: usable.map((u) => ({ id: u.o.id, revision: u.o.revision })), problems: problems.sort((a, b) => a.siteId.localeCompare(b.siteId) || a.code.localeCompare(b.code)) };
}

/** What an institution has accepted. A later calculation is written after it and never over it. */
export interface Accepted { readonly result: Result; readonly acceptedBy: string; readonly calculatedBy: string; readonly reason: string }
export function accept(history: readonly Accepted[], next: Accepted): readonly Accepted[] {
  if (next.result.value === null) throw new Error('a result without a value cannot be accepted');
  if (next.acceptedBy === next.calculatedBy) throw new Error('the person who calculated does not accept');
  if (history.length && !next.reason.trim()) throw new Error('a recalculation needs a reason');
  const copy = structuredClone(next); Object.freeze(copy.result); return Object.freeze([...history, Object.freeze(copy)]);
}
