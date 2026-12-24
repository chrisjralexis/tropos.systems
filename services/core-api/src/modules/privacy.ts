// Privacy self-service and governance:
//   • preferences & privacy-notice acknowledgement (auditable). Two notices: that of Tropos Driver, and that for people who work with Energy and
//     Field (C.11B). Each version is acknowledged for itself; a draft only where people are invented, never in production
//   • data export (portable JSON bundle of the caller's own data)
//   • erasure requests → reviewed by a platform administrator → personal data removed or
//     anonymised, while financial records, receipts and the audit trail are PRESERVED
//     (pseudonymous ids only; legal retention — confirm periods with counsel/accountant)
//   • configurable retention policies, enforced by the daily `retention.sweep` job.
import { recordSecurityEvent } from '../services/security';
import { clientIp } from '../http/client-ip';
import { NOT_INCLUDED, PARTS_HOURS, countOwn, positionOf, readOwn, stateOf, type State } from '../services/own-export';
import type { Hono } from 'hono';
import { z } from 'zod';
import { NOTICES, type NoticeKey } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
export const EXPORTS_PER_DAY = 5;
export const PRIVACY_NOTICE_VERSION = NOTICES.driver.version;
const keyOf = (version: string) => (Object.keys(NOTICES) as NoticeKey[]).find((k) => NOTICES[k].version === version);

const DEFAULT_PREFS = { noticeVersion: null as string | null, noticeAcknowledgedAt: null as string | null, productUpdates: false, researchContact: false,
  notify: { session: true, receipts: true, support: true, fleet: true, email: false } };

async function prefs(q: Queryable, userId: string) {
  const r = (await q.query<Row>('SELECT * FROM privacy_preferences WHERE user_id=$1', [userId])).rows[0];
  if (!r) return DEFAULT_PREFS;
  return { noticeVersion: (r.notice_version as string) ?? null, noticeAcknowledgedAt: iso(r.notice_acknowledged_at), productUpdates: !!r.product_updates, researchContact: !!r.research_contact,
    // C.7.3: e-mail copies of operational notifications are opt-in (off by default).
    notify: { session: !!r.notify_session, receipts: !!r.notify_receipts, support: !!r.notify_support, fleet: !!r.notify_fleet, email: !!r.notify_email } };
}

/** The notices, and which version of each this person has read. An earlier version is named, and does not count for the present one. */
async function noticesOf(q: Queryable, userId: string, draftsRefused: boolean) {
  const read = (await q.query<Row>('SELECT notice, version, acknowledged_at FROM privacy_notice_acknowledgements WHERE user_id=$1 ORDER BY acknowledged_at DESC, version', [userId])).rows;
  return Object.values(NOTICES).map((n) => {
    const own = read.filter((r) => r.notice === n.key), now = own.find((r) => r.version === n.version);
    return { key: n.key, version: n.version, status: n.status, title: n.title, acknowledgedAt: iso(now?.acknowledged_at) ?? null, canAcknowledge: n.status === 'approved' || !draftsRefused,
      earlier: own.filter((r) => r !== now).map((r) => ({ version: String(r.version), acknowledgedAt: iso(r.acknowledged_at) })) };
  });
}

/** Erase personal data for one user. Financial and audit records keep only the pseudonymous id. */
export async function eraseUser(q: Queryable, userId: string, at: string) {
  const counts: Record<string, number> = {};
  const run = async (key: string, sql: string, args: unknown[] = [userId]) => { counts[key] = (await q.query(sql + ' RETURNING 1', args)).rows.length; };
  await run('telemetry', `DELETE FROM vehicle_telemetry WHERE vehicle_id IN (SELECT id FROM vehicles WHERE owner_user_id=$1)`);
  await run('consents', `UPDATE consents SET revoked_at=coalesce(revoked_at,$2) WHERE subject_user_id=$1`, [userId, at]);
  await run('vehicles', `UPDATE vehicles SET plate='ERASED-' || substr(md5(id),1,8), telematics='none' WHERE owner_user_id=$1`);
  await run('supportText', `UPDATE support_cases SET description='[erased at the customer''s request]' WHERE reporter_user_id=$1`);
  await run('caseText', `UPDATE case_events SET body='[erased]' WHERE actor_user_id=$1 AND body IS NOT NULL`);
  await run('homeCharging', `DELETE FROM home_charging_entries WHERE user_id=$1`);
  await run('notifications', `DELETE FROM notifications WHERE user_id=$1`);
  await run('pushTokens', `DELETE FROM push_tokens WHERE user_id=$1`);
  await run('noticesRead', `DELETE FROM privacy_notice_acknowledgements WHERE user_id=$1`);
  await run('preferences', `DELETE FROM privacy_preferences WHERE user_id=$1`);
  await run('sessions', `UPDATE auth_sessions SET revoked_at=coalesce(revoked_at,$2), revoked_reason='erased', user_agent=NULL WHERE user_id=$1`, [userId, at]);
  await run('exports', `UPDATE data_requests SET result=NULL WHERE user_id=$1 AND kind='export'`);
  await run('memberships', `DELETE FROM memberships WHERE user_id=$1`);
  await q.query(`UPDATE users SET email='erased+' || id || '@erased.invalid', display_name='Erased user', phone=NULL, auth_subject=NULL,
    disabled_at=coalesce(disabled_at,$2), disabled_reason='erased', erased_at=$2, session_epoch=session_epoch+1 WHERE id=$1`, [userId, at]);
  return counts;
}

/** data_class → how to find expired rows. Classes marked 'keep' are never touched. */
const SWEEPS: Record<string, (days: number) => [string, (cut: string) => unknown[]]> = {
  vehicle_telemetry: () => ['DELETE FROM vehicle_telemetry WHERE observed_at < $1', (c) => [c]],
  telemetry_raw: () => ['DELETE FROM telemetry_raw WHERE received_at < $1', (c) => [c]],
  auth_sessions: () => ['DELETE FROM auth_sessions WHERE (revoked_at IS NOT NULL OR expires_at < now()) AND last_used_at < $1', (c) => [c]],
  rate_limit_buckets: () => ['DELETE FROM rate_limit_buckets WHERE window_start < $1', (c) => [c]],
  notifications: () => ['DELETE FROM notifications WHERE created_at < $1', (c) => [c]],
  jobs: () => [`DELETE FROM jobs WHERE state='done' AND updated_at < $1`, (c) => [c]],
  csms_messages: () => ['DELETE FROM csms_messages WHERE received_at < $1', (c) => [c]],
  data_exports: () => [`UPDATE data_requests SET result=NULL WHERE kind='export' AND completed_at < $1 AND result IS NOT NULL`, (c) => [c]],
};

export async function retentionSweep(deps: Deps): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await deps.db.sys(async (q) => {
    const policies = (await q.query<Row>(`SELECT data_class, retain_days, action FROM retention_policies WHERE action <> 'keep' AND retain_days IS NOT NULL`)).rows;
    for (const p of policies) {
      const f = SWEEPS[p.data_class as string];
      if (!f) continue;
      const [sql, args] = f(num(p.retain_days));
      const cut = new Date(deps.now().getTime() - num(p.retain_days) * 86_400_000).toISOString();
      out[p.data_class as string] = (await q.query(sql + ' RETURNING 1', args(cut))).rows.length;
    }
    await audit(q, { userId: null, role: 'system', cid: `retention-${deps.now().toISOString().slice(0, 10)}` }, { tenantId: null, action: 'privacy.retention.swept', category: 'consent', detail: out });
  });
  return out;
}

type Obstacle = 'erasure_off' | 'session_in_progress' | 'wallet_balance';
const REFUSAL: Record<Obstacle, string> = {
  erasure_off: 'erasing personal data is switched off: REAP has not decided yet who approves it and when (docs/19-privacy.md)',
  session_in_progress: 'the user has a charging session in progress',
  wallet_balance: 'wallet balance must be refunded to the customer before erasure',
};
const isPlatformAdmin = (p: { memberships: { role: string }[] }) => p.memberships.some((m) => m.role === 'platform_admin');

export function registerPrivacy(app: Hono<Env>, deps: Deps) {
  app.get('/v1/me/privacy', async (c) => {
    const p = requireAuth(c);
    const r = await deps.db.sys(async (q) => ({
      notices: await noticesOf(q, p.userId, deps.cfg.TROPOS_ENV === 'production'),
      preferences: await prefs(q, p.userId),
      consents: (await q.query<Row>('SELECT id, vehicle_id, purpose, provider, scopes, notice_version, granted_at, revoked_at FROM consents WHERE subject_user_id=$1 ORDER BY granted_at DESC', [p.userId])).rows
        .map((x) => ({ id: x.id, vehicleId: x.vehicle_id, purpose: x.purpose, provider: x.provider, scopes: x.scopes, noticeVersion: x.notice_version, grantedAt: iso(x.granted_at), revokedAt: iso(x.revoked_at) })),
      requests: (await q.query<Row>('SELECT id, kind, state, requested_at, completed_at, note FROM data_requests WHERE user_id=$1 ORDER BY requested_at DESC', [p.userId])).rows
        .map((x) => ({ id: x.id, kind: x.kind, state: x.state, requestedAt: iso(x.requested_at), completedAt: iso(x.completed_at), note: x.note ?? null })),
      // What the platform is configured to keep (shown to the person so the app never states a period it doesn't apply).
      retention: (await q.query<Row>('SELECT data_class, retain_days, action, basis FROM retention_policies ORDER BY data_class')).rows
        .map((x) => ({ dataClass: x.data_class, retainDays: x.retain_days == null ? null : Number(x.retain_days), action: x.action, basis: x.basis })),
    }));
    return c.json({ currentNoticeVersion: PRIVACY_NOTICE_VERSION, noticeStatus: 'draft — pending review by counsel', ...r });
  });

  const PrefsIn = z.object({
    acknowledgeNotice: z.enum([NOTICES.driver.version, NOTICES.work.version]).optional(),
    productUpdates: z.boolean().optional(), researchContact: z.boolean().optional(),
    notify: z.object({ session: z.boolean().optional(), receipts: z.boolean().optional(), support: z.boolean().optional(), fleet: z.boolean().optional(), email: z.boolean().optional() }).optional(),
  });
  app.post('/v1/me/privacy', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, PrefsIn), notice = req.acknowledgeNotice ? NOTICES[keyOf(req.acknowledgeNotice)!] : null, driver = notice?.key === 'driver';
    // Nobody real is asked to agree to a text that nobody has approved.
    if (notice?.status === 'draft' && deps.cfg.TROPOS_ENV === 'production') throw new ApiError('conflict', 'This notice is a draft. It can be read, but not acknowledged, until REAP has approved it.', { reason: 'notice_is_draft' });
    const out = await deps.db.sys(async (q) => {
      const cur = await prefs(q, p.userId);
      const n = { ...cur.notify, ...(req.notify ?? {}) };
      const now = deps.now().toISOString();
      await q.query(`INSERT INTO privacy_preferences (user_id, notice_version, notice_acknowledged_at, product_updates, research_contact, notify_session, notify_receipts, notify_support, notify_fleet, notify_email, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$11,$10)
        ON CONFLICT (user_id) DO UPDATE SET notice_version=EXCLUDED.notice_version, notice_acknowledged_at=EXCLUDED.notice_acknowledged_at, product_updates=EXCLUDED.product_updates,
          research_contact=EXCLUDED.research_contact, notify_session=EXCLUDED.notify_session, notify_receipts=EXCLUDED.notify_receipts, notify_support=EXCLUDED.notify_support, notify_fleet=EXCLUDED.notify_fleet, notify_email=EXCLUDED.notify_email, updated_at=EXCLUDED.updated_at`,
        [p.userId, driver ? notice!.version : cur.noticeVersion, driver ? now : cur.noticeAcknowledgedAt, req.productUpdates ?? cur.productUpdates, req.researchContact ?? cur.researchContact, n.session, n.receipts, n.support, n.fleet, now, n.email]);
      // The first time counts: reading the same version again changes nothing.
      if (notice) await q.query('INSERT INTO privacy_notice_acknowledgements (user_id, notice, version, acknowledged_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [p.userId, notice.key, notice.version, now]);
      // Auditable: what changed (flags only, no personal content).
      await audit(q, c, { tenantId: null, action: req.acknowledgeNotice ? 'privacy.notice.acknowledged' : 'privacy.preferences.updated', category: 'consent', targetType: 'user', targetId: p.userId,
        detail: { notice: req.acknowledgeNotice ?? null, productUpdates: req.productUpdates, researchContact: req.researchContact, notify: req.notify ?? null } });
      return prefs(q, p.userId);
    });
    return c.json(out);
  });

  app.post('/v1/me/export', async (c) => {
    const p = requireAuth(c);
    // Exports are complete copies of a person's data: at most EXPORTS_PER_DAY per account per day,
    // each recorded as a security event (a burst can indicate a stolen session).
    const since = new Date(deps.now().getTime() - 86_400_000).toISOString();
    const today = async (q: Queryable) => { if (Number((await q.query<Row>(`SELECT count(*) n FROM data_requests WHERE user_id=$1 AND kind='export' AND requested_at > $2`, [p.userId, since])).rows[0]!.n) >= EXPORTS_PER_DAY) throw new ApiError('rate_limited', `data exports are limited to ${EXPORTS_PER_DAY} per day`); };
    await deps.db.sys(today);
    await recordSecurityEvent(deps, { kind: 'data.export', userId: p.userId, ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS) });
    const id = newId('dsr');
    // Everything as of one moment, before this request is recorded.
    const { state, ...bundle } = await deps.db.snapshot(null, async (q) => {
      const state = await stateOf(q, p.userId), stored = await countOwn(q, p.userId), { records, next } = await readOwn(q, p.userId, null, undefined, state);
      const user = (await q.query<Row>('SELECT id, email, display_name, phone, locale, created_at, last_login_at, mfa_enrolled FROM users WHERE id=$1', [p.userId])).rows[0];
      // Every list has its key, also one that starts in a later part.
      return { state, format: 'tropos.export.v1', completeness: { complete: next == null, next, stored, notIncluded: NOT_INCLUDED }, user, privacy: await prefs(q, p.userId), ...Object.fromEntries(Object.keys(stored).map((k) => [k, []])), ...records };
    });
    await deps.db.sys(async (q) => {
      // Asked again, one after the other: copies that begin at the same moment do not pass the limit together (C.11C).
      await q.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [p.userId]); await today(q);
      await q.query(`INSERT INTO data_requests (id, user_id, kind, state, requested_at, completed_at, result) VALUES ($1,$2,'export','completed',$3,$3,$4)`, [id, p.userId, deps.now().toISOString(), JSON.stringify({ sizeBytes: JSON.stringify(bundle).length, records: Object.values(bundle.completeness.stored).reduce((x, y) => x + y, 0), inParts: bundle.completeness.next != null, state })]);
      await audit(q, c, { tenantId: null, action: 'privacy.export.generated', category: 'data_access', targetType: 'user', targetId: p.userId, detail: { request: id } });
    });
    c.header('content-disposition', `attachment; filename="tropos-export-${deps.now().toISOString().slice(0, 10)}.json"`);
    return c.json({ requestId: id, generatedAt: deps.now().toISOString(), ...bundle });
  });

  /** The rest of a copy that is too large for one answer (C.11A). It belongs to a request of the caller; it is not a new copy and has no count of its own. */
  app.post('/v1/me/export/:id/parts', async (c) => {
    const p = requireAuth(c), { after } = await body(c, z.object({ after: z.string().min(1).max(400) }));
    const since = new Date(deps.now().getTime() - PARTS_HOURS * 3_600_000).toISOString();
    const id = c.req.param('id');
    const part = await deps.db.snapshot(null, async (q) => {
      const made = (await q.query<{ result: { state?: State } | null }>(`SELECT result FROM data_requests WHERE id=$1 AND user_id=$2 AND kind='export' AND requested_at > $3`, [id, p.userId, since])).rows[0];
      if (!made) throw notFound('export');
      if (!positionOf(after)) throw new ApiError('bad_request', 'after must be the "next" of the answer before');
      const state = made.result?.state && { ...made.result.state, request: id };
      if (!state || (await stateOf(q, p.userId, state)).sum !== state.sum) throw new ApiError('conflict', 'Your data changed while the copy was being made, so the parts would not fit together. Begin a new copy.', { reason: 'changed_meanwhile' });
      return readOwn(q, p.userId, after, undefined, state);
    });
    return c.json({ requestId: c.req.param('id'), ...part });
  });

  const EraseIn = z.object({ confirm: z.literal('ERASE MY ACCOUNT'), reason: z.string().max(500).optional() });
  app.post('/v1/me/erasure', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, EraseIn);
    const id = newId('dsr');
    await deps.db.sys(async (q) => {
      if ((await q.query<Row>(`SELECT 1 FROM data_requests WHERE user_id=$1 AND kind='erasure' AND state='pending'`, [p.userId])).rows[0]) throw new ApiError('conflict', 'an erasure request is already pending');
      await q.query(`INSERT INTO data_requests (id, user_id, kind, note, requested_at) VALUES ($1,$2,'erasure',$3,$4)`, [id, p.userId, req.reason ?? null, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: 'privacy.erasure.requested', category: 'consent', targetType: 'data_request', targetId: id });
    });
    return c.json({ id, state: 'pending', note: 'A Tropos administrator reviews erasure requests. Financial records and receipts are retained for legal reasons with your identity removed.' }, 201);
  });

  const ProfileIn = z.object({ displayName: z.string().trim().min(2).max(80).optional(), phone: z.string().regex(/^\+?[0-9 ()-]{7,20}$/).nullable().optional(), locale: z.enum(['en-GD', 'en-GB', 'en-US']).optional() });
  app.post('/v1/me/profile', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ProfileIn);
    const r = await deps.db.sys(async (q) => {
      await q.query(`UPDATE users SET display_name=coalesce($2,display_name), phone=CASE WHEN $3::boolean THEN $4 ELSE phone END, locale=coalesce($5,locale) WHERE id=$1`,
        [p.userId, req.displayName ?? null, req.phone !== undefined, req.phone ?? null, req.locale ?? null]);
      await audit(q, c, { tenantId: null, action: 'user.profile.updated', category: 'auth', targetType: 'user', targetId: p.userId, detail: { fields: Object.keys(req) } });
      return (await q.query<Row>('SELECT id, email, display_name, phone, locale FROM users WHERE id=$1', [p.userId])).rows[0]!;
    });
    return c.json({ id: r.id, email: r.email, displayName: r.display_name, phone: r.phone ?? null, locale: r.locale });
  });

  // ── Governance (platform administrators) ──
  app.get('/v1/privacy/requests', async (c) => {
    const p = requireAuth(c);
    if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const r = await deps.db.sys(async (q) => ({
      ...cut((await q.query<Row>(`SELECT id, user_id, kind, state, requested_at, completed_at, decided_by FROM data_requests ORDER BY (state <> 'pending'), requested_at DESC, id LIMIT 201`)).rows),
      // Counted over all requests, not over the list: the list is cut.
      waiting: (await q.query<Row>(`SELECT count(*)::int n, min(requested_at) oldest FROM data_requests WHERE state='pending'`)).rows[0]!,
      administrators: (await q.query<Row>(`SELECT count(DISTINCT m.user_id)::int n FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.role='platform_admin' AND u.disabled_at IS NULL`)).rows[0]!,
    }));
    return c.json({
      truncated: r.truncated, waiting: num(r.waiting.n), oldestWaitingSince: iso(r.waiting.oldest), administrators: num(r.administrators.n), erasure: deps.cfg.PRIVACY_ERASURE,
      data: r.rows.map((x) => ({ id: x.id, userId: x.user_id, kind: x.kind, state: x.state, requestedAt: iso(x.requested_at), completedAt: iso(x.completed_at), decidedBy: x.decided_by ?? null })),
    });
  });

  // One request with its history (C.10.8, N10): read only. The list keeps to pseudonymous ids; the person's name and words are here, and
  // opening them is itself an entry in the audit log.
  app.get('/v1/privacy/requests/:id', async (c) => {
    const p = requireAuth(c);
    if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>(`SELECT d.id, d.user_id, d.kind, d.state, d.note, d.requested_at, d.completed_at, d.decided_by, u.display_name, u.erased_at
        FROM data_requests d JOIN users u ON u.id=d.user_id WHERE d.id=$1`, [c.req.param('id')])).rows[0];
      if (!r) throw notFound('request');
      const waiting = r.state === 'pending';
      await audit(q, c, { tenantId: null, action: 'privacy.request.viewed', category: 'data_access', targetType: 'data_request', targetId: r.id as string });
      const history = (await q.query<Row>(`SELECT id, action, actor_user_id, actor_role, occurred_at FROM audit_events
        WHERE (target_type='data_request' AND target_id=$1) OR (target_type='user' AND target_id=$2 AND detail->>'request'=$1)
        ORDER BY occurred_at DESC, id DESC LIMIT 201`, [r.id, r.user_id])).rows;
      return {
        id: r.id, kind: r.kind, state: r.state, requestedAt: iso(r.requested_at), completedAt: iso(r.completed_at), decidedBy: r.decided_by ?? null,
        person: { userId: r.user_id, displayName: r.display_name, erasedAt: iso(r.erased_at) },
        // While a request waits the note holds the person's own words; the decision replaces them with its reason.
        note: r.note ?? null, noteFrom: r.note == null ? null : waiting ? 'person' : 'administrator',
        obstacles: waiting && r.kind === 'erasure' ? await obstacles(q, r.user_id as string) : [],
        history: history.slice(0, 200).map((e) => ({ id: num(e.id), at: iso(e.occurred_at), action: e.action, actorUserId: e.actor_user_id ?? null, actorRole: e.actor_role ?? null })), historyTruncated: history.length > 200,
      };
    });
    return c.json(out);
  });
  /** Why an erasure cannot be approved now. The decision asks the same questions. */
  const obstacles = async (q: Queryable, uid: string): Promise<Obstacle[]> => {
    const open = (await q.query<Row>(`SELECT count(*)::int n FROM charging_sessions WHERE user_id=$1 AND state IN ('requested','authorising','handshake','charging','suspended','finishing')`, [uid])).rows[0]!;
    const w = (await q.query<Row>(`SELECT balance_minor FROM wallets WHERE user_id=$1`, [uid])).rows[0];
    return [...(deps.cfg.PRIVACY_ERASURE === 'off' ? ['erasure_off' as const] : []), ...(num(open.n) > 0 ? ['session_in_progress' as const] : []), ...(w && num(w.balance_minor) > 0 ? ['wallet_balance' as const] : [])];
  };

  const Decide = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().min(5).max(500) });
  app.post('/v1/privacy/requests/:id/decide', async (c) => {
    const p = requireAuth(c);
    if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, Decide);
    const at = deps.now().toISOString();
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>(`SELECT * FROM data_requests WHERE id=$1 AND kind='erasure' FOR UPDATE`, [c.req.param('id')])).rows[0];
      if (!r) throw notFound('erasure request');
      if (r.state !== 'pending') throw new ApiError('conflict', 'request already decided');
      const uid = r.user_id as string;
      if (uid === p.userId) throw new ApiError('forbidden', 'another administrator must decide your own request');
      if (req.decision === 'approve') {
        const [first] = await obstacles(q, uid);
        if (first) throw new ApiError(first === 'erasure_off' ? 'conflict' : 'unprocessable', REFUSAL[first]);
      }
      const counts = req.decision === 'approve' ? await eraseUser(q, uid, at) : null;
      await q.query(`UPDATE data_requests SET state=$2, completed_at=$3, decided_by=$4, note=$5, result=$6 WHERE id=$1`,
        [r.id, req.decision === 'approve' ? 'completed' : 'rejected', at, p.userId, req.note, counts ? JSON.stringify(counts) : null]);
      await audit(q, c, { tenantId: null, action: req.decision === 'approve' ? 'privacy.erasure.completed' : 'privacy.erasure.rejected', category: 'consent', targetType: 'user', targetId: uid, detail: { request: r.id, ...counts } });
      return { id: r.id, state: req.decision === 'approve' ? 'completed' : 'rejected', erased: counts };
    });
    if (out.state === 'completed') await deps.sessions.revokeAll(String((await deps.db.sys((q) => q.query<Row>('SELECT user_id FROM data_requests WHERE id=$1', [out.id]))).rows[0]!.user_id), 'erased');
    return c.json(out);
  });

  app.get('/v1/privacy/retention', async (c) => {
    const p = requireAuth(c);
    if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM retention_policies ORDER BY data_class'))).rows;
    return c.json({ status: 'proposal — confirm with counsel before production', data: rows.map((r) => ({ dataClass: r.data_class, retainDays: r.retain_days == null ? null : num(r.retain_days), action: r.action, basis: r.basis, updatedAt: iso(r.updated_at) })) });
  });
  const RetIn = z.object({ retainDays: z.number().int().min(1).max(3650), reason: z.string().trim().min(5).max(300) });
  app.post('/v1/privacy/retention/:dataClass', async (c) => {
    const p = requireAuth(c);
    if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, RetIn);
    const r = await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM retention_policies WHERE data_class=$1', [c.req.param('dataClass')])).rows[0];
      if (!cur) throw notFound('retention policy');
      if (cur.action === 'keep') throw new ApiError('unprocessable', 'financial and audit records are kept; their retention is a legal decision, not a setting');
      // Shortening deletes data sooner: it needs a second administrator (POST /v1/platform/approvals, kind retention_shorten).
      if (cur.retain_days != null && req.retainDays < Number(cur.retain_days)) throw new ApiError('conflict', 'shortening a retention period needs a second administrator\'s approval (kind retention_shorten)');
      await q.query('UPDATE retention_policies SET retain_days=$2, updated_at=$3 WHERE data_class=$1', [cur.data_class, req.retainDays, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: 'privacy.retention.changed', category: 'config', targetType: 'retention_policy', targetId: cur.data_class as string, detail: { from: cur.retain_days, to: req.retainDays, reason: req.reason } });
      return { dataClass: cur.data_class, retainDays: req.retainDays };
    });
    return c.json(r);
  });
}
