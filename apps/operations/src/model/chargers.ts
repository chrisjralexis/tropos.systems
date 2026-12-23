// Charger view model for the operator console (Phase 6.1 §10), extracted from live.ts. Status is derived only
// from what Core reports (lifecycle, connector status, heartbeat freshness); a command's outcome is never inferred.

export interface OperatorConnector { connectorNo: number; standard: string; status: string; powerKw: number; note?: string | null }
export interface OperatorCharger {
  id: string; ocppId: string; siteName: string; protocol?: string | null; vendor?: string | null; model?: string | null; lifecycle: string;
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
  // C.10.6: a charger that is not installed yet cannot be offline. It was counted as offline and put on the attention list.
  const planned = chargers.filter((c) => chargerStatus(c) === 'planned');
  const live = chargers.filter((c) => c.lifecycle === 'live' && !planned.includes(c));
  const util = chargers.filter((c) => c.utilisation30d != null);
  return {
    live: live.length,
    planned: planned.length,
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

const STEP = { done: ['#E6F4F0', '#0A6E55', '#0E8F6E'], cur: ['#EEF1FE', '#2B54D8', '#2B54D8'], todo: ['#F3F1EC', '#5F6270', '#C9C6BE'], fail: ['#FDF6E7', '#7A4E06', '#B4700A'] } as const;
/** The steps shown for a command. A phase that is not on the way to "completed" ends the row: an unknown outcome used to
 *  show "ACCEPTED" as done (C.10.3C). */
export function commandSteps(phase: CommandPhase) {
  const way = ['submitted', 'accepted', 'completed'], at = way.indexOf(phase);
  const steps: [string, keyof typeof STEP][] = at < 0 ? [['submitted', phase === 'rejected' ? 'done' : 'fail'], [phase === 'unknown' ? 'outcome unknown' : phase, 'fail']]
    : way.map((k, i) => [k, i < at || phase === 'completed' ? 'done' : i === at ? 'cur' : 'todo']);
  return steps.map(([k, st], i) => ({ label: k.toUpperCase(), bg: STEP[st][0], fg: STEP[st][1], dot: STEP[st][2], anim: st === 'cur' ? 'tpulse 1.2s infinite' : 'none', arrow: i < steps.length - 1 }));
}
/** What a person is told about a command: only what the phase means, plus the detail Tropos Core gave. */
export function commandText(phase: CommandPhase, id: string, detail?: string | null): string {
  const more = detail ? ` ${detail}` : '';
  switch (phase) {
    case 'submitted': return `Sent to the charging system. Waiting for ${id} to accept; nothing is known to have happened yet.`;
    case 'accepted': return `Accepted by ${id}. It is complete only when the charger reports its new state.${more}`;
    case 'completed': return `Completed: ${id} confirmed the command. It is in the audit log.${more}`;
    case 'rejected': return `Refused. Nothing changed on the charger.${more}`;
    case 'timeout': case 'unknown': return `No confirmation. The command may or may not have reached ${id}. It is not sent again automatically: check the charger's status before you try again.${more}`;
    default: return `The command did not complete.${more}`;
  }
}
