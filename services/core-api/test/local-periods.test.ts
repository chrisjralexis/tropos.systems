// Phase 5.5: reporting periods are local calendar days (site or territory zone), not UTC days.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('Energy reporting periods follow the site time zone', () => {
  it('a requested day starts at local midnight (04:00 UTC in Grenada), and the response says so', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_harbour_cold?from=2026-11-10&to=2026-11-11&bucket=hour', { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json.reportPeriod).toMatchObject({ from: '2026-11-10', to: '2026-11-11', timeZone: 'America/Grenada' });
    expect(r.json.series.length).toBe(24);
    expect(r.json.series[0].t).toBe('2026-11-10T00:00:00'); // before Phase 5.5: 2026-11-09T20:00:00 (a UTC day)
    expect(r.json.series[23].t).toBe('2026-11-10T23:00:00');
  });

  it('the portfolio states its period and zone; an invalid zone is refused', async () => {
    const r = await h.req('GET', '/v1/energy/sites?from=2026-11-01&to=2026-11-08', { as: U.energyMgr });
    expect(r.json.period).toMatchObject({ from: '2026-11-01', to: '2026-11-08', timeZone: 'America/Grenada' });
    expect((await h.req('GET', '/v1/energy/sites?timeZone=Nowhere/Land', { as: U.energyMgr })).status).toBe(400);
  });

  it('a daily series for a month has one bucket per local day, all starting at local midnight', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_harbour_cold?from=2026-11-01&to=2026-11-08&bucket=day', { as: U.energyMgr });
    expect(r.json.series.map((x: any) => x.t)).toEqual(Array.from({ length: 7 }, (_, i) => `2026-11-0${i + 1}T00:00:00`));
  });
});
