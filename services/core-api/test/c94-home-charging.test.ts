// C.9.4.6: manual home-charging log — the driver's own records, labelled manual, never mixed with measured charging,
// private to the driver (API and RLS), validated, audited, exported and erased with the account.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const at = (hoursAgo: number) => new Date(h.deps.now().getTime() - hoursAgo * 3600_000).toISOString();

describe('home charging log (C.9.4.6)', () => {
  let id = '';
  it('records an entry labelled manual and lists totals per currency, never combined', async () => {
    const r = await h.req('POST', '/v1/me/home-charging', { as: U.driver, body: { startedAt: at(10), endedAt: at(4), energyKwh: 18.5, tariffMinorPerKwh: 95, costMinor: 1758, currency: 'XCD', note: 'overnight' } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ source: 'manual', energyKwh: 18.5, currency: 'XCD', costMinor: 1758 });
    id = r.json.id;
    await h.req('POST', '/v1/me/home-charging', { as: U.driver, body: { startedAt: at(40), energyKwh: 7, costMinor: 300, currency: 'USD' } });
    await h.req('POST', '/v1/me/home-charging', { as: U.driver, body: { startedAt: at(60), energyKwh: 5 } });
    const l = (await h.req('GET', '/v1/me/home-charging', { as: U.driver })).json;
    expect(l.source).toBe('manual');
    expect(l.data).toHaveLength(3);
    expect(l.totals).toMatchObject({ entries: 3, energyKwh: 30.5, uncostedEntries: 1 });
    expect(l.totals.costByCurrency).toEqual([{ currency: 'USD', entries: 1, costMinor: 300 }, { currency: 'XCD', entries: 1, costMinor: 1758 }]);
    expect(l.basis).toMatch(/never added to measured public-charging totals/);
    const [a] = await sys(`SELECT count(*)::int n FROM audit_events WHERE action='home_charging.recorded'`);
    expect(a.n).toBe(3);
  });

  it('does not change the measured public-charging summary', async () => {
    const s = (await h.req('GET', '/v1/me/charging/summary?months=24', { as: U.driver })).json;
    const [db] = await sys(`SELECT count(*)::int n FROM charging_sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1 AND s.state='completed' AND s.ended_at >= $2 AND s.ended_at <= $3`, [U.driver, s.period.from, s.period.to]);
    expect(s.sessions).toBe(db.n);
  });

  it('validates: no future start, end after start, price needs currency, bounded energy, own vehicles only', async () => {
    const post = (b: object) => h.req('POST', '/v1/me/home-charging', { as: U.driver, body: b });
    expect((await post({ startedAt: at(-3), energyKwh: 5 })).status).toBe(400);
    expect((await post({ startedAt: at(3), endedAt: at(4), energyKwh: 5 })).status).toBe(400);
    expect((await post({ startedAt: at(3), energyKwh: 5, costMinor: 100 })).status).toBe(400);
    expect((await post({ startedAt: at(3), energyKwh: 5, currency: 'XCD' })).status).toBe(400);
    expect((await post({ startedAt: at(3), energyKwh: 0 })).status).toBe(400);
    expect((await post({ startedAt: at(3), energyKwh: 900 })).status).toBe(400);
    expect((await post({ startedAt: at(3), energyKwh: 5, extra: 1 })).status).toBe(400);
    const [other] = await sys(`SELECT v.id FROM vehicles v JOIN users u ON u.id=v.owner_user_id WHERE u.email <> $1 LIMIT 1`, [U.driver]);
    if (other) expect((await post({ startedAt: at(3), energyKwh: 5, vehicleId: other.id })).status).toBe(400);
  });

  it('another driver, an operator and a platform admin cannot see, edit or delete the entry (cross-user negative)', async () => {
    for (const who of [U.fleetDriver, U.operator, U.admin]) {
      const l = await h.req('GET', '/v1/me/home-charging', { as: who });
      expect(l.json.data.find((e: { id: string }) => e.id === id)).toBeUndefined();
      expect((await h.req('POST', `/v1/me/home-charging/${id}`, { as: who, body: { startedAt: at(10), energyKwh: 1 } })).status).toBe(404);
      expect((await h.req('POST', `/v1/me/home-charging/${id}/delete`, { as: who, body: {} })).status).toBe(404);
    }
    expect((await h.req('GET', '/v1/me/home-charging')).status).toBe(401);
  });

  it('row-level security hides other users\' entries even without a WHERE clause', async () => {
    const [u] = await sys(`SELECT id FROM users WHERE email=$1`, [U.fleetDriver]);
    const rows = await h.deps.db.tx({ tenantIds: [], userId: u.id }, (q) => q.query<any>(`SELECT id FROM home_charging_entries`));
    expect(rows.rows.find((r) => r.id === id)).toBeUndefined();
  });

  it('the owner can edit and delete; the export includes the log', async () => {
    const e = await h.req('POST', `/v1/me/home-charging/${id}`, { as: U.driver, body: { startedAt: at(10), endedAt: at(4), energyKwh: 19, costMinor: 1800, currency: 'XCD' } });
    expect(e.status).toBe(200);
    expect(e.json).toMatchObject({ energyKwh: 19, costMinor: 1800, tariffMinorPerKwh: null, note: null });
    const [u] = await sys(`SELECT id FROM users WHERE email=$1`, [U.driver]);
    const { readOwn } = await import('../src/services/own-export');
    const b = await h.deps.db.sys((q) => readOwn(q, u.id, null));
    expect(b.records.homeCharging!.map((r: any) => r.id)).toContain(id);
    expect((await h.req('POST', `/v1/me/home-charging/${id}/delete`, { as: U.driver, body: {} })).status).toBe(200);
    expect((await h.req('POST', `/v1/me/home-charging/${id}/delete`, { as: U.driver, body: {} })).status).toBe(404);
  });

  it('account erasure removes the log', async () => {
    const [u] = await sys(`SELECT id FROM users WHERE email=$1`, [U.driver]);
    const { eraseUser } = await import('../src/modules/privacy');
    const counts = await h.deps.db.sys((q) => eraseUser(q, u.id, h.deps.now().toISOString()));
    expect(counts.homeCharging).toBe(2);
    expect((await sys(`SELECT count(*)::int n FROM home_charging_entries WHERE user_id=$1`, [u.id]))[0].n).toBe(0);
  });
});
