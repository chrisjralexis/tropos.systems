// Onboarding and account administration: invitations, memberships, deactivation,
// "sign out everywhere". Works with dev auth (synthetic accounts) and is the
// same flow a managed IdP uses (OIDC subject linked on acceptance).
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { createHash, randomBytes } from 'node:crypto';
import { permissionsFor, ROLES, type Role } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, audit, body, iso, newId, num, requireAuth } from './common';
import { hasPerm, tenantsWith, type Principal } from '../auth/principal';
import { assertWithinLimit } from './saas';
import { queueMessage } from '../services/messages';
import type { Queryable } from '../db/db';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** Roles an organisation admin may grant inside their own organisation. */
const DELEGABLE: readonly Role[] = ROLES.filter((r) => r !== 'platform_admin' && r !== 'gov_analyst' && r !== 'utility_analyst');

const ADMINISTERS: readonly Role[] = ROLES.filter((r) => r !== 'platform_admin' && permissionsFor([r]).has('users.manage'));
const PLATFORM = 'ten_platform';

function canAdminister(p: Principal, tenantId: string, role: Role): boolean {
  if (!hasPerm(p, 'users.manage', tenantId)) return false;
  if (p.memberships.some((m) => m.role === 'platform_admin')) return true;
  return DELEGABLE.includes(role);
}

/**
 * C.7.3: queued for e-mail right after the invitation commits (the outbox is a privileged table; the invitation itself is written under RLS or by the
 * platform administrator). If queueing fails the invitation still exists, the failure is reported to the administrator (delivery: not_queued) and captured;
 * revoking and inviting again sends a new link. C.11B: also for the first administrator of a new organisation, whom nothing reached before.
 */
export async function sendInvitation(deps: Deps, i: { id: string; tenantId: string; email: string; role: string; token: string; expires: string; by: string }): Promise<string> {
  try {
    return (await deps.db.sys(async (q) => {
      const t = (await q.query<{ name: string }>('SELECT name FROM tenants WHERE id=$1', [i.tenantId])).rows[0];
      return queueMessage(q, deps.cfg, deps.now(), { template: 'invitation.organisation', to: i.email.toLowerCase(), secret: i.token, secretExpiresAt: i.expires, idempotencyKey: `invitation:${i.id}`,
        tenantId: i.tenantId, subjectType: 'invitation', subjectId: i.id, createdBy: i.by, params: { organisationName: t?.name ?? null, role: i.role, expiresAt: i.expires, product: 'operations' } });
    })).state;
  } catch (e) { deps.errors.capture(e, { component: 'invitation.message' }); return 'not_queued'; }
}

/**
 * C.11C: at most one open link for a person, an organisation and a role. Before, each new invitation left the earlier ones valid: whoever took one back, or took
 * the access away, left a way in for up to seven days. Called when somebody is invited again, and when access is granted, narrowed or taken away.
 * The locks make simultaneous calls wait for each other. role null: every role.
 */
async function endOpenInvitations(q: Queryable, tenantId: string, email: string, role: string | null, at: string): Promise<void> {
  await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`invitation:${tenantId}:${email.toLowerCase()}`]);
  await q.query('UPDATE invitations SET revoked_at=$4 WHERE tenant_id=$1 AND lower(email)=lower($2) AND ($3::text IS NULL OR role=$3) AND accepted_at IS NULL AND revoked_at IS NULL', [tenantId, email, role, at]);
}
/** Is this person an administrator of the organisation at this moment? Asked inside the transaction that acts: the right may have ended since the request began, or since an invitation was sent. */
const administersNow = async (q: Queryable, userId: string, tenantId: string) => (await q.query<Row>(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id JOIN tenants t ON t.id=m.tenant_id
  WHERE m.user_id=$1 AND u.disabled_at IS NULL AND t.status='active' AND (m.role='platform_admin' OR (m.tenant_id=$2 AND m.role = ANY($3::text[])))`, [userId, tenantId, ADMINISTERS])).rows.length > 0;
/** Changes of who has access to an organisation, one after the other. Two administrators who removed each other at the same moment left the organisation without one. */
async function changeAccess(q: Queryable, p: Principal, tenantIds: string[]): Promise<void> {
  for (const t of [...new Set(tenantIds)].sort()) {
    await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`access:${t}`]);
    if (!(await administersNow(q, p.userId, t)) && !(p.grants ?? []).some((g) => g.tenantId === t && g.permissions.includes('users.manage'))) throw new ApiError('forbidden', 'you no longer administer this organisation');
  }
}
/** Platform staff never become members of customer organisations, and nobody is both: their access to customer data is by approved grant only, which needs a second
 *  person. Asked by every route on which somebody joins an organisation. The lock is that of the person, so two routes at once cannot both pass. */
async function notBoth(q: Queryable, email: string, tenantId: string): Promise<void> {
  await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`person:${email.trim().toLowerCase()}`]);
  const other = (await q.query<Row>(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id WHERE lower(u.email)=lower($1) AND CASE WHEN $2 = '${PLATFORM}' THEN m.tenant_id <> '${PLATFORM}' ELSE (m.role='platform_admin' OR m.tenant_id='${PLATFORM}') END`, [email.trim(), tenantId])).rows[0];
  if (other) throw new ApiError('forbidden', tenantId === PLATFORM ? 'a member of a customer organisation cannot become platform staff with the same account' : 'platform administrators cannot join customer organisations; request support access instead');
}
const emailOf = async (q: Queryable, userId: string) => String((await q.query<Row>('SELECT email FROM users WHERE id=$1', [userId])).rows[0]?.email ?? '');

export function registerIdentity(app: Hono<Env>, deps: Deps) {
  const Invite = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), email: z.email().max(254), role: z.enum(ROLES), siteIds: z.array(z.string().max(64)).max(50).optional() });
  app.post('/v1/invitations', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Invite);
    if (!canAdminister(p, req.tenantId, req.role)) throw new ApiError('forbidden', 'cannot invite to this organisation with this role');
    if (req.email.toLowerCase() === p.email.toLowerCase()) throw new ApiError('forbidden', 'you cannot invite yourself');
    if (deps.cfg.AUTH_MODE === 'dev' && !req.email.endsWith('@example.invalid')) throw new ApiError('unprocessable', 'sandbox invitations are limited to @example.invalid addresses');
    const token = randomBytes(24).toString('base64url');
    const id = newId('inv');
    const expires = new Date(deps.now().getTime() + 7 * 86_400_000).toISOString();
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      await endOpenInvitations(q, req.tenantId, req.email, req.role, deps.now().toISOString());
      await q.query(`INSERT INTO invitations (id,tenant_id,email,role,site_ids,token_hash,invited_by,expires_at) VALUES ($1,$2,lower($3),$4,$5,$6,$7,$8)`,
        [id, req.tenantId, req.email, req.role, req.siteIds ?? null, sha(token), p.userId, expires]);
      await audit(q, c, { tenantId: req.tenantId, action: 'user.invited', category: 'auth', targetType: 'invitation', targetId: id, detail: { role: req.role } });
    });
    const delivery = await sendInvitation(deps, { id, tenantId: req.tenantId, email: req.email, role: req.role, token, expires, by: p.userId });
    // Production: the token is emailed, never returned. Sandbox returns it so testers can accept.
    return c.json({ id, expiresAt: expires, delivery, ...(deps.cfg.TROPOS_ENV === 'production' ? {} : { token }) }, 201);
  });

  app.get('/v1/invitations', async (c) => {
    const p = requireAuth(c);
    const t = tenantsWith(p, 'users.manage');
    if (t !== '*' && !t.length) throw new ApiError('forbidden', 'users.manage required');
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT id, tenant_id, email, role, site_ids, expires_at, accepted_at, revoked_at, created_at FROM invitations WHERE $1 OR tenant_id = ANY($2)
      ORDER BY (revoked_at IS NOT NULL OR accepted_at IS NOT NULL OR expires_at < $3), created_at DESC, id LIMIT 201`, [t === '*', t === '*' ? [] : t, deps.now()]))).rows);
    const now = deps.now().getTime();
    return c.json({ truncated, data: rows.map((r) => ({ id: r.id, tenantId: r.tenant_id, email: r.email, role: r.role, siteIds: r.site_ids,
      state: r.revoked_at ? 'revoked' : r.accepted_at ? 'accepted' : Date.parse(iso(r.expires_at)!) < now ? 'expired' : 'pending', expiresAt: iso(r.expires_at), createdAt: iso(r.created_at) })) });
  });

  app.post('/v1/invitations/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const inv = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM invitations WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!inv || !hasPerm(p, 'users.manage', inv.tenant_id as string)) throw notFound('invitation');
    await deps.db.sys(async (q) => {
      // Guarded update (C.3 INV-01): if an acceptance committed first, say so instead of reporting a revocation that
      // did not happen. The row lock serialises this with an acceptance in progress.
      const upd = await q.query<Row>(`UPDATE invitations SET revoked_at=coalesce(revoked_at,$2) WHERE id=$1 AND accepted_at IS NULL RETURNING id`, [inv.id, deps.now().toISOString()]);
      if (!upd.rows[0]) throw new ApiError('conflict', 'this invitation has already been accepted; remove the membership instead');
      await audit(q, c, { tenantId: inv.tenant_id as string, action: 'user.invitation.revoked', category: 'auth', targetType: 'invitation', targetId: inv.id as string });
    });
    return c.json({ id: inv.id, state: 'revoked' });
  });

  const Accept = z.object({ token: z.string().min(20).max(100), displayName: z.string().trim().min(2).max(80) });
  app.post('/v1/invitations/accept', async (c) => {
    const req = await body(c, Accept);
    // OIDC: the invitee must be signed in with the identity provider, AS THE INVITED PERSON (C.3 INV-02): the token's
    // e-mail must be the invited address and not marked unverified. Before, any signed-in identity holding the link
    // could accept, and its subject could be bound to the invitee's existing account.
    let authSubject: string | null = null, idpEmail: string | null = null;
    if (deps.cfg.AUTH_MODE === 'oidc') {
      const h = c.req.header('authorization');
      if (!h?.startsWith('Bearer ')) throw new ApiError('unauthenticated', 'sign in with the identity provider to accept');
      // C.7.2 (C7-03): a Tropos session token, or an invalid IdP token, is a clear 401, not a server error.
      const v = await deps.auth.verify(h.slice(7)).catch(() => { throw new ApiError('unauthenticated', 'an identity-provider token is required to accept an invitation (a Tropos session token is not accepted here); sign in with the identity provider again'); });
      authSubject = v.sub;
      // C.4.6: fail closed. A missing email_verified claim counts as verified only where the deployment declares its
      // approved IdP issues verified addresses alone (OIDC_EMAIL_VERIFIED=implied).
      const verified = v.emailVerified === true || (v.emailVerified === undefined && deps.cfg.OIDC_EMAIL_VERIFIED === 'implied');
      if (!v.email || !verified) throw new ApiError('forbidden', 'sign in with a verified e-mail address to accept this invitation');
      idpEmail = v.email;
    }
    const sha0 = sha(req.token);
    const { result, inv } = await deps.db.sys(async (q) => {
      // Read and lock the invitation INSIDE the accepting transaction (C.3 INV-01): concurrent acceptances of the same
      // link, or a revocation racing an acceptance, are serialised; only one can succeed, and a revoked link cannot.
      const to = (await q.query<Row>('SELECT email, tenant_id FROM invitations WHERE token_hash=$1', [sha0])).rows[0]; // neither of the two ever changes
      if (to) await notBoth(q, String(to.email), String(to.tenant_id)); // before the invitation is locked, in the order of the other routes
      const inv = (await q.query<Row>('SELECT * FROM invitations WHERE token_hash=$1 FOR UPDATE', [sha0])).rows[0];
      if (!inv || inv.revoked_at || inv.accepted_at || Date.parse(iso(inv.expires_at)!) < deps.now().getTime()) throw new ApiError('unprocessable', 'invitation is invalid, used, revoked or expired');
      if (idpEmail !== null && idpEmail.trim().toLowerCase() !== String(inv.email).trim().toLowerCase())
        throw new ApiError('forbidden', 'this invitation was sent to a different e-mail address; sign in as the invited person');
      // An invitation is worth what its sender may do now: it ends with the right to invite. (The first one of an installation is sent by the system.)
      if (inv.invited_by && inv.invited_by !== 'usr_system' && !(await administersNow(q, String(inv.invited_by), String(inv.tenant_id)))) throw new ApiError('unprocessable', 'invitation is invalid, used, revoked or expired');
      const existing = (await q.query<Row>('SELECT id, session_epoch, auth_subject, disabled_at FROM users WHERE lower(email)=lower($1)', [inv.email])).rows[0];
      if (existing?.disabled_at) throw new ApiError('forbidden', 'this account is deactivated; an administrator has to reactivate it first');
      if (authSubject) {
        // One person, one IdP identity: an account bound to another subject is not re-bound here (account recovery
        // clears the binding first), and a subject already linked to a different account cannot be reused.
        if (existing?.auth_subject && existing.auth_subject !== authSubject) throw new ApiError('conflict', 'this account is linked to a different sign-in; use that sign-in or ask an administrator to recover the account');
        const other = (await q.query<Row>('SELECT id FROM users WHERE auth_subject=$1 AND id <> coalesce($2, \'\')', [authSubject, existing?.id ?? null])).rows[0];
        if (other) throw new ApiError('conflict', 'this sign-in is already linked to another Tropos account');
      }
      const userId = (existing?.id as string) ?? newId('usr').toLowerCase();
      // COMM-02 / C2-LIC-02: a person new to this organisation takes a licensed seat (checked under the entitlement
      // lock, in this transaction, so concurrent acceptances cannot exceed it). Someone who already holds any role
      // here (an extra role, a re-invitation) is not a new seat.
      if (!existing || !(await q.query<Row>('SELECT 1 FROM memberships WHERE tenant_id=$1 AND user_id=$2', [inv.tenant_id, existing.id])).rows[0])
        await assertWithinLimit(deps, q, inv.tenant_id as string, 'user');
      if (!existing) await q.query('INSERT INTO users (id, auth_subject, email, display_name) VALUES ($1,$2,$3,$4)', [userId, authSubject, inv.email, req.displayName]);
      else if (authSubject) await q.query('UPDATE users SET auth_subject=coalesce(auth_subject,$2) WHERE id=$1', [userId, authSubject]);
      await q.query(`INSERT INTO memberships (tenant_id,user_id,role,site_ids,granted_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id,user_id,role) DO UPDATE SET site_ids=EXCLUDED.site_ids`,
        [inv.tenant_id, userId, inv.role, inv.site_ids, inv.invited_by]);
      const upd = await q.query<Row>('UPDATE invitations SET accepted_at=$2, accepted_user_id=$3 WHERE id=$1 AND accepted_at IS NULL AND revoked_at IS NULL RETURNING id', [inv.id, deps.now().toISOString(), userId]);
      if (!upd.rows[0]) throw new ApiError('unprocessable', 'invitation is invalid, used, revoked or expired');
      await audit(q, { userId, role: inv.role as string, cid: c.get('cid') }, { tenantId: inv.tenant_id as string, action: 'user.invitation.accepted', category: 'auth', targetType: 'user', targetId: userId });
      return { result: { userId, epoch: num(existing?.session_epoch) }, inv };
    });
    const token = deps.cfg.AUTH_MODE === 'dev' && deps.auth.issueDevToken ? await deps.auth.issueDevToken(result.userId, result.epoch) : undefined;
    return c.json({ userId: result.userId, tenantId: inv.tenant_id, role: inv.role, ...(token ? { token } : {}) }, 201);
  });

  const Grant = z.object({ userId: z.string().regex(/^usr_[a-z0-9_]+$/), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), role: z.enum(ROLES), siteIds: z.array(z.string().max(64)).max(50).nullable().optional() });
  app.post('/v1/memberships', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Grant);
    if (req.userId === p.userId) throw new ApiError('forbidden', 'you cannot change your own access');
    if (!canAdminister(p, req.tenantId, req.role)) throw new ApiError('forbidden', 'cannot grant this role in this organisation');
    await deps.db.sys(async (q) => {
      await changeAccess(q, p, [req.tenantId]);
      if (!(await q.query<Row>('SELECT 1 FROM users WHERE id=$1', [req.userId])).rows[0]) throw notFound('user');
      await notBoth(q, await emailOf(q, req.userId), req.tenantId);
      // Same seat rule as invitation acceptance: the other route by which a person joins an organisation.
      if (!(await q.query<Row>('SELECT 1 FROM memberships WHERE tenant_id=$1 AND user_id=$2', [req.tenantId, req.userId])).rows[0])
        await assertWithinLimit(deps, q, req.tenantId, 'user');
      await q.query(`INSERT INTO memberships (tenant_id,user_id,role,site_ids,granted_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id,user_id,role) DO UPDATE SET site_ids=EXCLUDED.site_ids, granted_by=EXCLUDED.granted_by`,
        [req.tenantId, req.userId, req.role, req.siteIds ?? null, p.userId]);
      await endOpenInvitations(q, req.tenantId, await emailOf(q, req.userId), req.role, deps.now().toISOString()); // an older link would overwrite what was decided now
      await audit(q, c, { tenantId: req.tenantId, action: 'membership.granted', category: 'auth', targetType: 'user', targetId: req.userId, detail: { role: req.role, siteIds: req.siteIds ?? null } });
    });
    return c.json({ userId: req.userId, tenantId: req.tenantId, role: req.role, siteIds: req.siteIds ?? null }, 201);
  });

  const Revoke = z.object({ userId: z.string().regex(/^usr_[a-z0-9_]+$/), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), role: z.enum(ROLES) });
  app.post('/v1/memberships/revoke', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Revoke);
    if (req.userId === p.userId) throw new ApiError('forbidden', 'you cannot change your own access');
    if (!canAdminister(p, req.tenantId, req.role)) throw new ApiError('forbidden', 'cannot revoke this role in this organisation');
    await deps.db.sys(async (q) => {
      await changeAccess(q, p, [req.tenantId]);
      const r = await q.query<Row>('DELETE FROM memberships WHERE tenant_id=$1 AND user_id=$2 AND role=$3 RETURNING 1', [req.tenantId, req.userId, req.role]);
      if (!r.rows.length) throw notFound('membership'); // nothing was taken away, so nothing is recorded as taken away
      { await q.query('UPDATE users SET session_epoch = session_epoch + 1 WHERE id=$1', [req.userId]); await endOpenInvitations(q, req.tenantId, await emailOf(q, req.userId), req.role, deps.now().toISOString()); }
      await audit(q, c, { tenantId: req.tenantId, action: 'membership.revoked', category: 'auth', targetType: 'user', targetId: req.userId, detail: { role: req.role } });
    });
    return c.json({ revoked: true });
  });

  async function setDisabled(c: Context<Env, any>, disable: boolean) {
    const p = requireAuth(c);
    const target = c.req.param('id')!;
    if (target === p.userId) throw new ApiError('forbidden', 'you cannot deactivate yourself');
    const ms = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id, role FROM memberships WHERE user_id=$1', [target]))).rows;
    if (!ms.length) throw notFound('user');
    // Must administer EVERY organisation the user belongs to (or be platform admin).
    const ok = ms.every((m) => canAdminister(p, m.tenant_id as string, m.role as Role));
    if (!ok) throw new ApiError('forbidden', 'user belongs to organisations or roles you do not administer');
    let given: unknown = {}; if (disable) try { given = JSON.parse((await c.req.text()) || '{}'); } catch { throw new ApiError('bad_request', 'body must be JSON'); }
    const said = z.object({ reason: z.string().max(500).optional() }).safeParse(given); if (!said.success) throw new ApiError('bad_request', 'reason must be a text of at most 500 characters');
    const reason = disable ? said.data.reason ?? 'deactivated by administrator' : null;
    await deps.db.sys(async (q) => {
      await changeAccess(q, p, ms.map((m) => m.tenant_id as string));
      // A suspension by Tropos (a suspected takeover, for example) is lifted by Tropos, with its reason and its security event.
      const u = (await q.query<Row>('SELECT suspended_by_platform FROM users WHERE id=$1 FOR UPDATE', [target])).rows[0];
      if (!disable && u?.suspended_by_platform) throw new ApiError('forbidden', 'Tropos has suspended this account; ask Tropos support to reactivate it');
      await q.query(`UPDATE users SET disabled_at=$2, disabled_reason=$3, session_epoch = session_epoch + 1 WHERE id=$1`, [target, disable ? deps.now().toISOString() : null, reason]);
      if (disable) for (const t of new Set(ms.map((m) => m.tenant_id as string))) await endOpenInvitations(q, t, await emailOf(q, target), null, deps.now().toISOString());
      for (const t of new Set(ms.map((m) => m.tenant_id as string))) await audit(q, c, { tenantId: t, action: disable ? 'user.deactivated' : 'user.reactivated', category: 'auth', targetType: 'user', targetId: target });
    });
    if (disable) await deps.sessions.revokeAll(target, 'deactivated');
    return c.json({ userId: target, active: !disable });
  }

  // Account recovery. Credentials (password, MFA factors) are recovered at the identity provider.
  // When a person loses access to their IdP identity entirely, an administrator of EVERY organisation
  // they belong to can unlink it: sessions are revoked and a single-use re-link invitation is issued
  // for the same email. Memberships are preserved. Fully audited.
  app.post('/v1/users/:id/recover', async (c) => {
    const p = requireAuth(c);
    const target = c.req.param('id');
    if (target === p.userId) throw new ApiError('forbidden', 'ask another administrator to recover your account');
    const ms = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id, role FROM memberships WHERE user_id=$1 ORDER BY tenant_id, role', [target]))).rows;
    if (!ms.length) throw notFound('user');
    if (!ms.every((m) => canAdminister(p, m.tenant_id as string, m.role as Role))) throw new ApiError('forbidden', 'user belongs to organisations or roles you do not administer');
    const token = randomBytes(24).toString('base64url');
    const id = newId('inv');
    const expires = new Date(deps.now().getTime() + 2 * 86_400_000).toISOString();
    const first = ms[0]!;
    await deps.db.sys(async (q) => {
      const u = (await q.query<Row>('SELECT email FROM users WHERE id=$1', [target])).rows[0]!;
      await q.query('UPDATE users SET auth_subject=NULL, session_epoch = session_epoch + 1 WHERE id=$1', [target]);
      await endOpenInvitations(q, first.tenant_id as string, String(u.email), first.role as string, deps.now().toISOString());
      await q.query(`INSERT INTO invitations (id,tenant_id,email,role,site_ids,token_hash,invited_by,expires_at) SELECT $1,$2,email,$3,(SELECT site_ids FROM memberships WHERE user_id=$6 AND tenant_id=$2 AND role=$3),$4,$5,$7 FROM users WHERE id=$6`,
        [id, first.tenant_id, first.role, sha(token), p.userId, target, expires]);
      for (const t of new Set(ms.map((m) => m.tenant_id as string))) await audit(q, c, { tenantId: t, action: 'user.recovery.started', category: 'auth', targetType: 'user', targetId: target });
    });
    await deps.sessions.revokeAll(target, 'account_recovery');
    return c.json({ userId: target, invitationId: id, expiresAt: expires, ...(deps.cfg.TROPOS_ENV === 'production' ? {} : { token }) }, 201);
  });
  app.post('/v1/users/:id/deactivate', (c) => setDisabled(c, true));
  app.post('/v1/users/:id/reactivate', (c) => setDisabled(c, false));

  // Ends every session for the caller (dev tokens via epoch; OIDC sessions must also be revoked at the IdP).
  app.post('/v1/auth/logout-all', async (c) => {
    const p = requireAuth(c);
    await deps.db.sys(async (q) => {
      await q.query('UPDATE users SET session_epoch = session_epoch + 1 WHERE id=$1', [p.userId]);
      await audit(q, c, { tenantId: null, action: 'auth.logout_all', category: 'auth', targetType: 'user', targetId: p.userId });
    });
    await deps.sessions.revokeAll(p.userId, 'logout_all');
    return c.json({ signedOut: true });
  });
}
