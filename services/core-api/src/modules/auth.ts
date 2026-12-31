// Sign-in: exchange of an identity-provider token for a Tropos session, renewal, sign-out, the caller’s sessions and /v1/me. Development sign-in in demo and test only.
import { recordSecurityEvent } from '../services/security';
import { refuseUnlessAdministrator } from '../services/recovery';
import { clientIp } from '../http/client-ip';
import type { Hono } from 'hono';
import { z } from 'zod';
import { DevLoginRequest, type Me } from '@tropos/shared';
import { hasMfa, loadPrincipal, PRIVILEGED_ROLES } from '../auth/principal';
import type { Deps, Env } from './common';
import { audit, body, requireAuth } from './common';
import { ApiError } from '../http/errors';

export function registerAuth(app: Hono<Env>, deps: Deps) {
  // Development / invite-only beta sign-in for SYNTHETIC fixture accounts.
  // Disabled when AUTH_MODE=oidc; config refuses dev auth in production.
  app.post('/v1/auth/dev-login', async (c) => {
    if (deps.cfg.AUTH_MODE !== 'dev' || !deps.auth.issueDevToken) throw new ApiError('not_found', 'route not found');
    const { email } = await body(c, DevLoginRequest);
    const u = (await deps.db.sys((q) => q.query<{ id: string; session_epoch: number }>('SELECT id, session_epoch FROM users WHERE lower(email)=lower($1) AND disabled_at IS NULL', [email]))).rows[0];
    if (!u || !email.endsWith('@example.invalid')) {
      await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.dev_login.failed', category: 'auth' }));
      throw new ApiError('unauthenticated', 'unknown development account');
    }
    await refuseUnlessAdministrator(deps.recovery, (await loadPrincipal(deps.db, u.id, 'dev', 'any', deps.now()))?.memberships.map((m) => m.role) ?? []);
    const token = await deps.auth.issueDevToken(u.id, Number(u.session_epoch));
    await deps.db.sys(async (q) => {
      await q.query('UPDATE users SET last_login_at=$2 WHERE id=$1', [u.id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: 'auth.dev_login', category: 'auth', targetType: 'user', targetId: u.id });
    });
    return c.json({ token, tokenType: 'Bearer', expiresIn: 8 * 3600 });
  });

  // Exchange an identity-provider token (OIDC ID/access token; in the demo profile also a dev token)
  // for a Tropos session: short-lived access token + rotating refresh token.
  const SessionReq = z.object({ idToken: z.string().min(20).max(8192) });
  app.post('/v1/auth/session', async (c) => {
    const { idToken } = await body(c, SessionReq);
    let tok;
    try { tok = await deps.auth.verify(idToken); } catch { throw new ApiError('unauthenticated', 'identity token rejected'); }
    const p = await loadPrincipal(deps.db, tok.sub, tok.kind, tok.epoch, deps.now());
    if (!p) {
      await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.session.denied', category: 'auth', detail: { reason: 'no_linked_account' } }));
      throw new ApiError('unauthenticated', 'no Tropos account is linked to this identity — accept your invitation first');
    }
    await refuseUnlessAdministrator(deps.recovery, p.memberships.map((m) => m.role));
    const mfa = tok.kind === 'oidc' ? hasMfa(tok.amr) : false;
    if (tok.kind === 'oidc' && p.memberships.some((m) => PRIVILEGED_ROLES.includes(m.role)) && !mfa) {
      throw new ApiError('forbidden', 'mfa_required: privileged accounts must sign in with multi-factor authentication');
    }
    const s = await deps.sessions.start(p.userId, tok.kind, mfa, c.req.header('user-agent'));
    await deps.db.sys(async (q) => {
      await q.query('UPDATE users SET last_login_at=$2 WHERE id=$1', [p.userId, deps.now().toISOString()]);
      await audit(q, { userId: p.userId, role: p.memberships[0]?.role ?? null, cid: c.get('cid') }, { tenantId: null, action: 'auth.session.started', category: 'auth', targetType: 'session', targetId: s.sessionId, detail: { method: tok.kind, mfa } });
    });
    return c.json({ tokenType: 'Bearer', ...s }, 201);
  });

  const RefreshReq = z.object({ refreshToken: z.string().min(20).max(200) });
  app.post('/v1/auth/refresh', async (c) => {
    const { refreshToken } = await body(c, RefreshReq);
    const r = await deps.sessions.refresh(refreshToken);
    if ('error' in r) {
      if (r.error === 'reused') {
        await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.refresh.reuse_detected', category: 'auth' }));
        await recordSecurityEvent(deps, { kind: 'auth.refresh_reuse', ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS) });
      }
      throw new ApiError('unauthenticated', r.error === 'reused' ? 'refresh token reuse detected — all sessions from that sign-in were revoked' : 'refresh token invalid or expired');
    }
    return c.json({ tokenType: 'Bearer', ...r });
  });

  app.post('/v1/auth/logout', async (c) => {
    const p = requireAuth(c);
    const sid = c.get('sessionId');
    if (sid) await deps.sessions.revoke(sid, p.userId, 'logout');
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.logout', category: 'auth', targetType: 'session', targetId: sid ?? undefined }));
    return c.json({ signedOut: true });
  });

  app.get('/v1/auth/sessions', async (c) => {
    const p = requireAuth(c);
    const current = c.get('sessionId');
    return c.json({ data: (await deps.sessions.list(p.userId)).map((s) => ({ ...s, current: s.id === current })) });
  });
  app.post('/v1/auth/sessions/:id/revoke', async (c) => {
    const p = requireAuth(c);
    // Only the owner's own sessions can be revoked here (other users' ids look like "not found").
    if (!(await deps.sessions.revoke(c.req.param('id'), p.userId, 'revoked_by_user'))) throw new ApiError('not_found', 'session not found');
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.session.revoked', category: 'auth', targetType: 'session', targetId: c.req.param('id') }));
    return c.json({ revoked: true });
  });

  app.get('/v1/me', (c) => {
    const p = requireAuth(c);
    const me: Me = {
      user: { id: p.userId, email: p.email, displayName: p.displayName },
      memberships: p.memberships,
      permissions: [...p.permissions].sort(),
    };
    return c.json(me);
  });
}
