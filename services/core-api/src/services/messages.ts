// Phase C.7.3: provider-independent transactional messages (docs/77-transactional-communications.md).
//
//  • Outbox. `queueMessage` runs INSIDE the caller's business transaction: it writes the message row and its delivery
//    job together, so nothing is sent for an action that rolled back, and nothing queued is lost if the process stops.
//  • Secrets. A message that must carry a secret (an invitation's single-use token) stores it only as AES-256-GCM
//    ciphertext under a key derived from SESSION_SECRET. The ciphertext is erased the moment the message is sent, fails
//    for good, is cancelled or rate-limited, or the secret expires. The job payload holds only the message id. Plain
//    text exists in memory only while the message is rendered for the provider.
//  • Idempotency. Each message has a unique idempotency key (for example `invitation:tin_…`): queueing twice returns
//    the first message, also when two transactions queue the same key at once.
//  • Delivery fencing (C.8.2B, migration 0051). Delivery claims a message by moving it from `queued` to `sending` with
//    a random lease token and a lease expiry; only the holder of the current token records the outcome. The provider
//    call is bounded by a timeout well inside the lease, so no lease renewal is needed during a call. A message found
//    in `sending` with an expired lease (the worker stopped mid-call) has an unknown outcome: it is resent only through
//    a provider that de-duplicates on the message's idempotency key, otherwise it is marked `unknown` for an
//    administrator and never resent blindly. Ambiguous provider answers (timeouts, `AmbiguousSendError`) are treated
//    the same way. `PermanentSendError` is never retried.
//  • Rate limits. Per recipient per hour and per organisation or jurisdiction per hour; excess messages are recorded as
//    `rate_limited` (no secret kept) for administrators to see, never silently dropped. Counting and inserting are
//    serialised per scope and per recipient (transaction-scoped advisory locks), so concurrent requests cannot exceed
//    a limit.
//  • Providers. `log` (development and test): records redacted metadata only; in test it also keeps the rendered message
//    in memory so tests can check templates and links. `off`: sends nothing and marks the message `not_configured`. A
//    real e-mail or SMS provider is an adapter behind the same interface, added only when chosen (DEC-C6-01).
//  • Redaction. Errors are stored and logged without addresses, links or tokens.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { Config } from '../config';
import type { Db, Queryable } from '../db/db';
import type { Logger } from '../obs/log';
import { randomUUID } from 'node:crypto';

const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

export type Channel = 'email' | 'sms';
export interface OutgoingMessage { channel: Channel; to: string; from: string; subject: string; text: string; html?: string; idempotencyKey: string }
export interface MessageProvider {
  readonly name: string;
  /** True only if the provider de-duplicates on `idempotencyKey`, so resending after an unknown outcome is safe. */
  readonly idempotent: boolean;
  /** Returns the provider's message id. Throws on failure: `PermanentSendError` is never retried; `AmbiguousSendError`
   *  (the provider may have accepted the message) is retried only by an idempotent provider; anything else is a
   *  definite failure and is retried with backoff. */
  send(m: OutgoingMessage): Promise<{ providerMessageId: string }>;
  /** Test environment only: the rendered messages (never populated elsewhere). */
  readonly outbox?: OutgoingMessage[];
}
export class ProviderNotConfigured extends Error { constructor() { super('no message provider is configured'); } }
/** The provider definitely refused the message (for example an invalid address): retrying cannot help. */
export class PermanentSendError extends Error {}
/** The outcome is unknown: the request may have been accepted (for example a timeout after it was sent). */
export class AmbiguousSendError extends Error {}
/** Upper bound on one provider call; well inside the delivery lease. */
export const SEND_TIMEOUT_MS = 30_000;
/** How long a delivery claim is held. Must exceed SEND_TIMEOUT_MS plus the time to record the outcome. */
export const SEND_LEASE_MS = 120_000;

/** C.9.0.13: SMTP reference adapter (provider-neutral). SMTP has no idempotency key, so the provider is NOT idempotent: a
 *  message whose outcome is unknown is never resent automatically (C.8.2B). Classification:
 *    5xx reply                         → PermanentSendError (refused, not retried)
 *    4xx reply, or the server was never reached (refused, DNS) → definite failure, retried with backoff
 *    any other failure without a reply (dropped connection, timeout) → AmbiguousSendError (it may have been accepted;
 *      nodemailer does not say how far the exchange got, so this is the conservative reading)
 *  The idempotency key becomes the Message-ID, so a duplicate can be recognised by the recipient's system. */
export function createSmtpProvider(o: { host: string; port: number; security: 'starttls' | 'tls' | 'none'; user?: string; password?: string; timeoutMs?: number }, log: Logger): MessageProvider {
  const transport = nodemailer.createTransport({
    host: o.host, port: o.port, secure: o.security === 'tls', requireTLS: o.security === 'starttls', ignoreTLS: o.security === 'none',
    auth: o.user ? { user: o.user, pass: o.password ?? '' } : undefined,
    connectionTimeout: o.timeoutMs ?? 10_000, greetingTimeout: o.timeoutMs ?? 10_000, socketTimeout: o.timeoutMs ?? 20_000,
  });
  return {
    name: 'smtp', idempotent: false,
    async send(m) {
      const domain = (m.from.match(/@([^>\s]+)/)?.[1] ?? 'tropos.invalid').toLowerCase();
      try {
        const r = await transport.sendMail({ from: m.from, to: m.to, subject: m.subject, text: m.text, html: m.html,
          messageId: `<${createHash('sha256').update(m.idempotencyKey).digest('hex').slice(0, 32)}@${domain}>` });
        log.info('message accepted by SMTP server', { to: redactAddress(m.to) });
        return { providerMessageId: String(r.messageId ?? '') };
      } catch (e) {
        const err = e as { responseCode?: number; command?: string; code?: string; message?: string };
        // Only codes are kept: server text can quote the recipient address.
        const what = `SMTP ${err.responseCode ?? err.code ?? 'error'}${err.command ? ` at ${err.command}` : ''}`;
        if (err.responseCode && err.responseCode >= 500) throw new PermanentSendError(what);
        if (err.responseCode && err.responseCode >= 400) throw new Error(what);
        // No reply code. Only a server that was never reached is a definite failure; anything else (a dropped connection,
        // a timeout) may have happened after the message was accepted, so the outcome is unknown and it is not resent.
        if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/.test(String(err.message ?? ''))) throw new Error(what);
        throw new AmbiguousSendError(what);
      }
    },
  };
}

export function createMessageProvider(cfg: Config, log: Logger): MessageProvider {
  if (cfg.MAIL_PROVIDER === 'smtp') return createSmtpProvider({ host: cfg.SMTP_HOST!, port: cfg.SMTP_PORT, security: cfg.SMTP_SECURITY, user: cfg.SMTP_USER, password: cfg.SMTP_PASSWORD }, log);
  if (cfg.MAIL_PROVIDER === 'log') {
    const outbox: OutgoingMessage[] | undefined = cfg.TROPOS_ENV === 'test' ? [] : undefined;
    return {
      // The log provider sends nothing, so repeating it is harmless.
      name: 'log', idempotent: true, outbox,
      async send(m) {
        const id = `log_${randomBytes(8).toString('hex')}`;
        // Metadata only: never the address, the body or a link.
        log.info('message recorded (log provider: NOT sent)', { channel: m.channel, to: redactAddress(m.to), subject: m.subject, providerMessageId: id });
        outbox?.push(m);
        if (outbox && outbox.length > 500) outbox.shift();
        return { providerMessageId: id };
      },
    };
  }
  return { name: 'off', idempotent: false, async send() { throw new ProviderNotConfigured(); } };
}

// ── Secrets at rest ──
function key(cfg: Pick<Config, 'SESSION_SECRET'>): Buffer {
  return Buffer.from(hkdfSync('sha256', Buffer.from(cfg.SESSION_SECRET), Buffer.from('tropos.messages'), Buffer.from('outbox-secret-v1'), 32));
}
export function sealSecret(cfg: Pick<Config, 'SESSION_SECRET'>, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(cfg), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}
export function openSecret(cfg: Pick<Config, 'SESSION_SECRET'>, sealed: string): string | null {
  try {
    const [v, iv, tag, ct] = sealed.split('.');
    if (v !== 'v1' || !iv || !tag || !ct) return null;
    const d = createDecipheriv('aes-256-gcm', key(cfg), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  } catch { return null; } // wrong key (SESSION_SECRET rotated) or tampered: the message cannot be sent
}

// ── Redaction ──
export const redactAddress = (a: string) => {
  const [u, d] = a.split('@');
  return d ? `${u!.slice(0, 1)}***@${d}` : a.length > 4 ? `${a.slice(0, 2)}***${a.slice(-2)}` : '***';
};
/** Strip addresses, URLs and long token-like strings from provider errors before storing or logging them. */
export const redactError = (s: string) => s.replace(/[^\s@]+@[^\s@]+/g, '[address]').replace(/https?:\/\/\S+/g, '[link]').replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]').slice(0, 300);

// ── Templates ──
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const PRODUCT: Record<string, string> = { transition: 'Tropos Transition', operations: 'Tropos Operations', energy: 'Tropos Energy' };
interface Rendered { subject: string; text: string; html: string }
function frame(product: string, heading: string, paras: string[], action?: { label: string; url: string }, footer?: string): Rendered['html'] {
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#1b2b26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:8px;overflow:hidden">
<tr><td style="background:#0f3d33;color:#ffffff;padding:16px 24px"><strong style="font-size:16px">Tropos Systems</strong><br><span style="font-size:13px;opacity:.85">${esc(product)}</span></td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 12px">${esc(heading)}</h1>
${paras.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 12px">${esc(p)}</p>`).join('\n')}
${action ? `<p style="margin:20px 0"><a href="${esc(action.url)}" style="background:#0f3d33;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:6px;display:inline-block">${esc(action.label)}</a></p>
<p style="font-size:12px;color:#4a5a55;word-break:break-all">If the button does not work, copy this address into your browser: ${esc(action.url)}</p>` : ''}
</td></tr><tr><td style="padding:16px 24px;font-size:12px;color:#4a5a55;border-top:1px solid #e3e8e6">${esc(footer ?? 'You received this because of an action in Tropos. If you did not expect it, you can ignore it.')}</td></tr>
</table></td></tr></table></body></html>`;
}

export type TemplateId = 'invitation.transition' | 'invitation.organisation' | 'notification.operational';
/** Render a template. `secret` is the decrypted secret (an invitation token), used only to build the link. */
export function render(cfg: Pick<Config, 'WEB_URL_TRANSITION' | 'WEB_URL_OPERATIONS' | 'WEB_URL_ENERGY'>, template: TemplateId, p: Record<string, unknown>, secret: string | null): Rendered {
  const date = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '');
  if (template === 'invitation.transition') {
    if (!secret) throw new Error('invitation link secret missing');
    const url = `${cfg.WEB_URL_TRANSITION.replace(/\/$/, '')}/?invite=${encodeURIComponent(secret)}`;
    const role = String(p.role ?? ''), j = String(p.jurisdictionName ?? p.jurisdiction ?? ''), agency = String(p.agencyName ?? '');
    const lines = [`You have been invited to Tropos Transition as a ${role} for ${agency ? `${agency}, ` : ''}${j}.`,
      'Open the link, give your name, and sign in with your organisation\'s account for this e-mail address. The link works once and expires on ' + date(p.expiresAt) + '.',
      'Tropos Transition holds your institution\'s energy-transition data. You will only see this jurisdiction.'];
    return { subject: `Your invitation to Tropos Transition (${j})`, text: `${lines.join('\n\n')}\n\nAccept: ${url}\n\nIf you did not expect this, ignore it; nothing happens unless the link is used.`, html: frame(PRODUCT.transition!, 'Your invitation to Tropos Transition', lines, { label: 'Accept the invitation', url }) };
  }
  if (template === 'invitation.organisation') {
    if (!secret) throw new Error('invitation link secret missing');
    const url = `${cfg.WEB_URL_OPERATIONS.replace(/\/$/, '')}/?invite=${encodeURIComponent(secret)}`;
    const lines = [`You have been invited to join ${String(p.organisationName ?? 'an organisation')} on Tropos as ${String(p.roleLabel ?? p.role ?? '')}.`,
      'Open the link and sign in with the account for this e-mail address. The link works once and expires on ' + date(p.expiresAt) + '.'];
    return { subject: `Your invitation to ${String(p.organisationName ?? 'Tropos')}`, text: `${lines.join('\n\n')}\n\nAccept: ${url}`, html: frame(PRODUCT[String(p.product ?? 'operations')] ?? PRODUCT.operations!, 'Your invitation to Tropos', lines, { label: 'Accept the invitation', url }) };
  }
  const product = PRODUCT[String(p.product ?? 'operations')] ?? PRODUCT.operations!;
  const base = String(p.product) === 'energy' ? cfg.WEB_URL_ENERGY : String(p.product) === 'transition' ? cfg.WEB_URL_TRANSITION : cfg.WEB_URL_OPERATIONS;
  const lines = [String(p.body ?? '')];
  return { subject: `${product}: ${String(p.title ?? 'Notification')}`, text: `${lines.join('\n\n')}\n\nOpen ${product}: ${base}\n\nYou receive these because e-mail notifications are on in your Tropos privacy settings.`,
    html: frame(product, String(p.title ?? 'Notification'), lines, { label: `Open ${product}`, url: base }, 'You receive these because e-mail notifications are on in your Tropos privacy settings. Turn them off there at any time.') };
}

// ── Outbox ──
export interface QueueInput {
  channel?: Channel; template: TemplateId; to: string; params: Record<string, unknown>; secret?: string; secretExpiresAt?: string;
  idempotencyKey: string; tenantId?: string | null; jurisdiction?: string | null; subjectType?: string; subjectId?: string; createdBy?: string | null;
}
export type QueueResult = { id: string; state: 'queued' | 'rate_limited' | 'duplicate' };

/** Queue a message in the CALLER'S transaction (with its delivery job). */
export async function queueMessage(q: Queryable, cfg: Config, now: Date, m: QueueInput): Promise<QueueResult> {
  const scope = m.tenantId ?? m.jurisdiction ?? '';
  // C.8.2B (C8-02): serialise the count-then-insert below. Locks are taken scope first, then recipient, and held until
  // the caller's transaction ends; under READ COMMITTED each count after the lock sees every committed message.
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('tropos.msg.scope'), hashtext($1))`, [scope]);
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('tropos.msg.recipient'), hashtext(lower($1)))`, [m.to]);
  const prior = (await q.query<{ id: string }>('SELECT id FROM outbound_messages WHERE idempotency_key=$1', [m.idempotencyKey])).rows[0];
  if (prior) return { id: prior.id, state: 'duplicate' };
  const hourAgo = new Date(now.getTime() - 3600_000).toISOString();
  const toRecipient = Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM outbound_messages WHERE lower(recipient)=lower($1) AND created_at > $2 AND state <> 'rate_limited'`, [m.to, hourAgo])).rows[0]!.n);
  const inScope = Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM outbound_messages WHERE coalesce(tenant_id, jurisdiction, '')=$1 AND created_at > $2 AND state <> 'rate_limited'`, [scope, hourAgo])).rows[0]!.n);
  const limited = toRecipient >= cfg.MAIL_RATE_PER_RECIPIENT_HOUR || inScope >= cfg.MAIL_RATE_PER_SCOPE_HOUR;
  const id = newId('msg'), t = now.toISOString();
  const ins = await q.query(`INSERT INTO outbound_messages (id,channel,template,recipient,tenant_id,jurisdiction,subject_type,subject_id,idempotency_key,params,secret_ciphertext,secret_expires_at,state,last_error,created_by,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [id, m.channel ?? 'email', m.template, m.to, m.tenantId ?? null, m.jurisdiction ?? null, m.subjectType ?? null, m.subjectId ?? null, m.idempotencyKey, JSON.stringify(m.params),
      !limited && m.secret ? sealSecret(cfg, m.secret) : null, m.secretExpiresAt ?? null, limited ? 'rate_limited' : 'queued',
      limited ? (toRecipient >= cfg.MAIL_RATE_PER_RECIPIENT_HOUR ? 'too many messages to this recipient in the last hour' : 'too many messages for this organisation or jurisdiction in the last hour') : null, m.createdBy ?? null, t]);
  if (!ins.rows.length) { // the same key under a different recipient or scope, committed meanwhile
    const p = (await q.query<{ id: string }>('SELECT id FROM outbound_messages WHERE idempotency_key=$1', [m.idempotencyKey])).rows[0]!;
    return { id: p.id, state: 'duplicate' };
  }
  if (!limited) await q.query(`INSERT INTO jobs (kind, payload, dedupe_key, run_at, max_attempts, created_at, updated_at) VALUES ('message.send', $1, $2, $3, 6, $3, $3) ON CONFLICT (dedupe_key) DO NOTHING`,
    [JSON.stringify({ messageId: id }), `msg:${id}`, t]);
  return { id, state: limited ? 'rate_limited' : 'queued' };
}

export const MAX_SEND_ATTEMPTS = 5;
type DeliverDeps = { db: Db; cfg: Config; now: () => Date; mail: MessageProvider; log: Logger; sendTimeoutMs?: number };
/** Deliver one message (the `message.send` job). Returns the outcome; throws only when the job should run again later. */
export async function deliverMessage(d: DeliverDeps, messageId: string): Promise<string> {
  const token = randomBytes(16).toString('hex');
  // Claim: lock the row, decide, and move it to `sending` under our lease. The provider call happens outside the lock.
  const claim = await d.db.sys(async (q) => {
    const m = (await q.query<Record<string, unknown>>('SELECT * FROM outbound_messages WHERE id=$1 FOR UPDATE', [messageId])).rows[0];
    if (!m) return { done: 'missing' };
    const now = d.now(), t = now.toISOString();
    const finish = async (state: string, err: string | null) => { await q.query(`UPDATE outbound_messages SET state=$2, secret_ciphertext=NULL, lease_token=NULL, lease_until=NULL, last_error=$3, provider=$4, updated_at=$5 WHERE id=$1`, [messageId, state, err, d.mail.name, t]); return { done: state }; };
    if (m.state === 'sending') {
      if (new Date(String(m.lease_until)) > now) return { busy: true }; // another worker holds a live lease
      // The previous worker stopped mid-call: the provider may or may not have accepted the message.
      if (!d.mail.idempotent) return finish('unknown', 'a delivery attempt stopped before its outcome was recorded; not resent automatically (check with the recipient or renew)');
    } else if (m.state !== 'queued') return { done: String(m.state) };
    if (d.mail.name === 'off') return finish('not_configured', 'no e-mail provider is configured for this environment (DEC-C6-01)');
    if (m.secret_expires_at && new Date(String(m.secret_expires_at)) <= now) return finish('failed', 'the link expired before it could be delivered');
    let secret: string | null = null;
    if (m.secret_ciphertext) { secret = openSecret(d.cfg, String(m.secret_ciphertext)); if (secret === null) return finish('failed', 'the stored link could not be decrypted (key rotated?); renew the invitation'); }
    await q.query(`UPDATE outbound_messages SET state='sending', lease_token=$2, lease_until=$3, attempts=attempts+1, updated_at=$4 WHERE id=$1`,
      [messageId, token, new Date(now.getTime() + SEND_LEASE_MS).toISOString(), t]);
    return { m, secret, attempt: Number(m.attempts) + 1 };
  });
  if ('busy' in claim) throw new Error('delivery in progress under another lease; will check again');
  if ('done' in claim && claim.done !== undefined) return claim.done;
  const { m, secret, attempt } = claim as { m: Record<string, unknown>; secret: string | null; attempt: number };
  /** Record an outcome only while we still hold the lease (fencing). False: another worker or an administrator took over. */
  const record = async (state: 'sent' | 'failed' | 'unknown' | 'queued', fields: { error?: string | null; providerMessageId?: string }) => {
    const t = d.now().toISOString();
    const keep = state === 'queued'; // released for a retry: the secret is kept, the lease is dropped
    const r = await d.db.sys((q) => q.query(`UPDATE outbound_messages SET state=$3, lease_token=NULL, lease_until=NULL, updated_at=$4, last_error=$5, provider=$6,
        secret_ciphertext = CASE WHEN $7 THEN secret_ciphertext ELSE NULL END,
        provider_message_id = coalesce($8, provider_message_id), sent_at = CASE WHEN $3 = 'sent' THEN $4::timestamptz ELSE sent_at END
      WHERE id=$1 AND ((state='sending' AND lease_token=$2) OR ($3 = 'sent' AND state = 'unknown')) RETURNING id`,
      [messageId, token, state, t, fields.error ?? null, d.mail.name, keep, fields.providerMessageId ?? null]));
    if (!r.rows.length) d.log.warn('message outcome not recorded: the delivery lease was lost', { messageId, attempt, outcome: state });
    return r.rows.length > 0;
  };
  let rendered: Rendered;
  try { rendered = render(d.cfg, m.template as TemplateId, (typeof m.params === 'string' ? JSON.parse(m.params) : m.params) as Record<string, unknown>, secret); }
  catch (e) { await record('failed', { error: redactError((e as Error).message) }); return 'failed'; }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutMs = d.sendTimeoutMs ?? SEND_TIMEOUT_MS;
    const r = await Promise.race([
      d.mail.send({ channel: m.channel as Channel, to: String(m.recipient), from: d.cfg.MAIL_FROM, subject: rendered.subject, text: rendered.text, html: m.channel === 'email' ? rendered.html : undefined, idempotencyKey: String(m.idempotency_key) }),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new AmbiguousSendError(`the provider did not answer within ${timeoutMs} ms`)), timeoutMs); }),
    ]);
    await record('sent', { providerMessageId: r.providerMessageId });
    return 'sent';
  } catch (e) {
    const err = redactError((e as Error).message);
    d.log.warn('message delivery failed', { messageId, attempt, error: err, kind: e instanceof PermanentSendError ? 'permanent' : e instanceof AmbiguousSendError ? 'ambiguous' : 'transient' });
    if (e instanceof PermanentSendError) { await record('failed', { error: err }); return 'failed'; }
    if (e instanceof AmbiguousSendError && !d.mail.idempotent) {
      await record('unknown', { error: `outcome unknown (${err}); not resent automatically because the provider does not de-duplicate` });
      return 'unknown';
    }
    if (attempt >= MAX_SEND_ATTEMPTS) { const state = e instanceof AmbiguousSendError ? 'unknown' : 'failed'; await record(state, { error: err }); return state; }
    if (!(await record('queued', { error: err }))) return 'lease_lost';
    throw new Error(`delivery failed (attempt ${attempt}); will retry`); // the job queue retries with backoff
  } finally { if (timer) clearTimeout(timer); }
}

/** Retention: erase any secret past its expiry (belt and braces; delivery already erases them). */
export async function purgeExpiredSecrets(db: Db, now: Date): Promise<number> {
  // A message being sent under a live lease is left to its worker; one whose lease expired has an unknown outcome.
  return (await db.sys((q) => q.query(`UPDATE outbound_messages SET secret_ciphertext=NULL, lease_token=NULL, lease_until=NULL,
      state = CASE WHEN state = 'sending' THEN 'unknown' ELSE 'failed' END,
      last_error = CASE WHEN state = 'sending' THEN 'a delivery attempt stopped before its outcome was recorded, and the link has since expired' ELSE 'the link expired before it could be delivered' END, updated_at=$1
    WHERE secret_ciphertext IS NOT NULL AND secret_expires_at <= $1 AND (state = 'queued' OR lease_until <= $1) RETURNING id`, [now.toISOString()]))).rows.length;
}

/** Delivery state of the latest message about a subject (for invitation lists). */
export async function deliveryOf(q: Queryable, subjectType: string, ids: string[]): Promise<Map<string, { state: string; sentAt: string | null; error: string | null }>> {
  if (!ids.length) return new Map();
  const rows = (await q.query<Record<string, unknown>>(`SELECT DISTINCT ON (subject_id) subject_id, state, sent_at, last_error FROM outbound_messages WHERE subject_type=$1 AND subject_id = ANY($2) ORDER BY subject_id, created_at DESC`, [subjectType, ids])).rows;
  return new Map(rows.map((r) => [String(r.subject_id), { state: String(r.state), sentAt: r.sent_at ? new Date(String(r.sent_at)).toISOString() : null, error: (r.last_error as string) ?? null }]));
}
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
