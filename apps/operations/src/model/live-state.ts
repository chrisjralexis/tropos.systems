// Phase 6.3 §8: what Operations may show for a role, and which API answer may be applied.
//
// Data honesty (ADR-0008): in live mode the design samples are NEVER a fallback. Before Tropos Core has answered for
// a role, or when it cannot be reached, the screen says so and shows no figures. The samples remain available only
// in explicit demo mode (?mode=demo), where every screen is labelled "design sample data".

/** Per-role load status kept by OpsApp (see model/datasets.ts RoleDataState for what the person is told):
 *  loading (first load) · live (last load succeeded) · refreshing (data shown, reload running) · stale (data shown,
 *  last reload failed) · offline (nothing loaded, load failed) · unauthorised (401/403: protected data cleared). */
export type LiveStatus = 'loading' | 'live' | 'refreshing' | 'stale' | 'offline' | 'unauthorised' | undefined;
export type LiveScreen = 'demo-samples' | 'live' | 'connecting' | 'unavailable' | 'unauthorised';

/** Decide the screen for a role. `hasLive` = Tropos Core data for the role AND the organisation now selected. */
export function liveScreen(mode: 'live' | 'demo', hasLive: boolean, status: LiveStatus): LiveScreen {
  if (mode === 'demo') return 'demo-samples';
  // Expired or revoked access wins over any data still in memory: that data has been cleared and is not shown.
  if (status === 'unauthorised') return 'unauthorised';
  if (hasLive) return 'live';
  return status === 'offline' ? 'unavailable' : 'connecting';
}

/**
 * Latest-request-wins guard, per key (role). Each load takes a ticket; an answer is applied only if no newer load for
 * the same key has started since. This stops a slow answer for organisation A overwriting organisation B after a
 * quick switch A → B (and a late failure for A marking B unavailable).
 */
export class LatestOnly {
  private seq = new Map<string, number>();
  /** Start a load for `key`; returns a function that says whether this load is still the latest. */
  start(key: string): () => boolean {
    const epoch = this.epoch;
    const n = (this.seq.get(key) ?? 0) + 1;
    this.seq.set(key, n);
    return () => this.seq.get(key) === n && this.epoch === epoch;
  }
  private epoch = 0;
  /** Phase 6.5: invalidate EVERY outstanding load (all keys), e.g. when the session has expired. A load started
   *  before this call can never apply its answer, so a late response cannot restore data from an ended session. */
  invalidateAll(): void { this.epoch++; }
}

/** Status after a failed load: an auth failure clears protected data; otherwise data already loaded for this
 *  organisation stays visible but is marked stale (never presented as current). */
export const statusAfterFailure = (authFailure: boolean, hadData: boolean): LiveStatus => (authFailure ? 'unauthorised' : hadData ? 'stale' : 'offline');

/**
 * Phase 6.5: what a failed load does to the cached data of ALL roles.
 * - `expired` (401, after the client has already retried its sign-in): the session itself has ended. Every role's
 *   protected data is cleared, every role is `unauthorised`, and outstanding loads must be invalidated by the caller
 *   (LatestOnly.invalidateAll). One cookie session serves every role in staging and production, so data loaded for
 *   another role is no more valid than the failing one.
 * - `forbidden` (403): access to THIS role or organisation was refused. Only this role is cleared.
 * - otherwise: this role is stale (data kept, labelled) or offline (nothing loaded).
 */
export function afterLoadFailure<L>(
  kind: 'expired' | 'forbidden' | null, role: string, live: Record<string, L | undefined>, status: Record<string, LiveStatus>,
): { live: Record<string, L | undefined>; status: Record<string, LiveStatus> } {
  if (kind === 'expired') {
    const roles = new Set([...Object.keys(live), ...Object.keys(status), role]);
    return { live: Object.fromEntries([...roles].map((r) => [r, undefined])), status: Object.fromEntries([...roles].map((r) => [r, 'unauthorised' as LiveStatus])) };
  }
  if (kind === 'forbidden') return { live: { ...live, [role]: undefined }, status: { ...status, [role]: 'unauthorised' } };
  return { live, status: { ...status, [role]: statusAfterFailure(false, !!live[role]) } };
}
