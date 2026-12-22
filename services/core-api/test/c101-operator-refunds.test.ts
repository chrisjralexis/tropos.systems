// C.10.1: refunds in the operator report belong to the report's period, currency and organisation. The console used to
// subtract the refunds of the latest 200 payments, of any month, from this month's revenue.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
type Refunds = { count: number; amount: { amountMinor: number; currency: string } }[] | null;
const refunds = async (as: string, from: string, to: string) => { const r = await h.req('GET', `/v1/reports/operator?from=${from}&to=${to}`, { as }); expect(r.status, JSON.stringify(r.json)).toBe(200); return r.json.refunds as Refunds; };

beforeAll(async () => {
  h = await harness();
  const pays = await sys(`SELECT p.id, p.tenant_id, p.currency FROM payments p JOIN charging_sessions cs ON cs.id=p.session_id WHERE p.tenant_id='ten_reap' ORDER BY p.id LIMIT 1`);
  const other = await sys(`SELECT p.id, p.tenant_id, p.currency FROM payments p JOIN charging_sessions cs ON cs.id=p.session_id WHERE p.tenant_id<>'ten_reap' ORDER BY p.id LIMIT 1`);
  expect([pays.length, other.length]).toEqual([1, 1]);
  const add = (id: string, p: { id: string; tenant_id: string }, minor: number, state: string, at: string) => sys(`INSERT INTO refunds (id,tenant_id,payment_id,amount_minor,reason,actor_user_id,state,created_at) VALUES ($1,$2,$3,$4,'SYNTHETIC C.10.1','usr_operator',$5,$6)`, [id, p.tenant_id, p.id, minor, state, at]);
  // Far from the seed's own dates, so only these rows count. 03:30 UTC on 1 March is still 28 February in Grenada.
  await add('rf_c101_in1', pays[0], 1_000, 'processed', '2031-03-05T12:00:00Z');
  await add('rf_c101_in2', pays[0], 250, 'processed', '2031-03-20T12:00:00Z');
  await add('rf_c101_wait', pays[0], 7_000, 'approved', '2031-03-20T12:00:00Z');
  await add('rf_c101_feb', pays[0], 40_000, 'processed', '2031-03-01T03:30:00Z');
  await add('rf_c101_other', other[0], 90_000, 'processed', '2031-03-10T12:00:00Z');
});
afterAll(async () => { await h.close(); });

it('counts processed refunds decided in the period, in local time, and nothing of another organisation', async () => {
  const xcd = (await refunds(U.operator, '2031-03-01', '2031-04-01'))!;
  expect(xcd).toEqual([{ count: 2, amount: { amountMinor: 1_250, currency: xcd[0]!.amount.currency } }]);
  expect(await refunds(U.operator, '2031-02-01', '2031-03-01')).toMatchObject([{ count: 1, amount: { amountMinor: 40_000 } }]);
  expect(await refunds(U.operator, '2031-05-01', '2031-06-01'), 'none is an empty list').toEqual([]);
});

it('says nothing about refunds to a site owner, who does not decide them', async () => {
  expect(await refunds(U.host, '2031-03-01', '2031-04-01')).toBeNull();
});
