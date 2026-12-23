// Staging/production bootstrap helpers (no synthetic shortcuts).
import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db';
import { TRANSITION_USERS, USERS } from '@tropos/shared/fixtures';

/** Every seeded synthetic account (demo personas). Locked outside the demo profile even if linked to an IdP subject. */
const FIXTURE_IDS = [...USERS, ...TRANSITION_USERS].map((u) => u.id);

/**
 * Synthetic fixture accounts can never sign in outside the demo profile.
 * Locked: (a) every seeded fixture account, by id, whether or not it has been linked to an identity-provider subject;
 * (b) any other @example.invalid account that has never linked an IdP subject (it could only sign in with a demo token).
 * C.9.3.4 (REL-C92-04): NOT locked: a non-fixture @example.invalid account that IS linked. It was created through
 * invitation acceptance with a verified e-mail, which only the rehearsal's mock IdP can provide for a .invalid address.
 * Locking those on every API start disabled live rehearsal sessions whenever any API process restarted; the C.9.2 load
 * test recorded that as 65 unexpected 401s. Accounts already locked are not touched again (idempotent across replicas).
 */
export async function lockSyntheticAccounts(db: Db, now = new Date()): Promise<number> {
  const r = await db.sys((q) => q.query(`UPDATE users SET disabled_at=$1, disabled_reason='synthetic fixture (not usable outside demo)'
    WHERE disabled_at IS NULL AND (id = ANY($2::text[]) OR (email LIKE '%@example.invalid' AND auth_subject IS NULL)) RETURNING id`, [now.toISOString(), FIXTURE_IDS]));
  return r.rows.length;
}

/**
 * Create the first platform-administrator invitation. Prints a single-use token that the
 * administrator redeems after signing in with the managed identity provider (MFA required).
 */
export async function bootstrapAdmin(db: Db, email: string, now = new Date()): Promise<{ invitationId: string; token: string; expiresAt: string }> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('a valid email is required');
  const token = randomBytes(24).toString('base64url');
  const id = `inv_bootstrap_${randomBytes(6).toString('hex')}`;
  const expiresAt = new Date(now.getTime() + 2 * 86_400_000).toISOString();
  await db.sys(async (q) => {
    await q.query(`INSERT INTO tenants (id, slug, name, kind, plan_id, products) VALUES ('ten_platform','tropos','Tropos platform administration','platform','internal','{driver,operations,energy}') ON CONFLICT (id) DO NOTHING`);
    await q.query(`INSERT INTO users (id, email, display_name, disabled_at, disabled_reason) VALUES ('usr_system','system@tropos.invalid','Tropos system',$1,'service identity — cannot sign in') ON CONFLICT (id) DO NOTHING`, [now.toISOString()]);
    await q.query(`INSERT INTO invitations (id,tenant_id,email,role,token_hash,invited_by,expires_at) VALUES ($1,'ten_platform',lower($2),'platform_admin',$3,'usr_system',$4)`,
      [id, email, createHash('sha256').update(token).digest('hex'), expiresAt]);
    await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ('ten_platform','usr_system','system','user.invited.bootstrap','auth','invitation',$1,$2,'{}')`, [id, `bootstrap-${id}`]);
  });
  return { invitationId: id, token, expiresAt };
}

/** What the person at the server sees. The guides spoke of a link, and there was only a token: nothing said where it goes (C.10.8A).
 *  The line of the token ends with it: the rehearsals read it there. */
export const bootstrapMessage = (r: { invitationId: string; token: string; expiresAt: string }, email: string, webUrl: string) => [
  `Platform-admin invitation ${r.invitationId} for ${email} (expires ${r.expiresAt}).`,
  `Link for this person, once, to open in a browser. Hand it over in person or over a trusted way, never by e-mail: ${webUrl.replace(/\/+$/, '')}/?invite=${r.token}`,
  `Single-use token (the same, for programs): ${r.token}`,
].join('\n');
