// C.10.7: the simulated vehicle is full after 60 kWh (C.10.6). The session goes on until the driver ends it, and it is priced for what was delivered.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { priceSession, tariffFromDecimal } from '@tropos/shared';
import { harness, U } from './helpers';
import { simulatorHeartbeat } from '../src/modules/sites';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

it('draws nothing more when it is full, is not ended by itself, and can be ended at any time for 60 kWh', async () => {
  const s = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_kona', paymentMethod: 'card_sandbox', idempotencyKey: 'c107-full-0001' } });
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  const now = async () => (await h.req('GET', `/v1/sessions/${s.json.id}`, { as: U.driver })).json;
  h.advance(12_000); await now(); h.advance(60_000); // the simulated charger delivers faster than a real one
  const early = await now(); expect(early).toMatchObject({ state: 'charging', powerKw: { value: 50 } }); expect(early.energyKwh.value).toBeLessThan(60);
  for (const hours of [3, 6]) { h.advance(hours * 3_600_000); await simulatorHeartbeat(h.deps); expect(await now()).toMatchObject({ state: 'charging', price: null, energyKwh: { value: 60 }, powerKw: { value: 0 } }); }
  const end = await h.req('POST', `/v1/sessions/${s.json.id}/stop`, { as: U.driver });
  expect(end.status, JSON.stringify(end.json)).toBe(200);
  expect(end.json).toMatchObject({ state: 'completed', energyKwh: { value: 60 }, paymentStatus: 'captured' });
  expect(end.json.price.energy.amountMinor).toBe(priceSession(tariffFromDecimal('x', 1.85, 0.5), 0, 60_000).energy.amountMinor);
  expect(await now()).toMatchObject({ state: 'completed', energyKwh: { value: 60 } }); // and stays that
});
