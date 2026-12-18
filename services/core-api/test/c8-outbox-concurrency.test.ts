// Phase C.8.2B: outbox and job-queue concurrency (defects C8-02..C8-05). Runs on both databases; the parallel races
// (rate limits, duplicate keys) only bite on PostgreSQL, where transactions really run at the same time. Providers here
// are in-memory test doubles; nothing is sent anywhere. Synthetic addresses only.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { harness, U } from './helpers';
import { AmbiguousSendError, deliverMessage, PermanentSendError, queueMessage, SEND_LEASE_MS, type MessageProvider, type OutgoingMessage } from '../src/services/messages';
import { jobHandlers } from '../src/services/handlers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const SECRET = 'z'.repeat(40);
let n = 0;
/** Queue an invitation-style message (with a secret) to a fresh synthetic address. */
async function queued(to = `c8.outbox.${++n}@example.invalid`, key = `c8-test:${n}:${Math.random()}`) {
  const r = await h.deps.db.sys((q) => queueMessage(q, h.deps.cfg, h.deps.now(), {
    template: 'invitation.transition', to, params: { role: 'viewer', jurisdictionName: 'Grenada', expiresAt: '2027-01-01' },
    secret: SECRET, secretExpiresAt: new Date(h.deps.now().getTime() + 7 * 86_400_000).toISOString(), idempotencyKey: key, jurisdiction: 'GD' }));
  return r;
}
/** A provider whose calls stay in flight until the test settles them. */
function gated(idempotent: boolean) {
  const calls: OutgoingMessage[] = [];
  const pending: { ok: (v: { providerMessageId: string }) => void; no: (e: Error) => void }[] = [];
  const p: MessageProvider = { name: 'gate-test', idempotent, send(m) { calls.push(m); return new Promise((ok, no) => { pending.push({ ok, no }); }); } };
  return { p, calls, ok: (i = 0) => pending[i]!.ok({ providerMessageId: `gate_${i}` }), no: (e: Error, i = 0) => pending[i]!.no(e) };
}
const state = async (id: string) => (await sys(`SELECT state, secret_ciphertext, lease_token, attempts, last_error, provider_message_id FROM outbound_messages WHERE id=$1`, [id]))[0];
const deps = (mail: MessageProvider, extra: Record<string, unknown> = {}) => ({ ...h.deps, mail, ...extra });

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('C8-02 rate limits and idempotency under concurrency', () => {
  it('ten concurrent messages to one address: exactly the hourly limit is queued, the rest are rate_limited', async () => {
    const to = 'c8.rate.race@example.invalid';
    const r = await Promise.all(Array.from({ length: 10 }, (_, i) => queued(to, `c8-rate:${i}`)));
    const byState = r.reduce<Record<string, number>>((a, x) => ({ ...a, [x.state]: (a[x.state] ?? 0) + 1 }), {});
    expect(byState).toEqual({ queued: h.deps.cfg.MAIL_RATE_PER_RECIPIENT_HOUR, rate_limited: 10 - h.deps.cfg.MAIL_RATE_PER_RECIPIENT_HOUR });
    expect((await sys(`SELECT count(*)::int n FROM outbound_messages WHERE recipient=$1 AND state='queued'`, [to]))[0].n).toBe(h.deps.cfg.MAIL_RATE_PER_RECIPIENT_HOUR);
    expect((await sys(`SELECT count(*)::int n FROM outbound_messages WHERE recipient=$1 AND state='rate_limited' AND secret_ciphertext IS NOT NULL`, [to]))[0].n).toBe(0);
  });

  it('the same idempotency key queued concurrently: one message, one job, no error', async () => {
    const r = await Promise.all(Array.from({ length: 5 }, () => queued('c8.dup.race@example.invalid', 'c8-dup:one')));
    expect(new Set(r.map((x) => x.id)).size).toBe(1);
    expect(r.filter((x) => x.state === 'queued')).toHaveLength(1);
    expect((await sys(`SELECT count(*)::int n FROM jobs WHERE dedupe_key=$1`, [`msg:${r[0]!.id}`]))[0].n).toBe(1);
  });
});

describe('C8-03 delivery lease and fencing', () => {
  it('a second worker cannot claim a message while the first holds the lease', async () => {
    const { id } = await queued();
    const g = gated(false);
    const first = deliverMessage(deps(g.p), id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(1));
    expect(await state(id)).toMatchObject({ state: 'sending', lease_token: expect.any(String), attempts: 1 });
    await expect(deliverMessage(deps(g.p), id)).rejects.toThrow(/in progress/);
    expect(g.calls).toHaveLength(1);
    g.ok();
    expect(await first).toBe('sent');
    expect(await state(id)).toMatchObject({ state: 'sent', secret_ciphertext: null, lease_token: null, provider_message_id: 'gate_0' });
  });

  it('lease expired, provider NOT idempotent: the outcome is unknown, nothing is resent; a late success is still recorded', async () => {
    const { id } = await queued();
    const g = gated(false);
    const first = deliverMessage(deps(g.p), id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(1));
    h.advance(SEND_LEASE_MS + 1000); // the first worker looks dead
    expect(await deliverMessage(deps(g.p), id)).toBe('unknown');
    expect(g.calls).toHaveLength(1); // never resent blindly
    expect(await state(id)).toMatchObject({ state: 'unknown', secret_ciphertext: null, lease_token: null });
    g.ok(); // the first worker was only slow: its definite answer replaces "unknown"
    expect(await first).toBe('sent');
    expect((await state(id)).state).toBe('sent');
  });

  it('lease expired, provider idempotent: resent with the SAME idempotency key; the stale worker cannot record its outcome', async () => {
    const { id } = await queued();
    const g = gated(true);
    const first = deliverMessage(deps(g.p), id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(1));
    h.advance(SEND_LEASE_MS + 1000);
    const second = deliverMessage(deps(g.p), id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(2));
    expect(g.calls[1]!.idempotencyKey).toBe(g.calls[0]!.idempotencyKey);
    g.no(new Error('connection reset'), 0); // the stale worker fails: it must not re-queue a message it no longer holds
    expect(await first).toBe('lease_lost');
    expect((await state(id)).state).toBe('sending');
    g.ok(1);
    expect(await second).toBe('sent');
    expect(await state(id)).toMatchObject({ state: 'sent', attempts: 2, provider_message_id: 'gate_1' });
  });

  it('an administrator cannot cancel a message mid-delivery (only queued messages); it completes normally', async () => {
    const { id } = await queued();
    const g = gated(false);
    const first = deliverMessage(deps(g.p), id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(1));
    const c = await h.req('POST', `/v1/platform/messages/${id}/cancel`, { as: U.admin, body: {} });
    expect(c.status).toBe(409);
    g.ok();
    expect(await first).toBe('sent');
    const list = await h.req('GET', '/v1/platform/messages?state=sending,unknown,sent', { as: U.admin });
    expect(list.status).toBe(200);
    expect(list.json.data.find((m: { id: string }) => m.id === id)).toMatchObject({ state: 'sent' });
  });

  it('renewing an invitation while its message is being sent: the old link is delivered but no longer works', async () => {
    const inv = await h.req('POST', '/v1/transition/admin/jurisdictions/GD/invitations', { as: U.admin, body: { email: 'c8.renew.race@example.invalid', agencyId: 'tag_gd_utility', role: 'viewer' } });
    expect(inv.status).toBe(201);
    const [m] = await sys(`SELECT id FROM outbound_messages WHERE subject_id=$1`, [inv.json.id]);
    const g = gated(false);
    const first = deliverMessage(deps(g.p), m.id);
    await vi.waitFor(() => expect(g.calls).toHaveLength(1));
    const renewed = await h.req('POST', `/v1/transition/admin/invitations/${inv.json.id}/renew`, { as: U.admin, body: {} });
    expect(renewed.status).toBe(201);
    g.ok();
    expect(await first).toBe('sent');
    const oldToken = g.calls[0]!.text.match(/\?invite=([\w-]+)/)![1]!;
    const acc = await h.req('POST', '/v1/transition/invitations/accept', { body: { token: oldToken, displayName: 'SYNTHETIC renew race' } });
    expect(acc.status).toBeGreaterThanOrEqual(400);
    expect((await sys(`SELECT state FROM outbound_messages WHERE subject_id=$1`, [renewed.json.id]))[0].state).toBe('queued');
  });
});

describe('C8-04 provider outcomes', () => {
  it('an ambiguous answer from a non-idempotent provider is recorded as unknown and never retried', async () => {
    const { id } = await queued();
    let calls = 0;
    const p: MessageProvider = { name: 'ambig-test', idempotent: false, async send() { calls++; throw new AmbiguousSendError('gateway timeout after the request was sent'); } };
    expect(await deliverMessage(deps(p), id)).toBe('unknown');
    expect(await deliverMessage(deps(p), id)).toBe('unknown');
    expect(calls).toBe(1);
    expect(await state(id)).toMatchObject({ state: 'unknown', secret_ciphertext: null });
  });

  it('a provider that does not answer within the timeout is ambiguous (bounded well inside the lease)', async () => {
    const { id } = await queued();
    const p: MessageProvider = { name: 'hang-test', idempotent: false, send: () => new Promise(() => {}) };
    expect(await deliverMessage(deps(p, { sendTimeoutMs: 30 }), id)).toBe('unknown');
    expect((await state(id)).last_error).toMatch(/did not answer/);
  });

  it('an ambiguous answer from an idempotent provider is retried with the same key', async () => {
    const { id } = await queued();
    const keys: string[] = [];
    const p: MessageProvider = { name: 'ambig-idem-test', idempotent: true, async send(m) { keys.push(m.idempotencyKey); if (keys.length === 1) throw new AmbiguousSendError('timeout'); return { providerMessageId: 'idem_1' }; } };
    await expect(deliverMessage(deps(p), id)).rejects.toThrow(/will retry/);
    expect(await state(id)).toMatchObject({ state: 'queued', secret_ciphertext: expect.stringMatching(/^v1\./), lease_token: null });
    expect(await deliverMessage(deps(p), id)).toBe('sent');
    expect(new Set(keys).size).toBe(1);
  });

  it('a permanent refusal fails at once (one call) and erases the secret; errors are redacted', async () => {
    const { id } = await queued('c8.perm@example.invalid');
    let calls = 0;
    const p: MessageProvider = { name: 'perm-test', idempotent: false, async send(m) { calls++; throw new PermanentSendError(`550 no such user ${m.to}`); } };
    expect(await deliverMessage(deps(p), id)).toBe('failed');
    expect(calls).toBe(1);
    const s = await state(id);
    expect(s).toMatchObject({ state: 'failed', secret_ciphertext: null });
    expect(s.last_error).not.toContain('c8.perm');
  });
});

describe('C8-05 job queue fencing', () => {
  it('a worker whose job lease expired cannot re-queue or finish the job after another worker took it over', async () => {
    let calls = 0;
    let failFirst!: (e: Error) => void;
    const handlers = { ...jobHandlers(h.deps), 'test.c8.fence': () => { calls++; return calls === 1 ? new Promise<void>((_, no) => { failFirst = no; }) : Promise.resolve(); } };
    const jobId = await h.deps.jobs.enqueue('test.c8.fence', {}, { dedupeKey: `c8-fence:${Date.now()}` });
    const first = h.deps.jobs.runDue(handlers, 50);
    await vi.waitFor(() => expect(calls).toBe(1));
    h.advance(6 * 60_000); // past the 5-minute job lease
    await h.deps.jobs.runDue(handlers, 50); // recovered and completed by "another worker"
    expect((await sys(`SELECT state, attempts FROM jobs WHERE id=$1`, [jobId]))[0]).toMatchObject({ state: 'done', attempts: 2 });
    failFirst(new Error('stale worker fails late'));
    await first;
    expect((await sys(`SELECT state FROM jobs WHERE id=$1`, [jobId]))[0].state).toBe('done'); // not re-queued
    expect(calls).toBe(2);
  });
});
