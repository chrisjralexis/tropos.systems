// C.11H: what runs by itself for years outlives the people, the equipment and the server it was set up with.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { generateMaintenance, runScheduledReports } from '../src/modules/maintenance';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const SITE = 'esite_harbour_cold';
const sql = (q: string, a: unknown[] = []) => h.deps.db.sys((d) => d.query<any>(q, a)).then((r) => r.rows);
const inDays = (n: number) => new Date(h.deps.now().getTime() + n * 86_400_000).toISOString().slice(0, 10);
const plan = (title: string, more: object = {}, as = U.energyMgr) => h.req('POST', '/v1/maintenance/plans', { as, body: { energySiteId: SITE, kind: 'preventive', everyDays: 90, firstDueOn: inDays(2), title, ...more } });
const work = async (title: string) => (await sql('SELECT state, assignee_user_id AS who, device_id AS device FROM work_orders WHERE title=$1', [title]));

describe('preventive maintenance', () => {
  it('is not given to somebody who has left; it is open for a supervisor to assign', async () => {
    const [tech] = await sql(`SELECT id FROM users WHERE email=$1`, [U.tech]);
    await plan('SYNTHETIC for a technician who stays', { assigneeUserId: tech.id }); await generateMaintenance(h.deps);
    expect(await work('SYNTHETIC for a technician who stays')).toEqual([{ state: 'scheduled', who: tech.id, device: null }]);
    const id = (await plan('SYNTHETIC for a technician who left', { assigneeUserId: tech.id })).json.id;
    await sql('UPDATE users SET disabled_at=$2 WHERE id=$1', [tech.id, h.deps.now().toISOString()]);
    await generateMaintenance(h.deps); await sql('UPDATE users SET disabled_at=NULL WHERE id=$1', [tech.id]);
    expect(await work('SYNTHETIC for a technician who left')).toEqual([{ state: 'open', who: null, device: null }]);
    expect((await sql(`SELECT detail FROM audit_events WHERE action='workorder.generated' AND detail->>'planId'=$1`, [id]))[0].detail).toEqual({ planId: id, notAssigned: tech.id });
  });
  it('goes on with the new equipment after an exchange, and ends with equipment that was taken out', async () => {
    const copy = (id: string, n: number) => sql(`INSERT INTO energy_devices SELECT (jsonb_populate_record(d, jsonb_build_object('id',$1::text,'serial',$1::text,'asset_ref','TA-00000000000C11B' || $2::text,'status','in_service'))).* FROM energy_devices d WHERE energy_site_id=$3 ORDER BY id LIMIT 1`, [id, n, SITE]);
    for (const [n, id] of ['edev_c11h_a', 'edev_c11h_b', 'edev_c11h_c', 'edev_c11h_out'].entries()) await copy(id, n);
    const kept = (await plan('SYNTHETIC exchanged twice', { deviceId: 'edev_c11h_a' })).json.id, ended = (await plan('SYNTHETIC taken out', { deviceId: 'edev_c11h_out' })).json.id;
    await sql(`UPDATE energy_devices SET status='decommissioned', replaced_by=CASE id WHEN 'edev_c11h_a' THEN 'edev_c11h_b' WHEN 'edev_c11h_b' THEN 'edev_c11h_c' END WHERE id IN ('edev_c11h_a','edev_c11h_b','edev_c11h_out')`);
    await generateMaintenance(h.deps);
    expect(await work('SYNTHETIC exchanged twice')).toEqual([{ state: 'open', who: null, device: 'edev_c11h_c' }]); expect((await sql('SELECT device_id, active FROM maintenance_plans WHERE id=$1', [kept]))[0]).toEqual({ device_id: 'edev_c11h_c', active: true });
    expect(await work('SYNTHETIC taken out')).toEqual([]); expect((await sql('SELECT active FROM maintenance_plans WHERE id=$1', [ended]))[0].active).toBe(false);
    expect((await plan('SYNTHETIC for equipment that is gone', { deviceId: 'edev_c11h_out' })).status).toBe(409);
    expect((await plan('SYNTHETIC of another organisation', {}, U.greenOp)).status).toBe(404);
  });
  it('one plan that fails stops no other, and is tried again', async () => {
    const bad = (await plan('SYNTHETIC that fails')).json.id, good = (await plan('SYNTHETIC beside it')).json.id;
    await sql(`UPDATE maintenance_plans SET id='mpl_000_fails' WHERE id=$1`, [bad]); // the first in the order of the run
    await sql(`ALTER TABLE work_orders ADD CONSTRAINT c11h_fails CHECK (plan_id IS DISTINCT FROM 'mpl_000_fails') NOT VALID`);
    await generateMaintenance(h.deps); expect(await work('SYNTHETIC that fails')).toEqual([]); expect(await work('SYNTHETIC beside it')).toHaveLength(1);
    await sql('ALTER TABLE work_orders DROP CONSTRAINT c11h_fails'); await generateMaintenance(h.deps); expect(await work('SYNTHETIC that fails')).toHaveLength(1); expect(good).toBeTruthy();
  });
});

it('open work of somebody who lost access is named, and counts as unassigned', async () => {
  const [tech] = await sql('SELECT id FROM users WHERE email=$1', [U.tech]), id = (await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC left behind', assigneeUserId: tech.id } })).json.id;
  expect((await h.req('POST', `/v1/work-orders/${id}/assign`, { as: U.energyMgr, body: { assigneeUserId: tech.id } })).status).toBe(200);
  const seen = async (q = '') => (await h.req('GET', `/v1/energy/maintenance/portfolio?siteId=${SITE}&pageSize=100${q}`, { as: U.energyMgr })).json, mine = (r: any) => r.workOrders.find((w: any) => w.id === id);
  expect(mine(await seen()).assignee).toMatchObject({ id: tech.id, hasAccess: true }); expect(mine(await seen('&assignee=none'))).toBeUndefined();
  const [m] = await sql(`DELETE FROM memberships WHERE user_id=$1 AND tenant_id='ten_harbour' RETURNING *`, [tech.id]);
  const after = await seen(); expect(mine(after).assignee).toMatchObject({ id: tech.id, hasAccess: false }); expect(mine(await seen('&assignee=none'))).toBeTruthy();
  const at = after.attention.find((x: any) => x.siteId === SITE); expect(at.withoutAccess).toBeGreaterThan(0); expect(at.reasons).toContainEqual(expect.stringMatching(/assigned to somebody without access/));
  await sql('INSERT INTO memberships SELECT (jsonb_populate_record(null::memberships, $1::jsonb)).*', [JSON.stringify(m)]);
});

it('after an interruption every missed month gets its draft, once', async () => {
  const id = (await h.req('POST', '/v1/reports/schedules', { as: U.energyMgr, body: { energySiteId: SITE, cadence: 'monthly' } })).json.id;
  const months = async () => (await sql(`SELECT period_from::text AS f, period_to::text AS t FROM energy_reports WHERE energy_site_id=$1 AND kind='performance' ORDER BY 1`, [SITE])).map((r) => `${r.f} ${r.t}`);
  const before = await months(); await sql(`UPDATE report_schedules SET next_run_on='2026-08-01' WHERE id=$1`, [id]); // the harness lives in November 2026
  await runScheduledReports(h.deps); const all = await months();
  expect(all.filter((m) => !before.includes(m)).sort()).toEqual(['2026-07-01 2026-08-01', '2026-08-01 2026-09-01', '2026-09-01 2026-10-01', '2026-10-01 2026-11-01'].filter((m) => !before.includes(m)));
  expect((await sql('SELECT next_run_on::text AS n FROM report_schedules WHERE id=$1', [id]))[0].n).toBe('2026-12-01');
  await runScheduledReports(h.deps); expect(await months()).toEqual(all);
});
