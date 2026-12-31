// C.9I: journey fixtures for `npm run demo` — created through the public API exactly as people would, after Core is
// healthy, so Journeys B and C (docs/102) can start immediately. Synthetic only; the in-memory database is discarded
// when the demonstration stops.
//   1. REAP's service manager proposes a 30-day delegation to Harbour Foods for esite_harbour_cold covering corrective
//      maintenance and diagnostic sessions; Harbour Foods' facilities account approves it (the customer decides).
//   2. Harbour's energy manager raises a corrective work order; REAP's service manager dispatches a visit to the
//      synthetic field technician (state: assigned). Accepting and starting it is left to the person in the journey.
const API = 'http://127.0.0.1:4000';
const tokens = new Map();
async function as(email, method, p, body) {
  if (!tokens.has(email)) {
    const r = await fetch(`${API}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    if (!r.ok) throw new Error(`dev-login ${email} → ${r.status}`);
    tokens.set(email, (await r.json()).token);
  }
  const r = await fetch(`${API}${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.get(email)}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${method} ${p} → ${r.status} ${json?.error?.message ?? ''}`);
  return json;
}

export async function seedJourneys(now = Date.now()) {
  const d = await as('service.manager@example.invalid', 'POST', '/v1/service-delegations', {
    providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
    activities: ['corrective_maintenance', 'preventive_maintenance', 'inspection', 'diagnostic_session'],
    effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
    reference: 'SYNTHETIC demonstration O&M delegation',
  });
  await as('facilities@example.invalid', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const wo = await as('energy.manager@example.invalid', 'POST', '/v1/work-orders', { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'SYNTHETIC inverter 1 output below expectation' });
  const v = await as('service.manager@example.invalid', 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech', title: 'SYNTHETIC inverter 1 check with Edge diagnostics', idempotencyKey: `visit-${wo.id}` });
  return { delegationId: d.id, workOrderId: wo.id, visitId: v.id };
}
