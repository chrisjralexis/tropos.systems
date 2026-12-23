// C.10.7: what the reading side of Tropos Energy and the work on equipment answer, held against docs/api/openapi.yaml.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { describedAnswers, operationsOf } from './openapi';

let h: Awaited<ReturnType<typeof harness>>, seen: Set<string>;
const AREA = /^\/v1\/(work-orders|maintenance|alarms|energy\/(sites(\/\{id\}(\/performance)?)?$|devices(\/\{id\}\/history)?$|kpi-methods|maintenance))/;
const SITE = 'esite_harbour_cold', INV = 'edev_harbour_inv1';
beforeAll(async () => { h = await harness(); seen = describedAnswers(h, AREA); });
afterAll(async () => { await h.close(); });
const get = async (path: string, as: string = U.energyMgr) => { const r = await h.req('GET', path, { as }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBe(200); return r.json; };
const post = async (path: string, body: object = {}, as: string = U.energyMgr) => { const r = await h.req('POST', path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBeLessThan(300); return r.json; };

describe('the answers about work on equipment', () => {
  it('a plan, a job for an alarm, its technician, its end and the word of the owner', async () => {
    const plan = await post('/v1/maintenance/plans', { energySiteId: SITE, kind: 'preventive', title: 'SYNTHETIC quarterly check', everyDays: 90, firstDueOn: '2026-12-10' });
    expect((await get(`/v1/maintenance/plans?energySiteId=${SITE}`)).data.map((x: any) => x.id)).toContain(plan.id);
    await post(`/v1/maintenance/plans/${plan.id}/deactivate`);
    await h.deps.db.sys((q) => q.query(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, severity, message, source, raised_at) VALUES ('alm_c107_answers','ten_harbour',$1,$2,'major','SYNTHETIC fan fault','reported',$3)`, [SITE, INV, h.deps.now().toISOString()]));
    await post('/v1/alarms/alm_c107_answers/acknowledge');
    const job = await post('/v1/work-orders', { energySiteId: SITE, deviceId: INV, alarmId: 'alm_c107_answers', kind: 'corrective', title: 'SYNTHETIC: replace the fan', dueOn: '2026-11-25' });
    const people = (await get(`/v1/work-orders/${job.id}/assignees`)).data;
    await post(`/v1/work-orders/${job.id}/assign`, { assigneeUserId: people[0].userId });
    await get('/v1/energy/maintenance/portfolio'); // with an open job, its alarm and its technician
    for (const state of ['in_progress', 'done']) await post(`/v1/work-orders/${job.id}/state`, { state, ...(state === 'done' ? { findings: 'SYNTHETIC: fan replaced and tested' } : {}) });
    await post(`/v1/work-orders/${job.id}/customer-acknowledgement`, { status: 'disputed', note: 'SYNTHETIC: it is still loud' }, U.harbour);
    expect((await get('/v1/work-orders')).data.find((w: any) => w.id === job.id)).toMatchObject({ state: 'done', customerAck: { status: 'disputed', note: 'SYNTHETIC: it is still loud' } });
    const events = (await get(`/v1/energy/devices/${INV}/history`)).events; expect(events.map((e: any) => e.type)).toEqual(expect.arrayContaining(['work_order', 'alarm']));
  });
});

describe('the answers about facilities', () => {
  it('are the same document for the manager, the owner and a person who sees no money, and for a facility that is planned or has no readings', async () => {
    for (const as of [U.energyMgr, U.harbour, U.tech]) { await get('/v1/energy/sites', as); await get('/v1/energy/devices', as); }
    for (const id of [SITE, 'esite_reap_200kwac', 'esite_coral_resort']) for (const q of ['', '?bucket=hour&from=2026-11-19&to=2026-11-20', '?from=2020-01-01&to=2020-02-01']) await get(`/v1/energy/sites/${id}${q}`);
    for (const id of [SITE, 'esite_reap_200kwac']) await get(`/v1/energy/sites/${id}/performance`);
    await get('/v1/energy/kpi-methods');
    expect((await post('/v1/energy/sites', { tenantId: 'ten_harbour', id: 'esite_c107_answers', portfolio: 'Harbour Foods', name: 'SYNTHETIC new roof', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 12, segment: 'commercial' })).id).toBe('esite_c107_answers');
  });
  it('a device is as connected in the list of equipment as on the page of its facility', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE integration_connections SET status='error' WHERE tenant_id='ten_harbour' AND adapter='huawei.fusionsolar'`));
    const list = (await get('/v1/energy/devices')).data, page = (await get(`/v1/energy/sites/${SITE}`)).devices;
    for (const d of page) expect(list.find((x: any) => x.id === d.id)?.integration, d.id).toBe(d.integrationStatus);
    expect(list.find((x: any) => x.id === INV).integration).toBe('error');
  });
});

it('every operation of this area answered and was held against the document', () => {
  expect(operationsOf(AREA).filter((o) => !seen.has(o))).toEqual([]);
});
