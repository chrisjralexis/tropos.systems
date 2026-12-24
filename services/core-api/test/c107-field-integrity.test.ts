// C.10.7: what a technician recorded keeps its meaning when it arrives late. A reading is judged on the day it was taken, hours cannot lie
// in the future or be counted twice without being noticed, and no list ends silently. Synthetic people and equipment only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', HOUR = 3_600_000, SUP = 'c107.supervisor@example.invalid', TECH = 'c107.tech@example.invalid';
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const req = (method: string, path: string, as: string, body?: unknown) => h.req(method, path, { as, body });
const at = (hours: number) => new Date(h.deps.now().getTime() + hours * HOUR).toISOString();
let seq = 0, visit = '';
const send = async (kind: string, payload: Record<string, unknown>, visitId = visit) => (await req('POST', '/v1/field/sync', TECH, { protocol: 1, operations: [{ opId: `op_c107_${String(++seq).padStart(4, '0')}`, kind, visitId, payload, createdAt: h.deps.now().toISOString() }] })).json.results[0];
const reading = (instrumentId: string, observedAt: string) => send('measurement.create', { parameter: 'insulation_resistance', value: 120, unit: 'MOhm', provenance: 'instrument', instrumentId, observedAt });
const label = async (id: string) => (await sys('SELECT instrument_label FROM field_measurements WHERE id=$1', [id]))[0].instrument_label as string;
const instrument = async (name: string) => (await req('POST', '/v1/field/instruments', SUP, { tenantId: 'ten_harbour', name: `SYNTHETIC ${name}`, serial: `SYN-${name}` })).json.id as string;
const certificate = async (id: string, dueOn: string) => {
  const doc = `doc_c107_${++seq}`;
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, filename, storage_ref, sha256, size_bytes, uploaded_by, state, scan_status) VALUES ($1,'ten_harbour','field_instrument',$2,'calibration_certificate','SYNTHETIC.pdf','s3://x/'||$1,repeat('a',64),10,'usr_c107_sup','stored','clean')`, [doc, id]);
  const r = await req('POST', `/v1/field/instruments/${id}/calibration`, SUP, { documentId: doc, dueOn }); expect(r.status, JSON.stringify(r.json)).toBe(200); return r.json;
};

beforeAll(async () => {
  h = await harness(); // it is 20 November 2026, 11:00 in Grenada
  for (const [id, email, role] of [['usr_c107_sup', SUP, 'field_supervisor'], ['usr_c107_tech', TECH, 'field_technician']]) {
    await sys(`INSERT INTO users (id, email, display_name, mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.10.7 user',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_harbour',$2)`, [id, role]);
  }
  await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ('wo_c107','ten_harbour',$1,'preventive','SYNTHETIC yearly look','open','usr_energymgr')`, [SITE]);
  const v = await req('POST', '/v1/field/visits', U.energyMgr, { workOrderId: 'wo_c107', activity: 'preventive_maintenance', assigneeUserId: 'usr_c107_tech' }); expect(v.status, JSON.stringify(v.json)).toBe(201); visit = v.json.id;
  for (const action of ['accept', 'start']) expect((await req('POST', `/v1/field/visits/${visit}/transition`, TECH, { action })).status).toBe(200);
});
afterAll(async () => { await h.close(); });

it('a step that is not possible is refused in plain words (C.11C)', async () => {
  const r = await req('POST', `/v1/field/visits/${visit}/transition`, TECH, { action: 'resume' });
  expect(r.status).toBe(409); expect(r.json.error.message).toBe('an in progress visit cannot be resumed');
});

describe('a reading is judged on the day it was taken, not on the day it arrives', () => {
  it('taken before the certificate ran out, sent afterwards: calibrated', async () => {
    const id = await instrument('A'); await certificate(id, '2026-11-20');
    const taken = at(0); h.advance(72 * HOUR);
    const late = await reading(id, taken); expect(late.result).toBe('applied'); expect(await label(late.entityId)).toMatch(/— calibrated at time of reading/);
    const today = await reading(id, at(0)); expect(await label(today.entityId)).toMatch(/calibration expired at time of reading/);
    h.advance(-72 * HOUR);
  });
  it('taken before there was a certificate: no evidence, whatever was added later; a replaced certificate still speaks for its own time', async () => {
    const id = await instrument('B'), first = at(0);
    h.advance(24 * HOUR); await certificate(id, '2026-11-25'); const second = at(1);
    h.advance(48 * HOUR); await certificate(id, '2027-11-23'); // the yearly renewal
    expect(await label((await reading(id, first)).entityId)).toMatch(/no calibration evidence at time of reading/);
    expect(await label((await reading(id, second)).entityId)).toMatch(/— calibrated at time of reading/);
    h.advance(-72 * HOUR);
  });
  it('the last valid day lasts until midnight in Grenada, not until 8 in the evening', async () => {
    const id = await instrument('C'); await certificate(id, '2026-11-20');
    h.advance(11 * HOUR); // 22:00 on the 20th there; the 21st in UTC
    expect((await req('GET', '/v1/field/instruments', SUP)).json.data.find((i: any) => i.id === id).calibrationState).toBe('calibrated');
    expect(await label((await reading(id, at(0))).entityId)).toMatch(/— calibrated at time of reading/);
    h.advance(3 * HOUR);
    expect((await req('GET', '/v1/field/instruments', SUP)).json.data.find((i: any) => i.id === id).calibrationState).toBe('calibration_expired');
    h.advance(-14 * HOUR);
  });
  it('an instrument taken out of use keeps the readings made before that, also when they arrive after it; later ones are refused with the reason', async () => {
    const id = await instrument('D'), before = at(0); h.advance(5 * HOUR);
    expect((await req('POST', `/v1/field/instruments/${id}/retire`, SUP, { reason: 'SYNTHETIC: it was dropped' })).status).toBe(200); h.advance(HOUR);
    expect((await reading(id, before)).result).toBe('applied');
    expect(await reading(id, at(0))).toMatchObject({ result: 'rejected', reason: expect.stringMatching(/taken out of use/) });
    h.advance(-6 * HOUR);
  });
});

describe('hours', () => {
  it('cannot lie in the future', async () => {
    expect(await send('time.record', { kind: 'work', startedAt: at(-1), endedAt: at(2) })).toMatchObject({ result: 'rejected', reason: expect.stringMatching(/future/) });
    expect((await send('time.record', { kind: 'work', startedAt: at(-3), endedAt: at(-2) })).result).toBe('applied');
  });
  it('that were recorded twice are pointed out to the supervisor; one that was sent back no longer counts', async () => {
    const twice = (await send('time.record', { kind: 'work', startedAt: at(-2.5), endedAt: at(-1.5) })).entityId; // half an hour of it is already there
    const team = async () => (await req('GET', `/v1/field/time-entries?scope=team&visitId=${visit}`, SUP)).json.data as { id: string; overlaps: boolean }[];
    expect((await team()).map((t) => t.overlaps)).toEqual([true, true]);
    expect((await req('POST', `/v1/field/time-entries/${twice}/decision`, SUP, { decision: 'reject', note: 'SYNTHETIC: typed twice' })).status).toBe(200);
    expect((await team()).map((t) => t.overlaps)).toEqual([false, false]);
  });
  it('of one visit are all there, however many the team has', async () => {
    await sys(`INSERT INTO field_time_entries (id, tenant_id, visit_id, user_id, kind, started_at, ended_at, created_at) SELECT 'fte_c107_'||n, 'ten_harbour', $1, 'usr_c107_sup', 'work', $2::timestamptz + n * interval '1 hour', $2::timestamptz + n * interval '1 hour' + interval '30 minutes', now() FROM generate_series(1, 600) n`, [visit, at(-2000)]);
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ('wo_c107b','ten_harbour',$1,'preventive','SYNTHETIC old work','open','usr_energymgr')`, [SITE]);
    const old = (await req('POST', '/v1/field/visits', U.energyMgr, { workOrderId: 'wo_c107b', activity: 'preventive_maintenance', assigneeUserId: 'usr_c107_tech' })).json.id;
    expect((await send('time.record', { kind: 'work', startedAt: at(-3000), endedAt: at(-2999) }, old)).result).toBe('applied');
    const r = (await req('GET', `/v1/field/time-entries?scope=team&visitId=${old}`, SUP)).json; expect(r.data).toHaveLength(1); expect(r.truncated).toBe(false);
    expect((await req('GET', '/v1/field/time-entries?scope=team', SUP)).json).toMatchObject({ truncated: true });
    expect((await req('GET', `/v1/field/time-entries?scope=team&visitId=${old}`, U.host)).status).toBe(403);
  });
});
