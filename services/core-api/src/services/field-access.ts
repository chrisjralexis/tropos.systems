// Who may do what with a visit (Tropos Field; the rules are described in modules/field.ts). In a file of its own since Stage 2, because the evidence
// behind a visit (services/evidence.ts) has to ask the same questions, and must not answer them in another way.
import type { Permission } from '@tropos/shared';
import { hasPerm, siteAllowed, tenantsWith, type Principal } from '../auth/principal';
import type { DbContext } from '../db/db';
import type { Deps } from '../modules/common';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
export const FIELD_PERMS: readonly Permission[] = ['field.work', 'field.dispatch', 'field.review'];
export const CONTEXT_PERMS: readonly Permission[] = [...FIELD_PERMS, 'workorders.read', 'workorders.write'];

export function tenantsWithAny(p: Principal, perms: readonly Permission[]): string[] {
  const out = new Set<string>();
  for (const perm of perms) { const t = tenantsWith(p, perm); if (t !== '*') for (const x of t) out.add(x); }
  return [...out];
}

export const VISIT_SQL = `SELECT v.*, d.status AS del_status, d.activities AS del_activities, d.effective_from AS del_from, d.expires_at AS del_expires, d.decided_at AS del_decided, w.title AS wo_title, w.kind AS wo_kind, w.state AS wo_state,
    e.name AS site_name, e.timezone AS site_timezone, ot.name AS owner_name, pt.name AS provider_name FROM service_visits v JOIN work_orders w ON w.id=v.work_order_id JOIN energy_sites e ON e.id=v.energy_site_id
    JOIN tenants ot ON ot.id=v.tenant_id LEFT JOIN tenants pt ON pt.id=v.provider_tenant_id
    LEFT JOIN service_delegations d ON d.id=v.delegation_id`;

export function fieldAccess(deps: Deps) {
  async function delegatedSites(p: Principal): Promise<string[]> {
    const providers = tenantsWithAny(p, FIELD_PERMS);
    if (!providers.length) return [];
    const now = deps.now();
    const rows = (await deps.db.sys((q) => q.query<{ site: string }>(`SELECT DISTINCT unnest(energy_site_ids) AS site FROM service_delegations
      WHERE status='active' AND provider_tenant_id = ANY($1::text[]) AND effective_from <= $2 AND expires_at > $2`, [providers, now]))).rows;
    return rows.map((r) => r.site);
  }
  async function requestCtx(p: Principal): Promise<DbContext> {
    return { tenantIds: tenantsWithAny(p, CONTEXT_PERMS), userId: p.userId, delegatedSites: await delegatedSites(p) };
  }
  async function loadVisit(id: string): Promise<Row | null> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    return (await deps.db.sys((q) => q.query<Row>(`${VISIT_SQL} WHERE v.id=$1`, [id]))).rows[0] ?? null;
  }
  const live = (v: Row) => {
    if (v.provider_tenant_id == null) return true;
    const now = deps.now().getTime();
    return v.del_status === 'active' && new Date(s(v.del_from)).getTime() <= now && new Date(s(v.del_expires)).getTime() > now;
  };
  /** May `p` use `perm` on this visit in the organisation that performs it? */
  const actsWith = (p: Principal, v: Row, perm: Permission) => v.provider_tenant_id == null
    ? siteAllowed(p, perm, s(v.tenant_id), s(v.energy_site_id))
    : hasPerm(p, perm, s(v.provider_tenant_id)) && live(v);
  const isWorker = (p: Principal, v: Row) => v.assignee_user_id === p.userId && actsWith(p, v, 'field.work');
  const canDispatch = (p: Principal, v: Row) => actsWith(p, v, 'field.dispatch') || (v.provider_tenant_id == null && siteAllowed(p, 'workorders.write', s(v.tenant_id), s(v.energy_site_id)));
  const canReview = (p: Principal, v: Row) => actsWith(p, v, 'field.review');
  const ownerCanCancel = (p: Principal, v: Row) => siteAllowed(p, 'workorders.write', s(v.tenant_id), s(v.energy_site_id));
  const canSee = (p: Principal, v: Row) => v.assignee_user_id === p.userId
    || siteAllowed(p, 'workorders.read', s(v.tenant_id), s(v.energy_site_id))
    || (v.provider_tenant_id != null && (hasPerm(p, 'field.dispatch', s(v.provider_tenant_id)) || hasPerm(p, 'field.review', s(v.provider_tenant_id))))
    || (v.provider_tenant_id == null && (siteAllowed(p, 'field.dispatch', s(v.tenant_id), s(v.energy_site_id)) || siteAllowed(p, 'field.review', s(v.tenant_id), s(v.energy_site_id))));
  /** The organisation on whose behalf the actor works on this visit (owns time entries and sync records). */
  const actorTenant = (v: Row) => s(v.provider_tenant_id ?? v.tenant_id);
  /** The organisation through which somebody reads a visit, and whose budget their questions use. The customer pays for its own people only, also when
   *  the access of the service company has ended for this visit. */
  const readerTenant = (p: Principal, v: Row) => (isWorker(p, v) || FIELD_PERMS.some((perm) => actsWith(p, v, perm)) || !siteAllowed(p, 'workorders.read', s(v.tenant_id), s(v.energy_site_id)) ? actorTenant(v) : s(v.tenant_id));
  return { readerTenant, requestCtx, loadVisit, live, actsWith, isWorker, canDispatch, canReview, ownerCanCancel, canSee, actorTenant };
}
