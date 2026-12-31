// GET /v1/energy/waiting: what waits for an answer of the person who asks (C.11B).
//
// Several steps of the first offering need one particular person: a customer approves a service company, accepts a report or a finished job; a second
// person of REAP reviews a report or confirms a date. Each had its place on the page of a facility and nobody was told. This list names them, so that
// the first page can say "waiting for you". It decides nothing: every endpoint behind it checks the right again.
// Read under row-level security, for the organisations and facilities in which the person holds the right.
import type { Hono } from 'hono';
import type { Permission } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, iso, requireAuth } from './common';
import { ctxFor, hasPerm, siteScope, type Principal } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const LIMIT = 50;
/** How long before its end an access is named: this many days, or the last quarter of a shorter one. */
const ENDING_DAYS = 14;

export function registerEnergyWaiting(app: Hono<Env>, deps: Deps) {
  app.get('/v1/energy/waiting', async (c) => {
    const p = requireAuth(c), now = deps.now();
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    // The caller's own rights only: a platform administrator answers for nobody.
    const own: Principal = { ...p, memberships: p.memberships.filter((m) => m.role !== 'platform_admin'), grants: [] };
    const rows = await deps.db.tx(ctxFor(own), async (q) => {
      const out: Row[] = [];
      const at = async (perm: Permission, sql: string, ...more: unknown[]) => {
        const s = siteScope(own, perm); if (!s.tenants.length && !s.sites.length) return;
        out.push(...(await q.query<Row>(`${sql} AND (e.tenant_id = ANY($1::text[]) OR e.id = ANY($2::text[])) ORDER BY since, id LIMIT ${LIMIT + 1}`, [s.tenants, s.sites, ...more])).rows);
      };
      // Approval for a service company: one entry for a request, named after its first facility.
      const approve = siteScope(own, 'delegations.approve');
      if (approve.tenants.length) out.push(...(await q.query<Row>(`SELECT 'approval' AS kind, d.id, e.id AS site_id, e.name AS site_name, (SELECT name FROM tenants t WHERE t.id=d.provider_tenant_id) AS title, d.requested_at AS since
        FROM service_delegations d JOIN energy_sites e ON e.id = d.energy_site_ids[1] WHERE d.status='proposed' AND d.expires_at > $2 AND d.customer_tenant_id = ANY($1::text[]) ORDER BY since, id LIMIT ${LIMIT + 1}`, [approve.tenants, now.toISOString()])).rows);
      // An access that ends soon, for both sides: afterwards a visit is refused on the day. Not when a longer one for the same is there or asked for.
      const manage = siteScope(own, 'delegations.manage');
      if (approve.tenants.length || manage.tenants.length) out.push(...(await q.query<Row>(`SELECT 'access_ending' AS kind, d.id, d.energy_site_ids[1] AS site_id, d.expires_at AS since,
          (SELECT name FROM tenants t WHERE t.id=d.provider_tenant_id) AS title, coalesce((SELECT e.name FROM energy_sites e WHERE e.id=d.energy_site_ids[1]), (SELECT name FROM tenants t WHERE t.id=d.customer_tenant_id)) AS site_name
        FROM service_delegations d WHERE d.status='active' AND d.expires_at > $3::timestamptz AND d.expires_at - least(make_interval(days => ${ENDING_DAYS}), (d.expires_at - d.effective_from) / 4) <= $3::timestamptz
          AND (d.customer_tenant_id = ANY($1::text[]) OR d.provider_tenant_id = ANY($2::text[]))
          AND NOT EXISTS (SELECT 1 FROM service_delegations n WHERE n.provider_tenant_id=d.provider_tenant_id AND n.customer_tenant_id=d.customer_tenant_id AND n.status IN ('proposed','active') AND n.expires_at > d.expires_at
            AND n.effective_from <= d.expires_at AND n.energy_site_ids @> d.energy_site_ids AND n.activities @> d.activities) ORDER BY since, id LIMIT ${LIMIT + 1}`, [approve.tenants, manage.tenants, now.toISOString()])).rows);
      await at('reports.acknowledge', `SELECT 'report' AS kind, v.id, e.id AS site_id, e.name AS site_name, r.reference AS title, v.issued_at AS since FROM energy_report_revisions v JOIN energy_reports r ON r.id=v.report_id JOIN energy_sites e ON e.id=r.energy_site_id
        WHERE v.state='issued' AND NOT EXISTS (SELECT 1 FROM report_acknowledgements a WHERE a.revision_id=v.id)`);
      await at('reports.acknowledge', `SELECT 'work' AS kind, w.id, e.id AS site_id, e.name AS site_name, w.title, coalesce(w.completed_at, w.updated_at) AS since FROM work_orders w JOIN energy_sites e ON e.id=w.energy_site_id WHERE w.state='done' AND w.customer_ack_status IS NULL`);
      // The second person: never the one who prepared.
      await at('reports.approve', `SELECT 'review' AS kind, v.id, e.id AS site_id, e.name AS site_name, r.reference AS title, v.submitted_at AS since FROM energy_report_revisions v JOIN energy_reports r ON r.id=v.report_id JOIN energy_sites e ON e.id=r.energy_site_id
        WHERE v.state='in_review' AND v.prepared_by <> $3`, p.userId);
      // The same roles may confirm it (canDecide in energy-commissioning.ts).
      await at('delegations.approve', `SELECT 'service_date' AS kind, l.id, e.id AS site_id, e.name AS site_name, l.in_service_on::text AS title, l.attested_at AS since FROM energy_legacy_commissioning l JOIN energy_sites e ON e.id=l.energy_site_id
        WHERE l.status='pending' AND l.superseded_at IS NULL AND l.attested_by <> $3`, p.userId);
      return out;
    });
    const list = cut(rows.sort((a, b) => String(iso(a.since)).localeCompare(String(iso(b.since)))), LIMIT);
    return c.json({ truncated: list.truncated, data: list.rows.map((r) => ({ kind: r.kind, id: r.id, siteId: r.site_id, siteName: r.site_name, title: r.title ?? null, since: iso(r.since) })) });
  });
}
