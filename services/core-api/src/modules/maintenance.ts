// Asset maintenance for Tropos Energy (and chargers):
//   • preventive maintenance plans → work orders generated ahead of the due date (daily job)
//   • technician assignment, restricted to people who may work orders at that site
//   • alarm acknowledgement and "raise a work order from an alarm"
//   • per-device service history (work orders, alarms, documents)
//   • scheduled client reports → draft revisions of controlled reports (daily job; never issued automatically)
import type { Hono } from 'hono';
import { z } from 'zod';
import { permissionsFor, type Role } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth, systemActor } from './common';
import { ctxFor, hasPerm, siteAllowed, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { type ReportKind } from '../services/energy-report';
import { createReportDraft, periodSnapshot } from './energy-reports';
import { notify } from './driver';

type Row = Record<string, unknown>;
const GENERATE_AHEAD_DAYS = 7;
const day = (d: Date | string | null) => (d == null ? null : d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Users who may be assigned a work order at this site: a workorders.write membership covering it. */
export async function eligibleAssignees(deps: Deps, tenantId: string, siteId: string) {
  const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT u.id, u.display_name, m.role, m.site_ids FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND u.disabled_at IS NULL`, [tenantId]))).rows;
  return rows.filter((r) => (permissionsFor([r.role as Role]) as Set<string>).has('workorders.write') && (r.site_ids == null || (r.site_ids as string[]).includes(siteId)))
    .map((r) => ({ userId: r.id as string, name: r.display_name as string, role: r.role as string }));
}

/** Create work orders for plans due within the look-ahead window and advance each plan. Idempotent per plan+due date. */
export async function generateMaintenance(deps: Deps): Promise<number> {
  const today = deps.now();
  const horizon = new Date(today.getTime() + GENERATE_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  let created = 0;
  await deps.db.sys(async (q) => {
    const due = (await q.query<Row>(`SELECT * FROM maintenance_plans WHERE active AND next_due_on <= $1 FOR UPDATE`, [horizon])).rows;
    for (const p of due) {
      const dueOn = day(p.next_due_on as string)!;
      const exists = (await q.query<Row>(`SELECT 1 FROM work_orders WHERE plan_id=$1 AND due_on=$2`, [p.id, dueOn])).rows[0];
      if (!exists) {
        const id = newId('wo');
        await q.query(`INSERT INTO work_orders (id,tenant_id,energy_site_id,site_id,device_id,kind,title,due_on,plan_id,assignee_user_id,created_by,state) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$11)`,
          [id, p.tenant_id, p.energy_site_id ?? null, p.site_id ?? null, p.device_id ?? null, p.kind, p.title, dueOn, p.id, p.assignee_user_id ?? null, p.assignee_user_id ? 'scheduled' : 'open']);
        await audit(q, systemActor(`maintenance-${today.toISOString().slice(0, 10)}`), { tenantId: p.tenant_id as string, action: 'workorder.generated', category: 'energy', targetType: 'work_order', targetId: id, detail: { planId: p.id } });
        created++;
      }
      const next = new Date(new Date(dueOn + 'T00:00:00Z').getTime() + num(p.every_days) * 86_400_000).toISOString().slice(0, 10);
      await q.query(`UPDATE maintenance_plans SET next_due_on=$2 WHERE id=$1`, [p.id, next]);
    }
  });
  return created;
}

/**
 * Due scheduled client reports. C.9.6.2: a schedule only PREPARES a draft revision of a controlled report, with the
 * person who created the schedule as preparer. It never approves, issues or sends anything: the draft goes through
 * review by a different person and an explicit issue before a customer can see it.
 */
export async function runScheduledReports(deps: Deps): Promise<number> {
  const today = deps.now().toISOString().slice(0, 10);
  const due = (await deps.db.sys((q) => q.query<Row>(`SELECT * FROM report_schedules WHERE active AND next_run_on <= $1`, [today]))).rows;
  let made = 0;
  for (const r of due) {
    const months = r.cadence === 'annual' ? 12 : r.cadence === 'quarterly' ? 3 : 1;
    const to = new Date(`${today.slice(0, 8)}01T00:00:00Z`);
    const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - months, 1));
    const next = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + months, 1)).toISOString().slice(0, 10);
    const kind = (r.report_kind as ReportKind) ?? 'performance';
    const actor = systemActor(`reports-${today}`);
    const preparer = (r.created_by as string | null) ?? null;
    const preparerOk = preparer ? (await deps.db.sys((q) => q.query<Row>('SELECT 1 FROM users WHERE id=$1 AND disabled_at IS NULL', [preparer]))).rows.length > 0 : false;
    const existing = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM energy_reports WHERE energy_site_id=$1 AND kind=$2 AND period_from=$3 AND period_to=$4`, [r.energy_site_id, kind, day(from), day(to)]))).rows[0];
    if (!preparerOk || existing) {
      await deps.db.sys(async (q) => {
        await q.query(`UPDATE report_schedules SET next_run_on=$2 WHERE id=$1`, [r.id, next]);
        await audit(q, actor, { tenantId: r.tenant_id as string, action: 'report.scheduled.skipped', category: 'energy', targetType: 'report_schedule', targetId: r.id as string, detail: { kind, reason: existing ? 'report_exists' : 'no_active_preparer', reportId: existing?.id ?? null } });
      });
      continue;
    }
    let snapshot;
    try { snapshot = await periodSnapshot(deps, r.energy_site_id as string, kind, from, to); } catch { continue; }
    await deps.db.sys(async (q) => {
      const rep = await createReportDraft(deps, q, { tenantId: r.tenant_id as string, siteId: r.energy_site_id as string, kind, from: day(from), to: day(to), userId: preparer!, snapshot });
      await q.query(`UPDATE report_schedules SET next_run_on=$2, last_report_id=$3 WHERE id=$1`, [r.id, next, rep.id]);
      await audit(q, actor, { tenantId: r.tenant_id as string, action: 'report.scheduled.draft_created', category: 'energy', targetType: 'energy_report', targetId: rep.id, detail: { kind, cadence: r.cadence, reference: rep.reference, delivery: 'none' } });
    });
    made++;
  }
  return made;
}

export function registerMaintenance(app: Hono<Env>, deps: Deps) {
  async function energySiteFor(p: Principal, id: string, perm: 'workorders.write' | 'workorders.read' | 'energy.write') {
    const s = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id FROM energy_sites WHERE id=$1', [id]))).rows[0];
    if (!s || !siteAllowed(p, perm, s.tenant_id as string, s.id as string)) throw notFound('energy site');
    return { id: s.id as string, tenantId: s.tenant_id as string };
  }
  const assigneeOk = async (tenantId: string, siteId: string, userId: string | null | undefined) => {
    if (!userId) return;
    if (!(await eligibleAssignees(deps, tenantId, siteId)).some((a) => a.userId === userId)) throw new ApiError('unprocessable', 'assignee is not allowed to work on this site');
  };

  // ── Preventive maintenance plans ──
  const PlanIn = z.object({ energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/), deviceId: z.string().max(64).optional(), kind: z.enum(['preventive', 'inspection', 'thermal_drone', 'power_quality']),
    title: z.string().min(3).max(200), everyDays: z.number().int().min(7).max(1825), firstDueOn: z.iso.date(), assigneeUserId: z.string().regex(/^usr_[a-z0-9_]+$/).optional() });
  app.post('/v1/maintenance/plans', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, PlanIn);
    const s = await energySiteFor(p, req.energySiteId, 'workorders.write');
    if (req.deviceId && !(await deps.db.sys((q) => q.query<Row>('SELECT 1 FROM energy_devices WHERE id=$1 AND energy_site_id=$2', [req.deviceId, s.id]))).rows[0]) throw notFound('device');
    await assigneeOk(s.tenantId, s.id, req.assigneeUserId);
    const id = newId('mpl');
    await deps.db.tx({ tenantIds: [s.tenantId], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO maintenance_plans (id,tenant_id,energy_site_id,device_id,kind,title,every_days,next_due_on,assignee_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, s.tenantId, s.id, req.deviceId ?? null, req.kind, req.title, req.everyDays, req.firstDueOn, req.assigneeUserId ?? null]);
      await audit(q, c, { tenantId: s.tenantId, action: 'maintenance.plan.created', category: 'energy', targetType: 'maintenance_plan', targetId: id });
    });
    return c.json({ id, nextDueOn: req.firstDueOn }, 201);
  });
  app.get('/v1/maintenance/plans', async (c) => {
    const p = requireAuth(c);
    const s = await energySiteFor(p, c.req.query('energySiteId') ?? '', 'workorders.read');
    const rows = (await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => q.query<Row>('SELECT * FROM maintenance_plans WHERE energy_site_id=$1 ORDER BY next_due_on', [s.id]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, everyDays: num(r.every_days), nextDueOn: day(r.next_due_on as string), deviceId: r.device_id ?? null, assigneeUserId: r.assignee_user_id ?? null, active: !!r.active })) });
  });
  app.post('/v1/maintenance/plans/:id/deactivate', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM maintenance_plans WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!r || !siteAllowed(p, 'workorders.write', r.tenant_id as string, r.energy_site_id as string)) throw notFound('maintenance plan');
    await deps.db.tx({ tenantIds: [r.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query('UPDATE maintenance_plans SET active=false WHERE id=$1', [r.id]);
      await audit(q, c, { tenantId: r.tenant_id as string, action: 'maintenance.plan.deactivated', category: 'energy', targetType: 'maintenance_plan', targetId: r.id as string });
    });
    return c.json({ id: r.id, active: false });
  });

  // ── Technician assignment ──
  app.get('/v1/work-orders/:id/assignees', async (c) => {
    const p = requireAuth(c);
    const w = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM work_orders WHERE id=$1', [c.req.param('id')]))).rows[0];
    const site = (w?.energy_site_id ?? w?.site_id) as string;
    if (!w || !siteAllowed(p, 'workorders.write', w.tenant_id as string, site)) throw notFound('work order');
    return c.json({ data: await eligibleAssignees(deps, w.tenant_id as string, site) });
  });
  const AssignIn = z.object({ assigneeUserId: z.string().regex(/^usr_[a-z0-9_]+$/).nullable() });
  app.post('/v1/work-orders/:id/assign', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, AssignIn);
    const w = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM work_orders WHERE id=$1', [c.req.param('id')]))).rows[0];
    const site = (w?.energy_site_id ?? w?.site_id) as string;
    if (!w || !siteAllowed(p, 'workorders.write', w.tenant_id as string, site)) throw notFound('work order');
    if (w.state === 'done' || w.state === 'cancelled') throw new ApiError('conflict', `a ${w.state} work order is not reassigned`); // C.5.4 JRN-B-01
    await assigneeOk(w.tenant_id as string, site, req.assigneeUserId);
    await deps.db.tx({ tenantIds: [w.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`UPDATE work_orders SET assignee_user_id=$2, state=CASE WHEN state='open' AND $2::text IS NOT NULL THEN 'scheduled' ELSE state END, updated_at=$3 WHERE id=$1`, [w.id, req.assigneeUserId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: w.tenant_id as string, action: 'workorder.assigned', category: 'energy', targetType: 'work_order', targetId: w.id as string, detail: { assignee: req.assigneeUserId } });
    });
    // C.6.1: the technician is told (after commit; a failed notification never undoes the assignment).
    if (req.assigneeUserId && req.assigneeUserId !== p.userId) await notify(deps, { userId: req.assigneeUserId, tenantId: w.tenant_id as string, kind: 'system', title: 'Work order assigned to you', body: String(w.title).slice(0, 200), refType: 'work_order', refId: w.id as string, email: { product: w.energy_site_id ? 'energy' : 'operations' } });
    return c.json({ id: w.id, assigneeUserId: req.assigneeUserId });
  });

  // ── Alarms ──
  // C.6.1: open (or recent) alarms on chargers, for the Operations maintenance journey (alarm → work order). RLS limits
  // rows to the caller's organisations; site-scoped roles see their sites only.
  app.get('/v1/chargers/alarms', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'workorders.read')) throw new ApiError('forbidden', 'workorders.read required');
    const rows = (await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => q.query<Row>(`SELECT a.id, a.tenant_id, a.charger_id, a.severity, a.message, a.raised_at, a.cleared_at, a.acknowledged_at, c.ocpp_id, c.site_id,
        (SELECT w.id FROM work_orders w WHERE w.alarm_id=a.id ORDER BY w.created_at DESC LIMIT 1) work_order_id
      FROM alarms a JOIN chargers c ON c.id=a.charger_id WHERE a.charger_id IS NOT NULL AND (a.cleared_at IS NULL OR a.cleared_at > $1) ORDER BY a.raised_at DESC LIMIT 200`,
      [new Date(deps.now().getTime() - 14 * 86_400_000).toISOString()]))).rows.filter((a) => siteAllowed(p, 'workorders.read', a.tenant_id as string, a.site_id as string));
    return c.json({ data: rows.map((a) => ({ id: a.id, chargerId: a.charger_id, chargerOcppId: a.ocpp_id, siteId: a.site_id, severity: a.severity, message: a.message,
      raisedAt: iso(a.raised_at), clearedAt: iso(a.cleared_at), acknowledged: a.acknowledged_at != null, workOrderId: a.work_order_id ?? null })) });
  });

  app.post('/v1/alarms/:id/acknowledge', async (c) => {
    const p = requireAuth(c);
    const a = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM alarms WHERE id=$1', [c.req.param('id')]))).rows[0];
    const site = (a?.energy_site_id ?? null) as string | null;
    if (!a || !site || !siteAllowed(p, 'workorders.write', a.tenant_id as string, site)) throw notFound('alarm');
    await deps.db.tx({ tenantIds: [a.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query('UPDATE alarms SET acknowledged_at=coalesce(acknowledged_at,$2), acknowledged_by=coalesce(acknowledged_by,$3) WHERE id=$1', [a.id, deps.now().toISOString(), p.userId]);
      await audit(q, c, { tenantId: a.tenant_id as string, action: 'alarm.acknowledged', category: 'energy', targetType: 'alarm', targetId: a.id as string });
    });
    return c.json({ id: a.id, acknowledged: true });
  });

  // ── Equipment service history ──
  app.get('/v1/energy/devices/:id/history', async (c) => {
    const p = requireAuth(c);
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_devices WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!d || !siteAllowed(p, 'energy.read', d.tenant_id as string, d.energy_site_id as string)) throw notFound('device');
    const r = await deps.db.sys(async (q) => ({
      wo: (await q.query<Row>('SELECT id, kind, title, state, due_on, completed_at, findings, assignee_user_id, created_at FROM work_orders WHERE device_id=$1 ORDER BY created_at DESC', [d.id])).rows,
      al: (await q.query<Row>('SELECT id, severity, message, raised_at, cleared_at, acknowledged_at FROM alarms WHERE device_id=$1 ORDER BY raised_at DESC', [d.id])).rows,
      docs: (await q.query<Row>(`SELECT id, kind, filename, created_at FROM documents WHERE owner_type='device' AND owner_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC`, [d.id])).rows,
    }));
    const events = [
      ...r.wo.map((w) => ({ at: iso(w.completed_at) ?? iso(w.created_at), type: 'work_order', id: w.id, title: w.title, detail: `${w.kind} · ${w.state}${w.findings ? ' · ' + w.findings : ''}` })),
      ...r.al.map((a) => ({ at: iso(a.raised_at), type: 'alarm', id: a.id, title: a.message, detail: `${a.severity}${a.cleared_at ? ' · cleared' : ' · open'}${a.acknowledged_at ? ' · acknowledged' : ''}` })),
      ...r.docs.map((x) => ({ at: iso(x.created_at), type: 'document', id: x.id, title: x.filename ?? x.kind, detail: String(x.kind) })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return c.json({ device: { id: d.id, kind: d.kind, manufacturer: d.manufacturer, model: d.model, serial: d.serial, status: d.status, warrantyUntil: day(d.warranty_until as string), installedOn: day(d.installed_on as string) }, events });
  });

  // ── Scheduled client reports ──
  const SchedIn = z.object({ energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/), cadence: z.enum(['monthly', 'quarterly', 'annual']), kind: z.enum(['performance', 'annual', 'maintenance', 'inspection']).default('performance') });
  app.post('/v1/reports/schedules', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SchedIn);
    const s = await energySiteFor(p, req.energySiteId, 'energy.write');
    const id = newId('rsc');
    const n = deps.now();
    const next = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    await deps.db.tx({ tenantIds: [s.tenantId], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO report_schedules (id,tenant_id,energy_site_id,cadence,report_kind,next_run_on,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, s.tenantId, s.id, req.cadence, req.kind, next, p.userId]);
      await audit(q, c, { tenantId: s.tenantId, action: 'report.schedule.created', category: 'energy', targetType: 'report_schedule', targetId: id });
    });
    return c.json({ id, cadence: req.cadence, kind: req.kind, delivery: 'download', nextRunOn: next, note: 'Reports are prepared and stored for download; email delivery is disabled until a mail provider is approved.' }, 201);
  });
  app.get('/v1/reports/schedules', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    const s = await energySiteFor(p, c.req.query('energySiteId') ?? '', 'workorders.read').catch(async () => energySiteFor(p, c.req.query('energySiteId') ?? '', 'energy.write'));
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM report_schedules WHERE energy_site_id=$1 AND active ORDER BY id', [s.id]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, cadence: r.cadence, kind: r.report_kind, delivery: r.delivery, nextRunOn: day(r.next_run_on as string), lastDocumentId: r.last_document_id ?? null })) });
  });
}
