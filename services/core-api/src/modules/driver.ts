// Driver-facing services: in-app notifications (+ push delivery), charger code resolution for
// QR scanning, receipt documents, and crash-report intake from the mobile/web apps.
import { effectivePaymentStatusSql } from '../services/payments';
import type { Hono } from 'hono';
import { queueMessage } from '../services/messages';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { formatMoney, money, type CurrencyCode } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth, sessionWh, wellFormed } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Queryable } from '../db/db';
import { redact } from '../obs/log';
import { ctxFor, siteAllowed } from '../auth/principal';
import { escapeHtml as esc } from '../services/html';

type Row = Record<string, unknown>;
export type NotificationKind = 'session' | 'receipts' | 'support' | 'fleet' | 'system';
const PREF_COL: Record<NotificationKind, string | null> = { session: 'notify_session', receipts: 'notify_receipts', support: 'notify_support', fleet: 'notify_fleet', system: null };

/** Record an in-app notification (respecting the person's preferences) and queue push delivery. */
export async function notify(deps: Pick<Deps, 'jobs' | 'now' | 'db' | 'errors'> & { cfg?: Deps['cfg'] }, n: { userId: string | null | undefined; tenantId?: string | null; kind: NotificationKind; title: string; body: string; refType?: string; refId?: string; email?: { product: 'operations' | 'energy' | 'transition' } }) {
  if (!n.userId) return null;
  // Called AFTER the business transaction commits (so a rolled-back action never notifies), via the
  // privileged path because the recipient is usually not the acting user. Failures never break the action.
  try {
    const r = await deps.db.sys(async (q) => {
      const w = await writeNotification(q, deps, { ...n, userId: n.userId! });
      // C.7.3: operational e-mail, only for notifications a caller marks as suitable AND only if the person opted in.
      if (w && n.email && deps.cfg) {
        const u = (await q.query<Row>(`SELECT u.email, coalesce(pp.notify_email, false) AS email_on FROM users u LEFT JOIN privacy_preferences pp ON pp.user_id=u.id WHERE u.id=$1 AND u.disabled_at IS NULL`, [n.userId])).rows[0];
        if (u?.email_on === true && u.email) await queueMessage(q, deps.cfg, deps.now(), { template: 'notification.operational', to: String(u.email), idempotencyKey: `notification:${w.id}`, tenantId: n.tenantId ?? null,
          subjectType: 'notification', subjectId: w.id, params: { title: wellFormed(n.title.slice(0, 120)), body: wellFormed(n.body.slice(0, 500)), product: n.email.product } });
      }
      return w;
    });
    if (r?.push) await deps.jobs.enqueue('notify.push', { notificationId: r.id }, { dedupeKey: `push:${r.id}` });
    return r?.id ?? null;
  }
  catch (e) { deps.errors.capture(e, { component: 'notify', kind: n.kind }); return null; }
}

async function writeNotification(q: Queryable, deps: Pick<Deps, 'jobs' | 'now'>, n: { userId: string; tenantId?: string | null; kind: NotificationKind; title: string; body: string; refType?: string; refId?: string }) {
  const col = PREF_COL[n.kind];
  if (col) {
    const pref = (await q.query<Row>(`SELECT ${col} AS on FROM privacy_preferences WHERE user_id=$1`, [n.userId])).rows[0];
    if (pref && pref.on === false) return null;
  }
  const id = newId('ntf');
  await q.query(`INSERT INTO notifications (id,user_id,tenant_id,kind,title,body,ref_type,ref_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, n.userId, n.tenantId ?? null, n.kind, n.title.slice(0, 120), n.body.slice(0, 500), n.refType ?? null, n.refId ?? null, deps.now().toISOString()]);
  const hasToken = (await q.query<Row>(`SELECT 1 FROM push_tokens WHERE user_id=$1 AND revoked_at IS NULL LIMIT 1`, [n.userId])).rows[0];
  return { id, push: !!hasToken };
}

/**
 * Push delivery. PUSH_PROVIDER is not configured in this build, so delivery is recorded as
 * "not sent" (in-app history still works). With the Expo push service enabled (needs REAP's
 * Expo account and an access token in the secret store) this handler posts to it.
 */
export async function deliverPush(deps: Deps, payload: Record<string, unknown>) {
  const n = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM notifications WHERE id=$1', [payload.notificationId]))).rows[0];
  if (!n) return;
  const tokens = (await deps.db.sys((q) => q.query<Row>(`SELECT token_ref FROM push_tokens WHERE user_id=$1 AND revoked_at IS NULL`, [n.user_id]))).rows;
  const token = process.env.EXPO_ACCESS_TOKEN;
  if (!token || !tokens.length) { deps.log.debug('push not sent (no provider configured)', { notification: n.id }); return; }
  const r = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(tokens.map((t) => ({ to: t.token_ref, title: n.title, body: n.body, data: { ref: n.ref_type, id: n.ref_id } }))), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`push provider responded ${r.status}`);
}

/** Codes printed on chargers: "tropos:<ocppId>:<n>", "https://…/c/<ocppId>/<n>" or an EVSE id "GD*REA*E<ocppId>*<n>". */
export function parseChargerCode(raw: string): { ocppId: string; connectorNo: number } | null {
  const s = raw.trim();
  const m = s.match(/^tropos:([A-Z0-9-]{3,40}):(\d{1,2})$/i) ?? s.match(/\/c\/([A-Z0-9-]{3,40})\/(\d{1,2})\/?$/i) ?? s.match(/^[A-Z]{2}\*[A-Z0-9]{3}\*E([A-Z0-9-]{3,40})\*(\d{1,2})$/i);
  return m ? { ocppId: m[1]!.toUpperCase(), connectorNo: Number(m[2]) } : null;
}

export function registerDriverServices(app: Hono<Env>, deps: Deps) {
  app.get('/v1/notifications', async (c) => {
    const p = requireAuth(c);
    const rows = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [p.userId]))).rows;
    const unread = num((await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT count(*) n FROM notifications WHERE user_id=$1 AND read_at IS NULL', [p.userId]))).rows[0]!.n); // of all, not of the 100 listed
    return c.json({ unread, data: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, refType: r.ref_type ?? null, refId: r.ref_id ?? null, createdAt: iso(r.created_at), readAt: iso(r.read_at) })) });
  });
  const ReadIn = z.object({ ids: z.array(z.string().max(64)).max(200).optional() });
  app.post('/v1/notifications/read', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ReadIn);
    const r = await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query(`UPDATE notifications SET read_at=coalesce(read_at,$2) WHERE user_id=$1 AND ($3::text[] IS NULL OR id = ANY($3)) RETURNING 1`, [p.userId, deps.now().toISOString(), req.ids ?? null]));
    return c.json({ marked: r.rows.length });
  });
  const PushIn = z.object({ platform: z.enum(['ios', 'android', 'web']), token: z.string().min(10).max(300) });
  app.post('/v1/me/push-tokens', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, PushIn);
    await deps.db.tx({ tenantIds: [], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO push_tokens (token_hash,user_id,platform,token_ref,created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (token_hash) DO UPDATE SET user_id=EXCLUDED.user_id, revoked_at=NULL`,
        [createHash('sha256').update(req.token).digest('hex'), p.userId, req.platform, req.token, deps.now().toISOString()]);
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'notifications.push_token.registered', category: 'consent', detail: { platform: req.platform } }));
    return c.json({ registered: true, delivery: process.env.EXPO_ACCESS_TOKEN ? 'expo' : 'in-app only (push provider not configured)' }, 201);
  });
  app.post('/v1/me/push-tokens/revoke', async (c) => {
    const p = requireAuth(c);
    await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query('UPDATE push_tokens SET revoked_at=$2 WHERE user_id=$1 AND revoked_at IS NULL', [p.userId, deps.now().toISOString()]));
    return c.json({ revoked: true });
  });

  // Charger favourites (per person, RLS-private; migration 0025).
  app.get('/v1/me/favourites', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT site_ids FROM driver_favourites WHERE user_id=$1', [p.userId]))).rows[0];
    return c.json({ siteIds: (r?.site_ids as string[]) ?? [] });
  });
  const FavIn = z.object({ siteId: z.string().min(2).max(64), favourite: z.boolean() });
  app.post('/v1/me/favourites', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, FavIn);
    // Only a site the caller can see (RLS on sites: public, or restricted to its members).
    const visible = (await deps.db.tx(ctxFor(p), (q) => q.query('SELECT 1 FROM sites WHERE id=$1', [req.siteId]))).rows[0];
    if (req.favourite && !visible) throw notFound('site');
    const ids = await deps.db.tx({ tenantIds: [], userId: p.userId }, async (q) => {
      const cur = ((await q.query<Row>('SELECT site_ids FROM driver_favourites WHERE user_id=$1', [p.userId])).rows[0]?.site_ids as string[]) ?? [];
      const next = req.favourite ? [...new Set([...cur, req.siteId])] : cur.filter((x) => x !== req.siteId);
      if (next.length > 100) throw new ApiError('unprocessable', 'at most 100 favourite chargers');
      await q.query(`INSERT INTO driver_favourites (user_id, site_ids, updated_at) VALUES ($1,$2,now()) ON CONFLICT (user_id) DO UPDATE SET site_ids=EXCLUDED.site_ids, updated_at=now()`, [p.userId, next]);
      return next;
    });
    return c.json({ siteIds: ids });
  });

  // Resolve a scanned charger code to a site and connector (public information only).
  app.get('/v1/chargers/resolve', async (c) => {
    const code = parseChargerCode(c.req.query('code') ?? '');
    if (!code) throw new ApiError('bad_request', 'not a Tropos charger code');
    const now = deps.now().toISOString();
    const { r, t } = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>(`SELECT c.id, c.ocpp_id, c.lifecycle, c.site_id, s.name, s.access, s.lifecycle AS site_lifecycle, k.standard, k.power_kw, k.status, k.status_observed_at
      FROM chargers c JOIN sites s ON s.id=c.site_id JOIN connectors k ON k.charger_id=c.id AND k.connector_no=$2 WHERE upper(c.ocpp_id)=$1`, [code.ocppId, code.connectorNo])).rows[0];
      // The tariff in force at THIS charger's site, so the price shown before starting belongs to the scanned charger.
      const t = r ? (await q.query<Row>(`SELECT * FROM tariff_versions WHERE site_id=$1 AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2) ORDER BY effective_from DESC LIMIT 1`, [r.site_id, now])).rows[0] : undefined;
      return { r, t };
    });
    if (!r) throw notFound('charger');
    return c.json({ siteId: r.site_id, siteName: r.name, chargerId: r.id, ocppId: r.ocpp_id, connectorNo: code.connectorNo, standard: r.standard, powerKw: num(r.power_kw),
      status: r.lifecycle !== 'live' || r.site_lifecycle !== 'live' ? 'planned' : r.status, statusObservedAt: iso(r.status_observed_at), access: r.access,
      startable: r.lifecycle === 'live' && r.site_lifecycle === 'live' && r.status === 'available' && !!t,
      tariff: t ? { id: t.id, currency: t.currency, energyPriceMinorPerKwh: num(t.energy_price_minor_per_kwh), idleFeeMinorPerMin: num(t.idle_fee_minor_per_min), idleGraceMin: num(t.idle_grace_min), sessionFeeMinor: num(t.session_fee_minor), taxRate: num(t.tax_rate) } : null });
  });

  // Receipt for a completed session (the session's own payer or the operator). HTML, printable.
  app.get('/v1/sessions/:id/receipt', async (c) => {
    const p = requireAuth(c);
    const s = (await deps.db.sys((q) => q.query<Row>(`SELECT s.*, st.name AS site_name, t.name AS operator, pay.receipt_number, ${effectivePaymentStatusSql('pay')} AS payment_status, tv.energy_price_minor_per_kwh, tv.id AS tariff_id
      FROM charging_sessions s JOIN sites st ON st.id=s.site_id JOIN tenants t ON t.id=s.tenant_id LEFT JOIN tariff_versions tv ON tv.id=s.tariff_version_id
      LEFT JOIN LATERAL (SELECT receipt_number, status, under_review_since FROM payments WHERE session_id=s.id ORDER BY created_at DESC LIMIT 1) pay ON true WHERE s.id=$1`, [c.req.param('id')]))).rows[0];
    const own = s && s.user_id === p.userId;
    const operator = s && siteAllowed(p, 'sessions.read', s.tenant_id as string, s.site_id as string);
    if (!s || !(own || operator)) throw notFound('session');
    if (s.state !== 'completed' || s.gross_minor == null) throw new ApiError('unprocessable', 'receipt available after the session is completed and priced');
    // Phase 6.6: a receipt states that money was taken. It is issued only for a CONFIRMED capture (receipt numbers are
    // allocated at capture). Unconfirmed, failed, declined or under-review payments have no receipt. Fleet-billed
    // sessions carry their invoice reference instead (no payment row).
    if (s.payment_status && (s.payment_status === 'under_review' || !s.receipt_number)) throw new ApiError('conflict', s.payment_status === 'under_review' ? 'no receipt while the payment is under review; it is issued once the provider confirms the payment' : 'no receipt: the payment has not been confirmed');
    const wh = sessionWh(s.meter_start_wh, s.meter_stop_wh); // null: a reading is missing, and the receipt says so
    const m = (v: unknown) => formatMoney(money(num(v), s.currency as CurrencyCode)); // the session's own currency
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Receipt ${esc(s.receipt_number)}</title><style>body{font-family:Archivo,system-ui,sans-serif;color:#14151A;max-width:520px;margin:32px auto;padding:0 16px}h1{font-size:20px}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #EFEDE8}td:last-child{text-align:right;font-family:monospace}.n{color:#7A4E06;background:#FDF6E7;padding:10px;border-radius:8px;font-size:12px}</style></head><body>
<h1>Tropos charging receipt</h1><p>${esc(s.operator)}<br>Receipt ${esc(s.receipt_number)}</p>
<table><tr><td>Site</td><td>${esc(s.site_name)}</td></tr><tr><td>Session</td><td>${esc(s.id)}</td></tr><tr><td>Started</td><td>${esc(iso(s.started_at))}</td></tr><tr><td>Ended</td><td>${esc(iso(s.ended_at))}</td></tr>
<tr><td>Energy (metered)</td><td>${wh == null ? '— (a meter reading is missing)' : `${(wh / 1000).toFixed(3)} kWh`}</td></tr><tr><td>Tariff version</td><td>${esc(s.tariff_id)}</td></tr><tr><td>Net</td><td>${m(s.net_minor)}</td></tr><tr><td>VAT</td><td>${m(s.tax_minor)}</td></tr><tr><td><b>Total</b></td><td><b>${m(s.gross_minor)}</b></td></tr><tr><td>Payment</td><td>${esc(s.payment_status)}</td></tr></table>
<p class="n">Sandbox receipt — chargers and payments are simulated. Not a tax invoice until invoicing requirements are confirmed with an accountant.</p></body></html>`;
    await deps.db.sys((q) => audit(q, c, { tenantId: s.tenant_id as string, action: 'session.receipt.downloaded', category: 'data_access', targetType: 'session', targetId: s.id as string }));
    return c.body(html, 200, { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="tropos-receipt-${esc(s.receipt_number ?? s.id)}.html"`, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" });
  });

  // Crash/error reports from the apps (anonymous allowed; redacted; tightly limited by the rate limiter).
  const ClientError = z.object({ app: z.enum(['driver', 'operations', 'energy']), version: z.string().max(40), platform: z.string().max(20), message: z.string().max(500), stack: z.string().max(4000).optional(), screen: z.string().max(60).optional() });
  app.post('/v1/client-errors', async (c) => {
    const req = await body(c, ClientError);
    deps.errors.capture(new Error(`[${req.app} ${req.version} ${req.platform}] ${req.message}`), redact({ source: 'client', screen: req.screen, clientStack: req.stack?.split('\n').slice(0, 8).join(' | '), user: c.get('principal')?.userId ?? null }) as Record<string, unknown>);
    return c.json({ received: true }, 202);
  });
}
