// Stage 6A: a month that looks good hides a week that does not. Found in the simulation of two facilities: the page of a month said 91 % of the expected output and
// "nothing needs attention" while the last seven days had given 66 %. Facility of 50 kWp, 220 kWh expected a day; today is 20 November 2026. Synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U } from './helpers';
import { journey } from './s2-site';

let j: Awaited<ReturnType<typeof journey>>;
beforeAll(async () => { j = await journey(); });
afterAll(async () => { await j.close(); });
const low = async (id: string, as: string = U.energyMgr) => { const list = await j.list(as, ''), page = await j.page(id, as, ''); const l = list.data.find((s: any) => s.id === id); expect(page.recentLow).toEqual(l.recentLow); return l; };

describe('the last seven days on the list and on the page', () => {
  it('are named with their figure when they are low, although the month is not', async () => {
    const id = await j.site(); await j.readings(id, '2026-10-22', 22, 1); await j.readings(id, '2026-11-13', 7, 0.66); // 22 days of 100 %, 7 of 66 %
    const s = await low(id); expect(s.underperformance).toMatchObject({ severity: 'none' }); expect(s.underperformance.ratio).toBeCloseTo((22 + 7 * 0.66) / 29, 2);
    expect(s.recentLow).toMatchObject({ basis: 'expected-yield', severity: 'investigate', firstDay: '2026-11-13', lastDay: '2026-11-19' }); expect(s.recentLow.ratio).toBeCloseTo(0.66, 4);
    expect(j.ok(await j.check(id))).toMatchObject({ status: 'below', lastDay: '2026-11-19' });
    expect((await low(id, U.harbour)).recentLow).toEqual(s.recentLow); // the owner reads the same
  });
  it('end with the last file and not today, and are not named when the output is right', async () => {
    const old = await j.site(); await j.readings(old, '2026-11-02', 7, 0.8); expect((await low(old)).recentLow).toMatchObject({ severity: 'watch', firstDay: '2026-11-02', lastDay: '2026-11-08' });
    const good = await j.site(); await j.readings(good, '2026-11-06', 14, 0.95); expect((await low(good)).recentLow).toBeNull();
    const none = await j.site(); expect((await low(none)).recentLow).toBeNull();
  });
  it('say nothing where the output check says that it cannot be told: a missing day, and readings that contradict each other', async () => {
    const gap = await j.site(); await j.readings(gap, '2026-11-13', 7, 0.6, { keep: (_h, d) => d !== 3 }); expect(j.ok(await j.check(gap)).status).toBe('unknown'); expect((await low(gap)).recentLow).toBeNull();
    const odd = await j.site(); await j.readings(odd, '2026-11-13', 7, 0.6, { export: 5 }); expect(j.ok(await j.check(odd)).status).toBe('unknown'); expect((await low(odd)).recentLow).toBeNull(); // more exported than generated
  });
  it('are not told to another customer', async () => {
    const id = await j.site(); await j.readings(id, '2026-11-13', 7, 0.6);
    expect((await j.h.req('GET', `/v1/energy/sites/${id}`, { as: U.host })).status).toBe(404); expect(JSON.stringify(await j.list(U.host, ''))).not.toContain(id);
  });
});
