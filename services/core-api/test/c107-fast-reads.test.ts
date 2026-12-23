// C.10.7: the charger list and the energy portfolio add up in the database once instead of once per row. These figures did not change.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
beforeAll(async () => { h = await harness(); }); // 20 November 2026, 15:00 UTC
afterAll(async () => { await h.close(); });

describe('the charger list', () => {
  const list = async (as = U.operator) => (await h.req('GET', '/v1/chargers', { as })).json.data as { id: string; activeSessions: number; energyKwh30d: number; utilisation30d: number | null; connectors: unknown[] }[];
  const add = (id: string, charger: string, state: string, ended: string | null, minutes: number, wh: number) => sys(`INSERT INTO charging_sessions SELECT (jsonb_populate_record(s, jsonb_build_object('id', $1::text, 'charger_id', $2::text, 'state', $3::text,
      'ended_at', $4::timestamptz, 'started_at', coalesce($4::timestamptz, '2026-11-20T14:00:00Z') - make_interval(mins => $5), 'meter_start_wh', 1000, 'meter_stop_wh', 1000 + $6::int, 'user_id', null, 'vehicle_id', null, 'ocpp_id_tag', null, 'connector_no', 1))).*
      FROM charging_sessions s WHERE s.state='completed' AND s.tenant_id='ten_reap' ORDER BY s.id LIMIT 1`, [id, charger, state, ended, minutes, wh]);

  it('counts the energy and the time of the last 30 days, and what is charging now, for each charger by itself', async () => {
    const before = await list(), [a, b] = before.filter((c) => c.activeSessions === 0 && c.connectors.length > 0);
    await add('ses_c107_fast_1', a!.id, 'completed', '2026-11-19T12:00:00Z', 20 * 60, 10_000);
    await add('ses_c107_fast_2', a!.id, 'completed', '2026-10-22T12:00:00Z', 10 * 60, 2_500);
    await add('ses_c107_fast_3', a!.id, 'completed', '2026-10-20T12:00:00Z', 600, 99_000); // 31 days ago
    await add('ses_c107_fast_4', a!.id, 'failed', '2026-11-19T12:00:00Z', 600, 99_000);     // never completed
    await add('ses_c107_fast_5', a!.id, 'charging', null, 10, 4_000);
    const after = await list(), of = (id: string) => after.find((c) => c.id === id)!;
    expect(of(a!.id).energyKwh30d).toBeCloseTo(a!.energyKwh30d + 12.5, 6);
    expect(of(a!.id).activeSessions).toBe(1);
    // 30 hours more on its connectors, of 30 days; the share is rounded to a tenth of a percent
    const share = (c: typeof a) => c!.utilisation30d! * c!.connectors.length * 30 * 24; // hours
    expect(Math.abs(share(of(a!.id)) - share(a) - 30)).toBeLessThan(a!.connectors.length * 0.72);
    expect(after.filter((c) => c.id !== a!.id)).toEqual(before.filter((c) => c.id !== a!.id)); // nobody else's figures moved
    expect(of(b!.id)).toEqual(b);
    expect(after).toHaveLength(before.length);
  });
  it('is still that of the own organisation', async () => {
    const { status, json } = await h.req('GET', '/v1/chargers', { as: U.driver });
    expect(status === 403 || json.data.length === 0).toBe(true);
    const own = await sys(`SELECT id FROM chargers WHERE tenant_id = 'ten_reap'`);
    for (const c of await list()) expect(own.map((x) => x.id)).toContain(c.id);
  });
});

describe('the energy portfolio', () => {
  it('adds up each channel over what is usable, whatever mixture of qualities and sources a facility has', async () => {
    const SITE = 'esite_harbour_cold', q = '?from=2026-11-01&to=2026-11-03';
    await sys(`DELETE FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= '2026-11-01T04:00:00Z' AND interval_start < '2026-11-03T04:00:00Z'`, [SITE]);
    const put = (at: string, gen: number | null, cons: number | null, imp: number | null, exp: number | null, source: string, quality: string, provenance: object = {}) =>
      sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, source, quality, provider, channel_provenance)
        SELECT tenant_id, id, $2, $3, $4, $5, $6, $7, $8, 'synthetic', $9::jsonb FROM energy_sites WHERE id=$1`, [SITE, at, gen, cons, imp, exp, source, quality, JSON.stringify(provenance)]);
    const read = async () => (await h.req('GET', `/v1/energy/sites${q}`, { as: U.energyMgr })).json.data.find((s: any) => s.id === SITE);
    await put('2026-11-01T16:00:00Z', 10, 6, null, 4, 'measured', 'good');
    await put('2026-11-01T16:15:00Z', 8, 5, 1, null, 'measured', 'good');
    await put('2026-11-01T16:30:00Z', 100, 100, 100, 100, 'measured', 'suspect'); // not usable
    await put('2026-11-01T16:45:00Z', null, null, null, null, 'measured', 'missing');
    expect(await read()).toMatchObject({ generationKwh: 18, consumptionKwh: 11, gridImportKwh: 1, gridExportKwh: 4, provenance: { generation: 'measured', consumption: 'measured', gridImport: 'measured', gridExport: 'measured' } });
    // One reading of another kind, and one whose generation alone comes from somewhere else: the weakest is what is said, for that channel only.
    await put('2026-11-02T16:00:00Z', 2, 1, null, null, 'reported', 'good');
    await put('2026-11-02T16:15:00Z', 3, null, null, null, 'measured', 'good', { generation: { source: 'estimated', quality: 'estimated' } });
    expect(await read()).toMatchObject({ generationKwh: 23, consumptionKwh: 12, provenance: { generation: 'estimated', consumption: 'reported', gridImport: 'measured', gridExport: 'measured' } });
    const none = (await h.req('GET', '/v1/energy/sites?from=2020-01-01&to=2020-01-02', { as: U.energyMgr })).json.data.find((s: any) => s.id === SITE);
    expect(none).toMatchObject({ generationKwh: null, consumptionKwh: null, provenance: { generation: 'unavailable' } }); // nothing is not zero
  });
});
