// What Energy may say about a gateway's own health reports (B49). Tropos Core knows two things: when it last accepted a
// report, and when and why it last refused a signed one. The rest is absence, and absence is described, not explained:
//   refused      Core refused the latest report, and the reason is Core's own
//   overdue      the gateway is in contact, but no report has arrived; why is known only at the gateway
//   unreachable  no contact: everything known about the gateway is what it said before
//   none         no report has ever been received
//   current      the latest report was accepted and is recent
export type HealthReport = { acceptedAt: string | null; refusedAt: string | null; refusedReason: string | null };
export type HealthState = 'current' | 'refused' | 'overdue' | 'unreachable' | 'none';
type Facts = { connectivity: 'never_connected' | 'online' | 'offline'; pollSeconds: number; healthReport?: HealthReport };

/** Too old to call present: 15 minutes, or three polls and two minutes if longer. The rule of the monitoring signal
 *  `telemetry_stale` (docs/103 §5). The API's `stale` is another fact: the reading was already old when it arrived. */
export const outOfDate = (at: string, pollSeconds: number, now = Date.now()) => now - Date.parse(at) > Math.max(15 * 60_000, (3 * pollSeconds + 120) * 1000);

export function healthState(g: Facts, now = Date.now()): HealthState {
  const { acceptedAt = null, refusedAt = null } = g.healthReport ?? {};
  if (!acceptedAt && !refusedAt) return 'none';
  if (g.connectivity !== 'online') return 'unreachable';
  const recent = (at: string | null) => !!at && !outOfDate(at, g.pollSeconds, now);
  if (recent(refusedAt) && (!acceptedAt || Date.parse(refusedAt!) > Date.parse(acceptedAt))) return 'refused';
  return recent(acceptedAt) ? 'current' : 'overdue';
}

/** Core's reasons in words, and what to do. An unknown code (a newer Core) is named as unknown, never shown as it came. */
export const REFUSAL: Record<string, { why: string; todo: string }> = {
  unsupported_protocol: { why: 'the gateway uses a version of the protocol that Tropos Core does not support', todo: 'Compare the versions. Update Tropos Core before gateways.' },
  invalid_report: { why: 'the report did not have the agreed form', todo: 'Compare the agent version with the one Tropos Core supports.' },
  conflicting_loss: { why: 'the report names a loss record that was already used for another loss', todo: 'Its storage may have been copied or restored. Look at the gateway before anything on it is deleted.' },
};
export const refusal = (code: string | null) => REFUSAL[code ?? ''] ?? { why: 'the reason is not known to this version of Tropos Energy', todo: 'Look at the output of the agent on the gateway.' };

/** Lost readings: what was counted, and whether more was lost than anybody could count. */
export function lossFigure(counted: number, periods: number, damages: number): { value: string; note: string } {
  const unknown = `${damages === 1 ? 'a storage failure' : `${damages} storage failures`} lost an unknown number`;
  if (!damages) return { value: String(counted), note: periods ? `${periods} period${periods === 1 ? '' : 's'}; never filled in` : 'none reported' };
  return counted ? { value: `More than ${counted}`, note: `${counted} counted; ${unknown}` } : { value: 'Unknown', note: unknown };
}
