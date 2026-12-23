// C.10.7: a price that is already planned, and a change of the price of today before it begins.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'reap-grand-anse', DAY = 86_400_000;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

it('one tariff of a site is the current one at any time, it is the one that drivers pay, and each ends where the next begins', async () => {
  const publish = async (price: number, from?: Date) => { const r = await h.req('POST', `/v1/sites/${SITE}/tariffs`, { as: U.operator, body: { energyPriceMinorPerKwh: price, reason: 'SYNTHETIC change of price', ...(from ? { effectiveFrom: from.toISOString() } : {}) } }); expect(r.status, JSON.stringify(r.json)).toBe(201); return r.json as { id: string; effectiveFrom: string }; };
  const all = async () => (await h.req('GET', `/v1/tariffs?siteId=${SITE}`, { as: U.operator })).json.data as { id: string; current: boolean; effectiveFrom: string; effectiveTo: string | null; energyPriceMinorPerKwh: number }[];
  const paid = async () => (await h.req('GET', `/v1/sites/${SITE}`)).json.tariff.energyPriceMinorPerKwh;
  const planned = await publish(210, new Date(h.deps.now().getTime() + 7 * DAY)), today = await publish(190);
  expect((await all()).filter((t) => t.current).map((t) => t.id)).toEqual([today.id]); expect(await paid()).toBe(190);
  expect((await all()).find((t) => t.id === today.id)!.effectiveTo).toBe(planned.effectiveFrom);
  h.advance(8 * DAY);
  expect((await all()).filter((t) => t.current).map((t) => t.id)).toEqual([planned.id]); expect(await paid()).toBe(210);
  h.advance(-8 * DAY);
});
