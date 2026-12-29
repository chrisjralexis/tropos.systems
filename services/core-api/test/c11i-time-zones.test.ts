// C.11I (F04, F05, F15 of the independent audit of 28 December 2026): days and wall times do not depend on the time zone of the computer or of the
// database server. CI runs this file, and the suite, with the process in UTC, in Grenada and in Tokyo, and the server in Grenada (.github/workflows/ci.yml).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readDay, readWallTime } from '../src/db/db';
import { harness, U } from './helpers';

const SITE = 'esite_harbour_cold';
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const one = async (sql: string, p: unknown[] = []) => (await h.deps.db.sys((q) => q.query<any>(sql, p))).rows[0];
const get = async (p: string, as: string = U.energyMgr) => { const r = await h.req('GET', p, { as }); expect(r.status, JSON.stringify(r.json).slice(0, 200)).toBe(200); return r.json; };

describe('what the database says about a day', () => {
  it('is that day, on the way out and back in', async () => {
    const r = await one(`SELECT '2026-02-28'::date AS d, '2026-12-31 00:00:00'::timestamp AS w, '2026-12-31 23:59:59.5'::timestamp AS f, '2026-12-31 23:30:00-04'::timestamptz AS t, 'infinity'::date AS i`);
    expect([r.d, r.w, r.f, r.t].map((x) => x.toISOString())).toEqual(['2026-02-28T00:00:00.000Z', '2026-12-31T00:00:00.000Z', '2026-12-31T23:59:59.500Z', '2027-01-01T03:30:00.000Z']);
    expect(r.i).toBe('infinity');
    expect((await one('SELECT $1::date::text AS d', [r.d])).d).toBe('2026-02-28');
    expect([readDay('0099-01-01 BC'), readWallTime('-infinity')]).toEqual(['0099-01-01 BC', '-infinity']);
  });
  it('and SQL that names no zone means UTC, for the application and for its restricted role', async () => {
    expect((await one(`SELECT ('2026-11-10T02:00:00Z'::timestamptz)::date::text AS d, current_setting('TimeZone') AS z`))).toEqual({ d: '2026-11-10', z: 'UTC' });
    expect((await h.deps.db.tx({ tenantIds: [], userId: null }, (q) => q.query<any>(`SELECT current_setting('TimeZone') AS z`))).rows[0].z).toBe('UTC');
  });
});

describe('the charts of a facility begin at its own midnight', () => {
  const series = async (from: string, to: string, bucket: string) => (await get(`/v1/energy/sites/${SITE}?from=${from}&to=${to}&bucket=${bucket}`)).series;
  it('for hours, days and months, over the end of a month', async () => {
    const hours = await series('2026-10-31', '2026-11-02', 'hour'); expect(hours).toHaveLength(48);
    expect([hours[0].t, hours[23].t, hours[24].t, hours[47].t]).toEqual(['2026-10-31T00:00:00', '2026-10-31T23:00:00', '2026-11-01T00:00:00', '2026-11-01T23:00:00']);
    expect(hours[2].generationKwh).toBe(0); expect(hours[12].generationKwh).toBeGreaterThan(0); // dark at two, light at noon
    expect((await series('2026-10-30', '2026-11-03', 'day')).map((x: any) => [x.t, x.complete])).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'].map((d) => [`${d}T00:00:00`, true]));
    expect((await series('2026-10-20', '2026-11-10', 'month')).map((x: any) => x.t)).toEqual(['2026-10-01T00:00:00', '2026-11-01T00:00:00']);
  });
  it('and hold what the export holds for the same hours', async () => {
    const day = await series('2026-11-05', '2026-11-06', 'hour');
    const r = await h.app.request(`/v1/energy/sites/${SITE}/intervals.csv?from=2026-11-05&to=2026-11-06`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
    const [head, ...rows] = (await r.text()).replace(/^\uFEFF/, '').trim().split('\r\n').map((l) => l.split(',')), gen = head!.indexOf('generation_kwh'); expect(rows).toHaveLength(96);
    for (const [k, x] of day.entries()) expect(x.generationKwh, x.t).toBeCloseTo(rows.filter((c) => new Date(Date.parse(c[0]!) - 4 * 3_600_000).getUTCHours() === k).reduce((a, c) => a + Number(c[gen]), 0), 3);
  });
  it('the daily table of the report names the same days', async () => {
    const r = await h.app.request(`/v1/energy/sites/${SITE}/report?from=2026-10-30&to=2026-11-03&format=csv`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
    expect((await r.text()).match(/^2026-\d\d-\d\d(?=,)/gm)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  });
});

it('a trial of thirty days has thirty days', async () => {
  const made = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_harbour', planId: 'energy_per_site', bundle: [], billingPeriod: 'monthly', limits: { site: 5 }, trialDays: 30, reason: 'SYNTHETIC trial' } });
  expect(made.status, JSON.stringify(made.json)).toBe(201);
  const s = (await h.req('GET', '/v1/subscription', { as: U.harbour })).json;
  expect(s.subscription).toMatchObject({ trialDaysLeft: 30, trialEndsOn: '2026-12-20', startedOn: '2026-11-20' });
});
