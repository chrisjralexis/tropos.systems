// B57: an amount in a support case says its currency. The console used to assume the currency of the organisation's other
// records, which is wrong for an operator that charges in two.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const DRIVER = 'driver.demo@example.invalid';
type Case = { id: string; currency: string | null; paidMinor?: number | null; requestedAmountMinor: number | null };
const cases = async (path: string, as: string) => { const r = await h.req('GET', path, { as }); expect(r.status, JSON.stringify(r.json)).toBe(200); return r.json.data as Case[]; };

beforeAll(async () => {
  h = await harness();
  // Two paid sessions of one operator, one of them charged in US dollars; and a report about nothing that was paid.
  const [a, b] = await sys(`SELECT p.id AS pay, p.session_id AS ses, cs.site_id AS site FROM payments p JOIN charging_sessions cs ON cs.id=p.session_id WHERE p.tenant_id='ten_reap' AND p.status='captured' ORDER BY p.id LIMIT 2`);
  await sys(`INSERT INTO payments (id, tenant_id, session_id, amount_minor, currency, status, provider)
    SELECT 'pay_b57_usd', tenant_id, NULL, 1850, 'USD', status, provider FROM payments WHERE id=$1`, [b.pay]);
  const add = (id: string, pay: string | null, minor: number | null, ses: string | null, category = 'billing') => sys(
    `INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,site_id,session_id,payment_id,description,requested_amount_minor) VALUES ($1,'ten_reap','usr_driver',$2,$3,$4,$5,'SYNTHETIC B57',$6)`, [id, category, a.site, ses, pay, minor]);
  await add('sup_b57_usd', 'pay_b57_usd', 500, null);
  await add('sup_b57_xcd', a.pay, null, a.ses);
  await add('sup_b57_none', null, null, null, 'charger');
});
afterAll(async () => { await h.close(); });

it('the inbox names the currency of the payment, and none where nothing was paid', async () => {
  const by = Object.fromEntries((await cases('/v1/support/cases', U.operator)).map((c) => [c.id, c]));
  expect(by.sup_b57_usd).toMatchObject({ currency: 'USD', paidMinor: 1850, requestedAmountMinor: 500 });
  expect(by.sup_b57_xcd).toMatchObject({ currency: 'XCD' });
  expect(by.sup_b57_none).toMatchObject({ currency: null, paidMinor: null });
});

it('the driver sees the same currency in their own reports', async () => {
  const by = Object.fromEntries((await cases('/v1/support/cases/mine', DRIVER)).map((c) => [c.id, c]));
  expect(by.sup_b57_usd).toMatchObject({ currency: 'USD', requestedAmountMinor: 500 });
  expect(by.sup_b57_none!.currency).toBeNull();
});

it('another operator sees none of it', async () => {
  expect((await cases('/v1/support/cases', 'operator.green@example.invalid')).filter((c) => c.id.startsWith('sup_b57'))).toEqual([]);
});
