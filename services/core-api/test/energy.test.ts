import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { balanceError, sumIntervals } from '@tropos/shared';
import { ENERGY_SITES } from '@tropos/shared/fixtures';
import { harness, T0, U } from './helpers';
import { generateIntervals } from '../src/integrations/energy/synthetic';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('synthetic telemetry generator', () => {
  it('is deterministic and energy-balanced', () => {
    for (const s of ENERGY_SITES) {
      const a = generateIntervals(s, { days: 7, end: T0 });
      const b = generateIntervals(s, { days: 7, end: T0 });
      expect(a).toEqual(b);
      expect(a.length).toBe(7 * 96);
      const t = sumIntervals(a.map((r) => ({ start: r.interval_start, generationKwh: r.generation_kwh, consumptionKwh: r.consumption_kwh, gridImportKwh: r.grid_import_kwh,
        gridExportKwh: r.grid_export_kwh, batteryChargeKwh: r.battery_charge_kwh, batteryDischargeKwh: r.battery_discharge_kwh })));
      // Battery round-trip losses make the balance slightly positive; it must stay small.
      expect(Math.abs(balanceError(t)) / Math.max(1, t.consumptionKwh)).toBeLessThan(0.01);
      expect(a.every((r) => !r.generation_kwh || new Date(r.interval_start).getUTCHours() >= 9 && new Date(r.interval_start).getUTCHours() <= 23)).toBe(true); // daylight in AST
    }
  });
});

describe('Tropos Energy API', () => {
  it('REAP asset manager sees the multi-client portfolio', async () => {
    const r = await h.req('GET', '/v1/energy/sites?from=2026-10-21&to=2026-11-20', { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json.data.map((s: any) => s.id).sort()).toEqual(['esite_coral_resort', 'esite_harbour_cold', 'esite_reap_200kwac', 'esite_reap_office', 'esite_res_morne']);
    // The planned 200 kWac facility has no telemetry: no data, never a fabricated value.
    const planned = r.json.data.find((s: any) => s.id === 'esite_reap_200kwac');
    expect(planned.generationKwh).toBeNull(); // Phase 5.2: no data is null, never 0 (was toBe(0), which encoded the defect)
    expect(planned.lifecycle).toBe('planned');
    // Phase 6 WS5: the fixture had an invented date (2027-06-30); the facility is planned with no commissioning date known.
    expect(planned.commissionedOn).toBeNull();
    expect(planned.recordKind).toBe('project');
    expect(r.json.data.find((s: any) => s.id === 'esite_coral_resort').lifecycle).toBe('operating');
    expect(planned.dataCompleteness).toBe(0);
    expect(planned.performanceRatio).toBeNull();
    expect(r.json.portfolio.generationKwh).toBeGreaterThan(0);
  });

  it('performance ratio only exists where irradiance is measured', async () => {
    const r = await h.req('GET', '/v1/energy/sites?from=2026-10-21&to=2026-11-20', { as: U.energyMgr });
    const coral = r.json.data.find((s: any) => s.id === 'esite_coral_resort');
    const harbour = r.json.data.find((s: any) => s.id === 'esite_harbour_cold');
    expect(coral.performanceRatio).toBeGreaterThan(0.7);
    expect(coral.performanceRatio).toBeLessThan(0.9);
    expect(coral.underperformance.basis).toBe('irradiance-adjusted');
    expect(harbour.performanceRatio).toBeNull();
    expect(harbour.underperformance.basis).toBe('expected-yield');
  });

  it('flags the injected inverter trip and the residential comms gap', async () => {
    const trip = await h.req('GET', '/v1/energy/sites/esite_harbour_cold?from=2026-11-05&to=2026-11-10', { as: U.energyMgr });
    // Same weather without the injected fault: the trip removes 50 of 250 kWp → ≈ 80 %.
    const site = ENERGY_SITES.find((s) => s.id === 'esite_harbour_cold')!;
    const clean = generateIntervals(site, { days: 35, end: T0, scenarios: false })
      .filter((r) => r.interval_start >= '2026-11-05' && r.interval_start < '2026-11-10')
      .reduce((a, r) => a + (r.generation_kwh ?? 0), 0);
    expect(trip.json.generationKwh / clean).toBeGreaterThan(0.78);
    expect(trip.json.generationKwh / clean).toBeLessThan(0.82);
    expect(trip.json.alarms.some((a: any) => a.deviceId === 'edev_harbour_inv3')).toBe(true);
    const res = await h.req('GET', '/v1/energy/sites?from=2026-11-15&to=2026-11-20', { as: U.energyMgr });
    const morne = res.json.data.find((s: any) => s.id === 'esite_res_morne');
    expect(morne.dataCompleteness).toBeLessThan(1);
    expect(morne.dataCompleteness).toBeGreaterThan(0.9);
  });

  it('client isolation: each owner sees only their sites; technician only granted site', async () => {
    const harbour = await h.req('GET', '/v1/energy/sites', { as: U.harbour });
    expect(harbour.json.data.map((s: any) => s.id)).toEqual(['esite_harbour_cold']);
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.harbour })).status).toBe(404);
    const tech = await h.req('GET', '/v1/energy/sites', { as: U.tech });
    expect(tech.json.data.map((s: any) => s.id)).toEqual(['esite_harbour_cold']);
    expect((await h.req('GET', '/v1/energy/sites', { as: U.driver })).status).toBe(403);
  });

  it('links the solar + BESS facility to its EV charging site and recommends (never controls)', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_coral_resort/recommendations', { as: U.host });
    expect(r.status).toBe(200);
    expect(r.json.controlEnabled).toBe(false);
    expect(r.json.chargingSiteId).toBe('reap-grand-anse');
    expect(r.json.recommendations[0].source).toBe('estimated');
    const ctrl = await h.req('POST', '/v1/energy/sites/esite_coral_resort/control', { as: U.admin, body: {} });
    expect(ctrl.status).toBe(403);
  });

  it('site owner sees host-site charging revenue, not other REAP sites', async () => {
    const r = await h.req('GET', '/v1/reports/operator', { as: U.host });
    expect(r.status).toBe(200);
    expect(r.json.sites.map((s: any) => s.siteId)).toEqual(['reap-grand-anse']);
    const s = r.json.sites[0];
    expect(s.net.amountMinor + s.tax.amountMinor).toBe(s.gross.amountMinor);
  });

  it('work orders respect site grants', async () => {
    const ok = await h.req('POST', '/v1/work-orders', { as: U.tech, body: { energySiteId: 'esite_harbour_cold', kind: 'inspection', title: 'IR scan of combiner boxes' } });
    expect(ok.status).toBe(201);
    const no = await h.req('POST', '/v1/work-orders', { as: U.tech, body: { energySiteId: 'esite_coral_resort', kind: 'inspection', title: 'x-site' } });
    expect(no.status).toBe(404);
  });
});
