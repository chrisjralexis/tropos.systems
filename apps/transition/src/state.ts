// Pure state helpers for Tropos Transition (Phase 6.1 §9), kept free of React so they can be tested directly.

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

export type CoverageLevel = 'complete' | 'partial' | 'unavailable';
/** Words, not colour alone, for each coverage level. */
export const COVERAGE_TEXT: Record<CoverageLevel, string> = {
  complete: 'Complete coverage', partial: 'Partial coverage — no share calculated; totals are lower bounds', unavailable: 'Unavailable — inputs missing or not declared',
};
