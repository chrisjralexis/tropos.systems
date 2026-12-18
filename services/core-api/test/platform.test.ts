import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { sealAudit, verifyAuditChain } from '../src/services/security';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const requestAccess = (tenantId: string, permissions: string[], durationMinutes = 60, as = U.admin) =>
  h.req('POST', '/v1/platform/approvals', { as, body: { kind: 'support_access', tenantId, permissions, durationMinutes, reason: 'Customer ticket: investigate missing telemetry' } });

describe('platform administrators have least privilege', () => {
  it('see organisations, counts and health — but no customer records without a grant', async () => {
    const o = await h.req('GET', '/v1/platform/overview', { as: U.admin });
    expect(o.status).toBe(200);
    const harbour = o.json.tenants.find((t: any) => t.id === 'ten_harbour');
    expect(harbour.counts.energySites).toBe(1);
    expect(JSON.stringify(o.json)).not.toMatch(/generation_kwh|amount_minor|@example\.invalid/);
    // Customer data is not reachable by role alone.
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold', { as: U.admin })).status).toBeGreaterThanOrEqual(403);
    expect((await h.req('GET', '/v1/reports/host-statement', { as: U.admin })).status).toBe(403);
    const sessions = await h.req('GET', '/v1/sessions?scope=tenant', { as: U.admin });
    expect(sessions.status === 403 || sessions.json.data.length === 0).toBe(true);
    const pays = await h.req('GET', '/v1/payments', { as: U.admin });
    expect(pays.status === 403 || pays.json.data.length === 0).toBe(true);
    // Non-admins cannot use the platform console.
    expect((await h.req('GET', '/v1/platform/overview', { as: U.operator })).status).toBe(403);
  });

  it('cannot invite themselves or join a customer organisation', async () => {
    expect((await h.req('POST', '/v1/invitations', { as: U.admin, body: { tenantId: 'ten_harbour', email: 'admin@example.invalid', role: 'energy_owner' } })).status).toBe(403);
    const inv = await h.req('POST', '/v1/invitations', { as: U.admin, body: { tenantId: 'ten_harbour', email: 'admin2@example.invalid', role: 'energy_owner' } });
    expect(inv.status).toBe(201);
    const acc = await h.req('POST', '/v1/invitations/accept', { as: U.admin2, body: { token: inv.json.token, displayName: 'Second Admin' } });
    expect(acc.status).toBe(403);
  });
});

describe('support access needs a second person and expires', () => {
  it('a second platform admin approves a scoped, time-limited grant; access ends when it expires', async () => {
    const r = await requestAccess('ten_harbour', ['energy.read'], 30);
    expect(r.status).toBe(201);
    expect((await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'self' } })).status).toBe(403);
    const ok = await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.admin2, body: { decision: 'approve', note: 'ticket verified' } });
    expect(ok.status).toBe(200);
    expect(ok.json.grantId).toMatch(/^sag_/);
    // Scoped: this organisation and this permission only.
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold', { as: U.admin })).status).toBe(200);
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.admin })).status).toBeGreaterThanOrEqual(403);
    expect((await h.req('POST', '/v1/work-orders', { as: U.admin, body: { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'No write access' } })).status).toBeGreaterThanOrEqual(403);
    // Double decision refused.
    expect((await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.admin2, body: { decision: 'reject', note: 'again' } })).status).toBe(409);
    // Expiry.
    h.advance(31 * 60_000);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold', { as: U.admin })).status).toBeGreaterThanOrEqual(403);
    const audit = (await h.deps.db.sys((q) => q.query<any>(`SELECT action FROM audit_events WHERE target_id=$1 OR target_id=$2`, [r.json.id, ok.json.grantId]))).rows.map((x: any) => x.action);
    expect(audit).toEqual(expect.arrayContaining(['platform.approval.requested.support_access', 'platform.approval.approved.support_access', 'platform.support_access.granted']));
  });

  it('the customer organisation\'s own admin can approve or revoke; other organisations cannot', async () => {
    const r = await requestAccess('ten_gog', ['vehicles.read'], 60);
    expect((await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.operator, body: { decision: 'approve', note: 'not mine' } })).status).toBe(404);
    const list = await h.req('GET', '/v1/platform/approvals', { as: U.orgAdmin });
    expect(list.json.data.some((a: any) => a.id === r.json.id)).toBe(true);
    const ok = await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.orgAdmin, body: { decision: 'approve', note: 'we asked for support' } });
    expect(ok.status).toBe(200);
    expect((await h.req('GET', '/v1/fleet/readiness', { as: U.admin })).json.data.length).toBeGreaterThan(0);
    expect((await h.req('POST', `/v1/platform/access-grants/${ok.json.grantId}/revoke`, { as: U.orgAdmin })).json.revoked).toBe(true);
    const after = await h.req('GET', '/v1/fleet/readiness', { as: U.admin });
    expect(after.status === 403 || after.json.data.length === 0).toBe(true);
  });

  it('the database itself refuses a self-approved request', async () => {
    await expect(h.deps.db.sys((q) => q.query(`INSERT INTO approval_requests (id,kind,payload,reason,requested_by,requested_at,expires_at,state,decided_by) VALUES ('apr_x','tenant_suspend','{}','self approval attempt','usr_admin',now(),now()+interval '1 day','approved','usr_admin')`))).rejects.toThrow();
  });
});

describe('organisation suspension and account suspension', () => {
  it('suspending an organisation (two people) cuts its members off; reactivation restores access', async () => {
    expect((await h.req('GET', '/v1/fleet/readiness', { as: U.fleetMgr })).json.data.length).toBeGreaterThan(0);
    const s = await h.req('POST', '/v1/platform/approvals', { as: U.admin, body: { kind: 'tenant_suspend', tenantId: 'ten_gog', reason: 'Non-payment under the beta agreement (test)' } });
    await h.req('POST', `/v1/platform/approvals/${s.json.id}/decide`, { as: U.admin2, body: { decision: 'approve', note: 'confirmed' } });
    h.forget(U.fleetMgr);
    const cut = await h.req('GET', '/v1/fleet/readiness', { as: U.fleetMgr });
    expect(cut.status === 403 || cut.json.data.length === 0).toBe(true);
    const r = await h.req('POST', '/v1/platform/approvals', { as: U.admin2, body: { kind: 'tenant_reactivate', tenantId: 'ten_gog', reason: 'Payment received, restoring service' } });
    const d = await h.req('POST', `/v1/platform/approvals/${r.json.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'payment confirmed' } });
    expect(d.status).toBe(200);
    h.forget(U.fleetMgr);
    expect((await h.req('GET', '/v1/fleet/readiness', { as: U.fleetMgr })).json.data.length).toBeGreaterThan(0);
  });

  it('a compromised account is suspended immediately and its tokens stop working', async () => {
    expect((await h.req('GET', '/v1/me', { as: U.synth1 })).status).toBe(200);
    expect((await h.req('POST', '/v1/platform/users/usr_admin/suspend', { as: U.admin, body: { reason: 'testing self suspension' } })).status).toBe(403);
    const userId = (await h.req('GET', '/v1/me', { as: U.synth1 })).json.user.id;
    expect((await h.req('POST', `/v1/platform/users/${userId}/suspend`, { as: U.admin, body: { reason: 'Credential stuffing suspected' } })).status).toBe(200);
    expect((await h.req('GET', '/v1/me', { as: U.synth1 })).status).toBe(401);
    const ev = await h.req('GET', '/v1/platform/security-events?severity=high', { as: U.admin });
    expect(ev.json.data.some((e: any) => e.kind === 'admin.user_suspended' && e.userId === userId)).toBe(true);
  });
});

describe('incidents, security events and audit integrity', () => {
  it('records incidents with a timeline; S1/S2 alert', async () => {
    const i = await h.req('POST', '/v1/platform/incidents', { as: U.admin, body: { severity: 'S2', title: 'Payment webhook failures', note: 'Provider sandbox returning 500s' } });
    expect(i.status).toBe(201);
    await h.req('POST', `/v1/platform/incidents/${i.json.id}/update`, { as: U.admin2, body: { status: 'resolved', note: 'Provider fixed; reconciliation balanced' } });
    const l = (await h.req('GET', '/v1/platform/incidents', { as: U.admin })).json.data.find((x: any) => x.id === i.json.id);
    expect(l.status).toBe('resolved');
    expect(l.timeline.map((e: any) => e.kind)).toEqual(['note', 'status', 'note']);
    expect(((h.deps.alerts as any).sent as any[]).some((a) => a.key === `incident.${i.json.id}`)).toBe(true);
  });

  it('seals the audit log and detects tampering with a sealed row', async () => {
    const s = await sealAudit(h.deps, 0);
    expect(s.sealed).toBeGreaterThan(0);
    expect((await verifyAuditChain(h.deps)).ok).toBe(true);
    expect((await h.req('GET', '/v1/platform/audit/verify', { as: U.admin })).json.ok).toBe(true);
    const victim = (await h.deps.db.sys((q) => q.query<any>('SELECT id FROM audit_events ORDER BY id LIMIT 1'))).rows[0].id;
    // C.9V VG-04: the runtime login cannot rewrite audit rows at all; an attacker with the OWNER's credentials can, and is detected.
    if (process.env.TEST_DATABASE_URL) await expect(h.deps.db.sys((q) => q.query(`UPDATE audit_events SET action='tampered' WHERE id=$1`, [victim]))).rejects.toThrow(/permission denied/);
    await (await h.owner()).sys((q) => q.query(`UPDATE audit_events SET action='tampered' WHERE id=$1`, [victim]));
    const v = await verifyAuditChain(h.deps);
    expect(v).toMatchObject({ ok: false, reason: 'sealed rows were modified' });
    expect((await h.req('GET', '/v1/platform/audit/verify', { as: U.admin })).json.ok).toBe(false);
    expect(((h.deps.alerts as any).sent as any[]).some((a) => a.key === 'audit.chain.broken')).toBe(true);
  });

  it('records rejected webhook signatures as security events', async () => {
    await h.req('POST', '/v1/payments/webhooks/pay.sandbox', { body: { id: 'evt_bad', type: 'payment.captured', providerRef: 'x', amountMinor: 1, currency: 'XCD', occurredAt: new Date().toISOString() } });
    const ev = await h.req('GET', '/v1/platform/security-events', { as: U.admin });
    expect(ev.json.data.some((e: any) => e.kind === 'webhook.signature_invalid')).toBe(true);
    expect(JSON.stringify(ev.json)).not.toMatch(/127\.0\.0\.1|::1/); // client addresses are hashed
  });
});
