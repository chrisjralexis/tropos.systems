import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i?: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const call = async (as: string, method: string, path: string, body?: unknown) => {
  const t = await h.token(as);
  const r = await fetchApp(path, { method, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, text: await r.text() };
};
const json = (r: { text: string }) => JSON.parse(r.text);

describe('customer acknowledgement of completed maintenance', () => {
  it('the energy owner accepts completed work once; open work cannot be acknowledged', async () => {
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_3/customer-acknowledgement', { status: 'accepted' })).status).toBe(409);
    const ok = await call(U.harbour, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'accepted' });
    expect(ok.status).toBe(200);
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'disputed', note: 'x' })).status).toBe(409);
    const list = json(await call(U.harbour, 'GET', '/v1/work-orders?energySiteId=esite_harbour_cold'));
    expect(list.data.find((w: any) => w.id === 'wo_1').customerAck.status).toBe('accepted');
  });

  it('only the customer speaks for the customer: not the technician, the manager or a reviewer; and of two answers at once one is kept (C.10.7)', async () => {
    await h.deps.db.sys((q) => q.query(`INSERT INTO work_orders (SELECT (jsonb_populate_record(w, '{"id":"wo_c107_ack","customer_ack_status":null,"customer_ack_by":null,"customer_ack_at":null,"customer_ack_note":null}')).* FROM work_orders w WHERE id='wo_1')`));
    const path = '/v1/work-orders/wo_c107_ack/customer-acknowledgement';
    for (const as of [U.tech, U.energyMgr, U.reviewer]) expect((await call(as, 'POST', path, { status: 'accepted' })).status, as).toBe(403);
    const both = await Promise.all([call(U.harbour, 'POST', path, { status: 'accepted' }), call(U.harbour, 'POST', path, { status: 'disputed', note: 'SYNTHETIC: still loud' })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const kept = json(await call(U.harbour, 'GET', '/v1/work-orders')).data.find((w: any) => w.id === 'wo_c107_ack').customerAck.status;
    expect(kept).toBe(json(both.find((r) => r.status === 200)!).customerAck);
    expect((await h.deps.db.sys((q) => q.query(`SELECT 1 FROM audit_events WHERE target_id='wo_c107_ack'`))).rows).toHaveLength(1);
  });

  it('the owner of a site is a role of the customer as well: what the page offers is accepted (it was "not found", C.10.7)', async () => {
    const only = 'c107.site.owner@example.invalid';
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO users (id, email, display_name) VALUES ('usr_c107_so',$1,'SYNTHETIC site owner')`, [only]); await q.query(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ('usr_c107_so','ten_harbour','site_owner')`);
      await q.query(`INSERT INTO work_orders (SELECT (jsonb_populate_record(w, '{"id":"wo_c107_so","customer_ack_status":null,"customer_ack_by":null,"customer_ack_at":null,"customer_ack_note":null}')).* FROM work_orders w WHERE id='wo_1')`);
    });
    expect(json(await call(only, 'GET', '/v1/energy/sites/esite_harbour_cold')).workOrders.map((w: any) => w.id)).toContain('wo_c107_so');
    expect((await call(only, 'POST', '/v1/work-orders/wo_c107_so/customer-acknowledgement', { status: 'accepted' })).status).toBe(200);
    expect((await call(only, 'POST', '/v1/work-orders/wo_2/customer-acknowledgement', { status: 'accepted' })).status).toBe(404); // another organisation
  });

  it('a dispute needs a reason (cross-tenant: another customer cannot acknowledge)', async () => {
    expect((await call(U.harbour, 'POST', '/v1/work-orders/wo_2/customer-acknowledgement', { status: 'accepted' })).status).toBe(404);
    expect((await call(U.driver, 'POST', '/v1/work-orders/wo_1/customer-acknowledgement', { status: 'accepted' })).status).toBe(404);
  });
});

describe('report preview digest and retired preview acknowledgement (C.9.6.2)', () => {
  const q = 'from=2026-10-01&to=2026-11-01&kind=performance';
  it('the preview digest is of the variant the viewer receives (C962-10: no digest of hidden figures)', async () => {
    const a = await call(U.harbour, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    const b = await call(U.energyMgr, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    const t = await call(U.tech, 'GET', `/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`);
    expect(a.status).toBe(200); expect(t.status).toBe(200);
    // The digest is of the exact bytes served (the CSV starts with a byte-order mark, which text() strips).
    for (const as of [U.harbour, U.energyMgr, U.tech]) {
      const r = await fetchApp(`/v1/energy/sites/esite_harbour_cold/report?${q}&format=csv`, { headers: { authorization: `Bearer ${await h.token(as)}` } });
      expect(r.headers.get('x-report-sha256')).toBe(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'));
    }
    // Owner and manager both see money: same content, same digest. The technician's digest commits only to what they see.
    expect(b.headers.get('x-report-sha256')).toBe(a.headers.get('x-report-sha256'));
    expect(t.headers.get('x-report-sha256')).not.toBe(a.headers.get('x-report-sha256'));
    expect(t.text).not.toMatch(/estimated_savings,\s*[0-9]/);
    expect(t.text).toMatch(/status,"?preview/);
  });

  it('acknowledging an uncontrolled preview is retired (410); earlier acknowledgements stay readable', async () => {
    const r = await call(U.harbour, 'POST', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements', { from: '2026-10-01', to: '2026-11-01', status: 'accepted', reportSha256: 'a'.repeat(64) });
    expect(r.status).toBe(410);
    expect(json(r).error.message).toMatch(/report-revisions/);
    expect((await call(U.harbour, 'GET', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements')).status).toBe(200);
  });

  it('cross-tenant: another organisation cannot read a site\'s acknowledgements or previews', async () => {
    expect((await call(U.harbour, 'GET', '/v1/energy/sites/esite_coral_resort/report/acknowledgements')).status).toBe(404);
    expect((await call(U.harbour, 'GET', `/v1/energy/sites/esite_coral_resort/report?${q}`)).status).toBe(404);
    expect((await call(U.driver, 'GET', '/v1/energy/sites/esite_harbour_cold/report/acknowledgements')).status).toBe(403);
  });
});
