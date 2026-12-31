// Stage 5, regression of Tropos Driver by an independent tester role (an AI): no double charge, no lost refund, the wallet is the sum of its entries. SYNTHETIC only.
// Cases D01 to D17, written down before the first run. PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { secondInstance, U } from './helpers';
import { kit, MIN, PG, type Kit } from './s5-reg-core-kit';

let k: Kit; const D = U.synth1, D2 = 'driver2@example.invalid';
beforeAll(async () => { k = await kit(); });
afterAll(async () => { await k.h.close(); });
const wallet = async (as = D) => k.ok(await k.get('/v1/wallet', as)).balance.amountMinor as number;
const entries = async (user = 'usr_drv_01') => Number((await k.sys('SELECT coalesce(sum(amount_minor),0)::bigint s FROM ledger_entries WHERE user_id=$1', [user]))[0].s);
let n = 0; const key = () => `s5-driver-${String(++n).padStart(4, '0')}`;
const topup = (amountMinor: unknown, x: object = {}, as = D) => k.post('/v1/wallet/topups', as, { amountMinor, idempotencyKey: key(), ...x });
const free = async () => { await k.sys('UPDATE chargers SET last_seen_at=$1', [k.at(0)]); return (await k.sys(`SELECT c.id, c.site_id, k.connector_no FROM chargers c JOIN connectors k ON k.charger_id=c.id JOIN sites s ON s.id=c.site_id WHERE c.tenant_id='ten_reap' AND c.lifecycle='live' AND s.lifecycle='live' AND s.access='public' AND k.status='available' ORDER BY c.id, k.connector_no LIMIT 1`))[0]; };
async function charge(as = D, paymentMethod = 'wallet', minutes = 1) { const c = await free(), s = k.ok(await k.post('/v1/sessions', as, { siteId: c.site_id, chargerId: c.id, connectorNo: c.connector_no, paymentMethod, idempotencyKey: key() }), 201); expect(s.state, s.failureReason).toBe('authorising'); k.h.advance(minutes * MIN); await k.sys('UPDATE chargers SET last_seen_at=$1', [k.at(0)]); await k.h.svc.tick(); return s.id as string; }

describe('the wallet', () => {
  it('D01 D02 D15: a key pays once; a card that is declined takes nothing, keeps its answer, and a new try works; no odd amount', async () => {
    const was = await wallet(), one = { idempotencyKey: 's5-one-topup-1' }; for (let i = 0; i < 3; i++) k.ok(await topup(2500, one), 201); expect(await wallet()).toBe(was + 2500);
    const no = { idempotencyKey: 's5-declined-01', method: 'card_sandbox_decline' }; for (let i = 0; i < 2; i++) { const r = await topup(4000, no); expect(r.status).toBe(422); expect(r.json.error.details.reason).toBe('card_declined'); } expect(await wallet()).toBe(was + 2500); k.ok(await topup(4000), 201); expect(await wallet()).toBe(was + 6500);
    for (const bad of [-1000, 0, 999, 1000.5, 100_001, 1e21, '5000', null]) expect((await topup(bad)).status, String(bad)).toBe(400); expect(await wallet()).toBe(was + 6500);
  });
  it('D07 D08: the messages of the provider twice, in the wrong order, with another amount or currency, and with another key', async () => {
    const { signWebhook } = await import('../src/integrations/payments/sandbox'), { webhookSecrets } = await import('../src/integrations/payments/types'), secret = webhookSecrets(process.env, 'pay.sandbox', k.h.deps.cfg.PAYMENT_WEBHOOK_SECRET)[0]!, was = await wallet();
    const open = async () => { const id = k.ok(await k.post('/v1/wallet/topups/checkout', D, { amountMinor: 5000, idempotencyKey: key() }), 201).paymentId; return { id, ref: (await k.sys('SELECT provider_ref FROM payments WHERE id=$1', [id]))[0].provider_ref as string }; };
    const tell = async (e: object, by = secret) => { const raw = JSON.stringify({ occurredAt: k.at(0), currency: 'XCD', amountMinor: 5000, ...e }), r = await k.h.app.request('/v1/payments/webhooks/pay.sandbox', { method: 'POST', headers: { 'x-tropos-signature': signWebhook(by, raw, k.h.deps.now()) }, body: raw }); return r.status === 200 ? ((await r.json()) as any).outcome : r.status; };
    const a = await open(), taken = { id: 'evt_s5_a1', type: 'payment.captured', providerRef: a.ref }; expect(await tell(taken, 'x'.repeat(40))).toBe(401); expect(await wallet()).toBe(was);
    expect([await tell(taken), await tell(taken), await tell({ ...taken, id: 'evt_s5_a2' }), await tell({ ...taken, id: 'evt_s5_a3', type: 'payment.failed' })]).toEqual(['applied', 'duplicate', 'already_applied', 'needs_review']); expect(await wallet()).toBe(was + 5000);
    const b = await open(); expect(await tell({ id: 'evt_s5_b1', type: 'payment.captured', providerRef: b.ref, amountMinor: 50_000 })).toBe('amount_mismatch'); expect(await tell({ id: 'evt_s5_b2', type: 'payment.captured', providerRef: b.ref, currency: 'USD' })).toBe('amount_mismatch'); expect(await wallet()).toBe(was + 5000);
    const c = await open(); expect([await tell({ id: 'evt_s5_c1', type: 'payment.failed', providerRef: c.ref }), await tell({ id: 'evt_s5_c2', type: 'payment.captured', providerRef: c.ref })]).toEqual(['applied', 'needs_review']); expect(await wallet()).toBe(was + 5000); expect(k.ok(await k.get(`/v1/payments/${c.id}/status`, D)).status).toBe('under_review'); expect((await k.get(`/v1/payments/${c.id}/status`, D2)).status).toBe(404);
  });
  it('D17: when the answer of the provider is lost, nobody says "failed", and the same key does not pay again', async () => {
    const was = await wallet(), real = k.h.deps.payments.capture; let asked = 0; k.h.deps.payments.capture = async (x) => { asked++; await real(x); throw new Error('SYNTHETIC timeout'); };
    try { const r = await topup(3000, { idempotencyKey: 's5-lost-0001' }); expect(r.json.error).toMatchObject({ code: 'outcome_unknown' }); expect(r.json.error.message).not.toMatch(/failed|declined/i); expect((await topup(3000, { idempotencyKey: 's5-lost-0001' })).status).toBe(409); expect(asked).toBe(1); expect(await wallet()).toBe(was); expect(k.ok(await k.get(`/v1/payments/${r.json.error.details.paymentId}/status`, D)).status).toBe('pending'); } finally { k.h.deps.payments.capture = real; }
  });
});

describe('charging', () => {
  it('D04 D05 D10: start and stop again and again: one session, one price, one payment, one receipt that agrees with the wallet', async () => {
    const c = await free(), was = await wallet(), start = () => k.post('/v1/sessions', D, { siteId: c.site_id, chargerId: c.id, connectorNo: c.connector_no, paymentMethod: 'wallet', idempotencyKey: 's5-start-0001' }), a = k.ok(await start(), 201), b = k.ok(await start(), 201); expect(b.id).toBe(a.id); expect((await k.post('/v1/sessions', D, { siteId: c.site_id, connectorNo: 1, paymentMethod: 'wallet', idempotencyKey: key() })).status).toBe(409);
    k.h.advance(MIN); await k.h.svc.tick(); for (let i = 0; i < 3; i++) k.ok(await k.post(`/v1/sessions/${a.id}/stop`, D)); const s = k.ok(await k.get(`/v1/sessions/${a.id}`, D)); expect(s).toMatchObject({ state: 'completed', paymentStatus: 'captured' });
    const pay = await k.sys('SELECT amount_minor::int a, receipt_number r FROM payments WHERE session_id=$1', [a.id]); expect(pay).toHaveLength(1); expect(was - await wallet()).toBe(pay[0].a); expect(s.price.gross.amountMinor).toBe(pay[0].a); expect(s.price.net.amountMinor + s.price.tax.amountMinor).toBe(pay[0].a);
    const receipt = async (as: string) => { const r = await k.h.app.request(`/v1/sessions/${a.id}/receipt`, { headers: { authorization: `Bearer ${await k.h.token(as)}` } }); return { status: r.status, text: await r.text() }; }, r = await receipt(D); expect(r.text).toContain(pay[0].r); expect(r.text).toContain((pay[0].a / 100).toFixed(2)); for (const other of [D2, U.greenOp, U.fleetMgr, U.admin]) expect((await receipt(other)).status, other).toBe(404); expect((await receipt(U.operator)).status).toBe(200);
  });
  it('D06: a wallet that cannot pay does not go below nothing: the session says unpaid, no receipt, and the summary counts it apart', async () => {
    await k.sys(`UPDATE wallets SET balance_minor=2100 WHERE user_id='usr_drv_02'`); await k.sys(`INSERT INTO wallets (user_id,tenant_id,currency,balance_minor) VALUES ('usr_drv_02','ten_public','XCD',2100) ON CONFLICT DO NOTHING`); const id = await charge(D2, 'wallet', 30), s = k.ok(await k.post(`/v1/sessions/${id}/stop`, D2)); expect(s.price.gross.amountMinor).toBeGreaterThan(2100);
    expect(s).toMatchObject({ state: 'completed', paymentStatus: 'failed', receiptNumber: null }); expect(await wallet(D2)).toBe(2100); expect((await k.get(`/v1/sessions/${id}/receipt`, D2)).status).toBe(409); const m = k.ok(await k.get('/v1/me/spending?period=2026-11', D2)).currencies[0].personal; expect(m.unpaidSessions).toBeGreaterThanOrEqual(1); expect(m.unpaidMinor).toBeGreaterThanOrEqual(s.price.gross.amountMinor); expect(m.grossMinor).toBe(m.capturedMinor + m.unpaidMinor);
  });
  it('D03 D09 D14: a random month: the wallet is the sum of its entries at every step, a refund comes once, and the summary is that of the records', async () => {
    const opening = await wallet() - await entries(); let seed = 7; const rnd = (m: number) => Math.floor((seed = (seed * 48271) % 2147483647) / 2147483647 * m); const done: string[] = [];
    for (let i = 0; i < 24; i++) { const what = rnd(4);
      if (what === 0) k.ok(await topup(1000 + rnd(9000)), 201); else if (what === 1 || !done.length) { if (await wallet() < 9000) k.ok(await topup(20_000), 201); const id = await charge(D, rnd(3) ? 'wallet' : 'card_sandbox', 1 + rnd(4)); k.ok(await k.post(`/v1/sessions/${id}/stop`, D)); done.push(id); }
      else { const id = done[rnd(done.length)]!, p = (await k.sys('SELECT id, amount_minor::int a FROM payments WHERE session_id=$1', [id]))[0], left = p.a - (await k.sys(`SELECT coalesce(sum(amount_minor),0)::int s FROM refunds WHERE payment_id=$1`, [p.id]))[0].s; if (left > 0) { const body = { amountMinor: 1 + rnd(left), reason: 'SYNTHETIC', idempotencyKey: key() }; for (let j = 0; j < 2; j++) k.ok(await k.post(`/v1/payments/${p.id}/refunds`, U.operator, body), 201); } }
      expect(await wallet() - await entries(), `step ${i}`).toBe(opening); }
    const own = (await k.sys(`SELECT count(*)::int n, sum(gross_minor)::int g FROM charging_sessions WHERE user_id='usr_drv_01' AND state='completed' AND ended_at >= '2026-11-01T04:00:00Z'`))[0], back = (await k.sys(`SELECT coalesce(sum(r.amount_minor),0)::int s FROM refunds r JOIN payments p ON p.id=r.payment_id JOIN charging_sessions c ON c.id=p.session_id WHERE c.user_id='usr_drv_01' AND r.state='processed' AND c.ended_at >= '2026-11-01T04:00:00Z'`))[0].s, m = k.ok(await k.get('/v1/me/spending?period=2026-11', D)).currencies.find((c: any) => c.currency === 'XCD').personal;
    expect([m.sessions, m.grossMinor, m.refundedMinor, m.netMinor]).toEqual([own.n, own.g, back, m.capturedMinor - back]); expect(done.length).toBeGreaterThan(4);
  });
  it.runIf(PG)('D01 D05 D06 PostgreSQL, two instances: eight stops and polls at once, and two drivers who finish at the same moment', async () => {
    const two = await secondInstance(k.h); try {
      const at = (i: number) => (i % 2 ? k.h : two); await k.h.token(D2); await topup(50_000, {}, D2); for (let round = 0; round < 3; round++) { if (await wallet() < 20_000) k.ok(await topup(60_000), 201); const a = await charge(D), b = await charge(D2), was = [await wallet(D), await wallet(D2)];
        const r = await Promise.all([...Array(8).keys()].map((i) => at(i).req(i % 4 === 3 ? 'GET' : 'POST', `/v1/sessions/${i % 3 ? a : b}${i % 4 === 3 ? '' : '/stop'}`, { as: i % 3 ? D : D2, ...(i % 4 === 3 ? {} : { body: {} }) }))); expect(r.every((x) => x.status === 200), JSON.stringify(r.map((x) => x.status))).toBe(true); await Promise.all([k.h.svc.tick(), two.svc.tick()]);
        const p = await k.sys('SELECT session_id s, amount_minor::int a, receipt_number r FROM payments WHERE session_id = ANY($1)', [[a, b]]); expect(p).toHaveLength(2); expect(new Set(p.map((x: any) => x.r)).size).toBe(2); const of = (s: string) => p.find((x: any) => x.s === s).a; expect([was[0]! - await wallet(D), was[1]! - await wallet(D2)]).toEqual([of(a), of(b)]); }
    } finally { await two.close(); }
  });
});

describe('what a driver sees', () => {
  it('D11: only the driver opens the explanation of a session; it names no amount and nobody', async () => {
    const id = (await k.sys(`SELECT id FROM charging_sessions WHERE user_id='usr_drv_01' AND state='completed' ORDER BY ended_at DESC LIMIT 1`))[0].id, open = (as?: string) => k.get(`/v1/intelligence/evidence/driver.session:${id}`, as); for (const as of [U.operator, U.fleetMgr, U.admin, U.orgAdmin, D2]) expect((await open(as)).status, as).toBe(404); expect((await open()).status).toBe(401);
    const e = k.ok(await open(D)), s = (await k.sys('SELECT (meter_stop_wh-meter_start_wh)::int wh, gross_minor::int g FROM charging_sessions WHERE id=$1', [id]))[0], text = e.statements.map((x: any) => x.text).join(' '); expect(text).toContain(s.wh >= 100 ? (s.wh / 1000).toFixed(1) : `${s.wh} Wh`); expect(text).not.toContain((s.g / 100).toFixed(2)); expect(text).not.toMatch(/XCD|\$|@|SYNTHETIC/);
  });
  it('D12 D13 D16: one open request for a session; the whole history by pages; no erasure while money is there or the switch is off', async () => {
    const id = (await k.sys(`SELECT s.id FROM charging_sessions s JOIN payments p ON p.session_id=s.id WHERE s.user_id='usr_drv_01' AND s.state='completed' AND p.status='captured' LIMIT 1`))[0].id, ask = () => k.post(`/v1/sessions/${id}/refund-request`, D, { amountMinor: 1, reason: 'SYNTHETIC wrong' }); k.ok(await ask(), 201); expect((await ask()).status).toBe(409); expect((await k.post(`/v1/sessions/${id}/refund-request`, D2, { amountMinor: 1, reason: 'SYNTHETIC wrong' })).status).toBe(404);
    const got: string[] = []; let before: string | null = null; do { const p: any = k.ok(await k.get(`/v1/sessions?limit=3${before ? `&before=${before}` : ''}`, D)); got.push(...p.data.map((x: any) => x.id)); before = p.nextBefore; } while (before); expect(got.sort()).toEqual((await k.sys(`SELECT id FROM charging_sessions WHERE user_id='usr_drv_01'`)).map((x: any) => x.id).sort());
    const e = k.ok(await k.post('/v1/me/erasure', D, { confirm: 'ERASE MY ACCOUNT' }), 201); expect((await k.post(`/v1/privacy/requests/${e.id}/decide`, U.admin, { decision: 'approve', note: 'SYNTHETIC' })).status).toBe(409); expect(k.ok(await k.get(`/v1/privacy/requests/${e.id}`, U.admin)).obstacles).toEqual(['erasure_off', 'wallet_balance']); expect((await k.get('/v1/wallet', D)).status).toBe(200);
  });
});
