import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, T0, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

describe('wallet integrity under concurrency', () => {
  it('concurrent finalisations never overdraw: exactly the affordable sessions capture, the rest fail and alert', async () => {
    const conns = await sys(`SELECT k.charger_id, k.connector_no, c.site_id, c.tenant_id FROM connectors k JOIN chargers c ON c.id=k.charger_id
      WHERE c.site_id='reap-grand-anse' AND NOT EXISTS (SELECT 1 FROM charging_sessions s WHERE s.charger_id=k.charger_id AND s.connector_no=k.connector_no AND s.state IN ('requested','authorising','handshake','charging','suspended','finishing')) LIMIT 4`);
    expect(conns.length).toBeGreaterThanOrEqual(3);
    const tariff = (await sys(`SELECT id, energy_price_minor_per_kwh, session_fee_minor FROM tariff_versions WHERE site_id='reap-grand-anse' AND effective_to IS NULL`))[0];
    const ids: string[] = [];
    for (const [i, k] of conns.entries()) {
      const id = `ses_fin_${i}`;
      ids.push(id);
      await sys(`INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,simulated)
        VALUES ($1,$2,'ten_public','usr_driver',$3,$4,$5,'finishing',$6,'wallet',0,10000,$7,$7,$7,true)`, [id, k.tenant_id, k.site_id, k.charger_id, k.connector_no, tariff.id, T0.toISOString()]);
    }
    // Price of one 10 kWh session at this tariff; fund the wallet for exactly two.
    const one = await (async () => { const { priceSession } = await import('@tropos/shared'); const t = (await sys('SELECT * FROM tariff_versions WHERE id=$1', [tariff.id]))[0]; const { tariffOf } = await import('../src/services/charging'); return priceSession(tariffOf(t), 0, 10000, 0).gross.amountMinor; })();
    await sys(`UPDATE wallets SET balance_minor=$2, currency='XCD' WHERE user_id=$1`, ['usr_driver', one * 2]);
    const alerts: string[] = [];
    const orig = h.deps.alerts.alert;
    h.deps.alerts.alert = ((k: string, ...r: unknown[]) => { alerts.push(k); return (orig as any)(k, ...r); }) as typeof orig;
    const rows = await Promise.all(ids.map(async (id) => (await sys('SELECT * FROM charging_sessions WHERE id=$1', [id]))[0]));
    await Promise.all(rows.map((r) => h.svc.finalise(r, { userId: null, role: 'system', cid: 'fin-test' })));
    h.deps.alerts.alert = orig;
    const pays = await sys(`SELECT status, amount_minor FROM payments WHERE session_id = ANY($1)`, [ids]);
    expect(pays).toHaveLength(ids.length);
    expect(pays.filter((p) => p.status === 'captured')).toHaveLength(2);
    expect(Number((await sys(`SELECT balance_minor FROM wallets WHERE user_id='usr_driver'`))[0].balance_minor)).toBe(0);
    const ledger = await sys(`SELECT sum(amount_minor) s FROM ledger_entries WHERE session_id = ANY($1)`, [ids]);
    expect(Number(ledger[0].s)).toBe(-one * 2);
    expect(alerts.filter((a) => a.startsWith('payments.session_unpaid.'))).toHaveLength(ids.length - 2);
    // Finalising again is a no-op (exactly-once).
    await Promise.all(rows.map((r) => h.svc.finalise(r, { userId: null, role: 'system', cid: 'fin-test-2' })));
    expect(await sys(`SELECT count(*)::int n FROM payments WHERE session_id = ANY($1)`, [ids])).toEqual([{ n: ids.length }]);
  });

  it('never debits a wallet in another currency; the session is routed for review instead', async () => {
    const k = (await sys(`SELECT k.charger_id, k.connector_no FROM connectors k JOIN chargers c ON c.id=k.charger_id WHERE c.site_id='reap-grand-anse' AND NOT EXISTS (SELECT 1 FROM charging_sessions s WHERE s.charger_id=k.charger_id AND s.connector_no=k.connector_no AND s.state='finishing') LIMIT 1`))[0];
    const tariff = (await sys(`SELECT id FROM tariff_versions WHERE site_id='reap-grand-anse' AND effective_to IS NULL`))[0];
    await sys(`UPDATE wallets SET balance_minor=1000000, currency='USD' WHERE user_id='usr_driver'`);
    await sys(`INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,simulated)
      VALUES ('ses_fin_usd','ten_reap','ten_public','usr_driver','reap-grand-anse',$1,$2,'finishing',$3,'wallet',0,5000,$4,$4,$4,true)`, [k.charger_id, k.connector_no, tariff.id, T0.toISOString()]);
    await h.svc.finalise((await sys(`SELECT * FROM charging_sessions WHERE id='ses_fin_usd'`))[0], { userId: null, role: 'system', cid: 'fin-usd' });
    expect((await sys(`SELECT status FROM payments WHERE session_id='ses_fin_usd'`))[0].status).toBe('failed');
    expect(Number((await sys(`SELECT balance_minor FROM wallets WHERE user_id='usr_driver'`))[0].balance_minor)).toBe(1000000);
    // Starting a wallet session in XCD with a USD wallet is refused up front.
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 2, idempotencyKey: 'fin-usd-0001', paymentMethod: 'wallet' } });
    expect(r.status).toBe(422);
    expect(r.json.error.details.reason).toBe('currency_mismatch');
    await sys(`UPDATE wallets SET currency='XCD', balance_minor=10000 WHERE user_id='usr_driver'`);
  });

  it('the wallet floor is territory configuration; a territory without one does not offer wallet charging', async () => {
    await sys(`UPDATE wallets SET balance_minor=1500 WHERE user_id='usr_driver'`);
    const low = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 3, idempotencyKey: 'fin-floor-001', paymentMethod: 'wallet' } });
    expect(low.json.error.details).toMatchObject({ reason: 'insufficient_balance', minimumMinor: 2000 });
    expect(low.json.error.message).toContain('EC$');
    await sys(`UPDATE territories SET min_wallet_minor=NULL WHERE code='GD'`);
    const none = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 3, idempotencyKey: 'fin-floor-002', paymentMethod: 'wallet' } });
    expect(none.json.error.details.reason).toBe('wallet_not_offered');
    await sys(`UPDATE territories SET min_wallet_minor=2000 WHERE code='GD'`);
  });
});
