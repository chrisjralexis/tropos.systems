import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const add = (as: string, body: Record<string, unknown>) => h.req('POST', '/v1/vehicles', { as, body });

describe('drivers register and remove their own vehicles', () => {
  let id = '';
  it('registers a personal vehicle with no telematics and unknown efficiency', async () => {
    const r = await add(U.synth1, { make: 'BYD', model: 'Atto 3', plate: 'p 1234', batteryKwh: 60.5, inlet: 'CCS2' });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ plate: 'P 1234', kmPerKwh: null, ownership: 'personal' });
    id = r.json.id;
    const mine = (await h.req('GET', '/v1/vehicles', { as: U.synth1 })).json.data;
    const v = mine.find((x: any) => x.id === id);
    expect(v).toMatchObject({ make: 'BYD', model: 'Atto 3', inlet: 'CCS2', kmPerKwh: null, ownership: 'personal' });
    expect(v.telematics.linked).toBe(false);
    expect(v.soc.value).toBeNull();
  });

  it('rejects invalid input and a plate already in use', async () => {
    expect((await add(U.synth1, { make: 'X', model: 'Y', plate: 'G<script>', batteryKwh: 60, inlet: 'CCS2' })).status).toBe(400);
    expect((await add(U.synth1, { make: 'X', model: 'Y', plate: 'G 1', batteryKwh: 60, inlet: 'Schuko' })).status).toBe(400);
    expect((await add(U.synth1, { make: 'X', model: 'Y', plate: 'G 1', batteryKwh: 2, inlet: 'CCS2' })).status).toBe(400);
    const dup = await add(U.synth1, { make: 'BYD', model: 'Atto 3', plate: 'P 1234', batteryKwh: 60, inlet: 'CCS2' });
    expect(dup.status).toBe(409);
    expect(dup.json.error.details.reason).toBe('plate_registered');
  });

  it('cross-tenant: another driver cannot see, use or remove it', async () => {
    const theirs = (await h.req('GET', '/v1/vehicles', { as: U.driver })).json.data;
    expect(theirs.some((x: any) => x.id === id)).toBe(false);
    expect((await h.req('POST', `/v1/vehicles/${id}/archive`, { as: U.driver })).status).toBe(404);
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 2, vehicleId: id, idempotencyKey: 'xveh-0001' } });
    expect(start.status).toBe(404);
  });

  it('a fleet vehicle cannot be removed by its assigned driver, nor by an operator through this route', async () => {
    const fleet = (await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.find((x: any) => x.ownership === 'fleet');
    expect(fleet).toBeTruthy();
    expect((await h.req('POST', `/v1/vehicles/${fleet.id}/archive`, { as: U.fleetDriver })).status).toBe(404);
    expect((await h.req('POST', `/v1/vehicles/${fleet.id}/archive`, { as: U.fleetMgr })).status).toBe(404);
  });

  it('a vehicle sharing data must be disconnected before removal', async () => {
    const kona = await h.req('POST', '/v1/vehicles/veh_kona/archive', { as: U.driver });
    expect(kona.status).toBe(409);
    expect(kona.json.error.details.reason).toBe('consent_active');
  });

  it('removal archives it: no longer listed, cannot start charging, plate reusable', async () => {
    const r = await h.req('POST', `/v1/vehicles/${id}/archive`, { as: U.synth1 });
    expect(r.status).toBe(200);
    expect((await h.req('GET', '/v1/vehicles', { as: U.synth1 })).json.data.some((x: any) => x.id === id)).toBe(false);
    const start = await h.req('POST', '/v1/sessions', { as: U.synth1, body: { siteId: 'reap-grand-anse', connectorNo: 2, vehicleId: id, idempotencyKey: 'arch-0001' } });
    expect(start.status).toBe(422);
    expect((await add(U.synth1, { make: 'BYD', model: 'Atto 3', plate: 'P 1234', batteryKwh: 60.5, inlet: 'CCS2' })).status).toBe(201);
  });

  it('requires authentication', async () => {
    expect((await h.req('POST', '/v1/vehicles', { body: { make: 'X', model: 'Y', plate: 'G 2', batteryKwh: 60, inlet: 'CCS2' } })).status).toBe(401);
  });
});
