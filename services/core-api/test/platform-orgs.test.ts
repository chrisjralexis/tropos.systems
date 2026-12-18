// Phase 5.3: the Organisations table shows inventory counts, never customer usage, and only to platform admins.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('GET /v1/tenants', () => {
  it('returns per-organisation inventory counts (sites, chargers, energy sites, members) and no usage or money', async () => {
    const r = await h.req('GET', '/v1/tenants', { as: U.admin });
    expect(r.status).toBe(200);
    const reap = r.json.data.find((t: any) => t.id === 'ten_reap');
    expect(reap.chargingSites).toBeGreaterThan(0);
    expect(reap.chargers).toBeGreaterThan(0);
    const harbour = r.json.data.find((t: any) => t.id === 'ten_harbour');
    expect(harbour.energySites).toBeGreaterThan(0);
    for (const t of r.json.data) for (const k of Object.keys(t)) expect(k).not.toMatch(/kwh|energy_kwh|revenue|gross|amount|session/i);
  });
  it('organisation admins and other roles are refused (cross-tenant)', async () => {
    for (const as of [U.orgAdmin, U.operator, U.harbour, U.ministry, U.driver]) expect((await h.req('GET', '/v1/tenants', { as })).status).toBe(403);
  });
});
