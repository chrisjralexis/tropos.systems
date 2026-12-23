// C.10.7: every operation of the document is asked once without a sign-in and once by a driver, so that a new one cannot be left open by mistake.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { spec } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ RATE_LIMIT_PER_MIN: '100000', RATE_LIMIT_PER_USER_PER_MIN: '100000', AUTH_RATE_LIMIT_PER_MIN: '100000' }); });
afterAll(async () => { await h.close(); });

const ALL = Object.entries(spec.paths as Record<string, Record<string, { security?: object[] }>>).flatMap(([path, item]) => Object.entries(item).map(([method, op]) => ({ method, path, op })));
const isOpen = (o: { security?: object[] }) => Array.isArray(o.security) && (!o.security.length || o.security.some((x) => !Object.keys(x).length));
const ask = (method: string, path: string, as?: string) => h.req(method.toUpperCase(), path.replace(/\{\w+\}/g, 'nothing_here'), { as, body: method === 'get' ? undefined : {} });

describe('the doors of the API', () => {
  it('without a sign-in every operation answers 401, unless the document says that it is public', async () => {
    const other: string[] = [];
    for (const { method, path } of ALL.filter((x) => !isOpen(x.op))) {
      const r = await ask(method, path), off = r.status === 503 && r.json?.error?.code === 'capability_disabled'; // switched off for everybody
      if (r.status !== 401 && !off) other.push(`${method} ${path} ${r.status}`);
    }
    expect(other).toEqual([]);
  });
  it('what is public is this list, and each entry was decided', () => {
    expect(ALL.filter((x) => isOpen(x.op)).map((x) => `${x.method} ${x.path}`).sort()).toEqual([
      // what the service is, reference data and the public register of stations
      'get /healthz', 'get /readyz', 'get /v1/capabilities', 'get /v1/chargers/resolve', 'get /v1/emission-factors', 'get /v1/integrations/adapters', 'get /v1/integrations/vendors', 'get /v1/meta', 'get /v1/plans', 'get /v1/plans/catalogue', 'get /v1/sites', 'get /v1/sites/{id}', 'get /v1/territories',
      // a sign-in, an invitation, or a fault of an application before anybody signed in
      'post /v1/auth/dev-login', 'post /v1/auth/refresh', 'post /v1/auth/session', 'post /v1/client-errors', 'post /v1/invitations/accept', 'post /v1/transition/invitations/accept',
      // machines: each proves who it is in another way (a signature, or a token in the address)
      'get /v1/edge/config', 'post /v1/csms/{source}/callback/{token}', 'post /v1/csms/{source}/frames/{token}', 'post /v1/edge/enrol', 'post /v1/edge/health', 'post /v1/edge/telemetry', 'post /v1/payments/webhooks/{provider}',
    ].sort());
  });
  it('a driver is answered about public things and about themselves, and about nothing else', async () => {
    const got: string[] = [];
    for (const { method, path, op } of ALL.filter((x) => x.path !== '/v1/auth/logout-all')) if (!isOpen(op) && (await ask(method, path, U.driver)).status < 300) got.push(`${method} ${path}`);
    expect(got.sort()).toMatchInlineSnapshot(`
      [
        "get /v1/auth/sessions",
        "get /v1/consents",
        "get /v1/edge/profiles",
        "get /v1/energy/connectors",
        "get /v1/energy/kpi-methods",
        "get /v1/field/forms",
        "get /v1/integrations/register",
        "get /v1/me",
        "get /v1/me/charging/summary",
        "get /v1/me/favourites",
        "get /v1/me/home-charging",
        "get /v1/me/privacy",
        "get /v1/me/spending",
        "get /v1/notifications",
        "get /v1/public-data/quality",
        "get /v1/public-data/sources",
        "get /v1/sessions",
        "get /v1/support/cases/mine",
        "get /v1/vehicles",
        "get /v1/wallet",
        "post /v1/auth/logout",
        "post /v1/me/export",
        "post /v1/me/privacy",
        "post /v1/me/profile",
        "post /v1/me/push-tokens/revoke",
        "post /v1/notifications/read",
      ]
    `);
  });
  it('what cannot be read in a request is the fault of the request (4xx), never of Tropos Core (5xx)', async () => {
    const broken = ['from=2026-13-45&to=x', 'limit=-1&days=999999&months=x', 'energySiteId=%00&after=%00', 'timeZone=Mars/Base&period=2026-99', 'tenantId=%27&bucket=;drop'], faults: string[] = [];
    for (const { method, path } of ALL) for (const as of [U.energyMgr, U.operator, U.admin, U.driver]) {
      if (/^\/v1\/auth\//.test(path)) continue;
      const id = path.replace(/\{\w+\}/g, 'esite_harbour_cold'), asked = method === 'get' ? broken.map((q) => h.req('GET', `${id}?${q}`, { as })) : [[], 'text', { id: null, name: 5 }].map((body) => h.req(method.toUpperCase(), id, { as, body }));
      for (const r of await Promise.all(asked)) if (r.status >= 500 && r.json?.error?.code !== 'capability_disabled') faults.push(`${method} ${path} ${r.status} ${r.json?.error?.message}`);
    }
    expect([...new Set(faults)]).toEqual([]);
  });
});
