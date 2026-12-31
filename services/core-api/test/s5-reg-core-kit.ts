// What the regression tests of stage 5 share (s5-reg-core-*.test.ts): people, a field visit, a gateway that signs, a country that publishes.
// Every person, organisation, reading, amount and file is SYNTHETIC.
import { expect } from 'vitest';
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { canonicalRequest, keyFingerprint, SIGNATURE_HEADERS as H } from '@tropos/edge-protocol';
import { harness, U } from './helpers';

export const PG = !!process.env.TEST_DATABASE_URL, DAY = 86_400_000, MIN = 60_000;
export type Kit = Awaited<ReturnType<typeof kit>>;
export type Answer = { status: number; json: any; headers: Headers };
export async function kit(env: Record<string, string> = {}) {
  const h = await harness({ AUTH_RATE_LIMIT_PER_MIN: '10000', ...env }), sys = (text: string, a: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, a)).then((r) => r.rows);
  const get = (path: string, as?: string): Promise<Answer> => h.req('GET', path, { as }), post = (path: string, as: string | undefined, body: unknown = {}, headers?: Record<string, string>): Promise<Answer> => h.req('POST', path, { as, body, headers });
  const at = (ms: number) => new Date(h.deps.now().getTime() + ms).toISOString();
  /** A synthetic person with one role, also with some sites only. */
  const person = async (name: string, tenant: string, role: string, siteIds: string[] | null = null) => { const id = `usr_s5_${name}`, email = `s5.${name}@example.invalid`;
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,$3,false) ON CONFLICT DO NOTHING`, [id, email, `SYNTHETIC ${name}`]); await sys('INSERT INTO memberships (user_id,tenant_id,role,site_ids) VALUES ($1,$2,$3,$4)', [id, tenant, role, siteIds]); return email; };
  const ok = (r: Answer, status = 200) => { expect(r.status, JSON.stringify(r.json)).toBe(status); return r.json; };
  return { h, sys, get, post, at, person, ok };
}

/** REAP works for Harbour Foods: a service manager, two supervisors, two technicians, and the approval of the customer. */
export async function fieldTeam(k: Kit) {
  const who = { svc: await k.person('svc', 'ten_reap', 'service_manager'), sup: await k.person('sup', 'ten_reap', 'field_supervisor'), sup2: await k.person('sup2', 'ten_reap', 'field_supervisor'), t1: await k.person('t1', 'ten_reap', 'field_technician'), t2: await k.person('t2', 'ten_reap', 'field_technician') };
  const d = k.ok(await k.post('/v1/service-delegations', who.svc, { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'], activities: ['preventive_maintenance'], effectiveFrom: k.at(-DAY), expiresAt: k.at(60 * DAY) }), 201);
  k.ok(await k.post(`/v1/service-delegations/${d.id}/decision`, U.harbour, { decision: 'approve' }));
  let n = 0, w = 0;
  const id = () => `op_s5reg_${String(++n).padStart(5, '0')}`;
  const op = (kind: string, visitId: string, payload: object, baseVersion?: number) => ({ opId: id(), kind, visitId, payload, baseVersion, createdAt: k.at(0) });
  const note = (visitId: string, text = 'SYNTHETIC soiling on string 3') => op('observation.create', visitId, { kind: 'note', text, recordedAt: k.at(0) });
  const send = (as: string, ...operations: object[]) => k.post('/v1/field/sync', as, { protocol: 1, operations });
  const act = (visit: string, as: string, action: string, x: object = {}) => k.post(`/v1/field/visits/${visit}/transition`, as, { action, ...x });
  const job = async () => { const wo = `wo_s5_${++w}`; await k.sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour','esite_harbour_cold','preventive','SYNTHETIC yearly look','open','usr_energymgr')`, [wo]); return wo; };
  const visit = async (who_: 't1' | 't2' | 'sup', to: 'assigned' | 'started' = 'started', wo?: string) => {
    const v = k.ok(await k.post('/v1/field/visits', who.svc, { workOrderId: wo ?? await job(), activity: 'preventive_maintenance', providerTenantId: 'ten_reap', assigneeUserId: `usr_s5_${who_}` }), 201).id as string;
    if (to === 'started') for (const a of ['accept', 'start']) k.ok(await act(v, who[who_], a)); return v; };
  const upload = async (as: string, visitId: string, key: string, text = 'SYNTHETIC', filename = 'evidence.pdf') => { const r = await k.h.app.request(`/v1/documents/upload?ownerType=service_visit&ownerId=${visitId}&kind=inspection_report`, { method: 'POST', headers: { authorization: `Bearer ${await k.h.token(as)}`, 'content-type': 'application/pdf', 'x-filename': filename, 'idempotency-key': key }, body: `%PDF-1.4\n% ${text}\n%%EOF\n` }); return { status: r.status, json: await r.json() as any }; };
  return { ...who, delegation: d.id as string, op, note, send, act, job, visit, upload };
}

/** An approved gateway with one inverter, and its signed requests. */
export async function gateway(k: Kit, pollSeconds = 60) {
  const pair = generateKeyPairSync('ed25519'), der = pair.publicKey.export({ type: 'spki', format: 'der' });
  const made = k.ok(await k.post('/v1/edge/gateways', U.energyMgr, { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name: 'SYNTHETIC gateway', pollSeconds }), 201), id = made.gateway.id as string;
  const enrol = () => k.post('/v1/edge/enrol', undefined, { code: made.enrolmentCode, publicKey: der.toString('base64'), agentVersion: '0.1.0-alpha.1' });
  const approve = (fingerprint = keyFingerprint(der)) => k.post(`/v1/edge/gateways/${id}/approve`, U.energyMgr, { fingerprint });
  const signed = async (path: string, payload: unknown, o: { nonce?: string; ts?: string; key?: KeyObject; raw?: string } = {}) => { const raw = JSON.stringify(payload), ts = o.ts ?? k.at(0), nonce = o.nonce ?? randomBytes(12).toString('hex'), signature = sign(null, Buffer.from(canonicalRequest('POST', path, ts, nonce, raw)), o.key ?? pair.privateKey).toString('base64');
    const r = await k.h.app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', [H.gateway]: id, [H.timestamp]: ts, [H.nonce]: nonce, [H.signature]: signature }, body: o.raw ?? raw }); return { status: r.status, json: await r.json() as any }; };
  const reading = (parameter: string, value: number | null, unit: string, minutesAgo = 0, x: object = {}) => { const t = k.at(-minutesAgo * MIN); return { equipment: 'edev_harbour_inv1', parameter, value, unit, observedAt: t, collectedAt: t, profile: 'synthetic.inverter@1', quality: 'good', ...x }; };
  const batch = (batchId: string, observations: object[], sequence = 1) => ({ protocol: 1, agent: { version: '0.1.0-alpha.1', hardware: 'SYNTHETIC lab' }, configRevision: 1, batch: { id: batchId, sequence, createdAt: k.at(0) }, observations });
  const map = () => k.post(`/v1/edge/gateways/${id}/mappings`, U.energyMgr, { deviceId: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '192.168.1.20' });
  return { id, enrol, approve, map, signed, reading, batch, send: (batchId: string, observations: object[]) => signed('/v1/edge/telemetry', batch(batchId, observations)) };
}

/** A country submits, reviews, approves and publishes a file, by three people. */
const PEOPLE: Record<string, [string, string, string, string]> = { BB: ['transition.barbados-data', 'transition.barbados-reviewer', 'transition.barbados', 'tag_bb_ministry'], LC: ['transition.saintlucia-data', 'transition.saintlucia-reviewer', 'transition.saintlucia', 'tag_lc_ministry'], JM: ['transition.jamaica-data', 'transition.jamaica-reviewer', 'transition.jamaica', 'tag_jm_ministry'] };
export const FOUR = 'transition.fourcountries@example.invalid';
export const official = (country: string, i: 0 | 1 | 2) => `${PEOPLE[country]![i]}@example.invalid`;
export const solarDiesel = (solar: number, diesel: number) => (metric: string, tech: string) => (metric === 'generation_mwh' ? (tech === 'solar_utility' ? solar : tech === 'diesel' ? diesel : null) : metric === 'diesel_litres' ? diesel * 250 : null);
export const megawatts = (solar: number, diesel: number) => (metric: string, tech: string) => (metric !== 'capacity_mw_ac' ? null : tech === 'solar_utility' ? solar : tech === 'diesel' ? diesel : null);
export async function submit(k: Kit, country: string, kind: string, period: string, value: (metric: string, tech: string) => number | null, edit = (csv: string) => csv) {
  const t = await k.h.app.request(`/v1/transition/jurisdictions/${country}/templates/${kind}?period=${period}`, { headers: { authorization: `Bearer ${await k.h.token(official(country, 0))}` } });
  const rows = (await t.text()).trim().split('\n').slice(1).map((l) => l.split(',')).filter((r) => r[0]).map((r) => { const v = value(r[2]!, r[3]!); return `${r[0]},${period},${r[2]},${r[3]},${v ?? ''},reported,,${v == null ? 'not_applicable' : 'complete'}`; });
  return k.post('/v1/transition/submissions', official(country, 0), { jurisdiction: country, agencyId: PEOPLE[country]![3], kind, period, title: `SYNTHETIC ${kind} ${period}`, csv: edit(['system_id,period,metric,technology,value,data_status,note,coverage', ...rows].join('\n')), sourceStatement: 'SYNTHETIC: invented for a test', synthetic: true });
}
export const decide = (k: Kit, country: string, id: string, action: string, i: 0 | 1 | 2 = action === 'review' ? 1 : 2, note?: string) => k.post(`/v1/transition/submissions/${id}/decision`, official(country, i), { action, note });
export async function publish(k: Kit, ...a: [string, string, string, (metric: string, tech: string) => number | null]) {
  const id = k.ok(await submit(k, ...a), 201).id as string; for (const s of ['review', 'approve', 'publish']) k.ok(await decide(k, a[0], id, s)); return id;
}
export const compare = async (k: Kit, query: string, as = FOUR) => k.ok(await k.get(`/v1/transition/regional?${query}`, as));
