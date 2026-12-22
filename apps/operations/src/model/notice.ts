// The driver's notice in Operations: only what Tropos Core applies (C.10.1), from GET /v1/me/privacy.
//
// The page used to show the design prototype's periods (battery readings "90 days"; Core keeps them 395 days) and said
// that nothing is collected outside working hours, which nothing in Tropos enforces. The wording itself is a draft that
// waits for review by counsel; its version is shared with Tropos Driver and is not changed here.
export type Privacy = {
  retention?: { dataClass: string; retainDays: number | null; action: string }[];
  consents?: { vehicleId: string | null; scopes: string[]; revokedAt: string | null }[];
};
// The same classes and words as Tropos Driver (apps/driver/src/state/liveMapping.ts).
const KEPT: [string, string][] = [['vehicle_telemetry', 'Readiness and battery readings'], ['payments', 'Charging and cost records'], ['notifications', 'Messages to you'], ['audit_events', 'Record of who looked at your data']];

export function noticeRetention(p: Privacy): { label: string; period: string }[] {
  return KEPT.flatMap(([dataClass, label]) => {
    const r = (p.retention ?? []).find((x) => x.dataClass === dataClass);
    return r ? [{ label, period: r.retainDays == null ? 'KEPT · PERIOD UNDER REVIEW' : `${r.retainDays} DAYS` }] : [];
  });
}

/** What is switched on for this person. Location is received only with their own consent. */
export function noticeStates(p: Privacy, vehicleId?: string | null): { label: string; state: string }[] {
  const active = (p.consents ?? []).filter((c) => !c.revokedAt && (!vehicleId || !c.vehicleId || c.vehicleId === vehicleId));
  return [
    { label: 'Vehicle location', state: active.some((c) => c.scopes.includes('location')) ? 'ON, WITH YOUR CONSENT' : 'OFF' },
    { label: 'Driving-behaviour analytics', state: 'NOT COLLECTED' },
  ];
}
