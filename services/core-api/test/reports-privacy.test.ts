// Phase 5.2: institutional reports withhold small groups (including by subtraction) and stay within territory.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIN_AGGREGATE_GROUP } from '@tropos/shared';
import { suppressGroups } from '../src/services/aggregate';
import { harness, U } from './helpers';

describe('suppression rule', () => {
  it('a single withheld group takes the next smallest with it, so it cannot be recovered from the total', () => {
    const g = suppressGroups([{ k: 'a', n: 2 }, { k: 'b', n: 9 }, { k: 'c', n: 40 }]);
    expect(g.map((x) => x.suppressed)).toEqual([true, true, false]);
    expect(suppressGroups([{ k: 'a', n: 2 }, { k: 'b', n: 3 }, { k: 'c', n: 40 }]).map((x) => x.suppressed)).toEqual([true, true, false]);
    expect(suppressGroups([{ k: 'a', n: 9 }, { k: 'b', n: 40 }]).map((x) => x.suppressed)).toEqual([false, false]);
    expect(suppressGroups([{ k: 'a', n: 0 }, { k: 'b', n: 40 }]).map((x) => x.suppressed)).toEqual([false, false]); // empty is not a person
  });
});

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('national report', () => {
  it('never returns a value for a withheld hour or group, and never exactly one withheld group per dimension', async () => {
    const r = await h.req('GET', '/v1/reports/national', { as: U.ministry });
    expect(r.status).toBe(200);
    for (const x of r.json.loadProfile.hours) if (x.suppressed) expect(x.avgKw).toBeNull();
    for (const dim of ['byParish', 'byNetwork']) {
      const rows = r.json[dim] as any[];
      for (const x of rows) if (x.suppressed) expect([x.sessions, x.energyKwh]).toEqual([null, null]);
      expect(rows.filter((x) => x.suppressed).length).not.toBe(1);
    }
    const hidden = (r.json.loadProfile.hours as any[]).filter((x) => x.suppressed).length;
    expect(hidden).not.toBe(1);
    expect(r.json.territory.code).toBe('GD');
    expect(r.json.disclosure.scope).toMatch(/not national utility or grid data/);
    expect(r.json.loadProfile.scope).toMatch(/not grid or national demand/);
  });
  it('a small group in one parish is withheld together with the next smallest', async () => {
    // Make one parish's group small: move all but 2 of its sessions to another parish's site.
    const r0 = await h.req('GET', '/v1/reports/national', { as: U.ministry });
    const visible = (r0.json.byParish as any[]).filter((x) => !x.suppressed && x.sessions >= MIN_AGGREGATE_GROUP);
    expect(visible.length).toBeGreaterThanOrEqual(2);
    const small = visible[0].parish;
    await h.deps.db.sys(async (q) => {
      const site = (await q.query<any>('SELECT id FROM sites WHERE parish=$1 LIMIT 1', [small])).rows[0];
      const keep = (await q.query<any>(`SELECT cs.id FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE s.parish=$1 AND cs.state='completed' ORDER BY cs.id LIMIT 2`, [small])).rows.map((x: any) => x.id);
      const other = (await q.query<any>('SELECT id FROM sites WHERE parish <> $1 AND territory=$2 LIMIT 1', [small, 'GD'])).rows[0];
      await q.query(`UPDATE charging_sessions SET site_id=$1 WHERE site_id IN (SELECT id FROM sites WHERE parish=$2) AND NOT (id = ANY($3)) AND state='completed'`, [other.id, small, keep]);
      void site;
    });
    const r = await h.req('GET', '/v1/reports/national', { as: U.ministry });
    const rows = r.json.byParish as any[];
    expect(rows.find((x) => x.parish === small)).toMatchObject({ sessions: null, energyKwh: null, suppressed: true });
    expect(rows.filter((x) => x.suppressed).length).toBeGreaterThanOrEqual(2);
  });
});

describe('territory scope', () => {
  beforeAll(async () => {
    await h.deps.db.sys((q) => q.query(`INSERT INTO territories (code, name, currency, timezone, vat_rate_bps, emission_factor_id, status) VALUES ('ZZ','Test territory (fictional)','BBD','America/Barbados',0,'none','planned') ON CONFLICT DO NOTHING`));
  });
  it('an analyst cannot read another territory; platform staff can, and see only that territory', async () => {
    for (const path of ['/v1/reports/national', '/v1/reports/grid', '/v1/reports/emissions']) {
      expect((await h.req('GET', `${path}?territory=ZZ`, { as: U.ministry })).status, path).toBe(403);
      const a = await h.req('GET', `${path}?territory=ZZ`, { as: U.admin });
      expect(a.status, path).toBe(200);
      expect(a.json.territory.code).toBe('ZZ');
    }
    const zz = await h.req('GET', '/v1/reports/national?territory=ZZ', { as: U.admin });
    expect(zz.json.utilisation.sessions).toBe(0);
    expect(zz.json.renewables).toMatchObject({ generationKwh: null, source: 'unavailable' });
  });
  it('organisations without aggregate rights are refused', async () => {
    for (const as of [U.driver, U.harbour, U.operator]) expect((await h.req('GET', '/v1/reports/national', { as })).status).toBe(403);
  });
});

describe('grid report', () => {
  it('withholds hours with too few sessions and never claims utility data', async () => {
    const r = await h.req('GET', '/v1/reports/grid', { as: U.ministry });
    expect(r.status).toBe(200);
    expect(r.json.scope).toMatch(/not grid demand: Tropos has no utility data/);
    expect(r.json.systemLoad).toBeNull();
    const hours = (r.json.chargingProfileKw ?? []) as any[];
    for (const x of hours) if (x.suppressed) expect(x.avgKw).toBeNull();
    expect(hours.filter((x) => x.suppressed).length).not.toBe(1);
  });
});
