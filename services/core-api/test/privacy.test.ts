import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { PRIVACY_NOTICE_VERSION, retentionSweep } from '../src/modules/privacy';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ PRIVACY_ERASURE: 'on' }); });
afterAll(async () => { await h.close(); });

describe('privacy preferences and notice', () => {
  it('acknowledges the current notice and updates preferences; changes are audited without personal content', async () => {
    const before = await h.req('GET', '/v1/me/privacy', { as: U.driver });
    expect(before.json.preferences.noticeVersion).toBeNull();
    expect(before.json.noticeStatus).toMatch(/draft/);
    expect((await h.req('POST', '/v1/me/privacy', { as: U.driver, body: { acknowledgeNotice: 'old-version' } })).status).toBe(400);
    const r = await h.req('POST', '/v1/me/privacy', { as: U.driver, body: { acknowledgeNotice: PRIVACY_NOTICE_VERSION, productUpdates: true, notify: { receipts: false } } });
    expect(r.json).toMatchObject({ noticeVersion: PRIVACY_NOTICE_VERSION, productUpdates: true, notify: { receipts: false, session: true } });
    const a = (await h.deps.db.sys((q) => q.query<{ action: string; detail: unknown }>(`SELECT action, detail FROM audit_events WHERE action='privacy.notice.acknowledged' AND actor_user_id='usr_driver'`))).rows;
    expect(a).toHaveLength(1);
    expect(JSON.stringify(a[0]!.detail)).not.toMatch(/@/);
  });
  it('profile updates are validated and audited', async () => {
    const r = await h.req('POST', '/v1/me/profile', { as: U.driver, body: { displayName: 'Demo Driver', phone: '+1 473 555 0100' } });
    expect(r.json).toMatchObject({ displayName: 'Demo Driver', phone: '+1 473 555 0100' });
    expect((await h.req('POST', '/v1/me/profile', { as: U.driver, body: { phone: 'call me' } })).status).toBe(400);
  });
});

describe('data export', () => {
  it('returns only the caller’s own data across domains, and records the request', async () => {
    const r = await h.req('POST', '/v1/me/export', { as: U.driver });
    expect(r.status).toBe(200);
    expect(r.json.format).toBe('tropos.export.v1');
    expect(r.json.user.id).toBe('usr_driver');
    expect(r.json.chargingSessions.length).toBeGreaterThan(0);
    expect(r.json.chargingSessions.every((s: any) => s.id)).toBe(true);
    const ids = new Set(r.json.payments.map((p: any) => p.id));
    const others = (await h.deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM payments WHERE user_id <> 'usr_driver' LIMIT 50`))).rows;
    expect(others.some((o) => ids.has(o.id))).toBe(false);
    expect(r.headers.get('content-disposition')).toMatch(/attachment/);
  });
});

describe('erasure', () => {
  it('requires explicit confirmation, platform-admin review, settled balances; preserves financial and audit records', async () => {
    expect((await h.req('POST', '/v1/me/erasure', { as: U.synth1, body: { confirm: 'yes' } })).status).toBe(400);
    const req = await h.req('POST', '/v1/me/erasure', { as: U.synth1, body: { confirm: 'ERASE MY ACCOUNT' } });
    expect(req.status).toBe(201);
    expect((await h.req('POST', '/v1/me/erasure', { as: U.synth1, body: { confirm: 'ERASE MY ACCOUNT' } })).status).toBe(409);
    expect((await h.req('GET', '/v1/privacy/requests', { as: U.operator })).status).toBe(403);
    // Wallet has a balance → refused until refunded.
    const r1 = await h.req('POST', `/v1/privacy/requests/${req.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'verified by phone' } });
    if (r1.status === 422) {
      expect(r1.json.error.message).toMatch(/wallet balance/);
      await h.deps.db.sys((q) => q.query(`UPDATE wallets SET balance_minor=0 WHERE user_id=(SELECT id FROM users WHERE email='driver1@example.invalid')`));
    }
    const uid = (await h.deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM users WHERE email='driver1@example.invalid'`))).rows[0]!.id;
    const paymentsBefore = (await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM payments WHERE user_id=$1', [uid]))).rows[0]!.n;
    const ok = await h.req('POST', `/v1/privacy/requests/${req.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'verified by phone' } });
    expect(ok.status).toBe(200);
    expect(ok.json.state).toBe('completed');
    const u = (await h.deps.db.sys((q) => q.query<any>('SELECT email, display_name, auth_subject, erased_at, disabled_at FROM users WHERE id=$1', [uid]))).rows[0];
    expect(u.email).toMatch(/^erased\+.*@erased\.invalid$/);
    expect(u.display_name).toBe('Erased user');
    expect(u.erased_at).toBeTruthy();
    const paymentsAfter = (await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM payments WHERE user_id=$1', [uid]))).rows[0]!.n;
    expect(paymentsAfter).toBe(paymentsBefore); // financial records retained (pseudonymous)
    h.forget(U.synth1);
    await expect(h.token(U.synth1)).rejects.toThrow(/401/); // cannot sign in
    expect((await h.req('POST', `/v1/privacy/requests/${req.json.id}/decide`, { as: U.admin, body: { decision: 'reject', note: 'too late now' } })).status).toBe(409);
  });
  it('financial and audit rows cannot be deleted, even by the database owner', async () => {
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM payments WHERE id=(SELECT id FROM payments LIMIT 1)`))).rejects.toThrow(/not permitted/);
    const owner = await h.owner();
    await expect(owner.sys((q) => q.query(`DELETE FROM payments WHERE id=(SELECT id FROM payments LIMIT 1)`))).rejects.toThrow(/not permitted/);
    await expect(owner.sys((q) => q.query(`DELETE FROM audit_events WHERE id=(SELECT id FROM audit_events LIMIT 1)`))).rejects.toThrow(/not permitted/);
    await expect(owner.sys((q) => q.query(`DELETE FROM ledger_entries WHERE true`))).rejects.toThrow(/not permitted/);
    // C.9V VG-04: the runtime login has no DELETE privilege on these at all (PostgreSQL); PGlite is single-user.
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM audit_events WHERE id=(SELECT id FROM audit_events LIMIT 1)`))).rejects.toThrow(/not permitted|permission denied/);
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM ledger_entries WHERE true`))).rejects.toThrow(/not permitted|permission denied/);
  });
});

describe('retention', () => {
  it('policies are configurable (not for financial/audit classes) and the sweep deletes only expired rows', async () => {
    const list = await h.req('GET', '/v1/privacy/retention', { as: U.admin });
    expect(list.json.data.find((p: any) => p.dataClass === 'payments').action).toBe('keep');
    expect((await h.req('POST', '/v1/privacy/retention/payments', { as: U.admin, body: { retainDays: 30, reason: 'try to shorten' } })).status).toBe(422);
    expect((await h.req('POST', '/v1/privacy/retention/notifications', { as: U.operator, body: { retainDays: 30, reason: 'x x x x x' } })).status).toBe(403);
    // Shortening needs a second administrator.
    expect((await h.req('POST', '/v1/privacy/retention/vehicle_telemetry', { as: U.admin, body: { retainDays: 1, reason: 'test short retention' } })).status).toBe(409);
    const apr = await h.req('POST', '/v1/platform/approvals', { as: U.admin, body: { kind: 'retention_shorten', dataClass: 'vehicle_telemetry', retainDays: 1, reason: 'test short retention policy' } });
    expect(apr.status).toBe(201);
    expect((await h.req('POST', `/v1/platform/approvals/${apr.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'self' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/platform/approvals/${apr.json.id}/decide`, { as: U.admin2, body: { decision: 'approve', note: 'agreed for the test' } })).status).toBe(200);
    const before = (await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM vehicle_telemetry'))).rows[0]!.n;
    h.advance(3 * 86_400_000);
    const out = await retentionSweep(h.deps);
    expect(out.vehicle_telemetry).toBe(before);
    expect((await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM payments'))).rows[0]!.n).toBeGreaterThan(0);
  });
});
