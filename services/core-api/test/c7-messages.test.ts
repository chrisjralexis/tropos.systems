// Phase C.7.3: transactional messages (outbox, secrets at rest, idempotency, retries, rate limits, redaction,
// administrator visibility). The `log` provider records metadata only; in test it keeps rendered messages in memory.
// Nothing is sent anywhere. Synthetic people only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { deliverMessage, openSecret, redactError, render, sealSecret, type MessageProvider } from '../src/services/messages';
import { jobHandlers } from '../src/services/handlers';
import { loadConfig } from '../src/config';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const outbox = () => h.deps.mail.outbox!;
const runJobs = () => h.deps.jobs.runDue(jobHandlers(h.deps), 50);
const tinvite = (email: string, role = 'viewer') => h.req('POST', '/v1/transition/admin/jurisdictions/GD/invitations', { as: U.admin, body: { email, agencyId: 'tag_gd_utility', role } });

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('C.7.3 transactional messages', () => {
  it('an institutional invitation is queued with its job in the same transaction; the token is stored only as ciphertext', async () => {
    const r = await tinvite('c7.msg.one@example.invalid');
    expect(r.status).toBe(201);
    expect(r.json.delivery).toBe('queued');
    const [m] = await sys(`SELECT * FROM outbound_messages WHERE subject_id=$1`, [r.json.id]);
    expect(m).toMatchObject({ template: 'invitation.transition', state: 'queued', channel: 'email', jurisdiction: 'GD' });
    expect(m.secret_ciphertext).toMatch(/^v1\./);
    expect(m.secret_ciphertext).not.toContain(r.json.token);
    expect(JSON.stringify(m.params)).not.toContain(r.json.token);
    const [job] = await sys(`SELECT payload FROM jobs WHERE dedupe_key=$1`, [`msg:${m.id}`]);
    expect(job.payload).toEqual({ messageId: m.id }); // the job carries only the id
    expect(JSON.stringify(await sys(`SELECT * FROM jobs`))).not.toContain(r.json.token);
    expect(JSON.stringify(await sys(`SELECT detail FROM audit_events`))).not.toContain(r.json.token);
  });

  it('delivery renders the branded template with a working link, then erases the secret', async () => {
    const before = outbox().length;
    await runJobs();
    const sent = outbox().slice(before);
    expect(sent).toHaveLength(1);
    const mail = sent[0]!;
    expect(mail.to).toBe('c7.msg.one@example.invalid');
    expect(mail.subject).toMatch(/Tropos Transition/);
    expect(mail.html).toContain('Tropos Systems');
    const token = mail.text.match(/\?invite=([\w-]+)/)![1]!;
    // The link in the e-mail accepts the invitation (development acceptance here).
    const acc = await h.req('POST', '/v1/transition/invitations/accept', { body: { token, displayName: 'SYNTHETIC e-mail invitee' } });
    expect(acc.status, JSON.stringify(acc.json)).toBe(201);
    const [m] = await sys(`SELECT state, secret_ciphertext, provider, provider_message_id, sent_at FROM outbound_messages WHERE template='invitation.transition' AND recipient='c7.msg.one@example.invalid'`);
    expect(m).toMatchObject({ state: 'sent', secret_ciphertext: null, provider: 'log' });
    expect(m.provider_message_id).toMatch(/^log_/);
  });

  it('idempotent: a repeated job, or a second delivery attempt, sends nothing more', async () => {
    const [m] = await sys(`SELECT id FROM outbound_messages WHERE recipient='c7.msg.one@example.invalid'`);
    const before = outbox().length;
    expect(await deliverMessage(h.deps, m.id)).toBe('sent');
    expect(outbox().length).toBe(before);
  });

  it('HTML templates escape every value', () => {
    const r = render(h.deps.cfg, 'invitation.transition', { jurisdictionName: '<script>alert(1)</script>', role: 'viewer"><img>', agencyName: 'A&B', expiresAt: '2026-12-31T00:00:00Z' }, 'tok_abcdefghijklmnopqrstuvwxyz');
    expect(r.html).not.toContain('<script>');
    expect(r.html).toContain('&lt;script&gt;');
    expect(r.html).not.toContain('"><img>');
  });

  it('a failing provider is retried with backoff, then marked failed after 5 attempts; the secret is erased and the error redacted', async () => {
    const real = h.deps.mail;
    let calls = 0;
    const failing: MessageProvider = { name: 'smtp-test', idempotent: false, async send(m) { calls++; throw new Error(`550 mailbox ${m.to} unavailable for https://x.example.invalid/?invite=AAAAAAAAAAAAAAAAAAAAAAAAAAAA`); } };
    h.deps.mail = failing;
    try {
      const r = await tinvite('c7.msg.fail@example.invalid');
      const id = (await sys(`SELECT id FROM outbound_messages WHERE subject_id=$1`, [r.json.id]))[0].id;
      for (let i = 0; i < 6; i++) { await runJobs(); h.advance(7 * 3600_000 / 7); }
      expect(calls).toBe(5);
      const [m] = await sys(`SELECT state, secret_ciphertext, last_error, attempts FROM outbound_messages WHERE id=$1`, [id]);
      expect(m).toMatchObject({ state: 'failed', secret_ciphertext: null, attempts: 5 });
      expect(m.last_error).not.toMatch(/c7\.msg\.fail|https?:|AAAAAAAA/);
      expect(m.last_error).toContain('[address]');
    } finally { h.deps.mail = real; }
  });

  it('a secret that expires before delivery is never sent; renewal cancels the queued message of the old link', async () => {
    const r = await tinvite('c7.msg.slow@example.invalid');
    const renewed = await h.req('POST', `/v1/transition/admin/invitations/${r.json.id}/renew`, { as: U.admin, body: {} });
    expect(renewed.status).toBe(201);
    const rows = await sys(`SELECT subject_id, state, secret_ciphertext FROM outbound_messages WHERE recipient='c7.msg.slow@example.invalid' ORDER BY created_at`);
    expect(rows.map((x) => x.state)).toEqual(['cancelled', 'queued']);
    expect(rows[0].secret_ciphertext).toBeNull();
    h.advance(8 * 86_400_000); // past the new link's expiry, before any worker ran
    const before = outbox().length;
    await runJobs();
    expect(outbox().length).toBe(before);
    expect((await sys(`SELECT state, secret_ciphertext, last_error FROM outbound_messages WHERE subject_id=$1`, [renewed.json.id]))[0]).toMatchObject({ state: 'failed', secret_ciphertext: null, last_error: expect.stringMatching(/expired/) });
  });

  it('rate limits: more than 5 messages to one address in an hour are recorded as rate_limited, with no secret kept', async () => {
    const roles = ['viewer', 'contributor', 'reviewer', 'publisher'];
    // The same address in other jurisdictions/roles: up to the per-recipient limit (5 per hour by default).
    const states: string[] = [];
    for (const role of roles) states.push((await tinvite('c7.msg.busy@example.invalid', role)).json.delivery);
    const id = (await sys(`SELECT id FROM transition_invitations WHERE email='c7.msg.busy@example.invalid' AND role='viewer'`))[0].id;
    for (let i = 0; i < 3; i++) {
      const rn = await h.req('POST', `/v1/transition/admin/invitations/${(await sys(`SELECT id FROM transition_invitations WHERE email='c7.msg.busy@example.invalid' AND role='viewer' AND superseded_at IS NULL`))[0].id}/renew`, { as: U.admin, body: {} });
      states.push(rn.json.delivery);
    }
    expect(states.slice(0, 5)).toEqual(['queued', 'queued', 'queued', 'queued', 'queued']);
    expect(states.slice(5)).toEqual(['rate_limited', 'rate_limited']);
    const limited = await sys(`SELECT secret_ciphertext, last_error FROM outbound_messages WHERE state='rate_limited'`);
    expect(limited.every((x) => x.secret_ciphertext === null)).toBe(true);
    expect(limited[0].last_error).toMatch(/this recipient/);
    expect(id).toBeTruthy();
  });

  it('C.11B: the first administrator of a new organisation gets the link too, and only the link that works', async () => {
    const r = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: 'ten_c11b_first', name: 'SYNTHETIC First Customer', kind: 'energy_client', planId: 'energy_per_site', products: ['energy'], adminEmail: 'c11b.first@example.invalid' } });
    expect(r.status).toBe(201); expect(r.json.adminInvitation.delivery).toBe('queued');
    await runJobs();
    const mail = outbox().filter((m) => m.to === 'c11b.first@example.invalid'); expect(mail).toHaveLength(1);
    expect(mail[0]!.text).toContain(r.json.adminInvitation.token); expect(mail[0]!.text).toContain('SYNTHETIC First Customer');
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: r.json.adminInvitation.token, displayName: 'SYNTHETIC administrator' } })).status).toBeLessThan(300);
    expect((await sys(`SELECT secret_ciphertext, state FROM outbound_messages WHERE subject_id=$1`, [r.json.adminInvitation.id]))[0]).toEqual({ secret_ciphertext: null, state: 'sent' });
  });

  it('administrators see delivery state (redacted recipients, no bodies or secrets); others cannot', async () => {
    const r = await h.req('GET', '/v1/platform/messages', { as: U.admin });
    expect(r.status).toBe(200);
    expect(r.json.provider).toBe('log');
    const text = JSON.stringify(r.json);
    expect(text).not.toMatch(/c7\.msg\.one@|invite=|v1\.[A-Za-z0-9_-]{10,}\./);
    expect(r.json.data.find((x: any) => x.recipient === 'c***@example.invalid')).toBeTruthy();
    expect(r.json.counts.sent).toBeGreaterThanOrEqual(1);
    for (const who of [U.orgAdmin, U.operator, 'transition.publisher@example.invalid']) expect((await h.req('GET', '/v1/platform/messages', { as: who })).status).toBe(403);
    const list = (await h.req('GET', '/v1/transition/admin/jurisdictions/GD/invitations', { as: U.admin })).json.data;
    expect(list.find((x: any) => x.email === 'c7.msg.one@example.invalid').delivery).toMatchObject({ state: 'sent' });
    // Cancel a queued message: its secret is erased.
    const q = await sys(`SELECT id FROM outbound_messages WHERE state='queued' LIMIT 1`);
    if (q[0]) {
      expect((await h.req('POST', `/v1/platform/messages/${q[0].id}/cancel`, { as: U.admin, body: {} })).status).toBe(200);
      expect((await sys(`SELECT state, secret_ciphertext FROM outbound_messages WHERE id=$1`, [q[0].id]))[0]).toEqual({ state: 'cancelled', secret_ciphertext: null });
      expect((await h.req('POST', `/v1/platform/messages/${q[0].id}/cancel`, { as: U.admin, body: {} })).status).toBe(409);
    }
  });

  it('organisation invitations are e-mailed too (Operations link); a dry run or a refused invitation queues nothing', async () => {
    const r = await h.req('POST', '/v1/invitations', { as: U.orgAdmin, body: { tenantId: 'ten_gog', email: 'c7.org.invitee@example.invalid', role: 'fleet_driver' } });
    expect(r.status).toBe(201);
    expect(r.json.delivery).toBe('queued');
    const before = outbox().length;
    await runJobs();
    const mail = outbox().slice(before).find((m) => m.to === 'c7.org.invitee@example.invalid')!;
    expect(mail.text).toContain(`${h.deps.cfg.WEB_URL_OPERATIONS}/?invite=`);
    const n = (await sys(`SELECT count(*)::int n FROM outbound_messages`))[0].n;
    expect((await h.req('POST', '/v1/transition/admin/jurisdictions/GD/invitations', { as: U.admin, body: { email: 'c7.dry@example.invalid', agencyId: 'tag_gd_utility', role: 'viewer', dryRun: true } })).status).toBe(200);
    expect((await h.req('POST', '/v1/transition/admin/jurisdictions/GD/invitations', { as: U.admin, body: { email: U.admin2, agencyId: 'tag_gd_utility', role: 'viewer' } })).status).toBe(403);
    expect((await sys(`SELECT count(*)::int n FROM outbound_messages`))[0].n).toBe(n);
  });

  it('operational e-mail notifications are opt-in: none until the person turns them on', async () => {
    const tech = (await sys(`SELECT id, email FROM users WHERE email=$1`, [U.operator]))[0];
    const assign = async () => {
      const wo = (await sys(`SELECT id FROM work_orders WHERE tenant_id IN (SELECT tenant_id FROM memberships WHERE user_id=$1) AND state NOT IN ('closed','cancelled') LIMIT 1`, [tech.id]))[0];
      return wo;
    };
    const { notify } = await import('../src/modules/driver');
    await notify(h.deps, { userId: tech.id, kind: 'system', title: 'Work order assigned to you', body: 'Inspect inverter (synthetic)', email: { product: 'operations' } });
    expect((await sys(`SELECT count(*)::int n FROM outbound_messages WHERE template='notification.operational'`))[0].n).toBe(0);
    expect((await h.req('POST', '/v1/me/privacy', { as: U.operator, body: { notify: { email: true } } })).json.notify.email).toBe(true);
    await notify(h.deps, { userId: tech.id, kind: 'system', title: 'Work order assigned to you', body: 'Inspect inverter (synthetic)', email: { product: 'operations' } });
    const [m] = await sys(`SELECT recipient, params FROM outbound_messages WHERE template='notification.operational'`);
    expect(m.recipient).toBe(tech.email);
    expect(m.params).toMatchObject({ product: 'operations', title: 'Work order assigned to you' });
    void assign;
  });

  it('secrets: tampered or foreign-key ciphertext cannot be opened; errors are redacted', () => {
    const sealed = sealSecret(h.deps.cfg, 'secret-token-value');
    expect(openSecret(h.deps.cfg, sealed)).toBe('secret-token-value');
    expect(openSecret({ SESSION_SECRET: 'z'.repeat(40) }, sealed)).toBeNull();
    expect(openSecret(h.deps.cfg, sealed.slice(0, -2) + 'AA')).toBeNull();
    expect(redactError('to someone@example.invalid via https://a.example.invalid/x?t=1 token ABCDEFGHIJKLMNOPQRSTUVWXYZ012345')).toBe('to [address] via [link] token [redacted]');
  });

  it('configuration: off outside the demo by default; the log provider is refused in staging and production', () => {
    const prod = { TROPOS_ENV: 'production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DEPLOYMENT_PROFILE: 'energy_production' };
    expect(loadConfig(prod as never).MAIL_PROVIDER).toBe('off');
    expect(() => loadConfig({ ...prod, MAIL_PROVIDER: 'log' } as never)).toThrow(/development and test only/);
    expect(loadConfig({ TROPOS_ENV: 'test' } as never).MAIL_PROVIDER).toBe('log');
  });

  it('with no provider configured, messages are marked not_configured (never reported as sent) and the secret is erased', async () => {
    const real = h.deps.mail;
    h.deps.mail = { name: 'off', idempotent: false, async send() { throw new Error('unreachable'); } };
    try {
      const r = await tinvite('c7.msg.off@example.invalid');
      await runJobs();
      expect((await sys(`SELECT state, secret_ciphertext FROM outbound_messages WHERE subject_id=$1`, [r.json.id]))[0]).toEqual({ state: 'not_configured', secret_ciphertext: null });
    } finally { h.deps.mail = real; }
  });
});
