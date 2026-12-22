// Phase 6.4 §4: availability of every dataset Operations loads, so that "could not be loaded" is never shown as
// "none" or "zero". A failed payments request is not zero payments; a failed support request is not an empty inbox;
// an unavailable revenue report is not zero revenue. Unavailable data is never replaced with design samples.

/** Per-dataset state from the last load. `unauthorised` = the API refused (401/403): treat as no access, not as empty. */
export type DatasetState = 'current' | 'unavailable' | 'unauthorised';
export interface DatasetStatus { state: DatasetState; syncedAt: string | null; reason: string | null }
export type Availability = Record<string, DatasetStatus>;

/**
 * Whole-role state shown to the person (see model/live-state.ts for the screen decision):
 *   loading     — nothing loaded yet for this role and organisation
 *   current     — the last load succeeded for every dataset
 *   partial     — the last load succeeded, but some datasets could not be loaded (listed, shown as "—")
 *   refreshing  — data is shown and a reload is in progress
 *   stale       — data is shown but the last reload FAILED; actions that need fresh data are blocked
 *   unavailable — nothing could be loaded
 *   unauthorised— the session expired or access was removed; protected data has been cleared
 */
export type RoleDataState = 'loading' | 'current' | 'partial' | 'refreshing' | 'stale' | 'unavailable' | 'unauthorised';

/** What each dataset is called on screen. */
export const DATASET_LABEL: Record<string, string> = {
  chargers: 'chargers', sessions: 'sessions', daily: 'session totals', cases: 'support cases', disputes: 'billing disputes', payments: 'payments', report: 'revenue report',
  tariffs: 'tariffs', sites: 'sites', schedule: 'charging schedule', depots: 'depots', matrix: 'data-access matrix', drivers: 'drivers',
  invitations: 'invitations', emissions: 'emissions report', grid: 'grid report', plans: 'plans', privacy: 'privacy settings',
  rec: 'recommendations', audit: 'audit log', energySites: 'energy sites', site: 'energy site data',
  'emissions.m': 'emissions report (month)', 'emissions.q3': 'emissions report (quarter)', 'emissions.y': 'emissions report (year)', 'emissions.b': 'emissions report (since last year)',
};

const statusOf = (e: unknown): number | null => (typeof (e as { status?: unknown })?.status === 'number' ? (e as { status: number }).status : null);
/** 401 and 403 mean "no access"; anything else (network, 5xx, timeout) means "could not be loaded". */
export const isAuthFailure = (e: unknown) => { const s = statusOf(e); return s === 401 || s === 403; };
/** Phase 6.5: 401 = the session has expired (session-wide); 403 = this role or organisation is refused (role-scoped). */
export const authFailureKind = (e: unknown): 'expired' | 'forbidden' | null => { const s = statusOf(e); return s === 401 ? 'expired' : s === 403 ? 'forbidden' : null; };

/**
 * Load one dataset and record its availability. Returns the value, or null when it could not be loaded —
 * NEVER an empty list or zero, so callers must decide explicitly how "unavailable" is shown.
 */
export async function track<T>(av: Availability, name: string, p: Promise<T>, now: () => Date = () => new Date()): Promise<T | null> {
  try {
    const v = await p;
    av[name] = { state: 'current', syncedAt: now().toISOString(), reason: null };
    return v;
  } catch (e) {
    av[name] = { state: isAuthFailure(e) ? 'unauthorised' : 'unavailable', syncedAt: null, reason: e instanceof Error ? e.message : 'request failed' };
    return null;
  }
}

/** Datasets that could not be loaded, by on-screen name. */
export const missing = (av: Availability): string[] => Object.entries(av).filter(([, s]) => s.state !== 'current').map(([k]) => DATASET_LABEL[k] ?? k);

/** The notice for a partial load, or null when everything loaded. */
export function partialNotice(av: Availability): string | null {
  const m = missing(av);
  return m.length ? `Partially available: ${m.join(', ')} could not be loaded. These are shown as “—”, not as none or zero.` : null;
}

/** A count from a dataset that may be unavailable: "—" when unavailable, never "0". */
export const countOf = (list: readonly unknown[] | null | undefined): string => (list == null ? '—' : String(list.length));

/**
 * Role-level state from what the UI holds. `hasData` = data for this role and the organisation now selected.
 * `lastLoad` = outcome of the most recent load attempt.
 */
export function roleDataState(o: { hasData: boolean; loading: boolean; lastLoad: 'ok' | 'failed' | 'unauthorised' | null; partial: boolean }): RoleDataState {
  if (o.lastLoad === 'unauthorised') return 'unauthorised';
  if (!o.hasData) return o.loading || o.lastLoad == null ? 'loading' : 'unavailable';
  if (o.loading) return 'refreshing';
  if (o.lastLoad === 'failed') return 'stale';
  return o.partial ? 'partial' : 'current';
}

/** Actions that change money, chargers or prices need data that is known to be current. */
export const actionsAllowed = (state: RoleDataState) => state === 'current' || state === 'partial';

/**
 * Clear design-sample values from display properties whose live data is unavailable or empty, so a screen never
 * shows sample figures as if they were Tropos Core data. KPI tile lists keep their labels with value "—"; other lists
 * become empty; text and numbers become "—"; actions explain why they cannot run.
 */
export function blank(o: Record<string, unknown>, props: readonly string[], note: string, onAction: () => void): void {
  for (const p of props) {
    const v = o[p];
    if (Array.isArray(v)) o[p] = v.length && v.every((x) => x && typeof x === 'object' && 'label' in x && 'value' in x) ? v.map((x) => ({ ...x, value: '—', note })) : [];
    else if (typeof v === 'function') o[p] = onAction;
    else if (typeof v === 'string' || typeof v === 'number') o[p] = '—';
  }
}
