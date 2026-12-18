import { expect, type APIRequestContext, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:4000';
export async function onboard(request: APIRequestContext, kind: 'cpo' | 'fleet' | 'government', role: string, suffix = '') {
  const tenantId = `ten_c2_browser_${kind}${suffix}`;
  const owner = `${tenantId}.owner@example.invalid`;
  const email = `${tenantId}.${role}@example.invalid`;
  const planId = { cpo: 'cpo_per_charger', fleet: 'fleet_per_vehicle', government: 'gov_reporting' }[kind];
  const login = async (email: string) => {
    const r = await request.post(`${API}/v1/auth/dev-login`, { data: { email } });
    expect(r.status()).toBe(200); return (await r.json()).token as string;
  };
  const admin = await login('admin@example.invalid');
  const call = async (method: 'get' | 'post', path: string, token: string, data?: unknown, status = method === 'post' ? 201 : 200) => {
    const r = await request[method](`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, data });
    expect(r.status(), `${method} ${path}`).toBe(status); return r.json();
  };
  const org = await call('post', '/v1/tenants', admin, {
    id: tenantId, name: `SYNTHETIC C.2 browser ${kind}${suffix}`, kind, territory: 'GD', planId, products: ['operations'], adminEmail: owner,
  });
  const accepted = await request.post(`${API}/v1/invitations/accept`, {
    data: { token: org.adminInvitation.token, displayName: `SYNTHETIC C.2 ${kind} owner` },
  });
  expect(accepted.status()).toBe(201);
  await call('post', '/v1/platform/subscriptions', admin, {
    tenantId, planId, bundle: [], billingPeriod: 'annual', limits: { site: 5, charger: 10, vehicle: 20, user: 20 },
    reason: 'Synthetic Phase C.2 browser scenario, not a paying customer',
  });
  const ownerToken = await login(owner);
  const invited = await call('post', '/v1/invitations', role === 'gov_analyst' ? admin : ownerToken, { tenantId, email, role });
  const joined = await request.post(`${API}/v1/invitations/accept`, {
    data: { token: invited.token, displayName: `SYNTHETIC C.2 browser ${role}` },
  });
  expect(joined.status()).toBe(201);
  const token = await login(email);
  return {
    tenantId, ownerToken, token, ownerEmail: owner,
    refreshOwnerToken: () => login(owner),
    async joinOwner(email: string) {
      const invitation = await call('post', '/v1/invitations', admin, { tenantId, email, role: 'org_admin' });
      const r = await request.post(`${API}/v1/invitations/accept`, {
        data: { token: invitation.token, displayName: 'SYNTHETIC C.2 multi-organisation owner' },
      });
      expect(r.status()).toBe(201);
    },
    call: (method: 'get' | 'post', path: string, data?: unknown, status?: number) => call(method, path, token, data, status),
    ownerCall: (path: string, data: unknown) => call('post', path, ownerToken, data),
  };
}

/** Existing development token storage; explicitly not a production sign-in journey. */
export async function openCustomer(page: Page, role: string, token: string) {
  const account = { operator: 'operator@example.invalid', fleet: 'fleet.manager@example.invalid',
    ministry: 'ministry@example.invalid', orgrole: 'org.admin@example.invalid' }[role];
  if (!account) throw new Error('Unknown fixture console role');
  await page.addInitScript(({ account, token }) => {
    if (location.origin === 'http://127.0.0.1:3000')
      sessionStorage.setItem('tropos.ops.tokens', JSON.stringify({ [account]: token }));
  }, { account, token });
  await page.goto(`http://127.0.0.1:3000/?role=${role}`);
}
