// C.9.4.5 (B21): persisted, versioned ADVISORY fleet plans — snapshot, priorities, accept/reject, revise (new version,
// previous superseded), history, audit, tenant isolation, and never any charger control.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('advisory fleet plans (C.9.4.5)', () => {
  let plan: any;
  it('saves a snapshot of the current schedule with per-vehicle context and priorities, labelled advisory', async () => {
    const sched = (await h.req('GET', '/v1/fleet/schedule', { as: U.fleetMgr })).json.data as any[];
    expect(sched.length).toBeGreaterThan(0);
    const first = sched[0].vehicleId;
    const cmdsBefore = (await sys(`SELECT count(*)::int n FROM charger_commands`))[0].n;
    const r = await h.req('POST', '/v1/fleet/plans', { as: U.fleetMgr, body: { title: 'Thursday depot plan', priorities: { [first]: 1 }, note: 'first draft' } });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    plan = r.json;
    expect(plan).toMatchObject({ title: 'Thursday depot plan', status: 'proposed', version: 1, mode: 'advisory', controlsChargers: false, decidedBy: null });
    expect(plan.items).toHaveLength(sched.length);
    const it0 = plan.items.find((i: any) => i.vehicleId === first);
    expect(it0.priority).toBe(1);
    expect(plan.items[0].vehicleId).toBe(first); // ordered by priority
    const s0 = sched.find((x) => x.vehicleId === first);
    expect(it0).toMatchObject({ advisoryStatus: s0.status, chargerKw: s0.chargerKw, windowStart: s0.start, windowEnd: s0.end, socPct: s0.socPct });
    // A vehicle with no battery reading keeps NULL, never a guessed value.
    for (const i of plan.items) if (i.advisoryStatus === 'NO DATA' && i.reason.startsWith('No battery')) expect(i.socPct).toBeNull();
    // Nothing was sent to any charger.
    expect((await sys(`SELECT count(*)::int n FROM charger_commands`))[0].n).toBe(cmdsBefore);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='fleet.plan.created' AND target_id=$1`, [plan.id]))[0].n).toBe(1);
  });

  it('revising creates version 2, supersedes version 1, keeps priorities and the full history', async () => {
    const r = await h.req('POST', `/v1/fleet/plans/${plan.id}/revise`, { as: U.fleetMgr, body: { note: 'after depot call' } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ version: 2, previousPlanId: plan.id, planGroupId: plan.id, status: 'proposed', title: 'Thursday depot plan' });
    expect(r.json.items.find((i: any) => i.vehicleId === plan.items[0].vehicleId).priority).toBe(1);
    expect(r.json.history.map((x: any) => [x.version, x.status])).toEqual([[2, 'proposed'], [1, 'superseded']]);
    // The superseded version can no longer be revised or decided.
    expect((await h.req('POST', `/v1/fleet/plans/${plan.id}/revise`, { as: U.fleetMgr, body: {} })).status).toBe(409);
    expect((await h.req('POST', `/v1/fleet/plans/${plan.id}/decision`, { as: U.fleetMgr, body: { decision: 'accepted' } })).status).toBe(409);
    plan = r.json;
  });

  it('accepting records who decided and when; a second decision is refused; nothing controls a charger', async () => {
    const a = await h.req('POST', `/v1/fleet/plans/${plan.id}/decision`, { as: U.fleetMgr, body: { decision: 'accepted', note: 'go' } });
    expect(a.status).toBe(200);
    expect(a.json).toMatchObject({ status: 'accepted', decisionNote: 'go', controlsChargers: false });
    expect(a.json.decidedBy.id).toBeTruthy();
    expect(a.json.note).toMatch(/does not start, schedule or limit any charger/);
    expect((await h.req('POST', `/v1/fleet/plans/${plan.id}/decision`, { as: U.fleetMgr, body: { decision: 'rejected' } })).status).toBe(409);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='fleet.plan.accepted' AND target_id=$1`, [plan.id]))[0].n).toBe(1);
    const list = (await h.req('GET', '/v1/fleet/plans', { as: U.fleetMgr })).json;
    expect(list.controlsChargers).toBe(false);
    expect(list.data.find((x: any) => x.id === plan.id)).toMatchObject({ status: 'accepted', vehicles: plan.items.length });
    expect(list.data.find((x: any) => x.status === 'superseded')).toBeUndefined();
  });

  it('a new plan can be rejected; the schema refuses a plan that controls chargers', async () => {
    const n = (await h.req('POST', '/v1/fleet/plans', { as: U.fleetMgr, body: { title: 'Alternative' } })).json;
    const r = await h.req('POST', `/v1/fleet/plans/${n.id}/decision`, { as: U.fleetMgr, body: { decision: 'rejected', note: 'too much peak' } });
    expect(r.json.status).toBe('rejected');
    await expect(sys(`UPDATE fleet_plans SET controls_chargers=true WHERE id=$1`, [n.id])).rejects.toThrow();
  });

  it('validates input: unknown vehicles, bad priorities, extra fields', async () => {
    expect((await h.req('POST', '/v1/fleet/plans', { as: U.fleetMgr, body: { vehicleIds: ['veh_does_not_exist'] } })).status).toBe(422);
    expect((await h.req('POST', '/v1/fleet/plans', { as: U.fleetMgr, body: { priorities: { veh_x: 9 } } })).status).toBe(400);
    expect((await h.req('POST', '/v1/fleet/plans', { as: U.fleetMgr, body: { controlsChargers: true } })).status).toBe(400);
  });

  it('other organisations and drivers cannot read, revise or decide the plan (cross-tenant negative)', async () => {
    for (const who of [U.operator, U.energyMgr, U.driver]) {
      const g = await h.req('GET', `/v1/fleet/plans/${plan.id}`, { as: who });
      expect([403, 404]).toContain(g.status);
      const l = await h.req('GET', '/v1/fleet/plans', { as: who });
      if (l.status === 200) expect(l.json.data.find((x: any) => x.id === plan.id)).toBeUndefined();
      expect([403, 404]).toContain((await h.req('POST', `/v1/fleet/plans/${plan.id}/revise`, { as: who, body: {} })).status);
      expect([403, 404]).toContain((await h.req('POST', `/v1/fleet/plans/${plan.id}/decision`, { as: who, body: { decision: 'rejected' } })).status);
    }
    expect((await h.req('GET', '/v1/fleet/plans')).status).toBe(401);
    // Row-level security: another organisation's context sees no rows even without a WHERE clause.
    const rows = await h.deps.db.tx({ tenantIds: ['ten_unrelated'], userId: null }, (q) => q.query<any>('SELECT id FROM fleet_plans'));
    expect(rows.rows).toHaveLength(0);
  });
});
