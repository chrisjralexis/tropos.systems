// C.10.7: a list that ends at a limit keeps the work that is still open, says when it is not complete, and does not end early for a person
// who may see one site only. The newest 200 of everything used to push the oldest open job, case or request out of sight. Synthetic only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const get = async (path: string, as: string) => { const r = await h.req('GET', path, { as }); expect(r.status, `${path}: ${JSON.stringify(r.json).slice(0, 200)}`).toBe(200); return r.json; };
const OLD = '2026-01-05T12:00:00Z', NEW = '2026-11-01T12:00:00Z', N = 230;
/** n copies of a row, one minute apart from `at`; `set` replaces columns (the copy's number is appended to `unique` ones). */
async function copies(table: string, id: string, n: number, time: string, at: string, set: Record<string, unknown>, unique: Record<string, string>) {
  await sys(`INSERT INTO ${table} SELECT (jsonb_populate_record(r, $2::jsonb || jsonb_build_object('${time}', $3::timestamptz + g * interval '1 minute'${Object.entries(unique).map(([k, v]) => `, '${k}', '${v}'||g`).join('')}))).*
    FROM ${table} r, generate_series(1, $4::int) g WHERE r.id=$1`, [id, JSON.stringify(set), at, n]);
}
const ids = (rows: { id: string }[]) => rows.map((x) => x.id);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('work that is still open is never cut from its list', () => {
  it('jobs: of an organisation, of a facility, and for a technician who has one site', async () => {
    const [ch] = await sys(`SELECT id, tenant_id, site_id FROM chargers WHERE tenant_id='ten_reap' ORDER BY id LIMIT 1`), [other] = await sys(`SELECT id, site_id FROM chargers WHERE tenant_id='ten_reap' AND site_id<>$1 ORDER BY id LIMIT 1`, [ch.site_id]);
    const job = (c: any, x: Record<string, unknown>) => ({ tenant_id: 'ten_reap', energy_site_id: null, alarm_id: null, charger_id: c.id, site_id: c.site_id, assignee_user_id: null, ...x });
    await copies('work_orders', 'wo_1', 1, 'created_at', OLD, job(ch, { state: 'open' }), { id: 'wo_open' });
    await copies('work_orders', 'wo_1', N, 'created_at', NEW, job(other, { state: 'done' }), { id: 'wo_done' });
    const all = await get('/v1/work-orders', U.operator); expect(ids(all.data)).toContain('wo_open1'); expect(all.truncated).toBe(true); expect(all.data).toHaveLength(200);
    // A person whose membership names the first site only: 230 newer jobs at the other site are not theirs and must not use up the list.
    await sys(`INSERT INTO users (id, email, display_name, mfa_enrolled) VALUES ('usr_c107_one','c107.one@example.invalid','SYNTHETIC one site',false)`);
    await sys(`INSERT INTO memberships (user_id, tenant_id, role, site_ids) VALUES ('usr_c107_one','ten_reap','om_technician',$1)`, [[ch.site_id]]);
    const one = await get('/v1/work-orders', 'c107.one@example.invalid'); expect(ids(one.data)).toContain('wo_open1'); expect(one.data.every((w: any) => w.siteId === ch.site_id)).toBe(true); expect(one.truncated).toBe(false);
    // At a facility.
    const at = { energy_site_id: 'esite_harbour_cold', alarm_id: null, assignee_user_id: null };
    await copies('work_orders', 'wo_1', 1, 'created_at', OLD, { ...at, state: 'in_progress' }, { id: 'wo_fac_open' }); await copies('work_orders', 'wo_1', 60, 'created_at', NEW, { ...at, state: 'done' }, { id: 'wo_fac_done' });
    await copies('alarms', 'alm_1', 1, 'raised_at', OLD, { cleared_at: null }, { id: 'alm_open' }); await copies('alarms', 'alm_1', 60, 'raised_at', NEW, { cleared_at: '2026-11-19T12:00:00Z' }, { id: 'alm_done' });
    const site = await get('/v1/energy/sites/esite_harbour_cold', U.energyMgr);
    expect(ids(site.workOrders)).toContain('wo_fac_open1'); expect(ids(site.alarms)).toContain('alm_open1');
    expect(site.alarms.filter((a: any) => !a.clearedAt).length).toBe(site.openAlarms);
  });
  it('charger alarms', async () => {
    const [ch] = await sys(`SELECT id FROM chargers WHERE tenant_id='ten_reap' ORDER BY id LIMIT 1`), at = { tenant_id: 'ten_reap', energy_site_id: null, device_id: null, charger_id: ch.id };
    await copies('alarms', 'alm_1', 1, 'raised_at', OLD, { ...at, cleared_at: null }, { id: 'alm_ch_open' }); await copies('alarms', 'alm_1', N, 'raised_at', NEW, { ...at, cleared_at: '2026-11-19T12:00:00Z' }, { id: 'alm_ch_done' });
    const r = await get('/v1/chargers/alarms', U.operator); expect(ids(r.data)).toContain('alm_ch_open1'); expect(r.truncated).toBe(true);
  });
  it('support cases and billing disputes', async () => {
    await copies('support_cases', 'sup_d1', 1, 'created_at', OLD, { state: 'open', decision: null }, { id: 'sup_open' }); await copies('support_cases', 'sup_d1', N, 'created_at', NEW, { state: 'resolved', decision: 'decline', decision_reason: 'SYNTHETIC' }, { id: 'sup_done' });
    for (const path of ['/v1/support/cases', '/v1/support/cases?kind=disputes']) { const r = await get(path, U.operator); expect(ids(r.data)).toContain('sup_open1'); expect(r.truncated).toBe(true); }
  });
  it('requests that wait for a decision: approvals, personal data, invitations', async () => {
    const base = `'usr_operator', $1::timestamptz + g * interval '1 minute'`;
    await sys(`INSERT INTO approval_requests (id, kind, reason, requested_by, requested_at, expires_at, state) SELECT 'apr_open'||g, 'support_access', 'SYNTHETIC reason', ${base}, '2027-01-01', 'pending' FROM generate_series(1,1) g`, [OLD]);
    await sys(`INSERT INTO approval_requests (id, kind, reason, requested_by, requested_at, expires_at, state) SELECT 'apr_done'||g, 'support_access', 'SYNTHETIC reason', ${base}, '2027-01-01', 'rejected' FROM generate_series(1,${N}) g`, [NEW]);
    await sys(`INSERT INTO data_requests (id, user_id, kind, requested_at, state) SELECT 'dr_open'||g, 'usr_drv_05', 'erasure', $1::timestamptz, 'pending' FROM generate_series(1,1) g`, [OLD]);
    await sys(`INSERT INTO data_requests (id, user_id, kind, requested_at, state, completed_at) SELECT 'dr_done'||g, 'usr_drv_05', 'export', $1::timestamptz + g * interval '1 minute', 'completed', now() FROM generate_series(1,${N}) g`, [NEW]);
    const inv = (id: string, n: number, at: string, x: string) => sys(`INSERT INTO invitations (id, tenant_id, email, role, token_hash, invited_by, expires_at, created_at, revoked_at) SELECT '${id}'||g, 'ten_reap', 'c107.'||g||'@example.invalid', 'om_technician', '${id}'||g, 'usr_operator', '2026-12-01', $1::timestamptz + g * interval '1 minute', ${x} FROM generate_series(1,${n}) g`, [at]);
    await inv('inv_open', 1, OLD, 'NULL'); await inv('inv_done', N, NEW, `'2026-11-19'`);
    for (const [path, id] of [['/v1/platform/approvals', 'apr_open1'], ['/v1/privacy/requests', 'dr_open1'], ['/v1/invitations', 'inv_open1']] as const) { const r = await get(path, U.admin); expect(ids(r.data), path).toContain(id); expect(r.truncated, path).toBe(true); }
  });
  it('plans a fleet manager has not answered, and reconciliation cases', async () => {
    const plan = (id: string, n: number, at: string, status: string) => sys(`INSERT INTO fleet_plans (id, tenant_id, plan_group_id, version, title, status, methodology, peak_window_local, generated_at, created_by, created_at, decided_by, decided_at) SELECT '${id}'||g, 'ten_gog', '${id}'||g, 1, 'SYNTHETIC', $2, 'x', '17-21', $1::timestamptz, 'usr_operator', $1::timestamptz + g * interval '1 minute', ${status === 'proposed' ? 'NULL, NULL' : `'usr_operator', $1::timestamptz`} FROM generate_series(1,${n}) g`, [at, status]);
    await plan('fpl_open', 1, OLD, 'proposed'); await plan('fpl_done', N, NEW, 'rejected');
    const p = await get('/v1/fleet/plans', U.fleetMgr); expect(ids(p.data)).toContain('fpl_open1'); expect(p.truncated).toBe(true);
    const pays = await sys(`SELECT id FROM payments WHERE tenant_id='ten_reap' ORDER BY id LIMIT ${N + 1}`); expect(pays.length).toBeGreaterThan(201);
    await sys(`INSERT INTO payment_recon_cases (id, tenant_id, payment_id, state, opened_by, opened_at) VALUES ('rc_open','ten_reap',$1,'open','usr_operator',$2)`, [pays[0].id, OLD]);
    await sys(`INSERT INTO payment_recon_cases (id, tenant_id, payment_id, state, opened_by, opened_at) SELECT 'rc_'||p, 'ten_reap', p, 'open', 'usr_operator', $2 FROM unnest($1::text[]) p`, [pays.slice(1).map((x: any) => x.id), NEW]);
    await sys(`UPDATE payment_recon_cases SET state='resolved', resolution='capture_confirmed', resolved_by='usr_admin', resolved_at=$1 WHERE id<>'rc_open'`, [NEW]);
    const r = await get('/v1/payments/recon-cases?tenantId=ten_reap', U.operator); expect(ids(r.data)).toContain('rc_open'); expect(r.truncated).toBe(true);
  });
  it('data sets that wait for a reviewer of Tropos Transition', async () => {
    // A data set begins as submitted, and each later state needs the record of its decision in the same transaction.
    const add = (id: string, n: number, at: string, states: string[]) => h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO transition_datasets SELECT (jsonb_populate_record(r, jsonb_build_object('id', '${id}'||g, 'state', 'submitted', 'version', 1, 'supersedes_id', NULL, 'period_label', (${id === 'tds_open' ? 1500 : 1501} + g)::text,
        'series_key', r.jurisdiction||'|'||r.kind||'|'||(${id === 'tds_open' ? 1500 : 1501} + g), 'created_at', $1::timestamptz + g * interval '1 minute'))).* FROM transition_datasets r, generate_series(1,${n}) g WHERE r.id='tds_gd_gen_2023'`, [at]);
      for (const [i, state] of states.entries()) {
        if (i) await q.query(`UPDATE transition_datasets SET state=$1 WHERE id LIKE '${id}%'`, [state]);
        await q.query(`INSERT INTO transition_reviews (dataset_id, jurisdiction, from_state, to_state, actor_user_id, actor_role, note, at) SELECT id, jurisdiction, $1, $2, 'usr_tr_contrib', 'contributor', 'SYNTHETIC', created_at FROM transition_datasets WHERE id LIKE '${id}%'`, [states[i - 1] ?? null, state]);
      }
    });
    await add('tds_open', 1, OLD, ['submitted', 'validated']); await add('tds_done', N, NEW, ['submitted', 'validated', 'returned']);
    const r = await get('/v1/transition/submissions?jurisdiction=GD', 'transition.reviewer@example.invalid'); expect(ids(r.data)).toContain('tds_open1'); expect(r.truncated).toBe(true);
  });
});

describe('an alarm and its job', () => {
  it('has one open job at a time, also when two people raise it at once; the facility shows the job and that the alarm was seen', async () => {
    await copies('alarms', 'alm_1', 1, 'raised_at', '2026-11-19T12:00:00Z', { cleared_at: null, acknowledged_at: null, message: 'SYNTHETIC fan fault' }, { id: 'alm_c107_job' });
    const raise = () => h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'SYNTHETIC: fan', alarmId: 'alm_c107_job1' } });
    const alarm = async () => (await get('/v1/energy/sites/esite_harbour_cold', U.energyMgr)).alarms.find((a: any) => a.id === 'alm_c107_job1');
    expect(await alarm()).toMatchObject({ acknowledgedAt: null, workOrder: null });
    const [a, b] = await Promise.all([raise(), raise()]); expect([a.status, b.status].sort()).toEqual([201, 409]);
    const id = (a.status === 201 ? a : b).json.id, no = (a.status === 409 ? a : b).json.error; expect(no.message).toMatch(/already has an open work order: SYNTHETIC: fan/); expect(no.details.workOrderId).toBe(id);
    expect((await h.req('POST', '/v1/alarms/alm_c107_job1/acknowledge', { as: U.energyMgr, body: {} })).status).toBe(200);
    expect(await alarm()).toMatchObject({ acknowledgedAt: h.deps.now().toISOString(), workOrder: { id, title: 'SYNTHETIC: fan' } });
    // Once that job was called off, another can be raised.
    expect((await h.req('POST', `/v1/work-orders/${id}/state`, { as: U.energyMgr, body: { state: 'cancelled' } })).status).toBe(200);
    expect((await raise()).status).toBe(201);
  });
});
