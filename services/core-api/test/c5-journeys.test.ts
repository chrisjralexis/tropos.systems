// Phase C.5.4 (C2-QA-01): end-to-end business journeys through the API the apps use, each with valid and invalid
// transitions, authorisation, cross-organisation isolation, persisted state and audit evidence.
// Journey A (charging interruption and reconnection) lives in csms.test.ts, next to the frame helpers it needs.
// Evidence matrix: docs/qa/c5-workflow-evidence-matrix.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const uid = async (email: string) => (await sys(`SELECT id FROM users WHERE email=$1`, [email]))[0].id as string;
const audits = async (target: string) => (await sys(`SELECT action, actor_user_id, detail FROM audit_events WHERE target_id=$1 ORDER BY id`, [target]));

describe('Journey B: maintenance lifecycle (Energy and Operations)', () => {
  const SITE = 'esite_harbour_cold';

  it('Energy: alarm → work order → schedule → start → close with findings; the customer accepts; closed work never changes again', async () => {
    const dev = (await sys(`SELECT id FROM energy_devices WHERE energy_site_id=$1 ORDER BY id LIMIT 1`, [SITE]))[0].id;
    await sys(`UPDATE energy_devices SET status='faulted' WHERE id=$1`, [dev]);
    await sys(`INSERT INTO alarms (id,tenant_id,energy_site_id,device_id,severity,message,source,raised_at) VALUES ('alm_c54_b','ten_harbour',$1,$2,'major','Inverter insulation fault (test)','reported',$3)`, [SITE, dev, h.deps.now().toISOString()]);
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, deviceId: dev, alarmId: 'alm_c54_b', kind: 'corrective', title: 'Insulation fault on string 2' } });
    expect(wo.status).toBe(201);
    const id = wo.json.id as string;
    const tech = await uid(U.tech);
    const move = (as: string, b: Record<string, unknown>) => h.req('POST', `/v1/work-orders/${id}/state`, { as, body: b });

    // Authorisation: the customer (read-only), a driver and another operator cannot move it.
    expect((await move(U.harbour, { state: 'scheduled' })).status).toBe(404);
    expect((await move(U.driver, { state: 'scheduled' })).status).toBe(404);
    expect((await move(U.greenOp, { state: 'scheduled' })).status).toBe(404);
    // Assign → scheduled; the technician sees it; start; a double submit is a no-op.
    expect((await h.req('POST', `/v1/work-orders/${id}/assign`, { as: U.energyMgr, body: { assigneeUserId: tech } })).json.assigneeUserId).toBe(tech);
    expect((await sys(`SELECT state FROM work_orders WHERE id=$1`, [id]))[0].state).toBe('scheduled');
    expect(((await h.req('GET', '/v1/work-orders?assignedTo=me', { as: U.tech })).json.data as any[]).map((w) => w.id)).toContain(id);
    expect((await move(U.tech, { state: 'in_progress' })).json).toMatchObject({ state: 'in_progress', changed: true });
    expect((await move(U.tech, { state: 'in_progress' })).json).toMatchObject({ state: 'in_progress', changed: false });
    // Closing needs findings; with them the alarm clears and the equipment returns to service.
    expect((await move(U.tech, { state: 'done' })).status).toBe(422);
    expect((await move(U.tech, { state: 'done', findings: 'Water ingress at MC4 pair; replaced; insulation 40 MΩ at 1 kV' })).status).toBe(200);
    const row = (await sys(`SELECT state, completed_at, findings FROM work_orders WHERE id=$1`, [id]))[0];
    expect(row.state).toBe('done');
    expect(row.completed_at).not.toBeNull();
    expect((await sys(`SELECT cleared_at FROM alarms WHERE id='alm_c54_b'`))[0].cleared_at).not.toBeNull();
    expect((await sys(`SELECT status FROM energy_devices WHERE id=$1`, [dev]))[0].status).toBe('in_service');

    // Invalid transitions (JRN-B-01): a closed order cannot be reopened, cancelled, re-closed with other findings or reassigned.
    expect((await move(U.energyMgr, { state: 'in_progress' })).status).toBe(409);
    expect((await move(U.energyMgr, { state: 'open' })).status).toBe(409);
    expect((await move(U.energyMgr, { state: 'cancelled' })).status).toBe(409);
    expect((await move(U.energyMgr, { state: 'done', findings: 'rewritten' })).json).toMatchObject({ changed: false });
    expect((await h.req('POST', `/v1/work-orders/${id}/assign`, { as: U.energyMgr, body: { assigneeUserId: null } })).status).toBe(409);
    const after = (await sys(`SELECT state, completed_at, findings, assignee_user_id FROM work_orders WHERE id=$1`, [id]))[0];
    expect(after).toMatchObject({ state: 'done', findings: row.findings, assignee_user_id: tech });
    expect(new Date(after.completed_at).getTime()).toBe(new Date(row.completed_at).getTime());

    // The customer sees it closed and accepts the work once.
    const site = (await h.req('GET', `/v1/energy/sites/${SITE}`, { as: U.harbour })).json;
    expect(site.workOrders.find((w: any) => w.id === id)).toMatchObject({ state: 'done' });
    expect((await h.req('POST', `/v1/work-orders/${id}/customer-acknowledgement`, { as: U.harbour, body: { status: 'accepted' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/work-orders/${id}/customer-acknowledgement`, { as: U.harbour, body: { status: 'accepted' } })).status).toBe(409);
    // Evidence: every step is audited with its actor.
    const acts = (await audits(id)).map((a) => a.action);
    expect(acts).toEqual(expect.arrayContaining(['workorder.created', 'workorder.assigned', 'workorder.in_progress', 'workorder.done']));
    expect(acts.filter((a) => a === 'workorder.done')).toHaveLength(1);
    expect(acts).not.toContain('workorder.cancelled');
  });

  it('Energy: a cancelled order is terminal and cannot be closed (its alarm stays open)', async () => {
    await sys(`INSERT INTO alarms (id,tenant_id,energy_site_id,severity,message,source,raised_at) VALUES ('alm_c54_b2','ten_harbour',$1,'minor','Soiling loss above threshold (test)','reported',$2)`, [SITE, h.deps.now().toISOString()]);
    const wo = (await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, alarmId: 'alm_c54_b2', kind: 'preventive', title: 'Clean modules' } })).json.id;
    expect((await h.req('POST', `/v1/work-orders/${wo}/state`, { as: U.energyMgr, body: { state: 'cancelled' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/work-orders/${wo}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'cleaned' } })).status).toBe(409);
    expect((await sys(`SELECT cleared_at FROM alarms WHERE id='alm_c54_b2'`))[0].cleared_at).toBeNull();
  });

  it('Operations: a charger fault → work order → assigned → closed; another operator cannot see or change it', async () => {
    const ch = (await sys(`SELECT id FROM chargers WHERE site_id='reap-grand-anse' ORDER BY id LIMIT 1`))[0].id;
    await sys(`INSERT INTO alarms (id,tenant_id,charger_id,severity,message,source,raised_at) VALUES ('alm_c54_ops','ten_reap',$1,'major','Connector 1 ground fault (test)','reported',$2)`, [ch, h.deps.now().toISOString()]);
    const wo = await h.req('POST', '/v1/work-orders', { as: U.operator, body: { chargerId: ch, alarmId: 'alm_c54_ops', kind: 'corrective', title: 'Ground fault on connector 1' } });
    expect(wo.status).toBe(201);
    const id = wo.json.id;
    expect((await h.req('POST', '/v1/work-orders', { as: U.greenOp, body: { chargerId: ch, kind: 'corrective', title: 'Not mine' } })).status).toBe(404);
    const elig = (await h.req('GET', `/v1/work-orders/${id}/assignees`, { as: U.operator })).json.data as any[];
    expect(elig.length).toBeGreaterThan(0);
    expect((await h.req('GET', `/v1/work-orders/${id}/assignees`, { as: U.greenOp })).status).toBe(404);
    expect((await h.req('POST', `/v1/work-orders/${id}/assign`, { as: U.operator, body: { assigneeUserId: await uid(U.greenOp) } })).status).toBe(422);
    expect((await h.req('POST', `/v1/work-orders/${id}/assign`, { as: U.operator, body: { assigneeUserId: elig[0].userId } })).status).toBe(200);
    expect((await h.req('POST', `/v1/work-orders/${id}/state`, { as: U.greenOp, body: { state: 'done', findings: 'x' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/work-orders/${id}/state`, { as: U.operator, body: { state: 'in_progress' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/work-orders/${id}/state`, { as: U.operator, body: { state: 'done', findings: 'RCD replaced; insulation and RCD trip tests passed' } })).status).toBe(200);
    expect((await sys(`SELECT cleared_at FROM alarms WHERE id='alm_c54_ops'`))[0].cleared_at).not.toBeNull();
    const list = (await h.req('GET', `/v1/work-orders?chargerId=${ch}`, { as: U.operator })).json.data as any[];
    expect(list.find((w) => w.id === id)).toMatchObject({ state: 'done', findings: expect.stringContaining('RCD') });
    expect(((await h.req('GET', `/v1/work-orders?chargerId=${ch}`, { as: U.greenOp })).json.data ?? []).some((w: any) => w.id === id)).toBe(false);
  });
});

describe('Journey C: support case assignment', () => {
  it('assign → reassign → unassign → resolve; only support staff of the case organisation; reporter sees no staff names; audited', async () => {
    const created = await h.req('POST', '/v1/support/cases', { as: U.driver, body: { category: 'other', description: 'The QR code at the car park charger is unreadable.' } });
    expect(created.status).toBe(201);
    const id = created.json.id as string;
    const [finance, operator, driver, green] = (await Promise.all(['finance.controller@example.invalid', U.operator, U.driver, U.greenOp].map(uid))) as [string, string, string, string];
    const assign = (as: string, userId: string | null) => h.req('POST', `/v1/support/cases/${id}/assign`, { as, body: { userId } });

    // Authorisation and isolation: the reporter, another organisation's staff and a platform-less user cannot assign.
    expect((await assign(U.driver, operator)).status).toBe(404);
    expect((await assign(U.greenOp, green)).status).toBe(404);
    expect((await assign(U.energyMgr, operator)).status).toBe(404);
    // The assignee must handle support in this organisation.
    expect((await assign(U.operator, driver)).status).toBe(422);
    expect((await assign(U.operator, green)).status).toBe(422);
    expect((await assign(U.operator, 'usr_does_not_exist')).status).toBe(422);
    // Assign, repeat (no-op), reassign, unassign.
    expect((await assign(U.operator, finance)).json).toMatchObject({ assigneeUserId: finance, changed: true });
    expect((await assign(U.operator, finance)).json).toMatchObject({ changed: false });
    expect((await assign(U.operator, operator)).json).toMatchObject({ assigneeUserId: operator, changed: true });
    const queue = (await h.req('GET', '/v1/support/cases', { as: U.operator })).json.data as any[];
    expect(queue.find((x) => x.id === id)).toMatchObject({ assigneeUserId: operator });
    expect(((await h.req('GET', '/v1/support/cases', { as: U.greenOp })).json.data as any[]).some((x) => x.id === id)).toBe(false);
    expect((await assign(U.operator, null)).json).toMatchObject({ assigneeUserId: null, changed: true });
    expect((await assign(U.operator, finance)).status).toBe(200);
    // Resolve, then the case is not reassigned.
    expect((await h.req('POST', `/v1/support/cases/${id}/reply`, { as: U.operator, body: { body: 'Replaced the QR label. Thank you.', state: 'resolved' } })).status).toBe(200);
    expect((await assign(U.operator, operator)).status).toBe(409);
    expect((await sys(`SELECT state, assignee_user_id FROM support_cases WHERE id=$1`, [id]))[0]).toMatchObject({ state: 'resolved', assignee_user_id: finance });

    // Visibility: staff see assignment events; the reporter sees the reply but not who was assigned.
    const staffEv = (await h.req('GET', `/v1/support/cases/${id}/events`, { as: U.operator })).json.data as any[];
    expect(staffEv.filter((e) => e.kind === 'assigned')).toHaveLength(4);
    const mine = (await h.req('GET', `/v1/support/cases/${id}/events`, { as: U.driver })).json.data as any[];
    expect(mine.some((e) => e.kind === 'assigned')).toBe(false);
    expect(mine.some((e) => e.kind === 'reply')).toBe(true);
    expect(JSON.stringify(mine)).not.toMatch(/usr_finance|usr_operator/);
    expect((await h.req('GET', `/v1/support/cases/${id}/events`, { as: U.greenOp })).status).toBe(404);
    // Audit: who assigned whom, in order.
    const a = (await audits(id)).filter((x) => x.action.startsWith('support.case.'));
    expect(a.map((x) => x.action)).toEqual(['support.case.created', 'support.case.assigned', 'support.case.reassigned', 'support.case.unassigned', 'support.case.assigned', 'support.case.replied']);
    expect(a.slice(1, 5).map((x) => x.detail)).toEqual([{ from: null, to: finance }, { from: finance, to: operator }, { from: operator, to: null }, { from: null, to: finance }].map((d) => expect.objectContaining(d)));
    expect(a.every((x) => x.action === 'support.case.created' || x.actor_user_id === operator)).toBe(true);
  });
});

describe('C.6.1: charger alarms and work-order notifications', () => {
  it('operators see their charger alarms with the linked work order; other operators do not; the technician is notified', async () => {
    const ch = (await sys(`SELECT id FROM chargers WHERE site_id='reap-grand-anse' ORDER BY id LIMIT 1`))[0].id;
    await sys(`INSERT INTO alarms (id,tenant_id,charger_id,severity,message,source,raised_at) VALUES ('alm_c61','ten_reap',$1,'major','Connector 2 overcurrent trip (test)','reported',$2)`, [ch, h.deps.now().toISOString()]);
    const mine = (await h.req('GET', '/v1/chargers/alarms', { as: U.operator })).json.data as any[];
    expect(mine.find((a) => a.id === 'alm_c61')).toMatchObject({ chargerId: ch, severity: 'major', workOrderId: null });
    expect(((await h.req('GET', '/v1/chargers/alarms', { as: U.greenOp })).json.data as any[]).some((a) => a.id === 'alm_c61')).toBe(false);
    expect((await h.req('GET', '/v1/chargers/alarms', { as: U.driver })).status).toBe(403);
    const wo = (await h.req('POST', '/v1/work-orders', { as: U.operator, body: { chargerId: ch, alarmId: 'alm_c61', kind: 'corrective', title: 'Overcurrent trip on connector 2' } })).json.id;
    expect(((await h.req('GET', '/v1/chargers/alarms', { as: U.operator })).json.data as any[]).find((a) => a.id === 'alm_c61').workOrderId).toBe(wo);
    const fin = await uid('finance.controller@example.invalid');
    expect(((await h.req('GET', `/v1/work-orders/${wo}/assignees`, { as: U.operator })).json.data as any[]).map((a) => a.userId)).toContain(fin);
    expect((await h.req('POST', `/v1/work-orders/${wo}/assign`, { as: U.operator, body: { assigneeUserId: fin } })).status).toBe(200);
    const n = await sys(`SELECT title FROM notifications WHERE user_id=$1 AND ref_id=$2`, [fin, wo]);
    expect(n.map((x) => x.title)).toEqual(['Work order assigned to you']);
  });
});

describe('C.6.1: support case panel API (assignee list, stale updates, resolved cases)', () => {
  it('lists only support staff of the case organisation; stale assignments and replies are refused', async () => {
    const id = (await h.req('POST', '/v1/support/cases', { as: U.driver, body: { category: 'other', description: 'C.6.1 panel test: screen flickers at the kiosk.' } })).json.id as string;
    const staff = (await h.req('GET', `/v1/support/cases/${id}/assignees`, { as: U.operator })).json.data as any[];
    const ids = staff.map((x) => x.userId);
    expect(ids).toEqual(expect.arrayContaining([await uid(U.operator), await uid('finance.controller@example.invalid')]));
    expect(ids).not.toContain(await uid(U.driver));
    expect(ids).not.toContain(await uid(U.greenOp));
    expect(Object.keys(staff[0]).sort()).toEqual(['displayName', 'userId']); // names and ids only
    expect((await h.req('GET', `/v1/support/cases/${id}/assignees`, { as: U.greenOp })).status).toBe(404);
    expect((await h.req('GET', `/v1/support/cases/${id}/assignees`, { as: U.driver })).status).toBe(404);
    const op = await uid(U.operator), fin = await uid('finance.controller@example.invalid');
    // Two operators look at the unassigned case; the first assigns; the second's view is stale.
    expect((await h.req('POST', `/v1/support/cases/${id}/assign`, { as: U.operator, body: { userId: op, expectedAssigneeUserId: null } })).status).toBe(200);
    const stale = await h.req('POST', `/v1/support/cases/${id}/assign`, { as: 'finance.controller@example.invalid', body: { userId: fin, expectedAssigneeUserId: null } });
    expect(stale.status).toBe(409);
    expect((await h.req('GET', '/v1/support/cases', { as: U.operator })).json.data.find((x: any) => x.id === id)).toMatchObject({ assigneeUserId: op, assigneeName: expect.any(String) });
    // A reply based on an outdated state is refused; then resolve; a resolved case takes no reply unless reopened.
    expect((await h.req('POST', `/v1/support/cases/${id}/reply`, { as: U.operator, body: { body: 'Looking into it.', expectedState: 'waiting' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/support/cases/${id}/reply`, { as: U.operator, body: { body: 'Firmware updated; resolved.', state: 'resolved', expectedState: 'open' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/support/cases/${id}/reply`, { as: U.operator, body: { body: 'One more thing.' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/support/cases/${id}/reply`, { as: U.operator, body: { body: 'Reopened: the driver reports it again.', state: 'open' } })).status).toBe(200);
  });
});

describe('Journey D: failed background job → visible failure → authorised retry, once', () => {
  it('fails with backoff, dead-letters at its limit, is listed (redacted), retried by a platform admin once, and runs exactly once', async () => {
    const id = (await h.deps.jobs.enqueue('c54.export', { tenantId: 'ten_reap' }, { dedupeKey: 'c54-export-1', maxAttempts: 2 }))!;
    let calls = 0;
    const failing = { 'c54.export': async () => { calls++; throw new Error('storage refused upload for jane.doe@example.com'); } };
    expect((await h.deps.jobs.runDue(failing)).failed).toBe(1);
    h.advance(60_000);
    expect((await h.deps.jobs.runDue(failing)).dead).toBe(1);
    h.advance(3_600_000);
    expect((await h.deps.jobs.runDue(failing)).ran + calls).toBe(2); // a dead job is not attempted again on its own
    expect(calls).toBe(2);

    // Failure status: platform administrators only; no payload; the error is redacted.
    expect((await h.req('GET', '/v1/system/jobs?state=dead', { as: U.operator })).status).toBe(403);
    expect((await h.req('GET', '/v1/system/jobs?state=everything', { as: U.admin })).status).toBe(400);
    const dead = ((await h.req('GET', '/v1/system/jobs?state=dead', { as: U.admin })).json.data as any[]).find((j) => j.id === id);
    expect(dead).toMatchObject({ kind: 'c54.export', state: 'dead', attempts: 2, maxAttempts: 2 });
    expect(dead.lastError).not.toContain('jane.doe@example.com');
    expect(dead).not.toHaveProperty('payload');

    // Retry: refused for others and for unknown ids; the admin retries; a concurrent second retry is refused.
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.operator })).status).toBe(403);
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.orgAdmin })).status).toBe(403);
    expect((await h.req('POST', `/v1/system/jobs/not-a-number/retry`, { as: U.admin })).status).toBe(404);
    const both = await Promise.all([h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.admin }), h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.admin2 })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
    // The de-duplication key still prevents a second copy being enqueued.
    expect(await h.deps.jobs.enqueue('c54.export', {}, { dedupeKey: 'c54-export-1' })).toBeNull();

    // Two workers poll at once: the job runs exactly once and is done.
    let ok = 0;
    const fixed = { 'c54.export': async () => { ok++; } };
    const runs = await Promise.all([h.deps.jobs.runDue(fixed), h.deps.jobs.runDue(fixed)]);
    expect(runs.reduce((n, r) => n + r.ran, 0)).toBe(1);
    expect(ok).toBe(1);
    expect((await sys(`SELECT state, last_error FROM jobs WHERE id=$1`, [id]))[0]).toMatchObject({ state: 'done', last_error: null });
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.admin })).status).toBe(404); // a done job is never re-run
    expect((await h.deps.jobs.runDue(fixed)).ran).toBe(0);
    expect(ok).toBe(1);
    const retried = (await sys(`SELECT actor_user_id FROM audit_events WHERE action='system.job.retried' AND target_id=$1`, [String(id)]));
    expect(retried).toHaveLength(1);
  });

  it('a retried job that fails again is limited again (attempts reset to its limit, then dead-lettered)', async () => {
    const id = (await h.deps.jobs.enqueue('c54.flaky', {}, { maxAttempts: 2 }))!;
    let calls = 0;
    const failing = { 'c54.flaky': async () => { calls++; throw new Error('still failing'); } };
    await h.deps.jobs.runDue(failing); h.advance(60_000); await h.deps.jobs.runDue(failing);
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.admin })).status).toBe(200);
    await h.deps.jobs.runDue(failing); h.advance(60_000); await h.deps.jobs.runDue(failing); h.advance(3_600_000); await h.deps.jobs.runDue(failing);
    expect(calls).toBe(4);
    expect((await sys(`SELECT state, attempts FROM jobs WHERE id=$1`, [id]))[0]).toMatchObject({ state: 'dead', attempts: 2 });
  });
});
