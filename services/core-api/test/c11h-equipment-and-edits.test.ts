// C.11H, journey C: what a facility and its equipment were, before somebody changed them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const SITE = 'esite_harbour_cold';
const sql = (q: string, a: unknown[] = []) => h.deps.db.sys((d) => d.query<any>(q, a)).then((r) => r.rows);
const edit = (path: string, body: object, as = U.energyMgr) => h.req('POST', path, { as, body });
const lastAudit = async (action: string, id: string) => (await sql('SELECT detail FROM audit_events WHERE action=$1 AND target_id=$2 ORDER BY id DESC LIMIT 1', [action, id]))[0]?.detail;
const inverters = async () => (await sql(`SELECT id FROM energy_devices WHERE energy_site_id=$1 AND kind='inverter' AND status<>'decommissioned' ORDER BY id`, [SITE])).map((r) => r.id as string);

describe('an edit of a facility', () => {
  it('leaves the values before and after in the audit log, and only of what changed', async () => {
    const [was] = await sql('SELECT dc_kwp::float8 AS kwp, name FROM energy_sites WHERE id=$1', [SITE]);
    expect((await edit(`/v1/energy/sites/${SITE}/update`, { name: was.name, dcKwp: was.kwp + 25, importTariffMinorPerKwh: 99 })).status).toBe(200);
    const d = await lastAudit('energy.site.updated', SITE);
    expect(Object.keys(d.changes).sort()).toEqual(['dcKwp', 'importTariffMinorPerKwh']); expect(d.changes.dcKwp).toEqual({ from: was.kwp, to: was.kwp + 25 }); expect(d.changes.importTariffMinorPerKwh.to).toBe(99);
    await edit(`/v1/energy/sites/${SITE}/update`, { dcKwp: was.kwp });
  });
  it('two people who change different things keep both changes', async () => {
    const both = await Promise.all([edit(`/v1/energy/sites/${SITE}/update`, { acKw: 61 }), edit(`/v1/energy/sites/${SITE}/update`, { refYieldPerDay: 4.1 })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await sql('SELECT ac_kw::float8 a, ref_yield_kwh_per_kwp_day::float8 r FROM energy_sites WHERE id=$1', [SITE]))[0]).toEqual({ a: 61, r: 4.1 });
  });
  it('another organisation can change neither the facility nor its equipment', async () => {
    const [id] = await inverters();
    expect((await edit(`/v1/energy/sites/${SITE}/update`, { dcKwp: 1 }, U.greenOp)).status).toBe(404);
    expect((await edit(`/v1/energy/devices/${id}/update`, { status: 'decommissioned' }, U.greenOp)).status).toBe(404);
  });
});

describe('equipment that is taken out', () => {
  it('has a last day on the facility\'s calendar, and none again when it comes back', async () => {
    const [id] = await inverters(), row = async () => (await sql('SELECT status, decommissioned_on::text AS last FROM energy_devices WHERE id=$1', [id]))[0];
    expect((await edit(`/v1/energy/devices/${id}/update`, { status: 'decommissioned' })).status).toBe(200);
    const { localDate } = await import('@tropos/shared');
    expect(await row()).toEqual({ status: 'decommissioned', last: localDate(h.deps.now(), 'America/Grenada') });
    expect((await lastAudit('energy.device.updated', id!)).changes).toEqual({ status: { from: 'in_service', to: 'decommissioned' } });
    await edit(`/v1/energy/devices/${id}/update`, { model: 'SYNTHETIC renamed' }); expect((await row()).last).not.toBeNull(); // another edit moves nothing
    expect((await edit(`/v1/energy/devices/${id}/update`, { status: 'in_service' })).status).toBe(200); expect(await row()).toEqual({ status: 'in_service', last: null });
  });
  it('stays out when it was exchanged: its place is taken', async () => {
    const [id, other] = await inverters(); if (!other) await sql(`INSERT INTO energy_devices SELECT (jsonb_populate_record(d, '{"id":"edev_c11h_new","serial":"SIM-C11H-1","asset_ref":"TA-00000000000C11A1"}')).* FROM energy_devices d WHERE id=$1`, [id]);
    await sql(`UPDATE energy_devices SET status='decommissioned', decommissioned_on='2026-11-01', replaced_by=$2 WHERE id=$1`, [id, other ?? 'edev_c11h_new']);
    const r = await edit(`/v1/energy/devices/${id}/update`, { status: 'in_service' });
    expect([r.status, r.json.error.message]).toEqual([409, expect.stringMatching(/was exchanged and its place is taken/)]);
    expect((await sql('SELECT status, decommissioned_on::text AS last FROM energy_devices WHERE id=$1', [id]))[0]).toEqual({ status: 'decommissioned', last: '2026-11-01' });
  });
  it('an adapter that Tropos does not know is refused here as it is for new equipment', async () => {
    const [id] = await inverters(); expect((await edit(`/v1/energy/devices/${id}/update`, { adapter: 'nonsense' })).status).toBe(400);
  });
});

it('a simulated payload in whole hours is stored as calculated, like a live one; one in quarters as reported', async () => {
  for (const [adapter, source, date] of [['huawei.fusionsolar', 'calculated', '2026-11-02'], ['sma.ennexos', 'reported', '2026-11-03']] as const) {
    const r = await edit(`/v1/integrations/${adapter}/simulate`, { energySiteId: SITE, date }); expect(r.status).toBe(201);
    expect(await sql(`SELECT DISTINCT source, quality FROM energy_intervals WHERE energy_site_id=$1 AND provider=$2 AND generation_kwh IS NOT NULL AND interval_start >= $3::date + interval '4 hours' AND interval_start < $3::date + interval '28 hours'`, [SITE, `sim.${adapter}`, date])).toEqual([{ source, quality: 'simulated' }]);
  }
});
