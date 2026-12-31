// Institutional (aggregate) reporting rules, shared by the national, grid and decarbonisation reports.
//  • Territory scope: an analyst sees only the territories of their own organisations; platform staff may
//    choose a territory. Every figure is Tropos network data for that territory, never national statistics.
//  • Small groups: a group with fewer than MIN_AGGREGATE_GROUP sessions is withheld (primary suppression).
//    If exactly one group in a dimension is withheld while the total is published, the smallest other group
//    is withheld too (secondary suppression), so the hidden value cannot be recovered by subtraction.
import { EMISSION_FACTORS, factorNote, MIN_AGGREGATE_GROUP, type EmissionFactor } from '@tropos/shared';
import type { Principal } from '../auth/principal';
import type { Deps } from '../modules/common';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
export interface TerritoryScope { code: string; name: string; timezone: string; emissionFactorId: string | null }

export async function territoryScope(deps: Deps, p: Principal, requested?: string | null): Promise<TerritoryScope> {
  const own = (await deps.db.sys((q) => q.query<Row>('SELECT DISTINCT territory FROM tenants WHERE id = ANY($1)', [p.memberships.map((m) => m.tenantId)]))).rows.map((r) => String(r.territory));
  const platform = p.memberships.some((m) => m.role === 'platform_admin');
  const code = (requested ?? own[0] ?? 'GD').toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) throw new ApiError('bad_request', 'territory must be a two-letter code');
  if (!platform && !own.includes(code)) throw new ApiError('forbidden', 'aggregate reports are limited to the territories of your organisation');
  const t = (await deps.db.sys((q) => q.query<Row>('SELECT code, name, timezone, emission_factor_id FROM territories WHERE code=$1', [code]))).rows[0];
  if (!t) throw new ApiError('not_found', 'territory not found');
  return { code, name: String(t.name), timezone: String(t.timezone), emissionFactorId: (t.emission_factor_id as string) ?? null };
}

/** Primary and secondary suppression over the groups of one dimension. `n` = sessions in the group. */
/** `small` decides primary suppression (default: fewer than `min` sessions); cross-product contributions also require a
 *  minimum number of organisations per group (C.5.5). */
export function suppressGroups<T extends { n: number }>(groups: T[], min = MIN_AGGREGATE_GROUP, small: (g: T) => boolean = (g) => g.n > 0 && g.n < min): (T & { suppressed: boolean })[] {
  const out = groups.map((g) => ({ ...g, suppressed: small(g) }));
  const hidden = out.filter((g) => g.suppressed);
  if (hidden.length === 1) {
    const next = out.filter((g) => !g.suppressed && g.n > 0).sort((a, b) => a.n - b.n)[0];
    if (next) next.suppressed = true;
  }
  return out;
}

// ── Data basis of institutional reports (Phase 6 WS3) ──
// Synthetic (simulated) records are labelled everywhere and never make a report official. Whether they are counted
// at all is a deployment setting: REPORTS_INCLUDE_SYNTHETIC (on in demo/test, off elsewhere; production refuses on).
// When excluded they are counted separately, so a reader sees how much was left out.
/** The territory's configured emission factor, or null. Another territory's factor is never substituted. */
export function territoryFactor(id: string | null | undefined): EmissionFactor | null {
  return id ? EMISSION_FACTORS.find((f) => f.id === id) ?? null : null;
}

export interface ReportBasis {
  includeSynthetic: boolean;
  /** SQL predicate on a charging_sessions alias. */
  sessions: (alias: string) => string;
  /** SQL predicate on an energy_intervals alias. */
  intervals: (alias: string) => string;
}
export function reportBasis(deps: Deps): ReportBasis {
  const inc = deps.cfg.REPORTS_INCLUDE_SYNTHETIC === 'on';
  return {
    includeSynthetic: inc,
    sessions: (a) => (inc ? 'true' : `NOT ${a}.simulated`),
    intervals: (a) => (inc ? 'true' : `${a}.quality <> 'simulated'`),
  };
}

/** Label a figure by its weakest input: any synthetic input makes it "simulated". */
export const sourceOf = (containsSynthetic: boolean, base: string) => (containsSynthetic ? 'simulated' : base);

/** The statement every institutional report carries about its data and whether it may be treated as official. */
export function dataBasis(b: ReportBasis, o: { containsSynthetic: boolean; excludedSyntheticSessions?: number; excludedSyntheticIntervals?: number; factor?: EmissionFactor | null; methodologyApproved?: boolean }) {
  const reasons: string[] = [];
  if (o.containsSynthetic) reasons.push('Contains synthetic (simulated) data.');
  if (o.factor === null) reasons.push('No emission factor is configured for this territory: avoided emissions are unavailable.');
  else if (o.factor && factorNote(o.factor)) reasons.push(`The emission factor ${o.factor.id} is not approved (status: ${o.factor.status}). ${factorNote(o.factor)}`);
  if (!o.methodologyApproved) reasons.push('The reporting methodology is a draft awaiting the responsible ministry\'s sign-off (GOV-01).');
  return {
    synthetic: b.includeSynthetic ? 'included' as const : 'excluded' as const,
    containsSynthetic: o.containsSynthetic,
    ...(b.includeSynthetic ? {} : { excludedSyntheticSessions: o.excludedSyntheticSessions ?? 0, excludedSyntheticIntervals: o.excludedSyntheticIntervals ?? 0 }),
    official: reasons.length === 0,
    reasons,
  };
}
