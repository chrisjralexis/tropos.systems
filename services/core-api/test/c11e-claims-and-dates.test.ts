// C.11E: a warranty claim is made once and refers only to its own facility; a planned date has a year that somebody can have meant.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); }); afterAll(async () => { await h.close(); });
const post = (as: string, url: string, body: unknown) => h.req('POST', url, { as, body });
const claims = async (site: string) => (await h.req('GET', `/v1/warranty-claims?energySiteId=${site}`, { as: U.energyMgr })).json.data as { id: string; status: string }[];

describe('warranty claims', () => {
  const body = { deviceId: 'edev_harbour_inv1', faultDescription: 'SYNTHETIC: the fan does not turn' };
  it('the same claim sent five times at once is one draft', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => post(U.energyMgr, '/v1/warranty-claims', body)));
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(all.map((r) => r.json.id)).size).toBe(1); expect(await claims('esite_harbour_cold')).toHaveLength(1);
  });
  it('another fault, and the same fault after the draft was sent, are claims of their own', async () => {
    const [first] = await claims('esite_harbour_cold');
    expect((await post(U.energyMgr, '/v1/warranty-claims', { ...body, faultDescription: 'SYNTHETIC: the display stays dark' })).status).toBe(201);
    expect((await post(U.energyMgr, `/v1/warranty-claims/${first!.id}/status`, { status: 'submitted', note: 'SYNTHETIC sent' })).status).toBe(200);
    expect((await post(U.energyMgr, '/v1/warranty-claims', body)).status).toBe(201); expect(await claims('esite_harbour_cold')).toHaveLength(3);
  });
  it('cross-tenant: a finding of another facility, or one that does not exist, is refused', async () => {
    const insp = (await post(U.energyMgr, '/v1/inspections', { energySiteId: 'esite_coral_resort', kind: 'electrical', title: 'SYNTHETIC inspection', performedOn: '2026-11-01' })).json;
    const f = await post(U.energyMgr, `/v1/inspections/${insp.id}/findings`, { defectClass: 'soiling', severity: 'minor', observation: 'SYNTHETIC dust on the modules' });
    const other = f.json.findings?.[0]?.id ?? f.json.id; expect(other, JSON.stringify(f.json).slice(0, 200)).toBeTruthy();
    for (const findingId of [other, 'fnd_none']) expect((await post(U.energyMgr, '/v1/warranty-claims', { ...body, faultDescription: 'SYNTHETIC: refers elsewhere', findingId })).status, findingId).toBe(404);
  });
});

describe('planned dates', () => {
  it('a mistyped year is refused with words that say so; a date in the past that can be meant stays possible', async () => {
    const wo = (dueOn: string) => post(U.energyMgr, '/v1/work-orders', { energySiteId: 'esite_harbour_cold', kind: 'preventive', title: 'SYNTHETIC look at the roof', dueOn });
    for (const d of ['0026-03-01', '1900-01-01', '2206-01-01']) { const r = await wo(d); expect(r.status, d).toBe(400); expect(JSON.stringify(r.json), d).toContain('check the year'); }
    expect((await wo('2025-12-31')).status).toBe(201);
    expect((await post(U.energyMgr, '/v1/maintenance/plans', { energySiteId: 'esite_harbour_cold', kind: 'preventive', title: 'SYNTHETIC cleaning', everyDays: 90, firstDueOn: '0026-03-01' })).status).toBe(400);
  });
});
