// Tropos sessions.
//
// After the identity provider authenticates a person (OIDC ID/access token, or a dev token in the
// demo profile), Tropos issues its own short-lived ACCESS token (HS256, SESSION_SECRET) and an opaque
// REFRESH token. Refresh tokens rotate on every use; presenting an already-rotated refresh token is
// treated as theft and revokes the whole session family. Only SHA-256 hashes are stored.
import { SignJWT, jwtVerify } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import type { Config } from '../config';
import type { Db } from '../db/db';
import type { Recovery } from '../services/recovery';

export interface SessionClaims { userId: string; sessionId: string; epoch: number; mfa: boolean; method: 'oidc' | 'dev' }
export interface IssuedSession { accessToken: string; refreshToken: string; expiresIn: number; sessionId: string; refreshExpiresAt: string }

const ISS = 'tropos';
const AUD = 'tropos-api';
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const opaque = (prefix: string) => `${prefix}_${randomBytes(32).toString('base64url')}`;

export function createSessionService(cfg: Config, db: Db, now: () => Date, recovery?: Pick<Recovery, 'last'>) {
  /** A session that came with a backup: whoever had ended it, or lost the account since, would be signed in again. It never works, accepted or not. */
  const restoredAt = async () => (await recovery?.last())?.since.getTime() ?? null;
  // Rotation without signing anyone out: new tokens are signed with SESSION_SECRET (key id = hash
  // prefix); tokens signed with SESSION_SECRET_PREVIOUS stay valid until they expire (≤ access TTL).
  const keyring = [cfg.SESSION_SECRET, cfg.SESSION_SECRET_PREVIOUS].filter((x): x is string => !!x)
    .map((secret) => ({ kid: sha256(`tropos-session-key:${secret}`).slice(0, 12), key: new TextEncoder().encode(secret) }));
  const key = keyring[0]!.key;

  async function sign(c: SessionClaims): Promise<string> {
    return new SignJWT({ sid: c.sessionId, ep: c.epoch, mfa: c.mfa, m: c.method }).setProtectedHeader({ alg: 'HS256', typ: 'JWT', kid: keyring[0]!.kid })
      .setSubject(c.userId).setIssuer(ISS).setAudience(AUD).setIssuedAt(Math.floor(now().getTime() / 1000))
      .setExpirationTime(Math.floor(now().getTime() / 1000) + cfg.ACCESS_TOKEN_TTL_S).sign(key);
  }

  async function epochOf(userId: string): Promise<number> {
    const r = (await db.sys((q) => q.query<{ session_epoch: number }>('SELECT session_epoch FROM users WHERE id=$1', [userId]))).rows[0];
    return Number(r?.session_epoch ?? 0);
  }

  return {
    /** Start a new session family. */
    async start(userId: string, method: 'oidc' | 'dev', mfa: boolean, userAgent?: string | null): Promise<IssuedSession> {
      const id = opaque('ses').slice(0, 40);
      const refresh = opaque('rt');
      const expires = new Date(now().getTime() + cfg.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
      await db.sys((q) => q.query(`INSERT INTO auth_sessions (id,user_id,family_id,refresh_hash,method,mfa,user_agent,created_at,last_used_at,expires_at) VALUES ($1,$2,$1,$3,$4,$5,$6,$7,$7,$8)`,
        [id, userId, sha256(refresh), method, mfa, userAgent?.slice(0, 200) ?? null, now().toISOString(), expires.toISOString()]));
      const accessToken = await sign({ userId, sessionId: id, epoch: await epochOf(userId), mfa, method });
      return { accessToken, refreshToken: refresh, expiresIn: cfg.ACCESS_TOKEN_TTL_S, sessionId: id, refreshExpiresAt: expires.toISOString() };
    },

    /** Rotate a refresh token. Reuse of a rotated token revokes the family. */
    async refresh(refreshToken: string): Promise<IssuedSession | { error: 'invalid' | 'reused' | 'expired' }> {
      const h = sha256(refreshToken);
      const restored = await restoredAt();
      return db.sys(async (q) => {
        const s = (await q.query<{ id: string; user_id: string; family_id: string; method: 'oidc' | 'dev'; mfa: boolean; expires_at: Date | string; created_at: Date | string; revoked_at: unknown; disabled_at: unknown }>(
          `SELECT s.*, u.disabled_at FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.refresh_hash=$1 FOR UPDATE OF s`, [h])).rows[0];
        if (!s) {
          const old = (await q.query<{ family_id: string }>('SELECT family_id FROM auth_refresh_history WHERE refresh_hash=$1', [h])).rows[0];
          if (old) {
            await q.query(`UPDATE auth_sessions SET revoked_at=coalesce(revoked_at,$2), revoked_reason=coalesce(revoked_reason,'refresh_token_reuse') WHERE family_id=$1`, [old.family_id, now().toISOString()]);
            return { error: 'reused' as const };
          }
          return { error: 'invalid' as const };
        }
        if (s.revoked_at || s.disabled_at || (restored !== null && new Date(s.created_at).getTime() < restored)) return { error: 'invalid' as const };
        if (new Date(s.expires_at).getTime() <= now().getTime()) return { error: 'expired' as const };
        const next = opaque('rt');
        await q.query('INSERT INTO auth_refresh_history (refresh_hash, family_id, rotated_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [h, s.family_id, now().toISOString()]);
        await q.query('UPDATE auth_sessions SET refresh_hash=$2, last_used_at=$3 WHERE id=$1', [s.id, sha256(next), now().toISOString()]);
        const ep = Number((await q.query<{ session_epoch: number }>('SELECT session_epoch FROM users WHERE id=$1', [s.user_id])).rows[0]!.session_epoch);
        const accessToken = await sign({ userId: s.user_id, sessionId: s.id, epoch: ep, mfa: s.mfa, method: s.method });
        return { accessToken, refreshToken: next, expiresIn: cfg.ACCESS_TOKEN_TTL_S, sessionId: s.id, refreshExpiresAt: new Date(s.expires_at).toISOString() };
      });
    },

    /** Verify a Tropos access token. Returns null if it isn't one (so other verifiers can try). */
    async verifyAccess(token: string): Promise<SessionClaims | null | 'revoked'> {
      let payload;
      for (const k of keyring) {
        try { ({ payload } = await jwtVerify(token, k.key, { issuer: ISS, audience: AUD, algorithms: ['HS256'], currentDate: now() })); break; } catch { /* try the next key */ }
      }
      if (!payload) return null;
      const sid = String(payload.sid ?? '');
      const row = (await db.sys((q) => q.query<{ revoked_at: unknown; expires_at: Date | string; created_at: Date | string }>('SELECT revoked_at, expires_at, created_at FROM auth_sessions WHERE id=$1', [sid]))).rows[0];
      if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= now().getTime() ) return 'revoked';
      const restored = await restoredAt();
      if (restored !== null && new Date(row.created_at).getTime() < restored) return 'revoked';
      return { userId: payload.sub!, sessionId: sid, epoch: Number(payload.ep ?? 0), mfa: payload.mfa === true, method: payload.m === 'oidc' ? 'oidc' : 'dev' };
    },

    async revoke(sessionId: string, userId: string, reason: string) {
      const r = await db.sys((q) => q.query(`UPDATE auth_sessions SET revoked_at=$3, revoked_reason=$4 WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL RETURNING id`, [sessionId, userId, now().toISOString(), reason]));
      return r.rows.length > 0;
    },
    async revokeAll(userId: string, reason: string) {
      await db.sys((q) => q.query(`UPDATE auth_sessions SET revoked_at=$2, revoked_reason=$3 WHERE user_id=$1 AND revoked_at IS NULL`, [userId, now().toISOString(), reason]));
    },
    async list(userId: string) {
      const rows = (await db.sys((q) => q.query<{ id: string; method: string; mfa: boolean; user_agent: string | null; created_at: Date | string; last_used_at: Date | string; expires_at: Date | string }>(
        `SELECT id, method, mfa, user_agent, created_at, last_used_at, expires_at FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL AND expires_at > $2 ORDER BY last_used_at DESC`, [userId, now().toISOString()]))).rows;
      return rows.map((r) => ({ id: r.id, method: r.method, mfa: r.mfa, userAgent: r.user_agent, createdAt: new Date(r.created_at).toISOString(), lastUsedAt: new Date(r.last_used_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString() }));
    },
  };
}
export type SessionService = ReturnType<typeof createSessionService>;
