// What a client report of one facility and period says, gathered from the database: the same input for a preview
// (modules/assets.ts), a controlled report (modules/energy-reports.ts) and a scheduled one. The words and the layout are
// in energy-report.ts. C.10.4: moved out of modules/assets.ts, which it tied to energy-reports.ts in a circle.
import { DEFAULT_TIMEZONE, expectedIntervals, factorNote, hideMoney, localDate, serviceWindow, withoutMoney } from '@tropos/shared';
import type { DbContext, Queryable } from '../db/db';
import { dateOnly, iso, num, type Deps } from '../modules/common';
import { SITE_SQL, summarise } from '../modules/energy';
import { PERF_SITE_SQL, sitePerformance } from '../modules/energy-services';
import { channelsOf, RECEIVED, silentMeter, usable, WHOLE } from './energy-basis';
import type { ReportInput, ReportKind } from './energy-report';

type Row = Record<string, unknown>;

/** Report input for a site and period. `consistent` (system scope only, C.9.6.3 C963-06) reads every input in one
 *  REPEATABLE READ, read-only transaction, so performance, tariffs, savings, equipment and history all come from the
 *  same database snapshot even while data is being written. */
export async function buildReportInput(deps: Deps, ctx: DbContext | null, siteId: string, from: Date, to: Date, showMoney: boolean, kind: ReportKind = 'performance', consistent = false) {
  const run = <T,>(fn: (q: Queryable) => Promise<T>) => (ctx ? deps.db.tx(ctx, fn) : deps.db.sys(fn));
  const out = await run(async (q) => {
    if (consistent && !ctx) await q.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const s = (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [siteId])).rows[0];
    if (!s) return null;
    const tz = String(s.timezone ?? DEFAULT_TIMEZONE);
    const [summary] = await summarise(q, [s], from, to, deps.now());
    const perfRow = (await q.query<Row>(PERF_SITE_SQL, [siteId])).rows[0]!;
    const perf = await sitePerformance(q, perfRow, from, to, deps.now());
    const daily = (await q.query<Row>(`SELECT (interval_start AT TIME ZONE $4)::date AS d, sum(${usable('generation_kwh')}) g, sum(${usable('consumption_kwh')}) c, count(*) FILTER (WHERE ${WHOLE} AND NOT ${silentMeter(channelsOf(summary!.solarEvidence), 'extract(hour FROM interval_start AT TIME ZONE $4)')}) whole
      FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 GROUP BY 1 ORDER BY 1`, [s.id, perf.since.toISOString(), perf.until.toISOString(), tz])).rows;
    const monthly = kind === 'annual' ? (await q.query<Row>(`SELECT to_char(interval_start AT TIME ZONE $4, 'YYYY-MM') AS m, sum(${usable('generation_kwh')}) g, count(*) FILTER (WHERE ${RECEIVED}) ok
      FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 GROUP BY 1 ORDER BY 1`, [s.id, perf.since.toISOString(), perf.until.toISOString(), tz])).rows : [];
    const alarms = (await q.query<Row>('SELECT * FROM alarms WHERE energy_site_id=$1 AND raised_at < $3 AND (cleared_at IS NULL OR cleared_at >= $2) ORDER BY raised_at', [s.id, from.toISOString(), to.toISOString()])).rows;
    const wos = (await q.query<Row>('SELECT * FROM work_orders WHERE energy_site_id=$1 AND created_at < $3 AND (state NOT IN (\'done\',\'cancelled\') OR updated_at >= $2) ORDER BY created_at', [s.id, from.toISOString(), to.toISOString()])).rows;
    const insp = (await q.query<Row>(`SELECT * FROM inspections WHERE energy_site_id=$1 AND performed_on < $3::date AND (performed_on >= $2::date OR status <> 'closed') ORDER BY performed_on`, [s.id, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)])).rows;
    const findings = insp.length ? (await q.query<Row>('SELECT * FROM inspection_findings WHERE inspection_id = ANY($1) ORDER BY created_at', [insp.map((i) => i.id)])).rows : [];
    const warranty = (await q.query<Row>(`SELECT * FROM warranty_claims WHERE energy_site_id=$1 AND (status <> 'closed' OR updated_at >= $2) ORDER BY created_at`, [s.id, from.toISOString()])).rows;
    const tenant = (await q.query<Row>('SELECT name FROM tenants WHERE id=$1', [s.tenant_id])).rows[0];
    return { s, tz, summary: summary!, perf, daily, monthly, alarms, wos, insp, findings, warranty, tenant };
  });
  if (!out) return null;
  if (!showMoney) { out.summary = hideMoney(out.summary); out.perf.kpis = out.perf.kpis.map(withoutMoney); }
  /** Readings expected in a month: while the facility was in service, by its own clock. */
  const life = serviceWindow(new Date(0), new Date(8.64e14), out.tz, dateOnly(out.s.commissioned_on), dateOnly(out.s.closed_on));
  const expectedIn = (m: string) => expectedIntervals(m, 'month', out.tz, life);
  const input: ReportInput = {
    kind, clientName: (out.tenant?.name as string) ?? null, timezone: out.tz, dataBasis: out.perf.dataBasis, faultsWatched: out.perf.faultsWatched,
    site: { ...out.summary, commissionedOn: dateOnly(out.s.commissioned_on) },
    kpis: out.perf.kpis,
    emissionFactor: out.perf.factor ? { id: out.perf.factor.id, kgPerKwh: out.perf.factor.gridKgCo2PerKwh, method: out.perf.factor.method, source: out.perf.factor.source, vintage: out.perf.factor.vintage, status: out.perf.factor.status, note: factorNote(out.perf.factor) } : null,
    daily: out.daily.map((d) => ({ day: dateOnly(d.d)!, generationKwh: d.g == null ? null : num(d.g), consumptionKwh: d.c == null ? null : num(d.c), complete: num(d.whole) > 0 && num(d.whole) === expectedIntervals(dateOnly(d.d)!, 'day', out.tz) })),
    monthly: out.monthly.map((m) => ({ month: String(m.m), generationKwh: m.g == null ? null : num(m.g), completeness: expectedIn(String(m.m)) ? Math.min(1, num(m.ok) / expectedIn(String(m.m))) : 0 })),
    alarms: out.alarms.map((a) => ({ severity: a.severity as string, message: a.message as string, raisedAt: iso(a.raised_at)!, clearedAt: iso(a.cleared_at) })),
    workOrders: out.wos.map((w) => ({ kind: w.kind as string, title: w.title as string, state: w.state as string, dueOn: dateOnly(w.due_on), orderedOn: localDate(new Date(iso(w.created_at)!), out.tz), completedOn: w.completed_at ? localDate(new Date(iso(w.completed_at)!), out.tz) : null, findings: (w.findings as string) ?? null })),
    inspections: out.insp.map((i) => ({ id: i.id as string, kind: i.kind as string, title: i.title as string, performedOn: dateOnly(i.performed_on)!, standard: (i.standard as string) ?? null, status: i.status as string,
      validityNote: (i.validity_note as string) ?? null, irradianceWm2: i.irradiance_wm2 == null ? null : num(i.irradiance_wm2),
      findings: out.findings.filter((f) => f.inspection_id === i.id).map((f) => ({ defectClass: f.defect_class as string, severity: f.severity as string, equipmentRef: (f.equipment_ref as string) ?? null, location: (f.location as string) ?? null,
        observation: f.observation as string, deltaTC: f.delta_t_c == null ? null : num(f.delta_t_c), recommendation: (f.recommendation as string) ?? null, status: f.status as string, workOrderId: (f.work_order_id as string) ?? null, evidence: !!f.evidence_document_id })) })),
    warranty: out.warranty.map((w) => ({ deviceId: w.device_id as string, status: w.status as string, manufacturerRef: (w.manufacturer_ref as string) ?? null, faultDescription: w.fault_description as string })),
    recommendation: out.s.charging_site_id ? 'Shift EV and fleet charging toward the late-morning to early-afternoon window, when PV surplus over site load is highest (see the site recommendation panel for the hour-by-hour basis).' : null,
    generatedAt: deps.now().toISOString(), showMoney,
  };
  return { input, s: out.s };
}
