// C.9R RC-05 / RC-06: recurrence is per physical unit (device id), never per manufacturer/model; each indicator states
// its time basis; old unresolved work is outstanding, not recurring. A synthetic facility with three identical inverters.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const get = (q = '') => h.req('GET', `/v1/energy/maintenance/portfolio?siteId=esite_c9r_m${q}`, { as: U.energyMgr });
const ago = (days: number) => new Date(h.deps.now().getTime() - days * 86_400_000).toISOString();

beforeAll(async () => {
  h = await harness();
  const r = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_c9r_m', tenantId: 'ten_harbour', portfolio: 'C9R', name: 'SYNTHETIC C9R three-inverter facility', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 150 } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  for (const n of [1, 2, 3]) {
    await sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter) VALUES ($1,'ten_harbour','esite_c9r_m','inverter','SYNTH','INV-50',$2,'csv')`, [`edev_c9r_inv${n}`, `C9R-SN-00${n}`]);
  }
  const wo = (id: string, dev: string | null, state: string, created: string, completed: string | null = null, kind = 'corrective') =>
    sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, device_id, kind, title, state, created_by, created_at, completed_at, updated_at) VALUES ($1,'ten_harbour','esite_c9r_m',$2,$3,$4,$5,'usr_energymgr',$6,$7,now())`,
      [id, dev, kind, `SYNTHETIC ${id}`, state, created, completed]);
  // Unit 1: three faults in the window (one done, one cancelled — not counted, one open).
  await wo('wo_c9r_u1a', 'edev_c9r_inv1', 'done', ago(40), ago(38));
  await wo('wo_c9r_u1b', 'edev_c9r_inv1', 'open', ago(10));
  await wo('wo_c9r_u1c', 'edev_c9r_inv1', 'cancelled', ago(5));
  await wo('wo_c9r_u1d', 'edev_c9r_inv1', 'in_progress', ago(3));
  // Units 2 and 3: one fault each in the window — same model, NOT a recurrence on one unit.
  await wo('wo_c9r_u2', 'edev_c9r_inv2', 'open', ago(20));
  await wo('wo_c9r_u3', 'edev_c9r_inv3', 'open', ago(15));
  // Unit 2: an old unresolved fault (400 days) — outstanding, not part of recurrence.
  await wo('wo_c9r_u2old', 'edev_c9r_inv2', 'open', ago(400));
  // Unit 3: a fault completed 300 days ago — outside the default completion window.
  await wo('wo_c9r_u3old', 'edev_c9r_inv3', 'done', ago(310), ago(300));
  // Corrective work with no equipment recorded.
  await wo('wo_c9r_noeq', null, 'open', ago(7));
});
afterAll(async () => { await h.close(); });

describe('RC-05 · recurrence identifies the physical unit', () => {
  it('three identical inverters are not merged; one unit with repeated faults is', async () => {
    const r = (await get()).json;
    expect(r.recurring).toEqual([expect.objectContaining({ deviceId: 'edev_c9r_inv1', count: 3, deviceModel: 'SYNTH INV-50', device: expect.stringMatching(/serial C9R-SN-001/) })]);
    expect(r.recurring[0].workOrderIds.sort()).toEqual(['wo_c9r_u1a', 'wo_c9r_u1b', 'wo_c9r_u1d']); // cancelled excluded
    expect(r.recurring.some((x: any) => x.deviceId === 'edev_c9r_inv2' || x.deviceId === 'edev_c9r_inv3')).toBe(false);
    // The model family view counts distinct units, labelled as such.
    expect(r.modelFamilies).toEqual([{ deviceModel: 'SYNTH INV-50', units: 3, workOrders: 5, sites: 1 }]);
    expect(r.windows.recurrence.basis).toMatch(/per physical unit/);
  });

  it('corrective work without equipment is counted, not silently dropped', async () => {
    const r = (await get()).json;
    expect(r.summary.correctiveWithoutEquipment).toBe(1);
    expect(r.workOrders.find((w: any) => w.id === 'wo_c9r_noeq')).toMatchObject({ deviceId: null, device: null });
  });
});

describe('RC-06 · each indicator has a stated time basis', () => {
  it('an old unresolved fault is outstanding (listed and counted as older than the window), not a recurrence', async () => {
    const r = (await get()).json;
    expect(r.workOrders.some((w: any) => w.id === 'wo_c9r_u2old')).toBe(true);
    expect(r.summary.activeOlderThanWindow).toBe(1);
    expect(r.summary.correctiveCreatedInWindow).toBe(6); // u1a, u1b, u1d, u2, u3, noeq (cancelled and 400-day excluded)
  });

  it('completed work outside the default window is excluded and disclosed; an explicit earlier period includes it', async () => {
    const r = (await get('&state=done')).json;
    expect(r.workOrders.map((w: any) => w.id)).toEqual(['wo_c9r_u1a']);
    expect(r.windows.completion.basis).toMatch(/not a complete maintenance history/);
    const from = ago(400).slice(0, 10);
    const wide = (await get(`&state=done&completedFrom=${from}`)).json;
    expect(wide.workOrders.map((w: any) => w.id).sort()).toEqual(['wo_c9r_u1a', 'wo_c9r_u3old']);
    expect(wide.windows.completion).toMatchObject({ from });
  });

  it('reopened work counts as outstanding again', async () => {
    await sys(`UPDATE work_orders SET state='open', completed_at=NULL WHERE id='wo_c9r_u1a'`);
    const r = (await get()).json;
    expect(r.workOrders.find((w: any) => w.id === 'wo_c9r_u1a')).toMatchObject({ state: 'open', dueStatus: 'no_due_date' });
    expect(r.summary.open).toBeGreaterThanOrEqual(4);
  });

  it('the completion window is evaluated on the facility local date (America/Grenada, UTC−4)', async () => {
    // Completed at 02:30 UTC on the first day of a month = 22:30 the previous evening in Grenada.
    const first = new Date(Date.UTC(h.deps.now().getUTCFullYear(), h.deps.now().getUTCMonth(), 1, 2, 30)).toISOString();
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by, created_at, completed_at, updated_at) VALUES ('wo_c9r_tz','ten_harbour','esite_c9r_m','preventive','SYNTHETIC tz','done','usr_energymgr',$1,$2,now())`, [ago(30), first]);
    const monthStart = first.slice(0, 10);
    const r = (await get(`&state=done&completedFrom=${monthStart}`)).json;
    expect(r.workOrders.some((w: any) => w.id === 'wo_c9r_tz')).toBe(false); // locally it was completed the day before
    const w = (await get(`&state=done&completedTo=${monthStart}&completedFrom=${ago(60).slice(0, 10)}`)).json.workOrders.find((x: any) => x.id === 'wo_c9r_tz');
    expect(w?.completedOn).toBe(new Date(Date.parse(first) - 86_400_000).toISOString().slice(0, 10));
  });
});
