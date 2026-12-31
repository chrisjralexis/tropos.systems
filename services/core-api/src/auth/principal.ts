// Who is calling, and what they may do (the authorisation model; see docs/handbook/06-security.md).
//
// • Identity: `createAuthProvider` verifies either a managed-identity (OIDC) token against the provider's JWKS, or —
//   in demo/test only — an HS256 dev token. Tropos never stores passwords. Dev tokens carry the user's session epoch,
//   so "sign out everywhere" and deactivation invalidate them (`loadPrincipal` compares it).
// • Principal: the user plus their memberships (organisation × role × optional site list) and the permissions their
//   roles grant (`permissionsFor`, packages/shared/src/rbac.ts). Suspended organisations contribute nothing.
// • Platform administrators get '*' ONLY for platform-scope permissions. They never read customer data by role:
//   customer-data permissions come from their own memberships or an approved, time-limited support grant.
// • Invariant: `hasPerm(p, perm, tenantId)` answers at ORGANISATION level and ignores a membership's site list.
//   Any handler that acts on a specific site must ALSO call `siteAllowed` (site-scoped operators, site owners), a list uses
//   `siteScope` or `siteCondition`, and what cannot be told apart by site asks `wholeOrg`.
// • `ctxFor` turns the principal into the database context; PostgreSQL row-level security then enforces the same
//   tenant list (db/db.ts). Both layers must agree; the API check gives clear errors, RLS is the backstop.
import { DEFAULT_TIMEZONE } from '@tropos/shared';
import { SignJWT, jwtVerify, createRemoteJWKSet, type JWTPayload } from 'jose';
import { permissionsFor, PLATFORM_SCOPE_PERMISSIONS, type Permission, type Role } from '@tropos/shared';
import type { Config } from '../config';
import type { Db, DbContext } from '../db/db';
import { entraClaims, speaksLikeEntra } from './entra';

export interface Membership { tenantId: string; tenantName: string; role: Role; siteIds: string[] | null; /** Phase 6.6: the organisation's time zone (display and local periods). */ timezone?: string }

export interface Principal {
  userId: string;
  email: string;
  displayName: string;
  memberships: Membership[];
  permissions: Set<Permission>;
  /** The session epoch at the moment of loading: "sign out everywhere" raises it. */
  epoch?: number;
  /** Active support-access grants (platform staff only): customer-data permissions in one organisation. */
  grants?: { id: string; tenantId: string; permissions: Permission[]; expiresAt: string }[];
}

export interface VerifiedToken { sub: string; kind: 'dev' | 'oidc'; /** authentication methods (OIDC amr claim) */ amr?: string[]; /** dev tokens: session epoch at issue */ epoch?: number;
  /** OIDC `email` and `email_verified` claims, used to bind an invitation to the invited person (C.3 INV-02). */ email?: string; emailVerified?: boolean }

export interface AuthProvider {
  /** Verify a bearer token and return the identity-provider subject / dev user id. */
  verify(token: string): Promise<VerifiedToken>;
  issueDevToken?(userId: string, epoch?: number): Promise<string>;
}

/** Roles that must authenticate with MFA when a managed identity provider is used. */
export const PRIVILEGED_ROLES: readonly Role[] = ['platform_admin', 'org_admin', 'charge_operator'];
const MFA_AMR = ['mfa', 'otp', 'hwk', 'swk', 'fido', 'totp', 'sms'];
export function hasMfa(amr?: string[]): boolean { return Boolean(amr?.some((a) => MFA_AMR.includes(a))); }

export function createAuthProvider(cfg: Config): AuthProvider {
  if (cfg.AUTH_MODE === 'oidc') {
    // Managed identity (e.g. Supabase Auth, Auth0, Entra). Tokens are verified
    // against the provider's JWKS; Tropos never stores passwords.
    const jwks = createRemoteJWKSet(new URL(cfg.OIDC_JWKS_URL!));
    return {
      async verify(token) {
        const { payload } = await jwtVerify(token, jwks, { issuer: cfg.OIDC_ISSUER, audience: cfg.OIDC_AUDIENCE, algorithms: ['RS256', 'ES256', 'EdDSA'] });
        if (!payload.sub) throw new Error('token without sub');
        const amr = Array.isArray(payload.amr) ? (payload.amr as string[]) : undefined;
        const said = speaksLikeEntra(cfg.OIDC_ISSUER) ? entraClaims(payload) : { amr, emailVerified: typeof payload.email_verified === 'boolean' ? payload.email_verified : undefined };
        return { sub: payload.sub, kind: 'oidc', email: typeof payload.email === 'string' ? payload.email : undefined, ...said };
      },
    };
  }
  const key = new TextEncoder().encode(cfg.DEV_AUTH_SECRET);
  return {
    async verify(token) {
      const { payload } = await jwtVerify(token, key, { issuer: 'tropos-dev', audience: 'tropos-api', algorithms: ['HS256'] });
      return { sub: (payload as JWTPayload).sub!, kind: 'dev', epoch: typeof payload.ep === 'number' ? payload.ep : 0, amr: ['dev'] };
    },
    async issueDevToken(userId, epoch = 0) {
      return new SignJWT({ ep: epoch }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuer('tropos-dev').setAudience('tropos-api')
        .setIssuedAt().setExpirationTime('8h').sign(key);
    },
  };
}

export async function loadPrincipal(db: Db, sub: string, kind: 'dev' | 'oidc' | 'session', epoch?: number | 'any', now: Date = new Date()): Promise<Principal | null> {
  return db.sys(async (q) => {
    const u = (await q.query<{ id: string; email: string; display_name: string; disabled_at: string | null; session_epoch: number }>(
      kind === 'oidc' ? 'SELECT id,email,display_name,disabled_at,session_epoch FROM users WHERE auth_subject=$1' : 'SELECT id,email,display_name,disabled_at,session_epoch FROM users WHERE id=$1', [sub])).rows[0];
    if (!u || u.disabled_at) return null;
    // Dev tokens issued before "sign out everywhere"/deactivation are rejected.
    if (kind !== 'oidc' && epoch !== 'any' && (epoch ?? 0) !== Number(u.session_epoch)) return null;
    const ms = (await q.query<{ tenant_id: string; name: string; role: Role; site_ids: string[] | null; timezone: string | null }>(
      "SELECT m.tenant_id, t.name, m.role, m.site_ids, t.timezone FROM memberships m JOIN tenants t ON t.id=m.tenant_id WHERE m.user_id=$1 AND t.status='active' ORDER BY m.tenant_id, m.role", [u.id])).rows;
    const memberships = ms.map((m) => ({ tenantId: m.tenant_id, tenantName: m.name, role: m.role, siteIds: m.site_ids, timezone: m.timezone ?? DEFAULT_TIMEZONE }));
    const grants = memberships.some((m) => m.role === 'platform_admin')
      ? (await q.query<{ id: string; tenant_id: string; permissions: string[]; expires_at: Date | string }>(
          'SELECT id, tenant_id, permissions, expires_at FROM support_access_grants WHERE grantee_user_id=$1 AND revoked_at IS NULL AND starts_at <= $2 AND expires_at > $2', [u.id, now.toISOString()])).rows
          .map((g) => ({ id: g.id, tenantId: g.tenant_id, permissions: g.permissions as Permission[], expiresAt: new Date(g.expires_at).toISOString() }))
      : [];
    return { userId: u.id, email: u.email, displayName: u.display_name, memberships, permissions: permissionsFor(memberships.map((m) => m.role)), grants, epoch: Number(u.session_epoch) };
  });
}

/** The same person with the rights they hold at this moment, for a decision after something slow such as the answer of a model. Never more than the
 *  request began with: an organisation that it did not cover is left out. Nobody any more when the person has signed out everywhere meanwhile. */
export async function principalNow(db: Db, p: Principal, now: Date): Promise<Principal | null> {
  const fresh = await loadPrincipal(db, p.userId, 'session', p.epoch ?? 'any', now);
  if (!fresh) return null;
  const memberships = fresh.memberships.filter((m) => p.memberships.some((x) => x.tenantId === m.tenantId && x.role === m.role)), grants = (fresh.grants ?? []).filter((g) => (p.grants ?? []).some((x) => x.id === g.id));
  return { ...fresh, memberships, grants, permissions: permissionsFor(memberships.map((m) => m.role)) };
}

const isPlatformAdmin = (p: Principal) => p.memberships.some((m) => m.role === 'platform_admin');

/**
 * Tenants in which the principal may use `perm`.
 * Platform administrators: '*' only for platform-scope permissions; customer-data permissions come
 * from their own memberships plus active, approved support-access grants — never from the role itself.
 */
export function tenantsWith(p: Principal | null, perm: Permission): string[] | '*' {
  if (!p) return [];
  if (isPlatformAdmin(p) && PLATFORM_SCOPE_PERMISSIONS.includes(perm)) return '*';
  const own = p.memberships.filter((m) => m.role !== 'platform_admin' && permissionsFor([m.role]).has(perm)).map((m) => m.tenantId);
  const granted = (p.grants ?? []).filter((g) => g.permissions.includes(perm)).map((g) => g.tenantId);
  return [...new Set([...own, ...granted])];
}

export function hasPerm(p: Principal | null, perm: Permission, tenantId?: string): boolean {
  if (!p) return false;
  const t = tenantsWith(p, perm);
  if (t === '*') return true;
  return tenantId ? t.includes(tenantId) : t.length > 0;
}

/** Site-level narrowing: a membership with site_ids only covers those sites. */
export function siteAllowed(p: Principal, perm: Permission, tenantId: string, siteId: string): boolean {
  if (tenantsWith(p, perm) === '*') return true;
  if ((p.grants ?? []).some((g) => g.tenantId === tenantId && g.permissions.includes(perm))) return true;
  return p.memberships.some((m) => m.tenantId === tenantId && permissionsFor([m.role]).has(perm) && (m.siteIds == null || m.siteIds.includes(siteId)));
}

/** The same rule for a query: organisations of which every site is covered, and the single sites of the others. A list with a limit has to
 *  ask for these rows; filtered afterwards, other people's rows would use up the limit (C.10.7). */
export function siteScope(p: Principal, perm: Permission): { all: boolean; tenants: string[]; sites: string[] } {
  if (tenantsWith(p, perm) === '*') return { all: true, tenants: [], sites: [] };
  const m = p.memberships.filter((x) => x.role !== 'platform_admin' && permissionsFor([x.role]).has(perm));
  return { all: false, tenants: [...m.filter((x) => x.siteIds == null).map((x) => x.tenantId), ...(p.grants ?? []).filter((g) => g.permissions.includes(perm)).map((g) => g.tenantId)], sites: m.flatMap((x) => x.siteIds ?? []) };
}

/** The right for the WHOLE organisation, not for somebody who is limited to some sites. For figures and records that cannot be told apart by site:
 *  the journal, the reconciliation with a provider, the budget of a department, the audit log. */
export function wholeOrg(p: Principal, perm: Permission, tenantId: string): boolean {
  const s = siteScope(p, perm);
  return s.all || s.tenants.includes(tenantId);
}

/** `siteScope` as a condition of a query: the organisation (one of `orgs`) is covered as a whole, or the site is one of the person's own. It adds its values
 *  to `args`. `true` for somebody without a limit, so that their queries stay as they are. Row security goes on narrowing to the organisations. */
export function siteCondition(p: Principal, perm: Permission, args: unknown[], site: string, ...orgs: string[]): string {
  const s = siteScope(p, perm);
  if (s.all || !p.memberships.some((m) => m.siteIds != null && permissionsFor([m.role]).has(perm))) return 'true';
  const t = args.push(s.tenants), x = args.push(s.sites);
  return `(${orgs.map((o) => `${o} = ANY($${t}::text[])`).join(' OR ')} OR ${site} = ANY($${x}::text[]))`;
}

export function ctxFor(p: Principal | null, perm?: Permission): DbContext {
  if (!p) return { tenantIds: [], userId: null };
  return { tenantIds: perm ? tenantsWith(p, perm) : [...new Set(p.memberships.map((m) => m.tenantId))], userId: p.userId };
}

/** `ctxFor` for what concerns the whole organisation (see `wholeOrg`): without the organisations in which the person is limited to some sites. */
export function ctxWhole(p: Principal, perm: Permission): DbContext {
  const s = siteScope(p, perm);
  return { tenantIds: s.all ? '*' : [...new Set(s.tenants)], userId: p.userId };
}

/** Narrow a principal to one organisation (x-tropos-tenant). Platform admins keep platform scope and
 *  any grant they hold for that organisation; they do not gain its data by selecting it. */
export function narrowToTenant(p: Principal, tenantId: string): Principal | null {
  const own = p.memberships.filter((m) => m.tenantId === tenantId);
  const admin = p.memberships.filter((m) => m.role === 'platform_admin');
  if (!own.length && !admin.length) return null;
  const memberships = own.length ? own : admin;
  return { ...p, memberships, permissions: permissionsFor(memberships.map((m) => m.role)), grants: (p.grants ?? []).filter((g) => g.tenantId === tenantId) };
}
