import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { priceSession, tariffFromDecimal } from '@tropos/shared';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const start = (key: string, extra: Record<string, unknown> = {}) => h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: key, ...extra } });

describe('charging session lifecycle (simulated OCPP)', () => {
  it('requires authentication', async () => {
    const r = await h.req('POST', '/v1/sessions', { body: { siteId: 'reap-grand-anse', connectorNo: 1, idempotencyKey: 'anon-0001' } });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('unauthenticated');
    expect(r.json.error.correlationId).toBeTruthy();
  });

  let sessionId = '';
  it('starts: requested → authorising, connector becomes in use', async () => {
    const r = await start('life-0001');
    expect(r.status).toBe(201);
    expect(r.json.state).toBe('authorising');
    expect(r.json.simulated).toBe(true);
    sessionId = r.json.id;
    const site = await h.req('GET', '/v1/sites/reap-grand-anse');
    expect(site.json.chargers[0].connectors[0].status).toBe('inuse');
  });

  it('is idempotent: same key returns same session; changed body conflicts', async () => {
    const again = await start('life-0001');
    expect(again.json.id).toBe(sessionId);
    const conflict = await start('life-0001', { connectorNo: 3 });
    expect(conflict.status).toBe(409);
  });

  it('refuses a second session on an occupied connector', async () => {
    // Another driver: the first driver is now refused earlier, by the one-active-session rule (next test).
    const r = await h.req('POST', '/v1/sessions', { as: U.synth1, body: { siteId: 'reap-grand-anse', connectorNo: 1, idempotencyKey: 'life-0002' } });
    expect(r.status).toBe(201);
    expect(r.json.state).toBe('failed');
    expect(r.json.failureReason).toMatch(/occupied/);
  });

  it('refuses a driver a second active session, with a new key, and points to the existing one', async () => {
    const r = await start('life-0003', { connectorNo: 2 });
    expect(r.status).toBe(409);
    expect(r.json.error.details).toMatchObject({ reason: 'active_session', sessionId });
  });

  it('returns the session with its own site, charger, tariff and territory', async () => {
    const r = await h.req('GET', `/v1/sessions/${sessionId}`, { as: U.driver });
    expect(r.json).toMatchObject({ siteName: expect.stringMatching(/Grand Anse/), chargerOcppId: expect.any(String), connectorStandard: 'CCS2', vehicleLabel: expect.stringMatching(/Kona/), territory: 'GD', timeZone: 'America/Grenada' });
    expect(r.json.tariff).toMatchObject({ id: expect.any(String), currency: 'XCD', taxRate: expect.any(Number) });
  });

  it('progresses handshake → charging with measured (simulated) meter values', async () => {
    h.advance(2_500);
    expect((await h.req('GET', `/v1/sessions/${sessionId}`, { as: U.driver })).json.state).toBe('handshake');
    h.advance(10_000);
    const r = await h.req('GET', `/v1/sessions/${sessionId}`, { as: U.driver });
    expect(r.json.state).toBe('charging');
    expect(r.json.energyKwh.value).toBeGreaterThan(0);
    expect(r.json.energyKwh.quality).toBe('simulated');
    expect(r.json.powerKw.value).toBe(50);
  });

  it('stops, prices from the tariff version and debits the wallet exactly', async () => {
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    h.advance(20_000);
    const r = await h.req('POST', `/v1/sessions/${sessionId}/stop`, { as: U.driver });
    expect(r.status).toBe(200);
    expect(r.json.state).toBe('completed');
    const p = r.json.price;
    expect(p.tariffVersionId).toBe('trf_reap_grand_anse_v1');
    expect(p.net.amountMinor + p.tax.amountMinor).toBe(p.gross.amountMinor);
    const expected = priceSession(tariffFromDecimal('x', 1.85, 0.5), 0, Math.round(r.json.energyKwh.value * 1000));
    expect(p.gross.amountMinor).toBe(expected.gross.amountMinor);
    const w = (await h.req('GET', '/v1/wallet', { as: U.driver })).json;
    expect(w.balance.amountMinor).toBe(before - p.gross.amountMinor);
    // Ledger reconciles with balance.
    const sum = w.ledger.reduce((a: number, e: { amount_minor: number }) => a + e.amount_minor, 0);
    expect(sum).toBe(w.balance.amountMinor);
    const site = await h.req('GET', '/v1/sites/reap-grand-anse');
    expect(site.json.chargers[0].connectors[0].status).toBe('available');
  });

  it('a repeated stop is idempotent: same completed session, wallet debited once', async () => {
    const w0 = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const again = await h.req('POST', `/v1/sessions/${sessionId}/stop`, { as: U.driver });
    expect(again.status).toBe(200);
    expect(again.json.state).toBe('completed');
    expect(again.json.paymentStatus).toBe('captured');
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(w0);
  });

  it('refuses to start when the confirmed tariff is no longer the one in force', async () => {
    const r = await start('tariff-0001', { connectorNo: 2, expectedTariffVersionId: 'trf_old_version' });
    expect(r.status).toBe(409);
    expect(r.json.error.details).toMatchObject({ reason: 'tariff_changed', tariffVersionId: 'trf_reap_grand_anse_v1' });
  });

  it('resolving a charger code returns that charger\'s own tariff and site', async () => {
    const site = (await h.req('GET', '/v1/sites/reap-grand-anse')).json;
    const ch = site.chargers[0];
    const r = await h.req('GET', `/v1/chargers/resolve?code=${encodeURIComponent(`tropos:${ch.ocppId}:1`)}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ siteId: 'reap-grand-anse', chargerId: ch.id, connectorNo: 1 });
    expect(r.json.tariff.id).toBe(site.tariff.id);
    expect(site.tariff).toMatchObject({ currency: 'XCD' });
    expect(site).toMatchObject({ territory: 'GD', timeZone: 'America/Grenada' });
  });

  it('rejects start on a faulted connector', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 4, idempotencyKey: 'fault-0001' } });
    expect(r.json.state).toBe('failed');
    expect(r.json.failureReason).toMatch(/Faulted/);
  });

  it('times out on an offline charger and never reports success', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'gp-ariza', connectorNo: 1, idempotencyKey: 'offline-0001' } });
    expect(r.json.state).toBe('failed');
    expect(r.json.failureReason).toMatch(/did not respond/);
  });

  it('blocks incompatible vehicle/connector pairs', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 4, vehicleId: 'veh_kona', idempotencyKey: 'compat-0001' } });
    expect(r.status).toBe(422);
    expect(r.json.error.message).toMatch(/CCS2.*CHAdeMO/);
  });

  it('declines when wallet balance is below the pre-authorisation floor', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.fleetDriver, body: { siteId: 'reap-grand-anse', connectorNo: 3, idempotencyKey: 'broke-0001' } });
    expect(r.status).toBe(422);
    expect(r.json.error.details.reason).toBe('insufficient_balance');
  });

  it('refuses restricted sites to non-members and planned sites to everyone', async () => {
    const restricted = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'gog-police-hq', connectorNo: 1, idempotencyKey: 'restr-0001' } });
    expect(restricted.status).toBe(404); // not even visible
    const planned = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-gouyave', connectorNo: 1, idempotencyKey: 'plan-0001' } });
    expect(planned.status).toBe(422);
  });

  it('lets an assigned fleet driver charge on the fleet account at a restricted fleet depot', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.fleetDriver, body: { siteId: 'gog-infrastructure', connectorNo: 1, vehicleId: 'veh_gog_001', paymentMethod: 'fleet_account', idempotencyKey: 'fleet-0001' } });
    expect(r.status).toBe(201);
    expect(r.json.state).toBe('authorising');
  });
});

describe('operator commands, refunds and audit', () => {
  it('hard reset clears a faulted connector and is audited with a correlation id', async () => {
    const r = await h.req('POST', '/v1/chargers/chg_reap_grand_anse/commands', { as: U.operator, body: { command: 'hard_reset', idempotencyKey: 'cmd-0001' }, headers: { 'x-correlation-id': 'test-corr-0001' } });
    expect(r.status).toBe(202);
    expect(r.json.state).toBe('completed');
    const site = await h.req('GET', '/v1/sites/reap-grand-anse');
    expect(site.json.chargers[0].connectors[3].status).toBe('available');
    const audit = await h.req('GET', '/v1/audit-events?category=charger', { as: U.operator });
    expect(audit.json.data.some((e: any) => e.action === 'charger.command.hard_reset.completed' && e.correlation_id === 'test-corr-0001')).toBe(true);
  });

  it('offline charger command times out (no inferred success)', async () => {
    const r = await h.req('POST', '/v1/chargers/chg_gp_ariza/commands', { as: U.greenOp, body: { command: 'soft_reset', idempotencyKey: 'cmd-0002' } });
    expect(r.json.state).toBe('timeout');
  });

  it('refund: partial, then over-refund rejected', async () => {
    const pay = (await h.deps.db.sys((q) => q.query<{ id: string; amount_minor: string }>(`SELECT id, amount_minor FROM payments WHERE tenant_id='ten_reap' AND status='captured' ORDER BY id LIMIT 1`))).rows[0]!;
    const amt = Number(pay.amount_minor);
    const r1 = await h.req('POST', `/v1/payments/${pay.id}/refunds`, { as: U.operator, body: { amountMinor: 100, reason: 'connector fault', idempotencyKey: 'rfd-0001' } });
    expect(r1.status).toBe(201);
    expect(r1.json.paymentStatus).toBe('partially_refunded');
    const r2 = await h.req('POST', `/v1/payments/${pay.id}/refunds`, { as: U.operator, body: { amountMinor: amt, reason: 'too much', idempotencyKey: 'rfd-0002' } });
    expect(r2.status).toBe(422);
    expect(r2.json.error.details.refundableMinor).toBe(amt - 100);
  });
});
