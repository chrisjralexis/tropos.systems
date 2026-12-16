// C.9.6.3 (B34): portfolio maintenance and due-date management for Tropos Energy. Reuses work orders, alarms,
// inspection findings and maintenance plans; adds no new field-service records. Every figure is computed from what is
// recorded (states, recorded due dates, creation and completion times); nothing is estimated or invented. These are
// operational due dates, NOT contractual service levels: no breach is reported because no approved SLA exists
// (owner decision OA-C963-03). Access: workorders.read on each facility, server-side; another organisation's work is
// never counted or shown.
import type { Hono } from 'hono';
import { z } from 'zod';
import { localDate } from '@tropos/shared';
import type { Deps, Env } from './common';
import { iso, queryParams, requireAuth, REPORT_ZONE } from './common';
import { ApiError } from '../http/errors';
import { ctxFor, hasPerm, siteAllowed } from '../auth/principal';

type Row = Record<string, unknown>;
export const DUE_SOON_DAYS = 7;
export const RECURRING_WINDOW_DAYS = 180;
const DAY = 86_400_000;
const d10 = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const SEV_RANK: Record<string, number> = { critical: 4, major: 3, minor: 2, observation: 1, info: 1 };

export type DueStatus = 'overdue' | 'due_soon' | 'on_track' | 'no_due_date' | 'completed_on_time' | 'completed_late' | 'completed_no_due_date' | 'completed_date_unknown' | 'cancelled';
/** Due status of one work order against its recorded due date, in the facility's local calendar. */
export function dueStatus(w: { state: string; dueOn: string | null; completedOn: string | null }, today: string): DueStatus {
  if (w.state === 'cancelled') return 'cancelled';
  // Completion is judged only when its time was recorded; an unknown completion time is never counted late.
  if (w.state === 'done') return !w.dueOn ? 'completed_no_due_date' : !w.completedOn ? 'completed_date_unknown' : w.completedOn <= w.dueOn ? 'completed_on_time' : 'completed_late';
  if (!w.dueOn) return 'no_due_date';
  if (w.dueOn < today) return 'overdue';
  return daysBetween(today, w.dueOn) <= DUE_SOON_DAYS ? 'due_soon' : 'on_track';
}

export function registerPortfolioMaintenance(app: Hono<Env>, deps: Deps) {
  const Q = z.object({
    tenantId: z.string().max(64).optional(), portfolio: z.string().max(120).optional(), siteId: z.string().max(64).optional(),
    kind: z.enum(['corrective', 'preventive', 'inspection', 'thermal_drone', 'power_quality', 'commissioning']).optional(),
    state: z.enum(['open', 'scheduled', 'in_progress', 'done', 'cancelled', 'active']).optional(),
    due: z.enum(['overdue', 'due_soon', 'no_due_date', 'completed_on_time', 'completed_late']).optional(),
    assignee: z.string().max(64).optional(), // a user id, 'me' or 'none'
    severity: z.enum(['critical', 'major', 'minor']).optional(),
    completedFrom: z.iso.date().optional(), completedTo: z.iso.date().optional(),
    sort: z.enum(['due', 'age', 'site', 'severity']).default('due'),
    page: z.coerce.number().int().min(0).max(1000).default(0), pageSize: z.coerce.number().int().min(5).max(200).default(50),
  });

  app.get('/v1/energy/maintenance/portfolio', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'workorders.read')) throw new ApiError('forbidden', 'workorders.read required');
    const q = queryParams(c, Q);
    const now = deps.now();
    const since = new Date(now.getTime() - RECURRING_WINDOW_DAYS * DAY).toISOString();
    const data = await deps.db.tx(ctxFor(p, 'workorders.read'), async (db) => {
      const sites = (await db.query<Row>(`SELECT e.id, e.name, e.tenant_id, e.timezone, e.commissioned_on, e.record_kind, pf.name AS portfolio, t.name AS tenant_name
        FROM energy_sites e JOIN portfolios pf ON pf.id = e.portfolio_id JOIN tenants t ON t.id = e.tenant_id ORDER BY t.name, e.name`)).rows;
      const ids = sites.map((s) => s.id as string);
      if (!ids.length) return { sites: [], wos: [], alarms: [], findings: [], users: [] };
      const wos = (await db.query<Row>(`SELECT w.*, d.manufacturer, d.model AS device_model, a.severity AS alarm_severity, a.message AS alarm_message
        FROM work_orders w LEFT JOIN energy_devices d ON d.id = w.device_id LEFT JOIN alarms a ON a.id = w.alarm_id
        WHERE w.energy_site_id = ANY($1) AND (w.state NOT IN ('done','cancelled') OR w.updated_at >= $2 OR w.completed_at >= $2)`, [ids, since])).rows;
      const alarms = (await db.query<Row>(`SELECT energy_site_id, severity, count(*)::int AS n FROM alarms WHERE energy_site_id = ANY($1) AND cleared_at IS NULL GROUP BY 1, 2`, [ids])).rows;
      const findings = (await db.query<Row>(`SELECT f.id, f.energy_site_id, f.severity, f.status, f.work_order_id, f.observation, f.created_at FROM inspection_findings f
        WHERE f.energy_site_id = ANY($1) AND f.status IN ('open','work_ordered')`, [ids])).rows;
      return { sites, wos, alarms, findings };
    });
    // Site-level narrowing (memberships scoped to some sites) and the requested filters.
    const sites = data.sites.filter((s) => siteAllowed(p, 'workorders.read', s.tenant_id as string, s.id as string)
      && (!q.tenantId || s.tenant_id === q.tenantId) && (!q.portfolio || s.portfolio === q.portfolio) && (!q.siteId || s.id === q.siteId));
    const siteById = new Map(sites.map((s) => [s.id as string, s]));
    const assigneeIds = [...new Set(data.wos.map((w) => w.assignee_user_id).filter(Boolean))] as string[];
    const names = assigneeIds.length ? new Map((await deps.db.sys((db) => db.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [assigneeIds]))).rows.map((u) => [u.id as string, u.display_name as string])) : new Map<string, string>();
    const findingByWo = new Map<string, Row>();
    for (const f of data.findings) if (f.work_order_id) findingByWo.set(f.work_order_id as string, f);
    const todayFor = (siteId: string) => localDate(now, String(siteById.get(siteId)?.timezone ?? REPORT_ZONE));

    const all = data.wos.filter((w) => siteById.has(w.energy_site_id as string)).map((w) => {
      const site = siteById.get(w.energy_site_id as string)!;
      const today = todayFor(site.id as string);
      const tz = String(site.timezone ?? REPORT_ZONE);
      const dueOn = d10(w.due_on);
      const completedOn = w.completed_at ? localDate(new Date(w.completed_at as string), tz) : null;
      const createdOn = localDate(new Date(w.created_at as string), tz);
      const f = findingByWo.get(w.id as string);
      // Severity only where one is recorded: the linked alarm or inspection finding. Work orders have no priority field.
      const severity = [w.alarm_severity, f?.severity].filter(Boolean).sort((a, b) => (SEV_RANK[b as string] ?? 0) - (SEV_RANK[a as string] ?? 0))[0] as string | undefined;
      return {
        id: w.id as string, tenantId: w.tenant_id as string, organisation: site.tenant_name as string, portfolio: site.portfolio as string, siteId: site.id as string, siteName: site.name as string,
        synthetic: site.record_kind === 'synthetic', kind: w.kind as string, title: w.title as string, state: w.state as string,
        device: w.device_id ? `${w.manufacturer} ${w.device_model}` : null, alarmId: (w.alarm_id as string | null) ?? null, alarm: w.alarm_message ? { severity: w.alarm_severity as string, message: w.alarm_message as string } : null,
        findingId: (f?.id as string | undefined) ?? null, severity: severity ?? null, severitySource: severity ? (severity === w.alarm_severity ? 'alarm' : 'inspection finding') : null,
        assignee: w.assignee_user_id ? { id: w.assignee_user_id as string, name: names.get(w.assignee_user_id as string) ?? null } : null,
        dueOn, createdOn, completedOn, completedAt: iso(w.completed_at), planId: (w.plan_id as string | null) ?? null,
        dueStatus: dueStatus({ state: w.state as string, dueOn, completedOn }, today),
        daysOverdue: dueOn && w.state !== 'done' && w.state !== 'cancelled' && dueOn < today ? daysBetween(dueOn, today) : null,
        daysOutstanding: w.state !== 'done' && w.state !== 'cancelled' ? daysBetween(createdOn, today) : null,
        daysToResolve: completedOn ? daysBetween(createdOn, completedOn) : null,
        customerAck: (w.customer_ack_status as string | null) ?? null,
      };
    });

    // Indicators over everything the viewer may see within the filters on organisation, portfolio and site.
    const active = all.filter((w) => !['done', 'cancelled'].includes(w.state));
    const inWindow = (w: (typeof all)[number]) => w.completedOn && (!q.completedFrom || w.completedOn >= q.completedFrom) && (!q.completedTo || w.completedOn < q.completedTo);
    const completed = all.filter((w) => w.state === 'done' && inWindow(w));
    const completedWithDue = completed.filter((w) => w.dueStatus === 'completed_on_time' || w.dueStatus === 'completed_late');
    const recurring = new Map<string, { siteId: string; siteName: string; device: string; count: number }>();
    for (const w of all.filter((x) => x.kind === 'corrective' && x.device)) {
      const k = `${w.siteId}|${w.device}`;
      const r = recurring.get(k) ?? { siteId: w.siteId, siteName: w.siteName, device: w.device!, count: 0 };
      r.count++; recurring.set(k, r);
    }
    const summary = {
      open: active.filter((w) => w.state === 'open').length,
      scheduled: active.filter((w) => w.state === 'scheduled').length,
      inProgress: active.filter((w) => w.state === 'in_progress').length,
      overdue: active.filter((w) => w.dueStatus === 'overdue').length,
      dueSoon: active.filter((w) => w.dueStatus === 'due_soon').length,
      noDueDate: active.filter((w) => w.dueStatus === 'no_due_date').length,
      corrective: active.filter((w) => w.kind === 'corrective').length,
      preventive: active.filter((w) => w.kind !== 'corrective').length,
      completed: completed.length,
      // Completion against recorded due dates: only work that had a due date counts (null when none did).
      completedOnTimePct: completedWithDue.length ? Math.round((completedWithDue.filter((w) => w.dueStatus === 'completed_on_time').length / completedWithDue.length) * 1000) / 10 : null,
      completedWithDueDate: completedWithDue.length,
      completedDateUnknown: all.filter((w) => w.dueStatus === 'completed_date_unknown').length, // no recorded completion time; not judged
      medianDaysOutstanding: median(active.map((w) => w.daysOutstanding!).filter((x) => x != null)),
      medianDaysToResolve: median(completed.map((w) => w.daysToResolve!).filter((x) => x != null)),
      openFindings: data.findings.filter((f) => siteById.has(f.energy_site_id as string)).length,
    };
    const attention = sites.map((s) => {
      const ws = active.filter((w) => w.siteId === s.id);
      const al = data.alarms.filter((a) => a.energy_site_id === s.id);
      const fs = data.findings.filter((f) => f.energy_site_id === s.id);
      const n = (sev: string) => al.filter((a) => a.severity === sev).reduce((t, a) => t + Number(a.n), 0);
      const reasons: string[] = [];
      if (ws.some((w) => w.dueStatus === 'overdue')) reasons.push(`${ws.filter((w) => w.dueStatus === 'overdue').length} overdue`);
      if (n('critical') + n('major')) reasons.push(`${n('critical') + n('major')} open critical/major alarm(s)`);
      if (fs.some((f) => ['critical', 'major'].includes(f.severity as string))) reasons.push(`${fs.filter((f) => ['critical', 'major'].includes(f.severity as string)).length} open critical/major finding(s)`);
      if (ws.some((w) => w.dueStatus === 'due_soon')) reasons.push(`${ws.filter((w) => w.dueStatus === 'due_soon').length} due within ${DUE_SOON_DAYS} days`);
      return { siteId: s.id as string, siteName: s.name as string, organisation: s.tenant_name as string, portfolio: s.portfolio as string, planned: !s.commissioned_on, synthetic: s.record_kind === 'synthetic',
        overdue: ws.filter((w) => w.dueStatus === 'overdue').length, dueSoon: ws.filter((w) => w.dueStatus === 'due_soon').length, active: ws.length,
        openAlarms: { critical: n('critical'), major: n('major'), minor: n('minor') }, openFindings: fs.length, reasons,
        score: ws.filter((w) => w.dueStatus === 'overdue').length * 10 + (n('critical') * 8) + (n('major') * 4) + fs.filter((f) => ['critical', 'major'].includes(f.severity as string)).length * 3 + ws.filter((w) => w.dueStatus === 'due_soon').length };
    }).filter((a) => a.reasons.length).sort((a, b) => b.score - a.score || a.siteName.localeCompare(b.siteName));

    let rows = all;
    if (q.kind) rows = rows.filter((w) => w.kind === q.kind);
    if (q.state) rows = rows.filter((w) => (q.state === 'active' ? !['done', 'cancelled'].includes(w.state) : w.state === q.state));
    if (q.due) rows = rows.filter((w) => w.dueStatus === q.due);
    if (q.severity) rows = rows.filter((w) => w.severity === q.severity);
    if (q.assignee) rows = rows.filter((w) => (q.assignee === 'none' ? !w.assignee : w.assignee?.id === (q.assignee === 'me' ? p.userId : q.assignee)));
    if (q.completedFrom || q.completedTo) rows = rows.filter((w) => w.state !== 'done' || inWindow(w));
    const cmp: Record<string, (a: (typeof all)[number], b: (typeof all)[number]) => number> = {
      due: (a, b) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') || a.siteName.localeCompare(b.siteName),
      age: (a, b) => (b.daysOutstanding ?? -1) - (a.daysOutstanding ?? -1),
      site: (a, b) => a.siteName.localeCompare(b.siteName) || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'),
      severity: (a, b) => (SEV_RANK[b.severity ?? ''] ?? 0) - (SEV_RANK[a.severity ?? ''] ?? 0) || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999'),
    };
    rows = [...rows].sort(cmp[q.sort]);
    const page = rows.slice(q.page * q.pageSize, (q.page + 1) * q.pageSize);
    return c.json({
      label: 'Maintenance and due-date performance',
      basis: `Operational due dates recorded on work orders, in each facility's local calendar. "Due soon" is within ${DUE_SOON_DAYS} days. These are not contractual service levels: no approved service-level agreement is defined, so overdue work is an operational signal only.`,
      summary, attention,
      recurring: [...recurring.values()].filter((r) => r.count >= 2).sort((a, b) => b.count - a.count),
      recurringWindowDays: RECURRING_WINDOW_DAYS,
      filters: { organisations: [...new Map(sites.map((s) => [s.tenant_id as string, s.tenant_name as string])).entries()].map(([id, name]) => ({ id, name })),
        portfolios: [...new Set(sites.map((s) => s.portfolio as string))], sites: sites.map((s) => ({ id: s.id as string, name: s.name as string })),
        assignees: [...new Map(all.filter((w) => w.assignee).map((w) => [w.assignee!.id, w.assignee!.name])).entries()].map(([id, name]) => ({ id, name })) },
      workOrders: page, total: rows.length, page: q.page, pageSize: q.pageSize,
    });
  });
}
