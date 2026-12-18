import { afterAll, describe, expect, it } from 'vitest';
import { capabilityFor, PROFILE_DEFAULTS } from '@tropos/shared';
import { loadConfig } from '../src/config';
import { harness, U } from './helpers';

const strong = 'x'.repeat(48);
const oidc = { AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos' };
const prod = { TROPOS_ENV: 'production', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' };

describe('capability resolution and validation', () => {
  it('energy-only production starts with simulation off, charging/payments/wallets off', () => {
    const c = loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'energy_production' } as never);
    expect(c.SIMULATION).toBe('off');
    expect(c.CAPS).toMatchObject({ energy_monitoring: 'live', energy_services: 'live', reporting: 'live', platform_admin: 'live', charging: 'off', payments: 'off', wallets: 'off', telematics: 'off', fleet: 'off' });
  });
  it('operations production adds fleet; charging stays off until a verified CSMS exists', () => {
    expect(loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'operations_production' } as never).CAPS).toMatchObject({ fleet: 'live', charging: 'off', payments: 'off' });
  });
  it('full production is refused today: no verified payment provider', () => {
    expect(() => loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'full_production' } as never)).toThrow(/payments=live: no payment provider has been verified/);
  });
  it('refuses unsafe combinations instead of falling back', () => {
    expect(() => loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'energy_production', CAP_CHARGING: 'simulated' } as never)).toThrow(/simulated capabilities are not allowed in production: charging/);
    expect(() => loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'beta_staging' } as never)).toThrow(/not a production profile/);
    expect(() => loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'energy_production', CAP_WALLETS: 'live' } as never)).toThrow(/wallets require payments/);
    expect(() => loadConfig({ ...prod, DEPLOYMENT_PROFILE: 'energy_production', CAP_TELEMATICS: 'live' } as never)).toThrow(/telematics=live/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', CAP_FLEET: 'simulated' } as never)).toThrow(/no simulated mode/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', CAP_CHARGING: 'maybe' } as never)).toThrow(/must be off, simulated or live/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', SIMULATION: 'off' } as never)).toThrow(/SIMULATION=off conflicts/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', CAP_PLATFORM_ADMIN: 'off' } as never)).toThrow(/platform_admin must be live/);
  });
  it('development defaults to the sandbox profile; staging to beta_staging', () => {
    expect(loadConfig({ TROPOS_ENV: 'test' } as never).DEPLOYMENT_PROFILE).toBe('sandbox');
    expect(PROFILE_DEFAULTS.beta_staging.charging).toBe('simulated');
  });
  it('maps routes to capabilities (longest prefix, method-aware)', () => {
    expect(capabilityFor('POST', '/v1/sessions')).toBe('charging');
    expect(capabilityFor('GET', '/v1/wallet')).toBe('wallets');
    expect(capabilityFor('POST', '/v1/wallet/topups/checkout')).toBe('payments');
    expect(capabilityFor('POST', '/v1/sites/reap-grand-anse/chargers')).toBe('charging');
    expect(capabilityFor('GET', '/v1/sites')).toBeNull();
    expect(capabilityFor('GET', '/v1/platform/subscriptions')).toBe('subscriptions');
    expect(capabilityFor('GET', '/v1/platform/overview')).toBe('platform_admin');
    expect(capabilityFor('GET', '/v1/energy/sites')).toBe('energy_monitoring');
    expect(capabilityFor('GET', '/v1/me')).toBeNull();
  });
});

describe('server-side enforcement in an energy-only deployment', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  afterAll(async () => { await h?.close(); });
  it('refuses disabled subsystems with 503 and serves enabled ones; capabilities are discoverable', async () => {
    h = await harness({ DEPLOYMENT_PROFILE: 'energy_production', SIMULATION: 'on' });
    const caps = await h.req('GET', '/v1/capabilities');
    expect(caps.json.deploymentProfile).toBe('energy_production');
    expect(caps.json.capabilities.charging).toMatchObject({ mode: 'off', note: 'Not enabled in this deployment' });
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, idempotencyKey: 'cap-0001' } });
    expect(start.status).toBe(503);
    expect(start.json.error).toMatchObject({ code: 'capability_disabled', details: { capability: 'charging' } });
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).status).toBe(503);
    expect((await h.req('POST', '/v1/payments/webhooks/pay.sandbox', { body: {} })).status).toBe(503);
    expect((await h.req('GET', '/v1/fleet/readiness', { as: U.fleetMgr })).status).toBe(503);
    expect((await h.req('GET', '/v1/energy/sites', { as: U.energyMgr })).status).toBe(200);
    expect((await h.req('GET', `/v1/inspections?energySiteId=esite_harbour_cold`, { as: U.energyMgr })).status).toBe(200);
    // The adapters themselves refuse too (defence in depth): no silent simulator.
    expect(h.deps.charging.key).toBe('disabled');
    expect(h.deps.payments.key).toBe('disabled');
    await expect(h.deps.payments.capture({ amountMinor: 100, currency: 'XCD', reference: 'x', method: 'card' })).rejects.toThrow(/payments is not enabled/);
  });
});
