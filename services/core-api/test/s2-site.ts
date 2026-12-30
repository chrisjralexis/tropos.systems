// The journey of stage 2 (ADR-0013): a facility whose output is low, a job ordered because of it, a service company with a delegation, a visit, and the
// readings after the work. Everything goes through the real doors, except the readings, which are written as a file import would leave them.
import { bench, Z } from './s1-site';
import { U } from './helpers';

export const YIELD = 220; // kWh a day expected of 50 kWp with the reference yield of 4.4
export const P = { service: 's2.service@example.invalid', supervisor: 's2.supervisor@example.invalid', tech: 's2.tech@example.invalid', tech2: 's2.tech2@example.invalid', other: 's2.other@example.invalid', own: 's2.own@example.invalid', reader: 's2.reader@example.invalid' };
export const DAY_MS = 86_400_000;
/** Midnight in Grenada at the beginning of a date. */
export const midnight = (date: string) => new Date(`${date}T04:00:00Z`);

export async function journey(env: Record<string, string> = {}) {
  const b = await bench(env), { h, sys, ok } = b;
  for (const [id, email, tenant, role] of [['usr_s2_svc', P.service, 'ten_reap', 'service_manager'], ['usr_s2_sup', P.supervisor, 'ten_reap', 'field_supervisor'], ['usr_s2_tech', P.tech, 'ten_reap', 'field_technician'], ['usr_s2_tech2', P.tech2, 'ten_reap', 'field_technician'],
    ['usr_s2_other', P.other, 'ten_green', 'energy_manager'], ['usr_s2_own', P.own, 'ten_harbour', 'field_technician'], ['usr_s2_reader', P.reader, 'ten_harbour', 'site_owner']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC person of stage 2',false)`, [id, email]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  /** `share` of the expected output on each day from `first`; only the quarter hours that `keep` allows. Without export or battery, so nothing contradicts. */
  const readings = async (site: string, first: string, days: number, share: number, o: { keep?: (hour: number, day: number) => boolean; poa?: number; quality?: string; export?: number } = {}) => {
    const rows: unknown[][] = [], start = midnight(first).getTime();
    for (let d = 0; d < days; d++) for (let q = 0; q < 96; q++) {
      const hour = q / 4, light = hour >= 6 && hour < 18; if (o.keep && !o.keep(hour, d)) continue;
      const g = light ? (YIELD * share) / 48 : 0, x = light ? o.export ?? 0 : 0;
      rows.push([new Date(start + d * DAY_MS + q * 900_000).toISOString(), g, Math.max(0, g - x), light ? 0 : 0, x, o.poa != null ? (light ? o.poa / 48 : 0) : null]);
    }
    await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, poa_irradiation_kwh_m2, source, quality, provider)
      SELECT 'ten_harbour', $1, t, g, c, i, e, poa, 'reported', $8, 'csv_import' FROM unnest($2::timestamptz[], $3::float8[], $4::float8[], $5::float8[], $6::float8[], $7::float8[]) AS r(t, g, c, i, e, poa)
      ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=EXCLUDED.generation_kwh, consumption_kwh=EXCLUDED.consumption_kwh, grid_export_kwh=EXCLUDED.grid_export_kwh, poa_irradiation_kwh_m2=EXCLUDED.poa_irradiation_kwh_m2`,
      [site, ...[0, 1, 2, 3, 4, 5].map((k) => rows.map((r) => r[k])), o.quality ?? 'good']);
  };
  const check = async (site: string, as: string = U.energyMgr) => h.req('GET', `/v1/energy/sites/${site}/output-check`, { as });
  const ask = (site: string, question: string, as: string = U.energyMgr, findingId?: string) => h.req('POST', `/v1/energy/sites/${site}/output-check/ask`, { as, body: { question, ...(findingId ? { findingId } : {}) } });
  /** Access of REAP to a facility: the customer approves it. `early`: given only because a finding was to be shown to it (`share: true`); delegate() puts its own in the place. */
  const access = new Map<string, { id: string; early: boolean }>();
  const allow = async (site: string, days: number) => {
    const at = (d: number) => new Date(h.deps.now().getTime() + d * DAY_MS).toISOString();
    const d = ok(await h.req('POST', '/v1/service-delegations', { as: P.service, body: { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [site], activities: ['corrective_maintenance', 'inspection'], effectiveFrom: at(-1), expiresAt: at(days) } }));
    ok(await h.req('POST', `/v1/service-delegations/${d.id}/decision`, { as: U.harbour, body: { decision: 'approve' } })); return d.id as string;
  };
  const delegate = async (site: string, o: { days?: number } = {}) => {
    const before = access.get(site), id = await allow(site, o.days ?? 60); access.set(site, { id, early: false });
    if (before?.early) ok(await h.req('POST', `/v1/service-delegations/${before.id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC: replaced' } })); return id;
  };
  /** Unless `share` is false, the finding is shown to REAP, which gets access first where it has none. */
  const order = async (site: string, lastDay: string, o: { as?: string; share?: boolean | string; title?: string } = {}) => {
    const share = o.share ?? true; if (share === true && !access.has(site)) access.set(site, { id: await allow(site, 60), early: true });
    return h.req('POST', '/v1/work-orders', { as: o.as ?? U.energyMgr, body: { energySiteId: site, kind: 'corrective', title: o.title ?? 'SYNTHETIC: look at the array', outputFinding: { lastDay, shareWith: share === true ? 'ten_reap' : share || null } } });
  };
  const visit = async (workOrderId: string, o: { own?: boolean; assignee?: string } = {}) => ok(await h.req('POST', '/v1/field/visits', { as: o.own ? U.energyMgr : P.service, body: { workOrderId, activity: 'corrective_maintenance', ...(o.own ? {} : { providerTenantId: 'ten_reap' }), assigneeUserId: o.assignee ?? (o.own ? 'usr_s2_own' : 'usr_s2_tech') } })).id as string;
  const act = async (id: string, as: string, action: string, extra: object = {}) => ok(await h.req('POST', `/v1/field/visits/${id}/transition`, { as, body: { action, ...extra } }));
  let n = 0;
  const record = async (id: string, as: string, observations: { kind?: string; severity?: string; text: string }[]) => ok(await h.req('POST', '/v1/field/sync', { as, body: { protocol: 1, operations: observations.map((o) => ({ opId: `op_s2_${String(++n).padStart(5, '0')}`, kind: 'observation.create', visitId: id, payload: { kind: o.kind ?? 'defect', ...(o.severity ? { severity: o.severity } : {}), text: o.text, recordedAt: h.deps.now().toISOString() }, createdAt: h.deps.now().toISOString() })) } }));
  const brief = (id: string, as: string) => h.req('GET', `/v1/field/visits/${id}/brief`, { as });
  /** What the assistant needs before it may be asked at all: a budget at each level for both products. */
  const budgets = async (tenants = ['ten_harbour', 'ten_reap']) => { for (const [scope, product, tenant] of [['platform', null, null], ['product', 'energy', null], ['product', 'field', null], ...tenants.flatMap((t) => [['tenant', 'energy', t], ['tenant', 'field', t]])] as [string, string | null, string | null][])
    await sys(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, max_output_tokens, updated_at) VALUES ($1,$2,$3,$4,1000000000,1000,$5) ON CONFLICT DO NOTHING`, [`aib_s2_${scope}_${product}_${tenant}`, scope, product, tenant, h.deps.now().toISOString()]); };
  return { ...b, readings, check, ask, order, delegate, visit, act, record, brief, budgets, zone: Z };
}
