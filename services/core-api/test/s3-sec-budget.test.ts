// Independent security review of stage 3: whose budget and whose rate limit an answer of the assistant uses, and who may suffer from it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERIOD_QUESTIONS, SESSION_QUESTIONS, WORK_QUESTIONS } from '@tropos/shared';
import { U } from './helpers';
import { bench3, type Bench } from './s3-bench';

let b: Bench, n = 0; const T = (x: string) => `transition.${x}@example.invalid`;
beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock', AUTH_RATE_LIMIT_PER_MIN: '60' }); for (const p of ['transition', 'platform']) await b.budget(p); await b.budget('driver', ['ten_public', 'ten_gog']); await b.budget('operations', ['ten_reap']);
  // CHANGED after the correction: everything that is missing is always shown now, so a model is asked only where there is something besides that.
  for (const c of ['GD', 'JM', 'BB', 'LC']) await b.replaced(c); }, 60_000);
afterAll(async () => { await b.h.close(); });
const quiet = () => b.h.advance(61_000); // the minute of the rate limit passes
const usage = (f: string) => b.sys('SELECT tenant_id, user_id, state FROM ai_usage WHERE feature=$1', [f]);
async function session(user: string, tenant: string) {
  const id = `ses_secbud${String(++n).padStart(4, '0')}`;
  await b.sys(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, last_meter_wh, last_meter_at, requested_at, started_at, ended_at, simulated)
    VALUES ($1,'ten_reap',$2,$3,'reap-grand-anse','chg_reap_grand_anse',1,'completed','trf_reap_grand_anse_v1','wallet',1000,$4,$4,$5,$6,$6,$5,false)`, [id, tenant, user, 5000 + n * 700, b.at(-30 - n), b.at(-130 - n)]);
  return `driver.session:${id}`;
}

/** A model that takes its time, as a real one does: until it has answered, the same question is asked again and not taken from the cache. */
async function slowly<X>(fn: () => Promise<X>): Promise<X> { const real = b.h.deps.aiProvider!; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { await new Promise((z) => setTimeout(z, 1500)); return real.complete(r, s); } } as typeof real; try { return await fn(); } finally { b.h.deps.aiProvider = real; } }
const atOnce = (ref: string, q: string, as: string, times: number) => slowly(() => Promise.all(Array.from({ length: times }, () => b.ask(ref, q, as))));
describe('Transition and Core ask without an organisation', () => {
  it('to begin with, every country and the platform administrator get an answer that the assistant was asked for', async () => {
    for (const [c, as] of [['JM', T('jamaica')], ['BB', T('barbados')]] as const) expect((await b.ask(`transition.periods:${c}`, PERIOD_QUESTIONS[0], as)).json.ai.status).toBe('ok');
    expect((await b.ask('core.work:platform', WORK_QUESTIONS[0], U.admin)).json.ai.status).not.toBe('unavailable'); b.h.advance(11 * 60_000);
  });
  // was FINDING 2: they share one limit of requests for a minute, and one budget of the month.
  it('one viewer of one country cannot use up the minute of the other countries', async () => {
    await b.h.token(T('jamaica')); const mine = await atOnce('transition.periods:GD', PERIOD_QUESTIONS[0], T('viewer'), 12); expect(mine.every((r) => r.status === 200)).toBe(true);
    const other = await b.ask('transition.periods:JM', PERIOD_QUESTIONS[0], T('jamaica')); b.h.advance(11 * 60_000); expect(other.json.ai).toMatchObject({ status: 'ok' });
  });
  it('nor that of the platform administrator', async () => {
    await atOnce('transition.periods:GD', PERIOD_QUESTIONS[0], T('viewer'), 12);
    const core = await b.ask('core.work:platform', WORK_QUESTIONS[0], U.admin); b.h.advance(11 * 60_000); expect(core.json.ai).not.toMatchObject({ reason: 'rate_limited' });
  });
  it('nor their budget of the month', async () => {
    await b.sys(`INSERT INTO ai_prices (id, provider, model, input_usd_per_mtok, output_usd_per_mtok, effective_from, source, created_at) VALUES ('aip_sec','mock','tropos-mock-1',10,10,$1,'SYNTHETIC',$1)`, [b.at(-1)]);
    await b.sys(`UPDATE ai_budgets SET monthly_limit_micros=150000 WHERE scope='product' AND product='transition'`); let rounds = 0;
    for (; rounds < 12; rounds++) { const r = await atOnce('transition.periods:GD', PERIOD_QUESTIONS[0], T('viewer'), 10); b.h.advance(11 * 60_000); if (r.every((x) => x.json.ai.reason === 'budget_exhausted')) break; }
    const other = await b.ask('transition.periods:LC', PERIOD_QUESTIONS[0], T('saintlucia')); console.log('minutes of one viewer until the budget of the month was used up:', rounds, JSON.stringify(other.json.ai), JSON.stringify(await b.sys(`SELECT count(*)::int n, sum(cost_micros)::int c, max(reserved_micros)::int r FROM ai_usage WHERE product='transition'`)));
    await b.sys(`UPDATE ai_budgets SET monthly_limit_micros=1000000000 WHERE scope='product' AND product='transition'`); b.h.advance(11 * 60_000); expect(other.json.ai).toMatchObject({ status: 'ok' });
  }, 60_000);
});

describe('a driver uses the budget of whoever paid for the session', () => {
  // was FINDING 2: every private driver belongs to the same organisation (ten_public), so they share its limit.
  it('one private driver cannot use up the minute of all the other private drivers', async () => {
    const refs: string[] = []; for (let i = 0; i < 12; i++) refs.push(await session('usr_driver', 'ten_public')); const other = await session((await b.sys('SELECT id FROM users WHERE email=$1', [U.synth1]))[0].id, 'ten_public');
    for (const r of refs) await b.ask(r, SESSION_QUESTIONS[0], U.driver); const a = await b.ask(other, SESSION_QUESTIONS[0], U.synth1); quiet(); expect(a.json.ai).toMatchObject({ status: 'ok' });
  });
  // was FINDING 7
  it('somebody who left the organisation does not use its budget any more', async () => {
    const as = await b.person('usr_sec_left', 'ten_gog', 'fleet_driver'), ref = await session('usr_sec_left', 'ten_gog'); await b.sys(`DELETE FROM memberships WHERE user_id='usr_sec_left'`);
    const r = await b.ask(ref, SESSION_QUESTIONS[0], as); expect(r.status).toBe(200); expect((await usage('driver.session')).filter((u: any) => u.user_id === 'usr_sec_left' && u.tenant_id === 'ten_gog')).toEqual([]);
  });
  // was FINDING 8
  it('the log of the organisation that paid does not say that this driver asked about a session', async () => {
    const as = await b.person('usr_sec_fleet', 'ten_gog', 'fleet_driver'), ref = await session('usr_sec_fleet', 'ten_gog'); quiet(); expect((await b.ask(ref, SESSION_QUESTIONS[0], as)).json.ai).toMatchObject({ status: 'ok' });
    const log = await b.h.req('GET', '/v1/audit-events?limit=200', { as: U.orgAdmin }); expect(log.status).toBe(200); expect(log.json.data.filter((e: any) => e.actor_user_id === 'usr_sec_fleet')).toEqual([]);
  });
});
