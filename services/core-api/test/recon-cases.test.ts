// Phase 6.2 §11: provider-neutral reconciliation cases for payments whose provider outcome is unknown.
// Resolution needs PROVIDER evidence matching the payment, a different person from the evidence recorder, and is
// applied once. Nothing is retried and nothing is marked paid on an operator's statement.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { simulatorHeartbeat } from '../src/modules/sites';
import { signWebhook } from '../src/integrations/payments/sandbox';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, a: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, a)).then((r) => r.rows);
const FIN = 'finance.controller@example.invalid';
function captureThenTimeout() {
  const orig = h.deps.payments.capture.bind(h.deps.payments);
  const calls = { n: 0, restore: () => { h.deps.payments.capture = orig; } };
  h.deps.payments.capture = async (i) => { calls.n++; await orig(i); throw new Error('provider timeout after 30 s'); };
  return calls;
}
/** A card-paid charging session whose capture happened at the provider but whose answer was lost. */
async function unconfirmedSession(key: string) {
  const site = await h.req('GET', '/v1/sites/reap-grand-anse');
  const connectorNo = site.json.chargers.flatMap((c: any) => c.connectors).findIndex((k: any) => k.status === 'available' && k.standard === 'CCS2') + 1;
  const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo, vehicleId: 'veh_kona', paymentMethod: 'card_sandbox', idempotencyKey: key } });
  expect(start.status).toBe(201);
  h.advance(6_000); await h.svc.tick();
  for (let m = 0; m < 10; m += 5) { h.advance(5 * 60_000); await simulatorHeartbeat(h.deps); await h.svc.tick(); }
  const calls = captureThenTimeout();
  await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as: U.driver });
  for (let i = 0; i < 3; i++) { h.advance(3 * 60_000); await h.svc.tick(); }
  calls.restore();
  const pay = (await sys('SELECT id, status FROM payments WHERE session_id=$1', [start.json.id]))[0];
  expect(pay.status).toBe('authorised');
  return { sessionId: start.json.id as string, paymentId: pay.id as string, calls };
}

describe('reconciliation cases: unknown provider outcomes', () => {
  let ctx: Awaited<ReturnType<typeof unconfirmedSession>>;
  beforeAll(async () => { ctx = await unconfirmedSession('p62-recon-01'); });

  it('the unconfirmed payment is listed for its organisation only', async () => {
    const r = await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_reap', { as: U.operator });
    expect(r.json.data.map((x: any) => x.paymentId)).toContain(ctx.paymentId);
    expect(r.json.note).toMatch(/Never retried automatically/);
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_reap', { as: U.greenOp })).status).toBe(403);
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_reap', { as: U.driver })).status).toBe(403);
  });

  it('a case is resolved only on matching provider evidence, by a second person, exactly once', async () => {
    const open = await h.req('POST', `/v1/payments/${ctx.paymentId}/recon-cases`, { as: U.operator });
    expect(open.status).toBe(201);
    const id = open.json.id;
    expect((await h.req('POST', `/v1/payments/${ctx.paymentId}/recon-cases`, { as: U.operator })).status).toBe(409);       // one open case
    expect((await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.greenOp })).status).toBe(404);                     // cross-tenant
    // An operator's statement is not evidence; resolving without evidence is refused.
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'operator_statement', providerStatus: 'captured', documentRef: 'I am sure it was paid' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Customer says they paid' } })).status).toBe(409);
    // Search the (simulated) provider by our references: it captured under the session reference.
    const lk = await h.req('POST', `/v1/payments/recon-cases/${id}/lookup`, { as: U.operator });
    expect(lk.json).toMatchObject({ simulated: true, discrepancy: [] });
    expect(lk.json.results.find((r: any) => r.reference === ctx.sessionId)).toMatchObject({ found: true, status: 'captured' });
    // Four eyes; and the resolution must match what the evidence shows.
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: U.operator, body: { resolution: 'capture_confirmed', note: 'Provider record shows a capture' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Provider record shows a capture' } })).status).toBe(409);
    const res = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Provider record shows a capture of the same amount' } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ state: 'resolved', paymentStatus: 'captured', receipt: expect.stringMatching(/\w/) });
    const pay = (await sys('SELECT status, receipt_number, provider_ref FROM payments WHERE id=$1', [ctx.paymentId]))[0];
    expect(pay).toMatchObject({ status: 'captured', receipt_number: res.json.receipt });
    expect(pay.provider_ref).toMatch(/^SBX-/);
    expect(ctx.calls.n).toBe(1);                                                                                             // never re-captured
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Provider record shows a capture' } })).status).toBe(409);
    const detail = (await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator })).json;
    expect(detail.events.map((e: any) => e.kind)).toEqual(['opened', 'search', 'evidence', 'resolved']);
    // The history is append-only and a resolved case is final, even on the owner path.
    await expect(h.deps.db.sys((q) => q.query(`UPDATE payment_recon_events SET detail='{}' WHERE case_id=$1`, [id]))).rejects.toThrow(/append-only/);
    await expect(h.deps.db.sys((q) => q.query(`UPDATE payment_recon_cases SET state='open' WHERE id=$1`, [id]))).rejects.toThrow(/final/);
    // RLS: the case is readable only within its organisation.
    const seen = (u: string, tenants: string[]) => h.deps.db.tx({ tenantIds: tenants, userId: u }, (q) => q.query<any>('SELECT count(*)::int n FROM payment_recon_cases')).then((r) => r.rows[0].n);
    expect(await seen('usr_operator', ['ten_reap'])).toBeGreaterThan(0);
    expect(await seen('usr_driver', ['ten_public'])).toBe(0);
  });

  it('provider evidence of "not found" resolves as not captured: no receipt, no retry', async () => {
    const s = await unconfirmedSession('p62-recon-02');
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'settlement-2026-11-20.csv (sandbox)' } })).status).toBe(201);
    const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Not in the provider settlement report' } });
    expect(r.json).toMatchObject({ paymentStatus: 'failed', receipt: null });
    expect((await sys('SELECT status, receipt_number FROM payments WHERE id=$1', [s.paymentId]))[0]).toEqual({ status: 'failed', receipt_number: null });
  });
});

describe('Phase 6.3 §8: provider evidence must be about THIS payment and must not conflict', () => {
  it('evidence citing a different provider reference from the one on the payment is a discrepancy and blocks resolution', async () => {
    const s = await unconfirmedSession('p63-recon-ref');
    const ref = (await sys('SELECT provider_ref FROM payments WHERE id=$1', [s.paymentId]))[0].provider_ref as string | null;
    if (!ref) await sys(`UPDATE payments SET provider_ref='SBX-OURS-1' WHERE id=$1`, [s.paymentId]);   // as when the authorisation answer carried one
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    const amount = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const ev = await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'captured', providerRef: 'SBX-SOMEONE-ELSE', amountMinor: Number(amount.amount_minor), currency: amount.currency, documentRef: 'settlement report (sandbox)' } });
    expect(ev.status).toBe(201);
    expect(ev.json.discrepancy.join(' ')).toMatch(/provider reference/);
    const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Provider shows a capture' } });
    expect(r.status).toBe(409);
    expect((await sys('SELECT status FROM payments WHERE id=$1', [s.paymentId]))[0].status).toBe('authorised');
  });

  it('conflicting provider outcomes (captured, then not found) block resolution until the case is escalated and settled by the provider', async () => {
    const s = await unconfirmedSession('p63-recon-conflict');
    const pay = (await sys('SELECT amount_minor, currency, provider_ref FROM payments WHERE id=$1', [s.paymentId]))[0];
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_portal_record', providerStatus: 'captured', providerRef: pay.provider_ref ?? 'SBX-C1', amountMinor: Number(pay.amount_minor), currency: pay.currency, documentRef: 'portal record (sandbox)' } });
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'settlement report (sandbox)' } });
    for (const resolution of ['not_captured_confirmed', 'capture_confirmed']) {
      const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution, note: 'Attempt with conflicting evidence' } });
      expect(r.status).toBe(409);
      expect(r.json.error.message).toMatch(/conflicting provider evidence/);
    }
    expect((await sys('SELECT status FROM payments WHERE id=$1', [s.paymentId]))[0].status).toBe('authorised');
    // Escalated: the provider's settlement answer, recorded after the escalation, decides. Earlier records stay.
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/escalate`, { as: U.operator, body: { reason: 'Portal shows a capture, settlement report does not' } })).status).toBe(200);
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'provider settlement answer (sandbox)' } });
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Provider confirmed no capture after escalation' } })).status).toBe(200);
    const kinds = (await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator })).json.events.map((e: any) => e.kind);
    expect(kinds.filter((k: string) => k === 'evidence')).toHaveLength(3);
  });
});

describe('Phase 6.4 §5: provider events that arrive after a decision', () => {
  const hook = (event: Record<string, unknown>) => h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'content-type': 'application/json',
    'x-tropos-signature': signWebhook('dev-only-webhook-secret-change-me-0000', JSON.stringify(event), h.deps.now()) }, body: event });

  it('a late "captured" callback for a payment resolved as not captured is flagged for review, never silently ignored or auto-applied', async () => {
    const s = await unconfirmedSession('p64-late-capture');
    await sys(`UPDATE payments SET provider_ref='SBX-LATE-1' WHERE id=$1`, [s.paymentId]);
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'settlement report (sandbox)' } });
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Not in the settlement report' } })).status).toBe(200);
    const late = await hook({ id: 'evt_late_capture_1', type: 'payment.captured', providerRef: 'SBX-LATE-1', amountMinor: Number(pay.amount_minor), currency: pay.currency, occurredAt: h.deps.now().toISOString() });
    expect(late.json.outcome).toBe('needs_review');
    // Nothing applied automatically: still failed, no receipt.
    expect((await sys('SELECT status, receipt_number FROM payments WHERE id=$1', [s.paymentId]))[0]).toEqual({ status: 'failed', receipt_number: null });
    // The contradiction is recorded on the (final) case history for the reviewer.
    const ev = (await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator })).json.events;
    expect(ev.at(-1)).toMatchObject({ kind: 'discrepancy' });
    expect(JSON.stringify(ev.at(-1))).toMatch(/after the case was resolved/);
  });

  it('the payment changing state between investigation and approval blocks the approval', async () => {
    const s = await unconfirmedSession('p64-state-change');
    await sys(`UPDATE payments SET provider_ref='SBX-CHG-1' WHERE id=$1`, [s.paymentId]);
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_portal_record', providerStatus: 'not_found', documentRef: 'portal search (sandbox)' } });
    // Before anyone approves, the provider's signed capture arrives and is applied through the normal path.
    expect((await hook({ id: 'evt_chg_capture_1', type: 'payment.captured', providerRef: 'SBX-CHG-1', amountMinor: Number(pay.amount_minor), currency: pay.currency, occurredAt: h.deps.now().toISOString() })).json.outcome).toBe('applied');
    const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Based on the earlier portal search' } });
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/already captured/);
    expect((await sys('SELECT status FROM payments WHERE id=$1', [s.paymentId]))[0].status).toBe('captured');
  });

  it('two approvals racing on one case: exactly one applies', async () => {
    const s = await unconfirmedSession('p64-race');
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'settlement report (sandbox)' } });
    // A second person with the same finance permission, so both requests are genuinely allowed and must race.
    await sys(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ('usr_admin2','ten_reap','charge_operator') ON CONFLICT DO NOTHING`);
    h.forget('admin2@example.invalid');
    const both = await Promise.all([FIN, 'admin2@example.invalid'].map((who) => h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: who, body: { resolution: 'not_captured_confirmed', note: 'Settlement report shows no capture' } })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);   // the loser sees "already resolved", nothing is applied twice
    expect((await sys(`SELECT count(*)::int n FROM payment_recon_events WHERE case_id=$1 AND kind='resolved'`, [id]))[0].n).toBe(1);
  });
});

describe('reconciliation cases: wallet top-up with a discrepancy', () => {
  it('a differing amount blocks resolution until matching evidence is recorded; the credit is applied once', async () => {
    // Top-ups belong to the public organisation. Nobody holds payments.refund there by default (owner decision: REAP's
    // finance staff need membership of it); grant it to the operator and the finance controller for this test.
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_public', { as: U.admin })).status).toBe(403);
    await h.deps.db.sys(async (q) => { for (const u of ['usr_finance', 'usr_operator']) await q.query(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_public','charge_operator') ON CONFLICT DO NOTHING`, [u]); });
    h.forget(FIN); h.forget(U.operator);
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const calls = captureThenTimeout();
    const first = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 5_000, idempotencyKey: 'p62-topup-recon-01' } });
    calls.restore();
    const paymentId = first.json.error.details.paymentId;
    expect((await h.req('POST', `/v1/payments/${paymentId}/recon-cases`, { as: U.operator })).status).toBe(409);                // still inside the confirmation window
    h.advance(3 * 60_000);
    const id = (await h.req('POST', `/v1/payments/${paymentId}/recon-cases`, { as: U.operator })).json.id;
    const bad = await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_portal_record', providerStatus: 'captured', providerRef: 'SBX-X1', amountMinor: 4_500, currency: 'XCD', documentRef: 'portal export (sandbox)' } });
    expect(bad.json.discrepancy[0]).toMatch(/amount: Tropos 5000, provider 4500/);
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Provider portal shows a capture' } })).json.error.message).toMatch(/escalate/);
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/escalate`, { as: U.operator, body: { reason: 'Provider portal shows 45.00, Tropos expected 50.00' } })).json.state).toBe('escalated');
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'captured', providerRef: 'SBX-X1', amountMinor: 5_000, currency: 'XCD', documentRef: 'corrected settlement report (sandbox)' } });
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Settlement report confirms 50.00' } })).status).toBe(200);
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(before + 5_000);
    expect((await sys(`SELECT count(*)::int n FROM ledger_entries WHERE payment_id=$1 AND kind='topup'`, [paymentId]))[0].n).toBe(1);
    expect(calls.n).toBe(1);
  });
});

describe('Phase 6.4 P-1: least-privilege finance reconciler (held by no one by default)', () => {
  it('reconciles a wallet top-up with a second reconciler, and can do nothing else', async () => {
    // Nobody holds the role in the seed: who does is REAP's decision (P-1). Granted here to two synthetic people.
    const A = 'technician@example.invalid', B = 'facilities@example.invalid';
    expect((await sys(`SELECT count(*)::int n FROM memberships WHERE role='finance_reconciler'`))[0].n).toBe(0);
    await sys(`INSERT INTO memberships (user_id, tenant_id, role) SELECT id, 'ten_public', 'finance_reconciler' FROM users WHERE email IN ($1,$2)`, [A, B]);
    h.forget(A); h.forget(B);
    const calls = captureThenTimeout();
    const first = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 3_000, idempotencyKey: 'p64-topup-reconciler-1' } });
    calls.restore();
    const paymentId = first.json.error.details.paymentId;
    h.advance(3 * 60_000);
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_public', { as: A })).json.data.some((x: any) => x.paymentId === paymentId)).toBe(true);
    const id = (await h.req('POST', `/v1/payments/${paymentId}/recon-cases`, { as: A })).json.id;
    expect(id).toBeTruthy();
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: A, body: { source: 'provider_settlement_report', providerStatus: 'not_found', documentRef: 'settlement report (sandbox)' } });
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: A, body: { resolution: 'not_captured_confirmed', note: 'Same person must not resolve' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: B, body: { resolution: 'not_captured_confirmed', note: 'Not in the settlement report' } })).status).toBe(200);
    // Nothing beyond reconciliation: no refunds, no sessions, no vehicles, no users, no other organisation.
    expect([403, 404]).toContain((await h.req('POST', `/v1/payments/${paymentId}/refunds`, { as: A, body: { amountMinor: 100, reason: 'not allowed', idempotencyKey: 'p64-no-refund-0001' } })).status);
    expect([403, 404]).toContain((await h.req('GET', '/v1/sessions?scope=tenant', { as: A })).status);
    expect((await h.req('GET', '/v1/users', { as: A })).status).toBe(403);
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_reap', { as: A })).status).toBe(403);
    expect((await h.req('GET', '/v1/payments/reconciliation?date=2026-11-20&tenantId=ten_reap', { as: A })).status).toBe(403);
    const veh = await h.req('GET', '/v1/vehicles', { as: A });
    expect(veh.status === 200 ? veh.json.data.length : 0).toBe(0);
  });
});

describe('Phase 6.5: a capture reported after a payment was recorded failed — controlled exception path', () => {
  const hook = (event: Record<string, unknown>) => h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'content-type': 'application/json',
    'x-tropos-signature': signWebhook('dev-only-webhook-secret-change-me-0000', JSON.stringify(event), h.deps.now()) }, body: event });
  /** A wallet top-up recorded FAILED by the provider, then a late signed capture for it (held as needs_review). */
  async function lateCaptureAfterFailure(key: string, evt: string) {
    await h.deps.db.sys(async (q) => { for (const u of ['usr_finance', 'usr_operator']) await q.query(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,'ten_public','charge_operator') ON CONFLICT DO NOTHING`, [u]); });
    h.forget(FIN); h.forget(U.operator);
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 3_000, idempotencyKey: key } });
    const pay = (await sys('SELECT * FROM payments WHERE id=$1', [co.json.paymentId]))[0];
    const base = { providerRef: pay.provider_ref, amountMinor: 3_000, currency: pay.currency, occurredAt: h.deps.now().toISOString() };
    expect((await hook({ id: `${evt}-fail`, type: 'payment.failed', ...base })).json.outcome).toBe('applied');
    expect((await hook({ id: `${evt}-cap`, type: 'payment.captured', ...base })).json.outcome).toBe('needs_review');
    return pay;
  }

  it('the exception is listed, the payer sees "under review", and a case can be opened; nothing is credited automatically', async () => {
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const pay = await lateCaptureAfterFailure('p65-late-01', 'evt_p65_a');
    const list = (await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_public', { as: U.operator })).json.data;
    expect(list.find((x: any) => x.paymentId === pay.id)).toMatchObject({ exception: 'late_capture_after_failure', recordedStatus: 'failed' });
    expect((await h.req('GET', `/v1/payments/${pay.id}/status`, { as: U.driver })).json.status).toBe('under_review');
    const open = await h.req('POST', `/v1/payments/${pay.id}/recon-cases`, { as: U.operator });
    expect(open.status).toBe(201);
    const k = (await h.req('GET', `/v1/payments/recon-cases/${open.json.id}`, { as: U.operator })).json;
    expect(k.events[0].detail).toMatchObject({ exception: 'late_capture_after_failure', recordedStatus: 'failed' });
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(before);
  });

  it('the late webhook alone is not enough: independent provider evidence and a second person are required; the credit is applied once', async () => {
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const pay = await lateCaptureAfterFailure('p65-late-02', 'evt_p65_b');
    const id = (await h.req('POST', `/v1/payments/${pay.id}/recon-cases`, { as: U.operator })).json.id;
    const ev = (source: string, providerStatus: string, as = U.operator) => h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as, body: { source, providerStatus, providerRef: pay.provider_ref, amountMinor: 3_000, currency: pay.currency, documentRef: `${source} (sandbox)` } });
    expect((await ev('signed_webhook', 'captured')).status).toBe(201);
    const r1 = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'The webhook says captured' } });
    expect(r1.status).toBe(409);
    expect(r1.json.error.message).toMatch(/independent/);
    expect((await ev('provider_settlement_report', 'captured')).status).toBe(201);
    // Four eyes still applies.
    expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: U.operator, body: { resolution: 'capture_confirmed', note: 'Settlement report shows the capture' } })).status).toBe(403);
    const ok = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Settlement report shows the capture' } });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ paymentStatus: 'captured', correction: { from: 'failed', to: 'captured' } });
    expect(ok.json.receipt).toMatch(/^R-/);
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(before + 3_000);
    expect((await sys(`SELECT count(*)::int n FROM ledger_entries WHERE payment_id=$1`, [pay.id]))[0].n).toBe(1);
    // The original record is preserved: the failure and the correction are both in the audit trail.
    const acts = (await sys(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [pay.id])).map((x: any) => x.action);
    expect(acts).toEqual(expect.arrayContaining(['payment.failed', 'payment.contradiction', 'payment.correction.late_capture']));
    // No second credit: a repeated webhook is a duplicate; a new case cannot be opened; the status is final.
    expect((await hook({ id: 'evt_p65_b-cap', type: 'payment.captured', providerRef: pay.provider_ref, amountMinor: 3_000, currency: pay.currency, occurredAt: h.deps.now().toISOString() })).json.outcome).toBe('duplicate');
    expect((await h.req('POST', `/v1/payments/${pay.id}/recon-cases`, { as: U.operator })).status).toBe(409);
    expect((await h.req('GET', `/v1/payments/${pay.id}/status`, { as: U.driver })).json.status).toBe('captured');
    expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(before + 3_000);
  });

  it('"not found" does not settle a contradiction; an explicit provider decline closes it and the payment stays failed', async () => {
    const pay = await lateCaptureAfterFailure('p65-late-03', 'evt_p65_c');
    const id = (await h.req('POST', `/v1/payments/${pay.id}/recon-cases`, { as: U.operator })).json.id;
    const ev = (providerStatus: string) => h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_portal_record', providerStatus, documentRef: 'portal (sandbox)' } });
    await ev('not_found');
    const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Portal search found nothing' } });
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/not found/i);
    // Conflicting evidence (a capture webhook exists) means escalation; the provider's explicit decline then decides.
    await h.req('POST', `/v1/payments/recon-cases/${id}/escalate`, { as: U.operator, body: { reason: 'Signed capture exists but the portal shows nothing' } });
    await ev('declined');
    const ok = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Provider confirms the capture event was voided' } });
    expect(ok.status).toBe(200);
    expect((await sys('SELECT status, receipt_number FROM payments WHERE id=$1', [pay.id]))[0]).toEqual({ status: 'failed', receipt_number: null });
    expect((await h.req('GET', `/v1/payments/${pay.id}/status`, { as: U.driver })).json.status).toBe('failed');
    expect((await h.req('GET', '/v1/payments/unconfirmed?tenantId=ten_public', { as: U.operator })).json.data.some((x: any) => x.paymentId === pay.id)).toBe(false);
  });

  it('the provider-generated discrepancy is attributed to the system, not to a person', async () => {
    const s = await unconfirmedSession('p65-attrib');
    await sys(`UPDATE payments SET provider_ref='SBX-P65-ATTR' WHERE id=$1`, [s.paymentId]);
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'declined', documentRef: 'settlement (sandbox)' } });
    await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Declined in settlement' } });
    await hook({ id: 'evt_p65_attr', type: 'payment.captured', providerRef: 'SBX-P65-ATTR', amountMinor: Number(pay.amount_minor), currency: pay.currency, occurredAt: h.deps.now().toISOString() });
    const last = (await sys(`SELECT actor_user_id, actor_system FROM payment_recon_events WHERE case_id=$1 ORDER BY id DESC LIMIT 1`, [id]))[0];
    expect(last).toEqual({ actor_user_id: null, actor_system: 'webhook:pay.sandbox:evt_p65_attr' });
    const ev = (await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator })).json.events.at(-1);
    expect(ev).toMatchObject({ kind: 'discrepancy', actorIsYou: false, actor: 'system: webhook:pay.sandbox:evt_p65_attr' });
  });
});

describe('Phase 6.6: a disputed capture reads "under review" everywhere, and has no receipt until settled', () => {
  const hook = (event: Record<string, unknown>) => h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'content-type': 'application/json',
    'x-tropos-signature': signWebhook('dev-only-webhook-secret-change-me-0000', JSON.stringify(event), h.deps.now()) }, body: event });
  it('session detail, session list, support case and receipt agree; settling restores them', async () => {
    const s = await unconfirmedSession('p66-session-review');
    await sys(`UPDATE payments SET provider_ref='SBX-P66-1' WHERE id=$1`, [s.paymentId]);
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const k1 = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${k1}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'declined', documentRef: 'settlement (sandbox)' } });
    await h.req('POST', `/v1/payments/recon-cases/${k1}/resolve`, { as: FIN, body: { resolution: 'not_captured_confirmed', note: 'Declined in settlement' } });
    expect((await h.req('GET', `/v1/sessions/${s.sessionId}`, { as: U.driver })).json.paymentStatus).toBe('failed');
    await hook({ id: 'evt_p66_s1', type: 'payment.captured', providerRef: 'SBX-P66-1', amountMinor: Number(pay.amount_minor), currency: pay.currency, occurredAt: h.deps.now().toISOString() });
    // Every view of the session says "under review" — never a definitive "failed".
    expect((await h.req('GET', `/v1/sessions/${s.sessionId}`, { as: U.driver })).json.paymentStatus).toBe('under_review');
    const mine = (await h.req('GET', '/v1/sessions?scope=mine&limit=50', { as: U.driver })).json.data.find((x: any) => x.id === s.sessionId);
    expect(mine.paymentStatus).toBe('under_review');
    const ops = (await h.req('GET', '/v1/sessions?scope=tenant&limit=200', { as: U.operator })).json.data.find((x: any) => x.id === s.sessionId);
    expect(ops.paymentStatus).toBe('under_review');
    // No receipt for an unverified capture.
    const rc = await h.req('GET', `/v1/sessions/${s.sessionId}/receipt`, { as: U.driver });
    expect(rc.status).toBe(409);
    expect(rc.json.error.message).toMatch(/under review|confirmed/);
    // Settled through an exception case: captured, receipt available, no longer under review.
    const k2 = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
    await h.req('POST', `/v1/payments/recon-cases/${k2}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'captured', providerRef: 'SBX-P66-1', amountMinor: Number(pay.amount_minor), currency: pay.currency, documentRef: 'corrected settlement (sandbox)' } });
    expect((await h.req('POST', `/v1/payments/recon-cases/${k2}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Corrected settlement shows the capture' } })).status).toBe(200);
    expect((await h.req('GET', `/v1/sessions/${s.sessionId}`, { as: U.driver })).json.paymentStatus).toBe('captured');
    expect((await h.req('GET', `/v1/sessions/${s.sessionId}/receipt`, { as: U.driver })).status).toBe(200);
  });
  it('a failed payment without a receipt number has no receipt either', async () => {
    const s = await unconfirmedSession('p66-no-receipt');
    expect((await h.req('GET', `/v1/sessions/${s.sessionId}/receipt`, { as: U.driver })).status).toBe(409);   // still authorised: unconfirmed
  });
});

describe('Phase 6.6: provider lookups that return several records', () => {
  it('records that disagree (status, amount, currency or reference) are a conflict: recorded, never settled on the first match', async () => {
    const s = await unconfirmedSession('p66-lookup-conflict');
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const orig = h.deps.payments.lookup!.bind(h.deps.payments);
    // Our two references find two provider records: one captured, one declined.
    h.deps.payments.lookup = async (ref: string) => ({ found: true, status: ref === s.paymentId ? 'captured' : 'declined', providerRef: `SBX-${ref.slice(-6)}`,
      amountMinor: Number(pay.amount_minor), currency: pay.currency, recordedAt: h.deps.now().toISOString() });
    try {
      const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
      const lk = await h.req('POST', `/v1/payments/recon-cases/${id}/lookup`, { as: U.operator });
      expect(lk.status).toBe(200);
      expect(lk.json.conflict).toBe(true);
      expect(lk.json.discrepancy.join(' ')).toMatch(/provider records disagree/);
      // Neither outcome can be applied on that lookup.
      for (const resolution of ['capture_confirmed', 'not_captured_confirmed']) {
        const r = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution, note: 'Lookup result shows the outcome' } });
        expect(r.status, resolution).toBe(409);
      }
      expect((await sys('SELECT status, receipt_number FROM payments WHERE id=$1', [s.paymentId]))[0]).toEqual({ status: 'authorised', receipt_number: null });
      const ev = (await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator })).json.events;
      expect(ev.some((e: any) => e.kind === 'discrepancy')).toBe(true);
      expect(JSON.stringify(ev)).toMatch(/captured/);
      expect(JSON.stringify(ev)).toMatch(/declined/);           // both records retained in the history
    } finally { h.deps.payments.lookup = orig; }
  });

  it('two records that agree are one finding (no false conflict)', async () => {
    const s = await unconfirmedSession('p66-lookup-agree');
    const pay = (await sys('SELECT amount_minor, currency FROM payments WHERE id=$1', [s.paymentId]))[0];
    const orig = h.deps.payments.lookup!.bind(h.deps.payments);
    h.deps.payments.lookup = async () => ({ found: true, status: 'captured', providerRef: 'SBX-SAME', amountMinor: Number(pay.amount_minor), currency: pay.currency, recordedAt: h.deps.now().toISOString() });
    try {
      const id = (await h.req('POST', `/v1/payments/${s.paymentId}/recon-cases`, { as: U.operator })).json.id;
      const lk = await h.req('POST', `/v1/payments/recon-cases/${id}/lookup`, { as: U.operator });
      expect(lk.json).toMatchObject({ conflict: false, discrepancy: [] });
      expect((await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Both references show the same capture' } })).status).toBe(200);
    } finally { h.deps.payments.lookup = orig; }
  });
});
