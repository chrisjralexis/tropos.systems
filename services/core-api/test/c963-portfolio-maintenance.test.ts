// C.9.6.3 (B34): portfolio maintenance and due-date management. Indicators are computed only from recorded states,
// due dates and times; due dates are operational, not contractual (no SLA, so no "breach"); every row and count is
// limited to facilities the viewer may read, server-side. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { dueStatus } from '../src/modules/portfolio-maintenance';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const get = (as: string, q = '') => h.req('GET', `/v1/energy/maintenance/portfolio${q}`, { as });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const day = (offset: number) => new Date(h.deps.now().getTime() + offset * 86_400_000).toISOString().slice(0, 10);

describe('due status', () => {
  it('is judged against the recorded due date, in the local calendar; unknown completion is never counted late', () => {
    expect(dueStatus({ state: 'open', dueOn: '2026-11-10', completedOn: null }, '2026-11-20')).toBe('overdue');
    expect(dueStatus({ state: 'open', dueOn: '2026-11-25', completedOn: null }, '2026-11-20')).toBe('due_soon');
    expect(dueStatus({ state: 'scheduled', dueOn: '2026-12-25', completedOn: null }, '2026-11-20')).toBe('on_track');
    expect(dueStatus({ state: 'open', dueOn: null, completedOn: null }, '2026-11-20')).toBe('no_due_date');
    expect(dueStatus({ state: 'done', dueOn: '2026-11-10', completedOn: '2026-11-10' }, '2026-11-20')).toBe('completed_on_time');
    expect(dueStatus({ state: 'done', dueOn: '2026-11-10', completedOn: '2026-11-11' }, '2026-11-20')).toBe('completed_late');
    expect(dueStatus({ state: 'done', dueOn: '2026-11-10', completedOn: null }, '2026-11-20')).toBe('completed_date_unknown');
    expect(dueStatus({ state: 'cancelled', dueOn: '2026-11-10', completedOn: null }, '2026-11-20')).toBe('cancelled');
  });
});

describe('portfolio maintenance workspace', () => {
  it('the asset manager sees every managed organisation, an attention queue led by overdue work, and the label is not an SLA', async () => {
    const r = await get(U.energyMgr);
    expect(r.status).toBe(200);
    expect(r.json.label).toBe('Maintenance and due-date performance');
    expect(r.json.basis).toMatch(/not contractual service levels/);
    expect(JSON.stringify(r.json)).not.toMatch(/breach/i);
    const orgs = r.json.filters.organisations.map((o: any) => o.id).sort();
    expect(orgs).toEqual(expect.arrayContaining(['ten_coral', 'ten_harbour', 'ten_reap']));
    expect(r.json.summary.overdue).toBeGreaterThanOrEqual(1);
    expect(r.json.attention[0]).toMatchObject({ siteId: 'esite_res_morne' });
    expect(r.json.attention[0].reasons.join(' ')).toMatch(/overdue/);
    for (const a of r.json.attention) expect(a.severeFindings > 0, a.siteId).toBe(/finding/.test(a.reasons.join(' '))); // C.10.3B: a number, not only a sentence
    const wo4 = r.json.workOrders.find((w: any) => w.id === 'wo_4');
    expect(wo4).toMatchObject({ dueStatus: 'overdue', severity: 'minor', severitySource: 'alarm', assignee: null });
    expect(wo4.daysOverdue).toBeGreaterThanOrEqual(1);
  });

  it('cross-tenant: a customer sees only their own facility; a driver and an organisation administrator are refused', async () => {
    const r = await get(U.harbour);
    expect(r.status).toBe(200);
    expect(new Set(r.json.workOrders.map((w: any) => w.tenantId))).toEqual(new Set(['ten_harbour']));
    expect(r.json.attention.every((a: any) => a.siteId === 'esite_harbour_cold')).toBe(true);
    expect(r.json.filters.organisations).toEqual([{ id: 'ten_harbour', name: expect.any(String) }]);
    expect(JSON.stringify(r.json)).not.toMatch(/esite_coral_resort|esite_res_morne|wo_2|wo_4/);
    // Asking for another organisation's facility by filter returns nothing of it.
    const other = await get(U.harbour, '?siteId=esite_coral_resort');
    expect(other.json.workOrders).toEqual([]);
    expect(other.json.summary.open + other.json.summary.scheduled + other.json.summary.inProgress).toBe(0);
    expect((await get(U.driver)).status).toBe(403);
    expect((await get(U.orgAdmin)).status).toBe(403);
  });

  it('a technician granted one site sees only that site', async () => {
    const r = await get(U.tech);
    expect(r.status).toBe(200);
    expect(new Set(r.json.workOrders.map((w: any) => w.siteId))).toEqual(new Set(['esite_harbour_cold']));
  });

  it('filters, sorting and pagination work on the server; the totals reflect the filter', async () => {
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, due_on, created_by) SELECT 'wo_c963_' || g, 'ten_coral', 'esite_coral_resort', 'preventive', 'SYNTHETIC preventive check ' || g, 'open', $1::date + g, 'usr_energymgr' FROM generate_series(1, 12) g`, [day(1)]);
    const p0 = await get(U.energyMgr, '?siteId=esite_coral_resort&kind=preventive&pageSize=5&page=0&sort=due');
    expect(p0.json.total).toBe(12);
    expect(p0.json.workOrders).toHaveLength(5);
    const dues = p0.json.workOrders.map((w: any) => w.dueOn);
    expect([...dues].sort()).toEqual(dues);
    const p2 = await get(U.energyMgr, '?siteId=esite_coral_resort&kind=preventive&pageSize=5&page=2');
    expect(p2.json.workOrders).toHaveLength(2);
    const soon = await get(U.energyMgr, '?siteId=esite_coral_resort&due=due_soon');
    expect(soon.json.workOrders.every((w: any) => w.dueStatus === 'due_soon')).toBe(true);
    const unassigned = await get(U.energyMgr, '?assignee=none&state=active');
    expect(unassigned.json.workOrders.every((w: any) => w.assignee === null && !['done', 'cancelled'].includes(w.state))).toBe(true);
    const mine = await get(U.tech, '?assignee=me');
    expect(mine.json.workOrders.every((w: any) => w.assignee?.id === 'usr_tech')).toBe(true);
    expect((await get(U.energyMgr, '?pageSize=1000')).status).toBe(400);
  });

  it('completion against due dates and time to resolve use recorded completion times only', async () => {
    const created = new Date(h.deps.now().getTime() - 10 * 86_400_000).toISOString();
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, due_on, created_by, created_at, completed_at, updated_at) VALUES
      ('wo_c963_ontime', 'ten_harbour', 'esite_harbour_cold', 'corrective', 'SYNTHETIC on time', 'done', $1, 'usr_energymgr', $3, $4, now()),
      ('wo_c963_late', 'ten_harbour', 'esite_harbour_cold', 'corrective', 'SYNTHETIC late', 'done', $2, 'usr_energymgr', $3, $4, now())`,
      [day(-1), day(-5), created, new Date(h.deps.now().getTime() - 2 * 86_400_000).toISOString()]);
    const r = await get(U.harbour, '?state=done');
    const ontime = r.json.workOrders.find((w: any) => w.id === 'wo_c963_ontime');
    const late = r.json.workOrders.find((w: any) => w.id === 'wo_c963_late');
    expect(ontime).toMatchObject({ dueStatus: 'completed_on_time', daysToResolve: 8 });
    expect(late).toMatchObject({ dueStatus: 'completed_late', daysToResolve: 8 });
    // wo_1 (seed) has no recorded completion time: it is neither on time nor late.
    expect(r.json.workOrders.find((w: any) => w.id === 'wo_1')?.dueStatus).toBe('completed_date_unknown');
    expect(r.json.summary.completedWithDueDate).toBe(2);
    expect(r.json.summary.completedOnTimePct).toBe(50);
    expect(r.json.summary.completedDateUnknown).toBeGreaterThanOrEqual(1);
  });

  it('recurring corrective work on the same device is surfaced', async () => {
    const [d] = await sys(`SELECT id FROM energy_devices WHERE energy_site_id='esite_harbour_cold' LIMIT 1`);
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, device_id, kind, title, state, created_by) VALUES
      ('wo_c963_r1','ten_harbour','esite_harbour_cold',$1,'corrective','SYNTHETIC repeat fault 1','open','usr_energymgr'),
      ('wo_c963_r2','ten_harbour','esite_harbour_cold',$1,'corrective','SYNTHETIC repeat fault 2','open','usr_energymgr')`, [d.id]);
    const r = await get(U.energyMgr, '?siteId=esite_harbour_cold');
    expect(r.json.recurring.some((x: any) => x.siteId === 'esite_harbour_cold' && x.count >= 2)).toBe(true);
  });
});
