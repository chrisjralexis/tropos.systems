// The copy of an organisation's records, and what has to be done when a customer leaves (C.11B, B61; docs/112).
//   GET  /v1/organisation/export            may I have a copy, and what would be in it
//   POST /v1/organisation/export            the copy itself, as one ZIP file that is written while it is read
//   GET  /v1/platform/organisations/{id}/offboarding   what is still open and what stays: numbers only, nothing is changed
//
// Who: a person of the organisation whose role has organisation.export and covers EVERY facility. Not REAP's staff, not a platform administrator
// and not through support access. ORGANISATION_EXPORT is off unless somebody turns it on, and production refuses it (docs/112 §1).
// Nothing here deletes anything. There is no function that does.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { permissionsFor } from '@tropos/shared';
import type { Deps, Env } from './common';
import { arg, audit, body, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import { ctxFor, type Principal } from '../auth/principal';
import { recordSecurityEvent } from '../services/security';
import { clientIp } from '../http/client-ip';
import { EXPORT_SCHEMA, EXPORT_SCHEMA_VERSION, LISTS, NOT_INCLUDED, countOf, writeOrganisationCopy, type Manifest } from '../services/organisation-export';
import { BUILD, VERSION } from './system';

type Row = Record<string, unknown>;
export const COPIES_PER_DAY = 5;
/** Copies that one process makes at a time: each holds a database connection for as long as it is read. */
const AT_ONCE = 2;
/** A reader who takes nothing for this long is gone. The database would end the transaction after a minute too. */
export const STALLED_MS = 50_000;
const Tenant = z.string().regex(/^ten_[a-z0-9_]{1,60}$/);

/** The organisations whose whole copy this person may have. A role that is limited to some facilities is not enough. */
const mayCopy = (p: Principal) => [...new Map(p.memberships.filter((m) => m.role !== 'platform_admin' && m.siteIds == null && permissionsFor([m.role]).has('organisation.export')).map((m) => [m.tenantId, m.tenantName])).entries()].map(([id, name]) => ({ id, name }));

export function registerOrganisationExport(app: Hono<Env>, deps: Deps) {
  let running = 0;
  const on = () => deps.cfg.ORGANISATION_EXPORT !== 'off';
  const usedToday = async (tenantId: string) => num((await deps.db.sys((q) => q.query<Row>(`SELECT count(*)::int n FROM audit_events a WHERE a.tenant_id=$1 AND a.occurred_at > now() - interval '24 hours' AND action='organisation.export.started'
    AND NOT EXISTS (SELECT 1 FROM audit_events r WHERE r.tenant_id=$1 AND r.occurred_at > now() - interval '24 hours' AND r.action='organisation.export.refused' AND r.target_id=a.target_id)`, [tenantId]))).rows[0]!.n);

  app.get('/v1/organisation/export', async (c) => {
    const p = requireAuth(c), organisations = mayCopy(p);
    if (!organisations.length) throw new ApiError('forbidden', 'needs a role of the organisation that covers all its facilities');
    const data = [];
    for (const o of organisations) data.push({ ...o, records: on() ? await deps.db.tx({ tenantIds: [o.id], userId: p.userId }, (q) => countOf(q, o.id)) : null, copiesToday: await usedToday(o.id) });
    return c.json({
      available: on(), reason: on() ? null : 'not_approved', copiesPerDay: COPIES_PER_DAY, schema: EXPORT_SCHEMA, schemaVersion: EXPORT_SCHEMA_VERSION, status: 'draft', organisations: data,
      contents: Object.entries(LISTS).map(([name, l]) => ({ name, title: l.title })), notIncluded: NOT_INCLUDED.map(({ what, why }) => ({ what, why })),
    });
  });

  app.post('/v1/organisation/export', async (c) => {
    const p = requireAuth(c), { organisationId } = await body(c, z.object({ organisationId: Tenant }));
    // The same answer for "not yours" and "does not exist".
    const o = mayCopy(p).find((x) => x.id === organisationId);
    if (!o) throw notFound('organisation');
    if (!on()) throw new ApiError('conflict', 'The copy of an organisation is not available yet: REAP has not decided what it holds. Single reports, documents and energy data can be downloaded.', { reason: 'not_approved' });
    if (await usedToday(o.id) >= COPIES_PER_DAY) throw new ApiError('rate_limited', `at most ${COPIES_PER_DAY} copies of an organisation in 24 hours`);
    if (running >= AT_ONCE) throw new ApiError('conflict', 'Other copies are being made at the moment. Try again in a few minutes.', { reason: 'busy' });
    running++;
    const exportId = newId('oex'), at = deps.now(), who = c as Context<Env>;
    const note = (action: string, detail: Record<string, unknown>) => deps.db.sys((q) => audit(q, who, { tenantId: o.id, action: `organisation.export.${action}`, category: 'data_access', targetType: 'organisation_export', targetId: exportId, detail }));

    let out!: ReadableStreamDefaultController<Uint8Array>, wake: (() => void) | null = null, gone = false;
    const stream = new ReadableStream<Uint8Array>({ start: (x) => { out = x; }, pull: () => { wake?.(); wake = null; }, cancel: () => { gone = true; wake?.(); wake = null; } }, { highWaterMark: 1 });
    const sink = async (bytes: Uint8Array) => {
      if (gone) throw new Error('the reader has gone');
      out.enqueue(bytes);
      if ((out.desiredSize ?? 0) <= 0) await new Promise<void>((ok, no) => { const t = setTimeout(() => no(new Error('the reader takes nothing')), STALLED_MS); wake = () => { clearTimeout(t); ok(); }; });
    };
    // The answer begins when the database has given its view and no other copy of this organisation is being made. Errors until then are ordinary answers.
    let begun!: () => void, refused!: (e: unknown) => void;
    const ready = new Promise<void>((ok, no) => { begun = ok; refused = no; });
    const work = (async (): Promise<void> => {
      try {
        // Recorded before the first record is read, so that no copy exists that nobody knows of.
        await note('started', {});
        await recordSecurityEvent(deps, { kind: 'data.export', userId: p.userId, tenantId: o.id, ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS) });
        const m: Manifest = await deps.db.snapshot({ ...ctxFor(p, 'energy.read'), tenantIds: [o.id], delegatedSites: [] }, async (q) => {
          const database = (await q.query<{ name: string }>('SELECT max(name) AS name FROM schema_migrations')).rows[0]?.name ?? null;
          if (!(await q.query<{ ok: boolean }>('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS ok', [`organisation-export/${o.id}`])).rows[0]!.ok) throw new ApiError('conflict', 'A copy of this organisation is being made already.', { reason: 'running' });
          begun();
          return writeOrganisationCopy(q, deps.objects, o, { exportId, now: at, source: { version: VERSION, build: BUILD, database } }, sink);
        });
        await note('finished', { complete: m.complete, problems: m.problems.length, records: m.lists.reduce((n, l) => n + l.records, 0), documents: m.documents.length, reports: m.reports.length });
        out.close();
      } catch (e) {
        refused(e); // no effect once the answer has begun
        await note(e instanceof ApiError ? 'refused' : 'failed', { reason: e instanceof ApiError ? 'running' : gone ? 'reader_gone' : 'error' }).catch(() => {});
        if (!gone && !(e instanceof ApiError)) deps.log.error('organisation export broke off', { cid: c.get('cid'), exportId, error: (e as Error).message });
        // The connection is cut, not ended: the file has no table of contents and no program opens it.
        try { out.error(e); } catch { /* closed by the reader */ }
      } finally { running--; }
    })();
    await ready.catch(async (e) => { await work; throw e; });
    return new Response(stream, { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="tropos-${o.id.slice(4).replace(/_/g, '-')}-${at.toISOString().slice(0, 10)}.zip"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-correlation-id': c.get('cid') } });
  });

  // What is still open at a customer who leaves, and what stays. A platform administrator sees numbers, never contents.
  app.get('/v1/platform/organisations/:id/offboarding', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const id = arg(Tenant, c.req.param('id'));
    const out = await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT id, name, status FROM tenants WHERE id=$1', [id])).rows[0];
      if (!t) throw notFound('organisation');
      const n = async (sql: string, ...more: unknown[]) => num((await q.query<Row>(`SELECT count(*)::int n FROM ${sql}`, [id, ...more])).rows[0]!.n), now = deps.now().toISOString();
      const first = async (sql: string) => { const d = (await q.query<Row>(sql, [id])).rows[0]?.d; return d == null ? null : new Date(d as string).toISOString(); };
      await audit(q, c, { tenantId: id, action: 'organisation.offboarding.viewed', category: 'data_access', targetType: 'tenant', targetId: id });
      return {
        organisation: { id: t.id, name: t.name, status: t.status },
        copy: { available: on(), lastFinishedAt: await first(`SELECT max(occurred_at) AS d FROM audit_events WHERE tenant_id=$1 AND action='organisation.export.finished' AND detail->>'complete'='true'`) },
        // Everything here can be ended with functions that exist. Nothing is ended by reading it.
        toEnd: [
          { key: 'invitations', title: 'Open invitations', open: await n(`invitations WHERE tenant_id=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > $2`, now), how: 'Operations: users and roles, revoke the invitation' },
          { key: 'delegations', title: 'Approvals for service companies', open: await n(`service_delegations WHERE customer_tenant_id=$1 AND status IN ('proposed','active') AND expires_at > $2`, now), how: 'Energy: Field work, service delegations, revoke' },
          { key: 'visits', title: 'Visits that are not finished', open: await n(`service_visits WHERE tenant_id=$1 AND state NOT IN ('closed','cancelled')`), how: 'Energy: Field work, close or cancel' },
          { key: 'work', title: 'Open work orders', open: await n(`work_orders WHERE tenant_id=$1 AND state NOT IN ('done','cancelled')`), how: 'Energy: finish or cancel' },
          { key: 'reports', title: 'Reports that are not issued', open: await n(`energy_report_revisions WHERE tenant_id=$1 AND state IN ('draft','in_review','changes_requested','approved')`), how: 'Energy: issue or withdraw' },
          { key: 'schedules', title: 'Reports that are made by themselves', open: await n(`report_schedules WHERE tenant_id=$1 AND active AND paused_at IS NULL`), how: 'Energy: reports, stop the plan' },
          { key: 'gateways', title: 'Gateways on site', open: await n(`edge_gateways WHERE tenant_id=$1 AND status NOT IN ('revoked','decommissioned')`), how: 'Energy: Edge & connectivity, revoke' },
          { key: 'members', title: 'Roles of people', open: await n('memberships WHERE tenant_id=$1'), how: 'Last: Operations, users and roles, remove each role. Open sessions lose the organisation at once' },
        ],
        // Kept: nobody has decided for how long (OA-C963-02), and there is no function that deletes it.
        kept: [
          { key: 'energy', title: 'Energy readings', records: await n('energy_intervals WHERE tenant_id=$1'), why: 'Basis of issued reports' },
          { key: 'reports', title: 'Issued reports', records: await n('energy_report_revisions WHERE tenant_id=$1 AND issued_at IS NOT NULL'), why: 'Evidence of what was said to the customer' },
          { key: 'documents', title: 'Documents and photographs', records: await n('documents WHERE tenant_id=$1 AND deleted_at IS NULL'), why: 'Evidence of commissioning, work and inspections' },
          { key: 'work', title: 'Work orders, inspections and visits', records: (await n('work_orders WHERE tenant_id=$1')) + (await n('inspections WHERE tenant_id=$1')) + (await n('service_visits WHERE tenant_id=$1')), why: 'Evidence of work done, also for warranty' },
          { key: 'payments', title: 'Entries of money', records: await n('ledger_entries WHERE tenant_id=$1'), why: 'Accounting' },
          { key: 'audit', title: 'Audit log', records: await n('audit_events WHERE tenant_id=$1'), why: 'Sealed; cannot be changed' },
        ],
        deletion: { available: false, reason: 'REAP and counsel have not decided what is deleted, what is made anonymous and when (D11, OA-C963-02).' },
      };
    });
    return c.json(out);
  });
}
