// Pure state helpers for Tropos Transition (Phase 6.1 §9), kept free of React so they can be tested directly.
import { technologyLabel } from '@tropos/shared';

export type AuthMode = 'dev' | 'oidc' | null;
export interface AuthState { mode: AuthMode; oidc: { issuer: string; clientId: string; audience?: string; redirectUri: string } | null; error: string; retryable: boolean }

/**
 * Decide the sign-in mode from the API's /v1/meta answer. FAILS CLOSED: if the mode cannot be determined (no answer,
 * an error, or an unknown value), no sign-in is offered at all, and certainly not the demonstration accounts.
 * Demonstration sign-in appears only when the API itself says it runs in development sign-in mode.
 */
export function resolveAuth(meta: unknown, origin: string): AuthState {
  const m = (meta ?? {}) as { authMode?: unknown; auth?: { issuer?: string; clientId?: string; audience?: string } };
  if (m.authMode === 'dev') return { mode: 'dev', oidc: null, error: '', retryable: false };
  if (m.authMode === 'oidc') {
    if (m.auth?.issuer && m.auth.clientId) return { mode: 'oidc', oidc: { issuer: m.auth.issuer, clientId: m.auth.clientId, audience: m.auth.audience, redirectUri: `${origin}/` }, error: '', retryable: false };
    return { mode: null, oidc: null, error: 'Sign-in is not configured on Tropos Core (the identity provider settings are missing). Contact your administrator.', retryable: false };
  }
  return { mode: null, oidc: null, error: 'Tropos Core did not confirm how to sign in, so sign-in is unavailable. Try again in a moment.', retryable: true };
}
export const authUnreachable = (): AuthState => resolveAuth(undefined, '');

/**
 * Latest-request guard: each load gets a ticket; only the newest ticket may write its result. A slow answer for a
 * previous country, period or account can then never overwrite what the user selected since.
 */
export function createLatest() {
  let current = 0;
  return {
    next(): number { current += 1; return current; },
    isCurrent(ticket: number): boolean { return ticket === current; },
    /** Invalidate every pending load (e.g. on sign-out). */
    cancel(): void { current += 1; },
  };
}

export const PERIOD_RE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
/** Period choices for a selector: years, then months, newest first, from the API's published periods. */
export function periodChoices(p: { annual: string[]; monthly: string[] } | undefined): { value: string; label: string }[] {
  if (!p) return [];
  return [...p.annual.slice().reverse().map((y) => ({ value: y, label: `${y} (year)` })), ...p.monthly.slice().reverse().map((m) => ({ value: m, label: m }))];
}

/** A calculator's reason in words for people. The original stays in the API, the exports and the releases. */
export function plainReason(reason: string): string {
  const fuel = /^(.+?) generation reported without fuel data or a factor/.exec(reason);
  if (fuel) { const f = fuel[1]!.split(/,\s*/).map((x) => technologyLabel(x)).join(' and '); return `${f} is burned for electricity, but its fuel use or an emission factor for it is not on record. CO₂ from diesel alone would be too low.`; }
  return reason;
}

export type CoverageLevel = 'complete' | 'partial' | 'unavailable';
/** Words, not colour alone, for each coverage level. */
export const COVERAGE_TEXT: Record<CoverageLevel, string> = {
  complete: 'Complete coverage', partial: 'Partial coverage — no share calculated; totals are lower bounds', unavailable: 'Unavailable — inputs missing or not declared',
};

// ── Regional comparison (C.10.3C): the choice lives in the address, so a comparison can be shared and reopened ──
export const COMPARE_MIN = 2, COMPARE_MAX = 4;
/** The country this deployment opens with when the account can see it. */
export const HOME_COUNTRY = 'GD';
export const DEFAULT_MEASURES = ['re_generation_share', 're_capacity_share', 'emissions_intensity', 're_capacity', 'electricity_supplied', 'ev_stock'];
export interface ComparisonChoice { countries: string[]; period: string; measures: string[]; reference: string }
type CountryOption = { code: string; shared: boolean };
type PeriodOption = { period: string; granularity: string; countries: string[] };

/** Read `#/regional?c=GD,BB&p=2025&i=…&r=GD`. Anything malformed is left out, never guessed. */
export function readComparison(hash: string): ComparisonChoice {
  const q = new URLSearchParams(hash.split('?')[1] ?? '');
  const list = (k: string, re: RegExp) => [...new Set((q.get(k) ?? '').split(',').filter((x) => re.test(x)))];
  const p = q.get('p') ?? '', r = q.get('r') ?? '';
  return { countries: list('c', /^[A-Z]{2}$/).slice(0, COMPARE_MAX), period: PERIOD_RE.test(p) ? p : '', measures: list('i', /^[a-z0-9_]+$/), reference: /^[A-Z]{2}$/.test(r) ? r : '' };
}
export const comparisonHash = (c: Partial<ComparisonChoice>): string => {
  const q = [['c', c.countries?.join(',')], ['p', c.period], ['i', c.measures?.join(',')], ['r', c.reference]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('&');
  return `#/regional${q ? `?${q}` : ''}`;
};
/** One fixed order for every chart and table: the home country first, then by code. Never by value: nothing is ranked. */
export const countryOrder = <T extends { code: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => Number(b.code === HOME_COUNTRY) - Number(a.code === HOME_COUNTRY) || a.code.localeCompare(b.code));
/** Fill in what the address does not say: countries that share data, a period they have, every indicator known here. */
export function completeChoice(c: ComparisonChoice, countries: readonly CountryOption[], periods: readonly PeriodOption[], known: readonly string[], fallbackPeriod: string): ComparisonChoice {
  const period = periods.some((p) => p.period === c.period) ? c.period : fallbackPeriod;
  const has = new Set(periods.find((p) => p.period === period)?.countries ?? []);
  const shared = countryOrder(countries.filter((x) => x.shared)).map((x) => x.code);
  const picked = shared.filter((x) => c.countries.includes(x));
  const byData = [...shared.filter((x) => has.has(x)), ...shared.filter((x) => !has.has(x))];
  const chosen = picked.length >= COMPARE_MIN ? picked : [...picked, ...byData.filter((x) => !picked.includes(x))].slice(0, picked.length ? COMPARE_MIN : COMPARE_MAX);
  const list = shared.filter((x) => chosen.includes(x));
  const measures = known.filter((k) => (c.measures.length ? c.measures : DEFAULT_MEASURES).includes(k));
  return { countries: list, period, measures: measures.length ? measures : known.filter((k) => DEFAULT_MEASURES.includes(k)), reference: list.includes(c.reference) ? c.reference : list[0] ?? '' };
}
/** "2025 (year) · 3 of 4 countries": a period says how much of the chosen comparison it can fill. */
export function comparisonPeriods(periods: readonly PeriodOption[], countries: readonly string[]): { value: string; label: string }[] {
  const with_ = periods.map((p) => ({ ...p, n: p.countries.filter((x) => countries.includes(x)).length })).filter((p) => p.n > 0).sort((a, b) => a.period.length - b.period.length || b.period.localeCompare(a.period));
  return with_.map((p) => ({ value: p.period, label: `${p.period} (${p.granularity === 'annual' ? 'year' : 'month'}) · ${p.n} of ${countries.length} countries` }));
}

/** How far a declared target is. A share is so many percentage points away, not so many per cent. Tropos never declares a target met. */
export const toGo = (p: { gap: number; unit: string; progressPct: number | null }): string =>
  p.progressPct != null && p.progressPct >= 100 ? 'at or beyond the target value' : `${Math.abs(p.gap).toLocaleString('en-GB')} ${p.unit === '%' ? 'percentage points' : p.unit} to go`;
