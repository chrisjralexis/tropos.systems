// C.11A: two people at the same moment, and evidence of another place. Synthetic people and equipment only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>, seq = 0;
const SITE = 'esite_harbour_cold', TECH = 'c11a.tech@example.invalid', SUPS = ['c11a.sup1@example.invalid', 'c11a.sup2@example.invalid'];
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const req = (method: string, path: string, as: string, body?: unknown) => h.req(method, path, { as, body });
const at = (hours: number) => new Date(h.deps.now().getTime() + hours * 3_600_000).toISOString();
const send = async (visitId: string, kind: string, payload: Record<string, unknown>) => (await req('POST', '/v1/field/sync', TECH, { protocol: 1, operations: [{ opId: `op_c11a_${String(++seq).padStart(4, '0')}`, kind, visitId, payload, createdAt: at(0) }] })).json.results[0];
const move = (id: string, as: string, action: string, extra: object = {}) => req('POST', `/v1/field/visits/${id}/transition`, as, { action, ...extra });
async function visit() {
  const n = ++seq, wo = `wo_c11a_${n}`; await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour',$2,'preventive','SYNTHETIC job','open','usr_energymgr')`, [wo, SITE]);
  const v = await req('POST', '/v1/field/visits', U.energyMgr, { workOrderId: wo, activity: 'preventive_maintenance', assigneeUserId: 'usr_c11a_0' }); expect(v.status, JSON.stringify(v.json)).toBe(201);
  for (const a of ['accept', 'start']) expect((await move(v.json.id, TECH, a)).status).toBe(200); return v.json.id as string;
}
beforeAll(async () => {
  h = await harness();
  for (const [i, email] of [TECH, ...SUPS].entries()) { await sys(`INSERT INTO users (id, email, display_name, mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.11A user',false)`, [`usr_c11a_${i}`, email]); await sys(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_harbour',$2)`, [`usr_c11a_${i}`, i ? 'field_supervisor' : 'field_technician']); }
});
afterAll(async () => { await h.close(); });

describe('two supervisors at the same moment', () => {
  it('one decision on a visit counts, the other is told that the visit moved on', async () => {
    for (let i = 0; i < 5; i++) {
      const id = await visit(); await move(id, TECH, 'submit');
      const r = await Promise.all([move(id, SUPS[0]!, 'verify'), move(id, SUPS[1]!, 'request_changes', { note: 'SYNTHETIC: which inverter?' })]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
      const [state] = await sys('SELECT state FROM service_visits WHERE id=$1', [id]), events = await sys(`SELECT to_state FROM service_visit_events WHERE visit_id=$1 AND to_state IN ('verified','changes_requested')`, [id]);
      expect(events).toEqual([{ to_state: state.state }]); expect(state.state).toBe(r[0]!.status === 200 ? 'verified' : 'changes_requested');
    }
  });
  it('one decision on recorded time counts', async () => {
    const id = await visit(), entry = (await send(id, 'time.record', { kind: 'work', startedAt: at(-2), endedAt: at(-1) })).entityId;
    const r = await Promise.all([req('POST', `/v1/field/time-entries/${entry}/decision`, SUPS[0]!, { decision: 'approve' }), req('POST', `/v1/field/time-entries/${entry}/decision`, SUPS[1]!, { decision: 'reject', note: 'SYNTHETIC: too long' })]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await sys('SELECT status, decided_by FROM field_time_entries WHERE id=$1', [entry]))[0]).toEqual(r[0]!.status === 200 ? { status: 'approved', decided_by: 'usr_c11a_1' } : { status: 'rejected', decided_by: 'usr_c11a_2' });
  });
});

it('a photo, equipment or reading of another visit or facility is refused with the reason, and the record is not made', async () => {
  const mine = await visit(), other = await visit();
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, filename, storage_ref, sha256, size_bytes, uploaded_by, state, scan_status) VALUES ('doc_c11a','ten_harbour','service_visit',$1,'photo','SYNTHETIC.png','s3://x/doc_c11a',repeat('a',64),10,'usr_c11a_0','stored','clean')`, [other]);
  const [elsewhere] = await sys(`SELECT id FROM energy_devices WHERE energy_site_id <> $1 LIMIT 1`, [SITE]);
  const count = async () => (await sys('SELECT (SELECT count(*)::int FROM field_observations WHERE visit_id=$1) + (SELECT count(*)::int FROM field_measurements WHERE visit_id=$1) n', [mine]))[0].n, before = await count();
  const note = { kind: 'defect', severity: 'low', text: 'SYNTHETIC rattle', recordedAt: at(0) };
  expect(await send(mine, 'observation.create', { ...note, documentId: 'doc_c11a' })).toMatchObject({ result: 'rejected', reason: expect.any(String) });
  expect(await send(mine, 'observation.create', { ...note, deviceId: elsewhere.id })).toMatchObject({ result: 'rejected', reason: expect.any(String) });
  expect(await send(mine, 'measurement.create', { parameter: 'insulation_resistance', value: 1, unit: 'MOhm', provenance: 'manual', deviceId: elsewhere.id, observedAt: at(0) })).toMatchObject({ result: 'rejected' });
  expect(await count()).toBe(before);
  expect(await send(other, 'observation.create', { ...note, documentId: 'doc_c11a' })).toMatchObject({ result: 'applied' }); // in its own visit it is accepted
});
