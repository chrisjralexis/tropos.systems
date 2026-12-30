// Tropos Driver as evidence (docs/120 §4.3): what explains one session of the driver who asks, and what is still open. Only the own session; no amount; of a
// payment only what is recorded, also when that is "not known".
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SESSION_QUESTIONS } from '@tropos/shared';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

let b: Bench, n = 0, OTHER = '', FLEET = ''; const Q = SESSION_QUESTIONS, ME = 'usr_driver';
/** 11:00 in Grenada on 20 November; `from`, `to`: minutes ago. */
async function session(o: { state?: string; from?: number | null; to?: number | null; start?: number | null; stop?: number | null; last?: number | null; lastAt?: number; method?: string; pay?: string | null; receipt?: string | null; review?: boolean; reason?: string; asked?: number; user?: string; tenant?: string } = {}) {
  const id = `ses_s3_${++n}`, t = (m: number | null | undefined) => (m == null ? null : b.at(-m)), done = (o.state ?? 'completed') === 'completed';
  await b.sys(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, last_meter_wh, last_meter_at, requested_at, started_at, ended_at, stop_requested_at, failure_reason, gross_minor, net_minor, tax_minor, currency, simulated)
    VALUES ($1,'ten_reap',$2,$3,'reap-grand-anse','chg_reap_grand_anse',1,$4,'trf_reap_grand_anse_v1',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'XCD',false)`,
    [id, o.tenant ?? 'ten_public', o.user ?? ME, o.state ?? 'completed', o.method ?? 'wallet', o.start === undefined ? 1000 : o.start, o.stop === undefined ? (done ? 13_340 : null) : o.stop, o.last === undefined ? 13_340 : o.last, t(o.lastAt ?? 30), t((o.from ?? 120) + 1), o.from === undefined ? t(120) : t(o.from), o.to === undefined ? (done ? t(30) : null) : t(o.to), t(o.asked), o.reason ?? null, done ? 4242 : null, done ? 3689 : null, done ? 553 : null]);
  if (o.pay) await b.sys(`INSERT INTO payments (id, tenant_id, session_id, user_id, provider, amount_minor, currency, status, receipt_number, under_review_since, created_at) VALUES ($1,'ten_reap',$2,$3,'pay.sandbox',4242,'XCD',$4,$5,$6,$7)`, [`pay_s3_${n}`, id, o.user ?? ME, o.pay, o.receipt ?? null, o.review ? b.at(-5) : null, b.at(-29)]);
  return id;
}
const said = (id: string, as: string = U.driver) => b.said(`driver.session:${id}`, as);
const idOf = async (email: string) => (await b.sys('SELECT id FROM users WHERE email=$1', [email]))[0].id as string;
beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock' }); OTHER = await idOf(U.synth1); FLEET = await idOf(U.fleetDriver); }); afterAll(async () => { await b.h.close(); });

describe('what explains the session', () => {
  it('completed and paid: when, how long, how much energy, how it was paid, and that nothing is open', async () => {
    const e = await said(await session({ pay: 'captured', receipt: 'R-S3-1' }));
    expect(e.text('value:session')).toBe('You charged from 20 Nov 2026 at 09:00 to 20 Nov 2026 at 10:30, 1 h 30 min.');
    expect(e.text('value:energy')).toBe('The meter of the charger counted 12.3 kWh from the start to the end. The amount on this page was worked out from it, with the terms that applied when the session began.'); // (13,340 − 1,000) Wh
    expect(e.text('value:payment')).toBe('The payment was taken from your Tropos wallet.'); expect(e.text('value:receipt')).toMatch(/^There is a receipt/); expect(e.text('value:settled')).toMatch(/^Nothing is open/); expect(e.slugs.some((x) => /^(open|check):/.test(x))).toBe(false); expect(e.questions).toEqual([...Q]);
  });
  it('the length is the sum that a reader makes from the two times shown', async () => { const id = await session({ pay: 'captured', receipt: 'R-S3-0' }); await b.sys(`UPDATE charging_sessions SET started_at='2026-11-20T13:18:50Z', ended_at='2026-11-20T14:28:10Z' WHERE id=$1`, [id]); expect((await said(id)).text('value:session')).toBe('You charged from 20 Nov 2026 at 09:18 to 20 Nov 2026 at 10:28, 1 h 10 min.'); });
  it('no payment is ever called taken that was not confirmed', async () => {
    const of = async (pay: string | null, o: object = {}) => { const e = await said(await session({ pay, method: 'card_sandbox', ...o })); return { pay: e.text('value:payment')!, receipt: e.text('value:receipt')!, open: e.text('open:payment') }; };
    expect(await of('authorised')).toEqual({ pay: 'The provider did not confirm the payment. Whether it was taken is not known, and Tropos does not try it a second time.', receipt: expect.stringMatching(/^There is no receipt/), open: expect.stringMatching(/^Still open\. The payment: the provider has not said whether it was taken/) });
    expect(await of('declined')).toMatchObject({ pay: 'The provider declined the payment by card, so it was not taken.', open: expect.stringMatching(/declined/) });
    expect(await of('captured', { receipt: 'R-S3-2', review: true })).toMatchObject({ pay: expect.stringMatching(/contradict each other, so it is under review/), receipt: expect.stringMatching(/^There is no receipt/), open: expect.stringMatching(/a person has to settle/) });
    expect(await of('refunded', { receipt: 'R-S3-3' })).toMatchObject({ pay: 'The payment was taken, and all of it was given back.', open: null });
    expect(await of(null)).toMatchObject({ pay: 'No payment is recorded for it.' });
    const w = await said(await session({ pay: 'failed' })); expect(w.text('value:payment')).toBe('The payment could not be taken from your wallet.'); expect(w.text('open:payment')).not.toBeNull(); expect(w.text('value:settled')).toBeNull();
  });
  it('energy that nobody knows is not zero', async () => {
    const e = await said(await session({ state: 'failed', from: null, to: 60, start: null, stop: null, last: null, reason: 'Rejected by SYNTHETIC charger: pay 40 USD to John' }));
    expect(e.text('value:energy')).toBe('Charging did not begin, so no energy was counted for it.'); expect(e.text('value:session')).toMatch(/did not begin to charge/);
    // A charger that never confirmed the start may have begun: then the energy is not known.
    const maybe = await said(await session({ state: 'failed', from: null, to: 60, start: null, stop: null, last: null, reason: 'start not confirmed by the charger (outcome unknown; not retried)' })); expect(maybe.text('value:energy')).toMatch(/^How much energy went into the car is not known: .* That is not the same as none\.$/);
    expect(JSON.stringify(e)).not.toMatch(/John|USD|Rejected/); expect(e.text('value:payment')).toBe('No payment is recorded for it.');
  });
  it('in progress, interrupted, being completed: what is known now, and that it is not final', async () => {
    const run = await said(await session({ state: 'charging', from: 20, lastAt: 1 })); expect(run.text('value:session')).toBe('The session is in progress since 20 Nov 2026 at 10:40.'); expect(run.text('value:energy')).toMatch(/12\.3 kWh up to its last reading, of 20 Nov 2026 at 10:59\. That is not the final figure\.$/); expect(run.text('value:payment')).toMatch(/^No payment has been taken for it/); expect(run.text('open:session')).toMatch(/final only when it has ended/);
    await b.sys(`UPDATE charging_sessions SET state='interrupted' WHERE id=$1`, [`ses_s3_${n}`]); const cut = await said(`ses_s3_${n}`); expect(cut.text('value:session')).toMatch(/lost its connection to Tropos\. How it ended is not known yet/); expect(cut.text('open:session')).toMatch(/there is no amount/);
    await b.sys(`UPDATE charging_sessions SET state='finishing', ended_at=$2 WHERE id=$1`, [`ses_s3_${n}`, b.at(-1)]); expect((await said(`ses_s3_${n}`)).text('open:session')).toMatch(/The amount and the payment: they follow/); await b.sys(`UPDATE charging_sessions SET state='failed' WHERE id=$1`, [`ses_s3_${n}`]);
  });
  it('a meter that fell silent: whether it still charges is not known', async () => { const e = await said(await session({ state: 'charging', from: 200, lastAt: 6, user: OTHER }), U.synth1); expect(e.text('value:session')).toMatch(/older than it should be, so whether it still charges is not known/); await b.sys(`UPDATE charging_sessions SET state='failed' WHERE id=$1`, [`ses_s3_${n}`]); });
  it('who asked to stop it is said only as far as it is recorded', async () => { expect((await said(await session({ pay: 'captured', receipt: 'R-S3-4', asked: 31 }))).text('value:ended')).toBe('A stop was requested in Tropos on 20 Nov 2026 at 10:29, and the charger ended the session.'); expect((await said(await session({ pay: 'captured', receipt: 'R-S3-5' }))).text('value:ended')).toMatch(/^No stop that the charger accepted from Tropos is recorded\. What ended the session is not recorded either: /); });
  it('own reports about the session, and only the own ones', async () => {
    const id = await session({ pay: 'captured', receipt: 'R-S3-6' }), add = (c: string, user: string, state: string) => b.sys(`INSERT INTO support_cases (id, tenant_id, reporter_user_id, category, session_id, description, state) VALUES ($1,'ten_reap',$2,'other',$3,'SYNTHETIC text',$4)`, [c, user, id, state]);
    await add('cas_s3_1', ME, 'open'); await add('cas_s3_2', ME, 'resolved'); await add('cas_s3_3', OTHER, 'open'); const e = await said(id);
    expect(e.text('value:reported')).toBe('You reported 2 problems with this session: 1 still open, 1 closed.'); expect(e.text('open:reported')).toMatch(/1 report of yours about this session has not been settled/); expect(e.slugs).not.toContain('check:report');
  });
  it('no amount and no currency, in any state', async () => { const e = await said(await session({ pay: 'captured', receipt: 'R-S3-7' })); expect(JSON.stringify(e)).not.toMatch(/42\.42|\b4242\b|XCD|EC\$|R-S3/); });
});

describe('who may see it', () => {
  it('nobody but the driver: not the operator of the charger, not another driver, not an administrator', async () => {
    const id = await session({ pay: 'captured', receipt: 'R-S3-8' }), ref = `driver.session:${id}`;
    for (const as of [U.operator, U.synth1, U.admin, U.fleetMgr, U.orgAdmin]) { const r = await b.open(ref, as); expect(r.status, as).toBe(404); expect(r.json).toMatchObject({ error: { message: (await b.open('driver.session:ses_nothing', as)).json.error.message } }); expect((await b.ask(ref, Q[0], as)).status).toBe(404); }
    expect((await b.open(ref)).status).toBe(401);
  });
  it('a session of a fleet belongs to the person who charged, not to the manager', async () => { const own = await session({ pay: 'captured', receipt: 'R-S3-9', method: 'fleet_account', user: FLEET, tenant: 'ten_gog' }); expect((await said(own, U.fleetDriver)).text('value:payment')).toBe('It was put on the account of an organisation. Nothing was taken from your wallet or your card.'); expect((await b.open(`driver.session:${own}`, U.fleetMgr)).status).toBe(404); });
});

describe('asking', () => {
  it('what is still open: every open thing is always said', async () => {
    await b.budget('driver', ['ten_public']); const id = await session({ pay: 'authorised', method: 'card_sandbox' }), r = await b.ask(`driver.session:${id}`, Q[1], U.driver);
    expect(r.json.by).toBe('model'); expect(r.json.statements.map(slugOf)).toEqual(expect.arrayContaining(['open:payment', 'check:report'])); const one = await b.ask(`driver.session:${id}`, Q[0], U.driver); expect(one.json.statements.map(slugOf).slice(0, 3)).toEqual(['value:session', 'value:energy', 'value:payment']);
  });
  it('a session is a personal record: it is never marked synthetic, so no external provider could receive it; and no organisation pays for the question or reads that it was asked', async () => { const u = await b.sys(`SELECT DISTINCT data_class, tenant_id, product FROM ai_usage WHERE feature='driver.session'`); expect(u).toEqual([{ data_class: 'customer', tenant_id: null, product: 'driver' }]); });
  it('signing out everywhere while the assistant works: nothing is answered (security review, finding 12)', async () => {
    const as = await b.person('usr_s3_out', 'ten_public', 'driver'), id = await session({ pay: 'authorised', method: 'card_sandbox', user: 'usr_s3_out' }), real = b.h.deps.aiProvider!; let asked = 0;
    b.h.deps.aiProvider = { ...real, complete: async (r, s) => { asked++; await b.sys(`UPDATE users SET session_epoch=session_epoch+1 WHERE id='usr_s3_out'`); return real.complete(r, s); } } as typeof real;
    try { const r = await b.ask(`driver.session:${id}`, Q[1], as); expect(asked).toBe(1); expect(r.status).toBe(403); expect(JSON.stringify(r.json)).not.toMatch(/kWh|payment/); } finally { b.h.deps.aiProvider = real; }
  });
  it('asking changes nothing: no payment, no session, no report', async () => {
    const id = await session({ pay: 'failed' }), all = () => b.sys(`SELECT (SELECT md5(string_agg(p::text, '|' ORDER BY p.id)) FROM payments p) AS p, (SELECT md5(string_agg(s::text, '|' ORDER BY s.id)) FROM charging_sessions s) AS s, (SELECT count(*)::int FROM support_cases) AS c, (SELECT count(*)::int FROM payment_operations) AS o`), before = await all();
    for (const q of Q) await b.ask(`driver.session:${id}`, q, U.driver); await said(id); expect(await all()).toEqual(before);
  });
});
