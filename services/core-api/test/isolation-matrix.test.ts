// Cross-organisation isolation matrix (Phase 5 workflow 15): one organisation cannot read or act on another's
// financial, energy or operational records. Every probe must be refused (401/403/404) AND leak no identifying data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const ids: Record<string, string> = {};
beforeAll(async () => {
  h = await harness();
  const one = async (sql: string) => (await h.deps.db.sys((q) => q.query<any>(sql))).rows[0];
  ids.reapPayment = (await one(`SELECT id FROM payments WHERE tenant_id='ten_reap' LIMIT 1`)).id;
  ids.reapSession = (await one(`SELECT id FROM charging_sessions WHERE tenant_id='ten_reap' AND driver_tenant_id='ten_public' LIMIT 1`)).id;
  ids.gogFleetSession = (await one(`SELECT id FROM charging_sessions WHERE tenant_id='ten_reap' AND driver_tenant_id='ten_gog' LIMIT 1`)).id;
  ids.reapCharger = (await one(`SELECT id FROM chargers WHERE tenant_id='ten_reap' LIMIT 1`)).id;
  ids.coralDevice = (await one(`SELECT id FROM energy_devices WHERE tenant_id='ten_coral' LIMIT 1`)).id;
  ids.reapWorkOrder = (await one(`SELECT id FROM work_orders WHERE tenant_id <> 'ten_harbour' LIMIT 1`))?.id ?? 'wo_none';
  const doc = await h.req('POST', '/v1/documents', { as: U.host, body: { ownerType: 'energy_site', ownerId: 'esite_coral_resort', kind: 'datasheet', filename: 'coral-secret.pdf', sha256: 'a'.repeat(64), sizeBytes: 10 } });
  ids.coralDoc = doc.json.id;
});
afterAll(async () => { await h.close(); });

type Probe = [string, string, string, unknown?];
const LEAK = /Coral Cove|Harbour Foods|coral-secret|GND-REAP|usr_driver|@example\.invalid/;

const probes: Record<string, Probe[]> = {
  'Green Power operator → REAP financial and charging records': [
    ['GET', '/v1/payments/:reapPayment/status', U.greenOp], ['POST', '/v1/payments/:reapPayment/refunds', U.greenOp, { amountMinor: 100, reason: 'isolation probe', idempotencyKey: 'iso-refund-0001' }],
    ['GET', '/v1/sessions/:reapSession', U.greenOp], ['GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', U.greenOp],
    ['GET', '/v1/payments/reconciliation?date=2026-11-19&tenantId=ten_reap', U.greenOp], ['POST', '/v1/chargers/:reapCharger/commands', U.greenOp, { command: 'hard_reset', idempotencyKey: 'iso-cmd-00001' }],
    ['GET', '/v1/chargers/:reapCharger/messages', U.greenOp],
  ],
  'Harbour Foods (energy client) → Coral Cove energy records': [
    ['GET', '/v1/energy/sites/esite_coral_resort', U.harbour], ['GET', '/v1/energy/sites/esite_coral_resort/performance', U.harbour],
    ['GET', '/v1/energy/sites/esite_coral_resort/report', U.harbour], ['GET', '/v1/inspections?energySiteId=esite_coral_resort', U.harbour],
    ['GET', '/v1/warranty-claims?energySiteId=esite_coral_resort', U.harbour], ['GET', '/v1/documents/:coralDoc/content', U.harbour],
    ['POST', '/v1/warranty-claims', U.harbour, { deviceId: ':coralDevice', faultDescription: 'isolation probe fault text' }],
    ['POST', '/v1/inspections', U.harbour, { energySiteId: 'esite_coral_resort', kind: 'preventive', title: 'Probe', performedOn: '2026-11-20' }],
  ],
  'Site-scoped technician → other tenants and other sites': [
    ['GET', '/v1/energy/sites/esite_coral_resort', U.tech], ['GET', '/v1/energy/sites/esite_coral_resort/performance', U.tech],
    ['POST', '/v1/work-orders/:reapWorkOrder/state', U.tech, { state: 'in_progress' }], ['GET', '/v1/payments/:reapPayment/status', U.tech],
  ],
  'Fleet manager (Government fleet) → charging operator and energy client records': [
    ['GET', '/v1/sessions/:reapSession', U.fleetMgr], ['GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', U.fleetMgr],
    ['GET', '/v1/energy/sites/esite_harbour_cold', U.fleetMgr],
  ],
  'Site host (Coral Cove) → operator finance beyond its statement': [
    ['GET', '/v1/payments/:reapPayment/status', U.host], ['GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', U.host],
    ['GET', '/v1/energy/sites/esite_harbour_cold', U.host],
  ],
  'Driver → another organisation\'s operational data': [
    ['GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', U.driver], ['GET', '/v1/energy/sites/esite_harbour_cold', U.driver],
    ['GET', '/v1/platform/overview', U.driver], ['GET', '/v1/chargers/:reapCharger/messages', U.driver],
  ],
  'Platform admin without a support grant → customer records': [
    ['GET', '/v1/energy/sites/esite_harbour_cold', U.admin], ['GET', '/v1/sessions/:reapSession', U.admin],
    ['GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', U.admin], ['GET', '/v1/inspections?energySiteId=esite_harbour_cold', U.admin],
  ],
};

describe('cross-organisation isolation matrix', () => {
  for (const [title, list] of Object.entries(probes)) {
    it(title, async () => {
      for (const [method, path0, as, body] of list) {
        const path = path0.replace(/:([a-zA-Z]+)/g, (_, k) => ids[k] ?? `:${k}`);
        const b = body ? JSON.parse(JSON.stringify(body).replace(/":([a-zA-Z]+)"/g, (_, k) => `"${ids[k]}"`)) : undefined;
        const r = await h.req(method, path, { as, body: b });
        expect([401, 403, 404], `${method} ${path} as ${as} → ${r.status}`).toContain(r.status);
        expect(JSON.stringify(r.json ?? ''), `${method} ${path} leaked data`).not.toMatch(LEAK);
      }
    });
  }
  it('scoped lists return only the caller\'s own organisation (empty, never foreign rows)', async () => {
    const r = await h.req('GET', '/v1/csms/transactions?status=all', { as: U.fleetMgr });
    expect(r.status).toBe(200);
    const gogChargers = (await h.deps.db.sys((q) => q.query<any>(`SELECT id FROM chargers WHERE tenant_id='ten_gog'`))).rows.map((x: any) => x.id);
    expect(r.json.data.every((t: any) => gogChargers.includes(t.chargerId))).toBe(true);
    const e = await h.req('GET', '/v1/energy/sites', { as: U.harbour });
    expect(e.json.data.map((x: any) => x.id)).toEqual(['esite_harbour_cold']);
  });
  it('intended cross-organisation visibility: a fleet sees its own vehicles\' sessions at another operator\'s site', async () => {
    expect((await h.req('GET', `/v1/sessions/${ids.gogFleetSession}`, { as: U.fleetMgr })).status).toBe(200);
    expect([403, 404]).toContain((await h.req('GET', `/v1/sessions/${ids.gogFleetSession}`, { as: U.greenOp })).status);
  });
  it('row-level security blocks reads even if application code forgot a filter', async () => {
    const rows = await h.deps.db.tx({ tenantIds: ['ten_green'], userId: 'usr_green_op' }, async (q) => ({
      payments: (await q.query<any>(`SELECT count(*)::int n FROM payments WHERE tenant_id='ten_reap'`)).rows[0].n,
      sites: (await q.query<any>(`SELECT count(*)::int n FROM energy_sites`)).rows[0].n,
      inspections: (await q.query<any>(`SELECT count(*)::int n FROM inspections WHERE tenant_id<>'ten_green'`)).rows[0].n,
      disputes: (await q.query<any>(`SELECT count(*)::int n FROM payment_disputes WHERE tenant_id<>'ten_green'`)).rows[0].n,
      csms: (await q.query<any>(`SELECT count(*)::int n FROM csms_transactions WHERE tenant_id<>'ten_green'`)).rows[0].n,
      subscriptions: (await q.query<any>(`SELECT count(*)::int n FROM subscriptions WHERE tenant_id<>'ten_green'`)).rows[0].n,
    }));
    expect(rows).toEqual({ payments: 0, sites: 0, inspections: 0, disputes: 0, csms: 0, subscriptions: 0 });
  });
});
