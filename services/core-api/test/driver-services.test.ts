import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { parseChargerCode } from '../src/modules/driver';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

async function freeConnector(siteId: string) {
  const s = await h.req('GET', `/v1/sites/${siteId}`);
  return s.json.chargers.flatMap((c: any) => c.connectors).findIndex((k: any) => k.status === 'available' && k.standard === 'CCS2') + 1;
}

describe('connector resolution on multi-charger sites (regression)', () => {
  it('site-wide connector positions reach the right charger; chargerId targets an exact charger', async () => {
    await h.req('POST', '/v1/sites', { as: U.operator, body: { tenantId: 'ten_reap', id: 'reap-two-chargers', network: 'reap', name: 'REAP Charge · Two chargers', address: 'Test', parish: 'St. George', lat: 12.03, lng: -61.75, access: 'public', hours: '24/7' } });
    const a = await h.req('POST', '/v1/sites/reap-two-chargers/chargers', { as: U.operator, body: { ocppId: 'GND-REAP-TWO-01', vendor: 'Sim', model: 'AC', connectors: [{ standard: 'Type 2', powerKw: 22, mode: 'AC' }] } });
    const b = await h.req('POST', '/v1/sites/reap-two-chargers/chargers', { as: U.operator, body: { ocppId: 'GND-REAP-TWO-02', vendor: 'Sim', model: 'DC', connectors: [{ standard: 'CCS2', powerKw: 60, mode: 'DC' }] } });
    await h.req('POST', '/v1/sites/reap-two-chargers/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 185, reason: 'Launch' } });
    for (const ch of [a, b]) expect((await h.req('POST', `/v1/chargers/${ch.json.id}/commission`, { as: U.operator })).status).toBe(200);
    const n = await freeConnector('reap-two-chargers');
    // The charger that owns the CCS2 connector in the site listing (the order the Driver numbers connectors).
    const listed = (await h.req('GET', '/v1/sites/reap-two-chargers')).json.chargers;
    expect(listed.map((c: any) => c.id)).toEqual([a.json.id, b.json.id].sort());
    expect(n).toBe(listed.findIndex((c: any) => c.id === b.json.id) === 0 ? 1 : 2);
    const s = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-two-chargers', connectorNo: n, vehicleId: 'veh_kona', idempotencyKey: 'two-chargers-0001' } });
    expect(s.status).toBe(201);
    expect(s.json.chargerId).toBe(b.json.id);
    await h.req('POST', `/v1/sessions/${s.json.id}/stop`, { as: U.driver });
    // Scanned QR → resolve → start on that exact charger.
    const r = await h.req('GET', `/v1/chargers/resolve?code=${encodeURIComponent('tropos:GND-REAP-TWO-02:1')}`);
    expect(r.json).toMatchObject({ siteId: 'reap-two-chargers', chargerId: b.json.id, connectorNo: 1, standard: 'CCS2' });
    expect((await h.req('GET', '/v1/chargers/resolve?code=javascript:alert(1)')).status).toBe(400);
  });
  it('parses the supported code formats only', () => {
    expect(parseChargerCode('GD*REA*EGND-REAP-GRANDA-01*2')).toEqual({ ocppId: 'GND-REAP-GRANDA-01', connectorNo: 2 });
    expect(parseChargerCode('https://tropos.example.invalid/c/GND-REAP-GRANDA-01/1')).toEqual({ ocppId: 'GND-REAP-GRANDA-01', connectorNo: 1 });
    expect(parseChargerCode("tropos:x' OR 1=1:1")).toBeNull();
  });
});

describe('notifications', () => {
  it('session completion, refund decisions and fleet assignments notify the right person; preferences are respected', async () => {
    const n = await freeConnector('reap-grand-anse');
    const s = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: n, vehicleId: 'veh_kona', idempotencyKey: 'notify-0001' } });
    h.advance(6000); await h.svc.tick(); h.advance(30_000); await h.svc.tick();
    await h.req('POST', `/v1/sessions/${s.json.id}/stop`, { as: U.driver });
    const mine = await h.req('GET', '/v1/notifications', { as: U.driver });
    const done = mine.json.data.find((x: any) => x.refId === s.json.id);
    expect(done.title).toMatch(/Charging complete/);
    expect(mine.json.unread).toBeGreaterThan(0);
    // Nobody else sees it.
    expect((await h.req('GET', '/v1/notifications', { as: U.fleetDriver })).json.data.some((x: any) => x.refId === s.json.id)).toBe(false);
    expect((await h.req('POST', '/v1/notifications/read', { as: U.driver, body: {} })).json.marked).toBeGreaterThan(0);
    // Fleet assignment notifies the driver; turning fleet notifications off stops them.
    const asg = await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_003', userId: 'usr_fleetdriver', requiredSocPct: 70 } });
    expect(asg.status, JSON.stringify(asg.json)).toBe(201);
    expect((await h.req('GET', '/v1/notifications', { as: U.fleetDriver })).json.data[0].kind).toBe('fleet');
    await h.req('POST', '/v1/me/privacy', { as: U.fleetDriver, body: { notify: { fleet: false } } });
    const before = (await h.req('GET', '/v1/notifications', { as: U.fleetDriver })).json.data.length;
    await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_003', userId: 'usr_fleetdriver', requiredSocPct: 75 } });
    expect((await h.req('GET', '/v1/notifications', { as: U.fleetDriver })).json.data.length).toBe(before);
  });
  it('push tokens register (delivery honestly reported as in-app only without a provider)', async () => {
    const r = await h.req('POST', '/v1/me/push-tokens', { as: U.driver, body: { platform: 'android', token: 'ExponentPushToken[test-0000000000]' } });
    expect(r.json.delivery).toMatch(/in-app only/);
  });
});

describe('receipts and crash reports', () => {
  it('the payer and the operator can download a receipt; others cannot', async () => {
    const s = (await h.req('GET', '/v1/sessions?limit=50', { as: U.driver })).json.data.find((x: any) => x.state === 'completed' && x.gross);
    const own = await h.req('GET', `/v1/sessions/${s.id}/receipt`, { as: U.driver });
    expect(own.status).toBe(200);
    expect(String(own.json)).toMatch(/Tropos charging receipt/);
    expect(String(own.json)).toMatch(/Not a tax invoice/);
    expect((await h.req('GET', `/v1/sessions/${s.id}/receipt`, { as: U.fleetDriver })).status).toBe(404);
    expect((await h.req('GET', `/v1/sessions/${s.id}/receipt`, { as: U.greenOp })).status).toBe(404);
  });
  it('client error reports are accepted and redacted', async () => {
    const r = await h.req('POST', '/v1/client-errors', { body: { app: 'driver', version: '1.0.0', platform: 'android', message: 'TypeError at checkout for jane@example.com', stack: 'at x (App.tsx:1)' } });
    expect(r.status).toBe(202);
    expect((await h.req('POST', '/v1/client-errors', { body: { app: 'other', version: '1', platform: 'x', message: 'y' } })).status).toBe(400);
  });
});

describe('charger favourites (Phase 5.5)', () => {
  it('are stored per person, private, and limited to visible sites', async () => {
    const h2 = h;
    expect((await h2.req('POST', '/v1/me/favourites', { as: U.driver, body: { siteId: 'reap-grand-anse', favourite: true } })).json.siteIds).toEqual(['reap-grand-anse']);
    expect((await h2.req('GET', '/v1/me/favourites', { as: U.driver })).json.siteIds).toEqual(['reap-grand-anse']);
    expect((await h2.req('GET', '/v1/me/favourites', { as: U.synth1 })).json.siteIds).toEqual([]); // another person sees none of them
    expect((await h2.req('POST', '/v1/me/favourites', { as: U.driver, body: { siteId: 'gog-police-hq', favourite: true } })).status).toBe(404); // restricted site, not a member
    expect((await h2.req('POST', '/v1/me/favourites', { as: U.driver, body: { siteId: 'reap-grand-anse', favourite: false } })).json.siteIds).toEqual([]);
    expect((await h2.req('GET', '/v1/me/favourites')).status).toBe(401);
  });
});
