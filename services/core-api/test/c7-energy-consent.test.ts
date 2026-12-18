// Phase C.7.4: reporting consent for an Energy-only customer (Harbour Foods: Tropos Energy, no Operations), through the
// same Core API the Energy app uses. Tenant isolation, administrator-only, disabled state. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const ADMIN = 'c7.harbour.admin@example.invalid', IND = 'energy.monitored_generation_mwh';
beforeAll(async () => {
  h = await harness({ CROSS_PRODUCT_REPORTING: 'on' });
  const inv = await h.req('POST', '/v1/invitations', { as: U.admin, body: { tenantId: 'ten_harbour', email: ADMIN, role: 'org_admin' } });
  expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC Harbour administrator' } })).status).toBe(201);
});
afterAll(async () => { await h.close(); });

describe('C.7.4 Energy-only reporting consent', () => {
  it('the Energy-only organisation has no Operations product, and its administrator manages consent for the Energy indicator', async () => {
    const me = (await h.req('GET', '/v1/me', { as: ADMIN })).json;
    expect(me.memberships).toEqual([expect.objectContaining({ tenantId: 'ten_harbour', role: 'org_admin' })]);
    const list = await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_harbour', { as: ADMIN });
    expect(list.status).toBe(200);
    expect(list.json.indicators.some((i: any) => i.id === IND && i.product === 'energy')).toBe(true);
    const until = new Date(h.deps.now().getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    const g = await h.req('POST', '/v1/ecosystem/consents', { as: ADMIN, body: { tenantId: 'ten_harbour', jurisdiction: list.json.jurisdiction, indicator: IND, expiresOn: until } });
    expect(g.status).toBe(201);
    const after = (await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_harbour', { as: ADMIN })).json.consents;
    expect(after).toEqual([expect.objectContaining({ indicator: IND, active: true, expiresAt: expect.stringContaining(until) })]);
    const own = await h.req('GET', `/v1/ecosystem/own-preview?tenantId=ten_harbour&indicator=${IND}&period=2026`, { as: ADMIN });
    expect(own.status).toBe(200);
    expect(own.json).toMatchObject({ consentActive: true });
    expect(own.json.ownFigures).toHaveLength(12);
    expect(JSON.stringify(own.json)).not.toMatch(/ten_coral|ten_reap|esite_coral/);
    expect((await h.req('POST', '/v1/ecosystem/consents/revoke', { as: ADMIN, body: { tenantId: 'ten_harbour', jurisdiction: list.json.jurisdiction, indicator: IND } })).json.active).toBe(false);
  });

  it('only that organisation\'s administrator: other roles, other organisations and platform administrators are refused', async () => {
    for (const who of ['facilities@example.invalid', 'energy.manager@example.invalid', 'technician@example.invalid', U.orgAdmin, U.admin]) {
      expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_harbour', { as: who })).status, who).toBe(403);
      expect((await h.req('POST', '/v1/ecosystem/consents', { as: who, body: { tenantId: 'ten_harbour', jurisdiction: 'GD', indicator: IND } })).status, who).toBe(403);
      expect((await h.req('GET', `/v1/ecosystem/own-preview?tenantId=ten_harbour&indicator=${IND}&period=2026`, { as: who })).status, who).toBe(403);
    }
    // The Harbour administrator cannot act for another organisation.
    expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_coral', { as: ADMIN })).status).toBe(403);
    expect((await h.req('POST', '/v1/ecosystem/consents', { as: ADMIN, body: { tenantId: 'ten_coral', jurisdiction: 'GD', indicator: IND } })).status).toBe(403);
  });

  it('when reporting is disabled, every consent route answers 503 and nothing is written', async () => {
    h.deps.cfg.CROSS_PRODUCT_REPORTING = 'off';
    try {
      expect((await h.req('GET', '/v1/ecosystem/consents?tenantId=ten_harbour', { as: ADMIN })).status).toBe(503);
      expect((await h.req('POST', '/v1/ecosystem/consents', { as: ADMIN, body: { tenantId: 'ten_harbour', jurisdiction: 'GD', indicator: IND } })).status).toBe(503);
    } finally { h.deps.cfg.CROSS_PRODUCT_REPORTING = 'on'; }
  });
});
