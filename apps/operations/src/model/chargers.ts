// Charger view model for the operator console (Phase 6.1 §10), extracted from live.ts. Status is derived only
// from what Core reports (lifecycle, connector status, heartbeat freshness); a command's outcome is never inferred.

export interface OperatorConnector { connectorNo: number; standard: string; status: string; powerKw: number; note?: string | null }
export interface OperatorCharger {
  id: string; ocppId: string; siteName: string; vendor?: string | null; model?: string | null; lifecycle: string;
  freshness: 'live' | 'stale' | 'unavailable' | string; lastSeenAt: string | null; utilisation30d: number | null; connectors: OperatorConnector[];
}

export type ChargerStatus = 'available' | 'charging' | 'faulted' | 'offline' | 'unknown' | 'planned' | string;
export function chargerStatus(c: OperatorCharger): ChargerStatus {
  const conn = c.connectors;
  if (c.lifecycle !== 'live') return c.lifecycle;
  if (conn.every((k) => k.status === 'planned')) return 'planned';
  if (conn.some((k) => k.status === 'faulted')) return 'faulted';
  if (c.freshness !== 'live') return c.freshness === 'unavailable' ? 'offline' : 'unknown';
  if (conn.some((k) => k.status === 'inuse')) return 'charging';
  if (conn.some((k) => k.status === 'available')) return 'available';
  return 'offline';
}
/** Badge family for a status (the template's colours stay in live.ts). */
export const statusFamily = (s: ChargerStatus): 'ready' | 'charging' | 'offline' | 'waiting' =>
  s === 'available' ? 'ready' : s === 'charging' ? 'charging' : s === 'faulted' || s === 'offline' ? 'offline' : 'waiting';

export function fleetCounts(chargers: OperatorCharger[]) {
  const live = chargers.filter((c) => c.lifecycle === 'live');
  const util = chargers.filter((c) => c.utilisation30d != null);
  return {
    live: live.length,
    online: live.filter((c) => c.freshness === 'live').length,
    offline: live.filter((c) => c.freshness !== 'live').length,
    faulted: chargers.filter((c) => c.connectors.some((k) => k.status === 'faulted')).length,
    /** null when no charger reports utilisation (never 0). */
    utilisation: util.length ? util.reduce((a, c) => a + (c.utilisation30d ?? 0), 0) / util.length : null,
  };
}
export const maxPowerKw = (c: OperatorCharger) => (c.connectors.length ? Math.max(...c.connectors.map((x) => x.powerKw)) : null);

export type CommandPhase = 'submitted' | 'accepted' | 'completed' | 'rejected' | 'failed' | 'timeout' | 'unknown' | string;
/**
 * The phase to show after a command request. A definite refusal by Core (4xx: forbidden, conflict, validation) is
 * "rejected" — nothing reached the charger. A network failure, timeout or 5xx means the outcome is UNKNOWN: it is
 * shown as such and the command is never resent automatically (Phase 6 R-24).
 */
export function commandPhaseAfterError(e: { status?: number; code?: string } | unknown): { phase: CommandPhase; resend: false; note: string } {
  const err = (e ?? {}) as { status?: number; code?: string };
  if (typeof err.status === 'number' && err.status >= 400 && err.status < 500) return { phase: 'rejected', resend: false, note: 'Refused by Tropos Core; nothing was sent to the charger.' };
  return { phase: 'unknown', resend: false, note: 'Outcome unknown: the request may or may not have reached the charger. It is not resent; check the command history before trying again.' };
}
