// Asset maintenance for Tropos Energy (and chargers):
//   • preventive maintenance plans → work orders generated ahead of the due date (daily job)
//   • technician assignment, restricted to people who may work orders at that site
//   • alarm acknowledgement and "raise a work order from an alarm"
//   • per-device service history (work orders, alarms, documents)
//   • scheduled client reports → draft revisions of controlled reports (daily job; never issued automatically)
import type { Hono } from 'hono';
import { z } from 'zod';
import { idempotencyKey, permissionsFor, type Role } from '@tropos/shared';
import type { Deps, Env } from './common';
import { dateOnly, cut, stillIs, audit, body, createOnce, iso, newId, num, requireAuth, systemActor, REPORT_ZONE, plausibleYear } from './common';
import { localDate } from '@tropos/shared';
import { ctxFor, hasPerm, siteAllowed, type Principal, siteScope } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { type ReportKind } from '../services/energy-report';
import { createReportDraft, periodSnapshot, principalForUser, reportAuthority } from './energy-reports';
import { notify } from './driver';

type Row = Record<string, unknown>;
const GENERATE_AHEAD_DAYS = 7;

/** Users who may be assigned a work order at this site: a workorders.write membership covering it. */
export async function eligibleAssignees(deps: Deps, tenantId: string, siteId: string) {
  const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT u.id, u.display_name, m.role, m.site_ids FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.tenant_id=$1 AND u.disabled_at IS NULL`, [tenantId]))).rows;
  return rows.filter((r) => (permissionsFor([r.role as Role]) as Set<string>).has('workorders.write') && (r.site_ids == null || (r.site_ids as string[]).includes(siteId)))
    .map((r) => ({ userId: r.id as string, name: r.display_name as string, role: r.role as string }));
}

/**
 * Create work orders for plans due within the look-ahead window and advance each plan. Idempotent per plan and due date.
 * C.11H: a plan outlives the people and the equipment it was made for. Work is not given to somebody who may no longer do it (it is then open, for a
 * supervisor to assign); a plan for exchanged equipment goes on with the new one; a plan for equipment that was taken out ends. Each plan is a
 * transaction of its own, so that one that fails does not stop the plans of every other customer.
 */
export async function generateMaintenance(deps: Deps): Promise<number> {
  const today = deps.now(), actor = systemActor(`maintenance-${today.toISOString().slice(0, 10)}`);
  const horizon = new Date(today.getTime() + GENERATE_AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  let created = 0;
  const due = (await deps.db.sys((q) => q.query<Row>(`SELECT id, tenant_id, energy_site_id, site_id, assignee_user_id FROM maintenance_plans WHERE active AND next_due_on <= $1 ORDER BY id`, [horizon]))).rows;
  for (const { id: planId, ...found } of due) {
    try {
      const wanted = (found.assignee_user_id as string | null) ?? null;
      const mayWork = wanted ? (await eligibleAssignees(deps, found.tenant_id as string, (found.energy_site_id ?? found.site_id) as string)).some((a) => a.userId === wanted) : false;
      await deps.db.sys(async (q) => {
        const p = (await q.query<Row>('SELECT * FROM maintenance_plans WHERE id=$1 AND active AND next_due_on <= $2 FOR UPDATE', [planId, horizon])).rows[0];
        if (!p) return; // done meanwhile by another worker, or stopped by a person
        let device = (p.device_id as string | null) ?? null;
        if (device) {
          // Along the exchanges to the equipment that stands there now (UNION: an exchange recorded in a circle ends too).
          const now = (await q.query<Row>(`WITH RECURSIVE line AS (SELECT id, status, replaced_by FROM energy_devices WHERE id=$1 UNION SELECT d.id, d.status, d.replaced_by FROM energy_devices d JOIN line ON d.id=line.replaced_by)
            SELECT id FROM line WHERE status <> 'decommissioned' LIMIT 1`, [device])).rows[0]?.id as string | undefined;
          if (!now) {
            await q.query('UPDATE maintenance_plans SET active=false WHERE id=$1', [p.id]);
            await audit(q, actor, { tenantId: p.tenant_id as string, action: 'maintenance.plan.deactivated', category: 'energy', targetType: 'maintenance_plan', targetId: p.id as string, detail: { reason: 'equipment_taken_out', deviceId: device } });
            return;
          }
          if (now !== device) {
            await q.query('UPDATE maintenance_plans SET device_id=$2 WHERE id=$1', [p.id, now]);
            await audit(q, actor, { tenantId: p.tenant_id as string, action: 'maintenance.plan.moved', category: 'energy', targetType: 'maintenance_plan', targetId: p.id as string, detail: { from: device, to: now } });
            device = now;
          }
        }
        const dueOn = dateOnly(p.next_due_on as string)!, assignee = mayWork && p.assignee_user_id === wanted ? wanted : null;
        if (!(await q.query<Row>(`SELECT 1 FROM work_orders WHERE plan_id=$1 AND due_on=$2`, [p.id, dueOn])).rows[0]) {
          const id = newId('wo');
          await q.query(`INSERT INTO work_orders (id,tenant_id,energy_site_id,site_id,device_id,kind,title,due_on,plan_id,assignee_user_id,created_by,state) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NULL,$11)`,
            [id, p.tenant_id, p.energy_site_id ?? null, p.site_id ?? null, device, p.kind, p.title, dueOn, p.id, assignee, assignee ? 'scheduled' : 'open']);
          await audit(q, actor, { tenantId: p.tenant_id as string, action: 'workorder.generated', category: 'energy', targetType: 'work_order', targetId: id, detail: { planId: p.id, ...(wanted && !assignee ? { notAssigned: wanted } : {}) } });
          created++;
        }
        const next = new Date(new Date(dueOn + 'T00:00:00Z').getTime() + num(p.every_days) * 86_400_000).toISOString().slice(0, 10);
        await q.query(`UPDATE maintenance_plans SET next_due_on=$2 WHERE id=$1`, [p.id, next]);
      });
    } catch (e) {
      deps.log.error('maintenance plan failed', { plan: planId as string, err: e instanceof Error ? e.message : String(e) });
      deps.alerts.alert(`maintenance.plan_failed.${planId}`, `Maintenance plan ${planId} made no work order; it is tried again with the next run`, { plan: planId as string });
    }
  }
  return created;
}

/**
 * Due scheduled client reports. C.9.6.2: a schedule only PREPARES a draft revision of a controlled report; it never
 * approves, issues or sends anything. C.9.6.3 (C963-05): the person who created the schedule is the preparer, and the
 * job re-checks that person's CURRENT authority (active account, membership, role, site scope, organisation status)
 * before every run. If it no longer holds, the schedule is paused with a reason and an alert, never re-assigned to
 * someone else. C963-10: periods are whole LOCAL months of the site, [first day, first day of the next period).
 * C.11H: the period follows from the day the run was due, not from the day it happens. After a longer interruption, or a pause, every month that was
 * missed gets its draft; before, only the last one did, and nobody was told.
 */
export async function runScheduledReports(deps: Deps): Promise<number> {
  const due = (await deps.db.sys((q) => q.query<Row>(`SELECT r.*, e.timezone, e.tenant_id AS site_tenant FROM report_schedules r JOIN energy_sites e ON e.id = r.energy_site_id
    WHERE r.active AND r.paused_at IS NULL ORDER BY r.id`))).rows;
  let made = 0;
  for (const r of due) {
    const today = localDate(deps.now(), String(r.timezone ?? REPORT_ZONE));
    // One period after the other until the schedule is up to date; it ends, because each step is at least a month long.
    for (let runOn: string | null = dateOnly(r.next_run_on as string)!; runOn && runOn <= today;) {
      try { const step = await prepareScheduled(deps, r, runOn, today); if (step.made) made++; runOn = step.next; } catch (e) {
        // The period stays due and is tried again. It is not left out in silence, and the other schedules go on.
        deps.log.error('scheduled report failed', { schedule: r.id as string, due: runOn, err: e instanceof Error ? e.message : String(e) });
        deps.alerts.alert(`energy.report_schedule_failed.${r.id}`, `Report schedule ${r.id} could not prepare the report due on ${runOn}; it is tried again with the next run`, { schedule: r.id as string, site: r.energy_site_id as string });
        runOn = null;
      }
    }
  }
  return made;
}

const monthsOn = (ymd: string, m: number) => new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1 + m, 1)).toISOString().slice(0, 10);
/** One period of one schedule. `next`: when the following one is due, or null when the schedule was paused. */
async function prepareScheduled(deps: Deps, r: Row, runOn: string, today: string): Promise<{ made: boolean; next: string | null }> {
  const months = r.cadence === 'annual' ? 12 : r.cadence === 'quarterly' ? 3 : 1, to = monthsOn(runOn, 0), from = monthsOn(runOn, -months), next = monthsOn(runOn, months);
  const kind = (r.report_kind as ReportKind) ?? 'performance', actor = systemActor(`reports-${today}`);
  const pause = async (reason: string) => {
    await deps.db.sys(async (q) => {
      await q.query(`UPDATE report_schedules SET paused_at=$2, paused_reason=$3 WHERE id=$1 AND paused_at IS NULL`, [r.id, deps.now().toISOString(), reason]);
      await audit(q, actor, { tenantId: r.tenant_id as string, action: 'report.scheduled.paused', category: 'energy', targetType: 'report_schedule', targetId: r.id as string, detail: { reason } });
    });
    deps.alerts.alert(`energy.report_schedule_paused.${r.id}`, `Report schedule ${r.id} paused: ${reason}`, { schedule: r.id as string, site: r.energy_site_id as string });
    return { made: false, next: null };
  };
  const preparer = (r.created_by as string | null) ?? null, p = preparer ? await principalForUser(deps, preparer) : null;
  if (!p) return pause('The person who set up this schedule no longer has an active account.');
  if (!reportAuthority(p, { id: r.energy_site_id, tenant_id: r.site_tenant }).prepare) return pause('The person who set up this schedule no longer holds report preparation authority for this facility.');
  const existing = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM energy_reports WHERE energy_site_id=$1 AND kind=$2 AND period_from=$3 AND period_to=$4`, [r.energy_site_id, kind, from, to]))).rows[0];
  if (existing) {
    // A manual report for the same period already exists (or a concurrent run made it): link it, never duplicate.
    await deps.db.sys(async (q) => {
      await q.query(`UPDATE report_schedules SET next_run_on=$2, last_report_id=$3 WHERE id=$1`, [r.id, next, existing.id]);
      await audit(q, actor, { tenantId: r.tenant_id as string, action: 'report.scheduled.skipped', category: 'energy', targetType: 'report_schedule', targetId: r.id as string, detail: { kind, reason: 'report_exists', reportId: existing.id } });
    });
    return { made: false, next };
  }
  const snapshot = await periodSnapshot(deps, r.energy_site_id as string, kind, from, to);
  try {
    await deps.db.sys(async (q) => {
      const rep = await createReportDraft(deps, q, { tenantId: r.tenant_id as string, siteId: r.energy_site_id as string, kind, from, to, userId: preparer!, snapshot });
      await q.query(`UPDATE report_schedules SET next_run_on=$2, last_report_id=$3 WHERE id=$1`, [r.id, next, rep.id]);
      await audit(q, actor, { tenantId: r.tenant_id as string, action: 'report.scheduled.draft_created', category: 'energy', targetType: 'energy_report', targetId: rep.id, detail: { kind, cadence: r.cadence, reference: rep.reference, delivery: 'none' } });
    });
    return { made: true, next };
  } catch (e) {
    if ((e as { code?: string }).code !== '23505') throw e;
    return { made: false, next }; // a concurrent run or manual draft won the race: nothing to do
  }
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
    title: z.string().trim().min(3).max(200), everyDays: z.number().int().min(7).max(1825), firstDueOn: z.iso.date(), assigneeUserId: z.string().regex(/^usr_[a-z0-9_]+$/).optional(),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional() });
  app.post('/v1/maintenance/plans', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, PlanIn);
    plausibleYear(req.firstDueOn, 'the first date');
    const s = await energySiteFor(p, req.energySiteId, 'workorders.write');
    const answer = await createOnce(deps, p, { route: 'POST /v1/maintenance/plans', key: req.idempotencyKey, request: req, ctx: { tenantIds: [s.tenantId], userId: p.userId }, before: async () => {
      if (req.deviceId) {
        const d = (await deps.db.sys((q) => q.query<Row>('SELECT status FROM energy_devices WHERE id=$1 AND energy_site_id=$2', [req.deviceId, s.id]))).rows[0];
        if (!d) throw notFound('device');
        if (d.status === 'decommissioned') throw new ApiError('conflict', 'this equipment is no longer in service. Choose the equipment that stands there now');
      }
      await assigneeOk(s.tenantId, s.id, req.assigneeUserId);
    }, create: async (q) => {
      const id = newId('mpl');
      await q.query(`INSERT INTO maintenance_plans (id,tenant_id,energy_site_id,device_id,kind,title,every_days,next_due_on,assignee_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, s.tenantId, s.id, req.deviceId ?? null, req.kind, req.title, req.everyDays, req.firstDueOn, req.assigneeUserId ?? null]);
      await audit(q, c, { tenantId: s.tenantId, action: 'maintenance.plan.created', category: 'energy', targetType: 'maintenance_plan', targetId: id });
      return { id, nextDueOn: req.firstDueOn };
    } });
    return c.json(answer, 201);
  });
  app.get('/v1/maintenance/plans', async (c) => {
    const p = requireAuth(c);
    const s = await energySiteFor(p, c.req.query('energySiteId') ?? '', 'workorders.read');
    const rows = (await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => q.query<Row>('SELECT * FROM maintenance_plans WHERE energy_site_id=$1 ORDER BY next_due_on', [s.id]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, everyDays: num(r.every_days), nextDueOn: dateOnly(r.next_due_on as string), deviceId: r.device_id ?? null, assigneeUserId: r.assignee_user_id ?? null, active: !!r.active })) });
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
      await stillIs(q, 'work_orders.state', w.id as string, w.state);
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
    const scope = siteScope(p, 'workorders.read');
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => q.query<Row>(`SELECT a.id, a.tenant_id, a.charger_id, a.severity, a.message, a.raised_at, a.cleared_at, a.acknowledged_at, c.ocpp_id, c.site_id,
        (SELECT w.id FROM work_orders w WHERE w.alarm_id=a.id ORDER BY w.created_at DESC LIMIT 1) work_order_id
      FROM alarms a JOIN chargers c ON c.id=a.charger_id WHERE a.charger_id IS NOT NULL AND (a.cleared_at IS NULL OR a.cleared_at > $1) AND ($2 OR a.tenant_id = ANY($3::text[]) OR c.site_id = ANY($4::text[]))
      ORDER BY (a.cleared_at IS NOT NULL), a.raised_at DESC, a.id LIMIT 201`,
      [new Date(deps.now().getTime() - 14 * 86_400_000).toISOString(), scope.all, scope.tenants, scope.sites]))).rows);
    return c.json({ truncated, data: rows.filter((a) => siteAllowed(p, 'workorders.read', a.tenant_id as string, a.site_id as string)).map((a) => ({ id: a.id, chargerId: a.charger_id, chargerOcppId: a.ocpp_id, siteId: a.site_id, severity: a.severity, message: a.message,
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
    return c.json({ device: { id: d.id, kind: d.kind, manufacturer: d.manufacturer, model: d.model, serial: d.serial, status: d.status, warrantyUntil: dateOnly(d.warranty_until as string), installedOn: dateOnly(d.installed_on as string) }, events });
  });

  // ── Scheduled client reports (drafts only; C.9.6.3: the creator is the preparer and must hold that authority) ──
  const SchedIn = z.object({ energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/), cadence: z.enum(['monthly', 'quarterly', 'annual']), kind: z.enum(['performance', 'annual', 'maintenance', 'inspection']).default('performance'),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional() });
  const schedSite = async (p: Principal, id: string) => {
    const s = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, timezone FROM energy_sites WHERE id=$1', [id]))).rows[0];
    if (!s || !reportAuthority(p, s).view) throw notFound('energy site');
    return s;
  };
  const firstOfNextMonth = (tz: string) => { const t = localDate(deps.now(), tz); const d = new Date(`${t.slice(0, 7)}-01T12:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10); };
  app.post('/v1/reports/schedules', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SchedIn);
    const s = await schedSite(p, req.energySiteId);
    if (!reportAuthority(p, s).prepare) throw new ApiError('forbidden', 'a report schedule prepares drafts in your name; it needs report preparation authority on this facility');
    const made = await createOnce(deps, p, { route: 'POST /v1/reports/schedules', key: req.idempotencyKey, request: req, ctx: { tenantIds: [s.tenant_id as string], userId: p.userId }, create: async (q) => {
      const id = newId('rsc');
      const next = firstOfNextMonth(String(s.timezone ?? REPORT_ZONE));
      await q.query(`INSERT INTO report_schedules (id,tenant_id,energy_site_id,cadence,report_kind,next_run_on,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [id, s.tenant_id, s.id, req.cadence, req.kind, next, p.userId]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'report.schedule.created', category: 'energy', targetType: 'report_schedule', targetId: id });
      return { id, nextRunOn: next };
    } });
    return c.json({ ...made, cadence: req.cadence, kind: req.kind, delivery: 'none', note: 'Each run prepares a DRAFT report in your name for review by a second person. Nothing is approved, issued or sent automatically.' }, 201);
  });
  app.get('/v1/reports/schedules', async (c) => {
    const p = requireAuth(c);
    const s = await schedSite(p, c.req.query('energySiteId') ?? '');
    if (!reportAuthority(p, s).staff) throw new ApiError('forbidden', 'report schedules are visible to report staff');
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT r.*, e.reference AS last_reference, u.display_name AS preparer_name FROM report_schedules r
      LEFT JOIN energy_reports e ON e.id = r.last_report_id LEFT JOIN users u ON u.id = r.created_by WHERE r.energy_site_id=$1 AND r.active ORDER BY r.id`, [s.id]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, cadence: r.cadence, kind: r.report_kind, delivery: 'none', nextRunOn: dateOnly(r.next_run_on as string),
      preparer: { id: r.created_by ?? null, name: r.preparer_name ?? null }, status: r.paused_at ? 'paused' : 'active', pausedAt: iso(r.paused_at), pausedReason: r.paused_reason ?? null,
      lastReport: r.last_report_id ? { id: r.last_report_id, reference: r.last_reference ?? null } : null,
      /** @deprecated C.9.6.2 schedules no longer store documents; kept for earlier runs. */ lastDocumentId: r.last_document_id ?? null })) });
  });
  // Resuming a paused schedule makes the caller its preparer, explicitly (never assigned silently).
  app.post('/v1/reports/schedules/:id/resume', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM report_schedules WHERE id=$1 AND active', [c.req.param('id')]))).rows[0];
    if (!r) throw notFound('report schedule');
    const s = await schedSite(p, r.energy_site_id as string);
    if (!reportAuthority(p, s).prepare) throw new ApiError('forbidden', 'resuming makes you the preparer; it needs report preparation authority on this facility');
    if (!r.paused_at) throw new ApiError('conflict', 'this schedule is not paused');
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`UPDATE report_schedules SET paused_at=NULL, paused_reason=NULL, created_by=$2 WHERE id=$1`, [r.id, p.userId]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'report.schedule.resumed', category: 'energy', targetType: 'report_schedule', targetId: r.id as string, detail: { previousPreparer: r.created_by ?? null } });
    });
    return c.json({ id: r.id, status: 'active', preparer: p.userId });
  });
}
