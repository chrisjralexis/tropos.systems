// Stage 5 (R09): the two rates behind every amount can be confirmed, by whom and when stands in the log, and a rate that changes is a placeholder again.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const SITE = 'esite_harbour_cold';
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); }); afterAll(() => h.close());
const change = (body: object, as: string = U.energyMgr) => h.req('POST', `/v1/energy/sites/${SITE}/update`, { as, body });
const page = async (as: string = U.energyMgr) => (await h.req('GET', `/v1/energy/sites/${SITE}`, { as })).json;
const log = async () => (await h.deps.db.sys((q) => q.query<{ actor: string; changes: Record<string, unknown> }>(`SELECT actor_user_id AS actor, detail->'changes' AS changes FROM audit_events WHERE action='energy.site.updated' AND target_id=$1 ORDER BY id DESC LIMIT 1`, [SITE]))).rows[0]!;

describe('the tariffs of a facility', () => {
  it('are placeholders until somebody confirms them, and the log says who did', async () => {
    expect((await change({ importTariffMinorPerKwh: 101, exportCreditMinorPerKwh: 40 })).status).toBe(200);
    expect(await page()).toMatchObject({ tariffsConfirmed: false, tariffs: { importMinorPerKwh: 101, exportCreditMinorPerKwh: 40, currency: 'XCD' } });
    expect((await change({ tariffsConfirmed: true })).status).toBe(200);
    expect(await page()).toMatchObject({ tariffsConfirmed: true });
    expect(await log()).toEqual({ actor: expect.stringMatching(/^usr_/), changes: { tariffsConfirmed: { from: false, to: true } } });
  });
  it('are placeholders again after a change, stay confirmed when nothing changes, and can be changed and confirmed in one step', async () => {
    await change({ importTariffMinorPerKwh: 101 }); expect((await page()).tariffsConfirmed).toBe(true); // the same rate once more
    await change({ name: 'Harbour Foods cold store' }); expect((await page()).tariffsConfirmed).toBe(true);
    await change({ exportCreditMinorPerKwh: 38 }); expect((await page()).tariffsConfirmed).toBe(false);
    expect((await log()).changes).toEqual({ exportCreditMinorPerKwh: { from: 40, to: 38 }, tariffsConfirmed: { from: true, to: false } });
    await change({ exportCreditMinorPerKwh: 39, tariffsConfirmed: true }); expect((await page()).tariffsConfirmed).toBe(true);
  });
  it('are not shown to a role that may not see money', async () => { expect((await page(U.tech)).tariffs).toBeNull(); expect((await page(U.tech)).tariffsConfirmed).toBe(true); });
});

describe('the reference yield of a facility', () => {
  it('is said to whoever may change it, before and after a change', async () => {
    const before = (await page()).refYieldPerDay; expect(before).toBe(4.5);
    expect((await change({ refYieldPerDay: 4.7 })).status).toBe(200);
    expect((await page()).refYieldPerDay).toBe(4.7);
  });
});
