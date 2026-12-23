// C.10.7: two people decide at the same moment. One decision is kept, and the other person is told; nobody is thanked for a change that was lost.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', MGR = U.energyMgr;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const post = (path: string, body: object, as: string = MGR) => h.req('POST', path, { as, body });
/** On PostgreSQL the row is held while both requests look at it, so that both have judged the same state before one of them writes. */
async function held<T>(table: 'work_orders' | 'field_sync_operations', key: 'id' | 'op_id', id: string, ask: () => Promise<T>): Promise<T> {
  if (!process.env.TEST_DATABASE_URL) return ask(); // the embedded database has one connection
  let asked!: Promise<T>;
  await h.deps.db.sys(async (q) => { await q.query(`SELECT 1 FROM ${table} WHERE ${key}=$1 FOR UPDATE`, [id]); asked = ask(); await new Promise((r) => setTimeout(r, 400)); });
  return asked;
}
/** Both at once: one is done, the other refused as a conflict. Returns the one that was done. */
async function oneOf(...asked: Promise<{ status: number; json: any }>[]) {
  const r = await Promise.all(asked), done = r.filter((x) => x.status < 300);
  expect(r.map((x) => x.status).sort(), JSON.stringify(r.map((x) => x.json))).toEqual([expect.toSatisfy((s: number) => s < 300), 409]);
  return done[0]!.json;
}
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('a job', () => {
  const job = async () => (await post('/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC: two people, one job' })).json.id as string;
  it('that is finished by one person is not cancelled by another', async () => {
    const id = await job(); await post(`/v1/work-orders/${id}/state`, { state: 'in_progress' });
    const won = await held('work_orders', 'id', id, () => oneOf(post(`/v1/work-orders/${id}/state`, { state: 'done', findings: 'SYNTHETIC: repaired and tested' }), post(`/v1/work-orders/${id}/state`, { state: 'cancelled' })));
    const [w] = await sys('SELECT state, completed_at FROM work_orders WHERE id=$1', [id]);
    expect(w.state).toBe(won.state); expect(Boolean(w.completed_at)).toBe(won.state === 'done');
    expect((await sys(`SELECT action FROM audit_events WHERE target_id=$1 AND action IN ('workorder.done','workorder.cancelled')`, [id])).length).toBe(1);
  });
  it('that is finished meanwhile gets no new technician', async () => {
    const id = await job(); await post(`/v1/work-orders/${id}/state`, { state: 'in_progress' });
    const who = (await h.req('GET', `/v1/work-orders/${id}/assignees`, { as: MGR })).json.data[0].userId;
    const [end, late] = await held('work_orders', 'id', id, () => Promise.all([post(`/v1/work-orders/${id}/state`, { state: 'done', findings: 'SYNTHETIC: repaired' }), post(`/v1/work-orders/${id}/assign`, { assigneeUserId: who })]));
    const [w] = await sys('SELECT state, assignee_user_id FROM work_orders WHERE id=$1', [id]);
    expect(end.status).toBe(200); expect(w).toEqual({ state: 'done', assignee_user_id: late.status === 200 ? who : null }); // named before the end, or refused after it
    expect((await post(`/v1/work-orders/${id}/assign`, { assigneeUserId: who })).status).toBe(409);
  });
});

describe('a finding of an inspection', () => {
  const inspection = async () => (await post('/v1/inspections', { energySiteId: SITE, kind: 'electrical', title: 'SYNTHETIC inspection', performedOn: '2026-11-19' })).json.id as string;
  const finding = async (i: string) => (await post(`/v1/inspections/${i}/findings`, { defectClass: 'earthing', severity: 'minor', observation: 'SYNTHETIC: loose clamp' })).json.id as string;
  const evidence = async (f: string) => { const id = `doc_${f.replace(/\W|_/g, '')}`; await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, filename, storage_ref, sha256, size_bytes, uploaded_by, state, scan_status) VALUES ($1,'ten_harbour','finding',$2,'photo','clamp.jpg','s3://x/'||$1,$3,10,'usr_energymgr','stored','clean')`, [id, f, 'b'.repeat(64)]); return id; };

  it('gets one work order', async () => {
    const f = await finding(await inspection()), before = Number((await sys('SELECT count(*) AS n FROM work_orders'))[0].n);
    const won = await oneOf(post(`/v1/findings/${f}/work-order`, {}), post(`/v1/findings/${f}/work-order`, {}));
    expect(Number((await sys('SELECT count(*) AS n FROM work_orders'))[0].n)).toBe(before + 1);
    expect((await sys('SELECT work_order_id FROM inspection_findings WHERE id=$1', [f]))[0].work_order_id).toBe(won.workOrderId);
  });
  it('that was resolved with evidence stays resolved: its risk cannot be accepted afterwards, nor at the same moment', async () => {
    const f = await finding(await inspection()), doc = await evidence(f);
    expect((await post(`/v1/findings/${f}/resolve`, { evidenceDocumentId: doc, note: 'SYNTHETIC: clamp tightened' })).status).toBe(200);
    expect((await post(`/v1/findings/${f}/accept-risk`, { reason: 'SYNTHETIC: cleaning is planned anyway' })).status).toBe(409);
    expect((await sys('SELECT status, resolution_note FROM inspection_findings WHERE id=$1', [f]))[0]).toEqual({ status: 'resolved', resolution_note: 'SYNTHETIC: clamp tightened' });
    const g = await finding(await inspection()), doc2 = await evidence(g);
    const won = await oneOf(post(`/v1/findings/${g}/resolve`, { evidenceDocumentId: doc2, note: 'SYNTHETIC: clamp tightened' }), post(`/v1/findings/${g}/accept-risk`, { reason: 'SYNTHETIC: cleaning is planned anyway' }));
    expect((await sys('SELECT status FROM inspection_findings WHERE id=$1', [g]))[0].status).toBe(won.status);
  });
  it('is not lost in an inspection that is closed at the same moment', async () => {
    const i = await inspection(); await post(`/v1/inspections/${i}/submit`, {});
    const [closed, added] = await Promise.all([post(`/v1/inspections/${i}/close`, {}), post(`/v1/inspections/${i}/findings`, { defectClass: 'earthing', severity: 'minor', observation: 'SYNTHETIC: found late' })]);
    expect([closed.status, added.status].filter((s) => s < 300)).toHaveLength(1); // closed without it, or open with it
  });
});

it('a warranty claim brings one new device', async () => {
  const claim = (await post('/v1/warranty-claims', { deviceId: 'edev_harbour_inv2', faultDescription: 'SYNTHETIC insulation fault' })).json.id as string;
  for (const status of ['submitted', 'approved']) await post(`/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC step' });
  const replaced = (serial: string) => post(`/v1/warranty-claims/${claim}/status`, { status: 'replaced', note: 'SYNTHETIC exchange', replacement: { manufacturer: 'SYNTHETIC', model: 'INV-2', serial } });
  const won = await oneOf(replaced('SYN-ONCE-1'), replaced('SYN-ONCE-2'));
  expect((await sys(`SELECT id FROM energy_devices WHERE serial LIKE 'SYN-ONCE-%'`)).map((x) => x.id)).toEqual([won.replacementDeviceId]);
  expect((await sys('SELECT replaced_by FROM energy_devices WHERE id=$1', ['edev_harbour_inv2']))[0].replaced_by).toBe(won.replacementDeviceId);
});

it('an exception of Tropos Field is decided once, and the person whose decision was not kept is told', async () => {
  const id = 'op_c107_at_once_1', NOW = h.deps.now().toISOString();
  for (const [user, email] of [['usr_c107_s1', 'c107.s1'], ['usr_c107_s2', 'c107.s2']]) {
    await sys(`INSERT INTO users (id, email, display_name) VALUES ($1,$2,'SYNTHETIC supervisor')`, [user, `${email}@example.invalid`]);
    await sys(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_reap','field_supervisor')`, [user]);
  }
  await sys(`INSERT INTO field_sync_operations (op_id, tenant_id, user_id, kind, result, reason, payload, received_at) VALUES ($1,'ten_reap','usr_tech','observation.create','conflict','SYNTHETIC','{}',$2)`, [id, NOW]);
  const decide = (who: string, resolution: string) => post(`/v1/field/sync/exceptions/${id}/resolve`, { resolution, note: 'SYNTHETIC decision' }, `${who}@example.invalid`);
  const won = await held('field_sync_operations', 'op_id', id, () => oneOf(decide('c107.s1', 'discarded'), decide('c107.s2', 'reentered')));
  expect((await sys('SELECT resolution FROM field_sync_operations WHERE op_id=$1', [id]))[0].resolution).toBe(won.resolution);
});
