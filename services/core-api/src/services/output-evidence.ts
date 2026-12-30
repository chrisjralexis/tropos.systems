// Tropos Energy as a source of evidence (services/evidence.ts): the output of the last days, and the finding that a job was ordered for.
//
// Who reads a finding:
//   energy  whoever may read this facility in its own organisation;
//   field   whoever carries out or supervises a visit for that job, as long as they do: the person it is assigned to, and the dispatcher and the
//           supervisor of the organisation that performs it. For a service company the delegation has to be in force, and the person who ordered the
//           job must have allowed it to see the finding. The database asks for the same (migration 0098).
import { localDate, type EvidenceRef, type WorkState } from '@tropos/shared';
import { ctxFor, siteAllowed, type Principal } from '../auth/principal';
import type { DbContext, Queryable } from '../db/db';
import type { Deps } from '../modules/common';
import { SITE_SQL } from '../modules/energy';
import type { Item, Source } from './evidence';
import { fieldAccess, tenantsWithAny } from './field-access';
import { currentOutput, limitationsOf, OUTPUT_METHOD, outputOf, outputStatements, outputUnknowns, recoveryOf, recoveryText, share, sourceText, type CurrentOutput, type OutputFinding } from './output-check';
import { day } from './report-words';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
const known = (f: OutputFinding) => (f.status === 'unknown' ? 'not_proven' : 'valid') as EvidenceRef['validity'];

export async function siteRow(q: Queryable, id: string): Promise<Row | null> { return (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [id])).rows[0] ?? null; }
const about = (o: { ref: string; kind: string; site: Row; f: OutputFinding; validity: EvidenceRef['validity']; freshness: EvidenceRef['freshness']; link: string | null }): EvidenceRef => ({
  ref: o.ref, product: 'energy', kind: o.kind, entity: { kind: 'energy_site', id: s(o.site.id) }, period: { from: o.f.firstDay, to: o.f.lastDay, timeZone: o.f.timeZone }, source: sourceText(o.f),
  freshness: o.freshness, validity: o.validity, coverage: o.f.coverage, methodology: OUTPUT_METHOD, limitations: limitationsOf(o.f), link: o.link });

export function currentItem(site: Row, c: CurrentOutput, now: Date): Item {
  const f = c.finding!, ref = `energy.current:${s(site.id)}`, late = c.behind > 0;
  const behind = `The last whole day with readings is ${day(f.lastDay)}. ${c.behind === 1 ? 'The day after it is' : `The ${c.behind} days after it are`} not known here.`;
  const statements = outputStatements(f, ref, 'desk');
  // Said in the same sentence as the finding: output of three weeks ago is not output of today.
  if (late) statements[0] = { ...statements[0]!, text: `${statements[0]!.text} ${behind}` };
  return { about: about({ ref, kind: 'current', site, f, validity: known(f), link: `#/site/${s(site.id)}/performance`, freshness: { state: late ? 'behind' : 'current', asOf: now.toISOString(), text: late ? behind : `Calculated from the readings up to ${day(f.lastDay)}, the last whole day.` } }),
    statements, unknown: [...outputUnknowns(f), ...(late ? [`What happened after ${day(f.lastDay)}: no readings have arrived for it.`] : [])], dataClass: site.record_kind === 'synthetic' || f.source === 'simulated' ? 'synthetic' : 'customer' };
}
/** The output of the last whole days, for somebody who may read the facility. */
export function currentSource(deps: Deps): Source<DbContext> {
  return { product: 'energy', kind: 'current',
    async authorise(p, id) {
      const ctx = ctxFor(p, 'energy.read'), e = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT tenant_id, id FROM energy_sites WHERE id=$1', [id]))).rows[0];
      return e && siteAllowed(p, 'energy.read', s(e.tenant_id), id) ? ctx : null;
    },
    async read(_p, id, ctx) {
      return deps.db.tx(ctx, async (q) => { const site = await siteRow(q, id), c = site ? await currentOutput(q, site, deps.now()) : null; return c?.finding ? currentItem(site!, c, deps.now()) : null; });
    } };
}

export interface FindingRow extends Row { id: string; tenant_id: string; energy_site_id: string; work_order_id: string; finding: OutputFinding; provider_may_read: boolean }
export type FindingGrant = { as: 'energy' | 'field'; work: boolean; row: FindingRow };
const same = (a: OutputFinding, b: OutputFinding) => (['status', 'severity', 'basis', 'ratio', 'generationKwh', 'expectedKwh', 'coverage', 'source'] as const).every((k) => (typeof a[k] === 'number' && typeof b[k] === 'number' ? Math.abs(a[k] - (b[k] as number)) < 1e-6 : a[k] === b[k]));

/** What has happened with a job, for those who may read work orders. A record of a visit does not close it, and closing it says nothing about the output. */
export async function workOf(q: Queryable, workOrderId: string, zone: string): Promise<{ state: WorkState; completedAt: Date | null; text: string }> {
  const w = (await q.query<Row>('SELECT state, completed_at FROM work_orders WHERE id=$1', [workOrderId])).rows[0]!, visits = (await q.query<{ state: string }>('SELECT state FROM service_visits WHERE work_order_id=$1', [workOrderId])).rows.map((v) => v.state);
  const at = w.completed_at ? new Date(w.completed_at as string) : null, has = (...of: string[]) => visits.some((x) => of.includes(x));
  if (w.state === 'cancelled') return { state: 'cancelled', completedAt: null, text: 'The work order was cancelled.' };
  if (w.state === 'done') return { state: 'completed', completedAt: at, text: `The work order was closed on ${day(localDate(at!, zone))}. That says that somebody finished the work, not that the output has recovered.` };
  if (has('submitted', 'verified', 'closed')) return { state: 'recorded', completedAt: null, text: 'A visit was recorded, and the work order is still open.' };
  if (has('in_progress', 'paused', 'changes_requested')) return { state: 'on_site', completedAt: null, text: 'A visit is under way. The work order is open.' };
  return { state: 'ordered', completedAt: null, text: 'The work order is open, and no visit has been recorded.' };
}

/** The finding as the readings show it now, and whether that is what was found when the job was ordered. */
export async function findingNow(q: Queryable, site: Row, row: FindingRow, now: Date): Promise<{ present: OutputFinding; changed: boolean; holds: boolean }> {
  const present = await outputOf(q, site, new Date(row.period_from as string), new Date(row.period_to as string), now);
  return { present, changed: !same(row.finding, present), holds: present.status === 'below' };
}
export function findingSource(deps: Deps): Source<FindingGrant> {
  const field = fieldAccess(deps);
  return { product: 'energy', kind: 'finding',
    async authorise(p: Principal, id) {
      // The outer bound is the database: the row of an organisation the person belongs to, or of a delegated installation when it is shared.
      const ctx = await field.requestCtx(p), all = { ...ctx, tenantIds: [...new Set([...ctx.tenantIds, ...tenantsWithAny(p, ['energy.read'])])] };
      const row = (await deps.db.tx(all, (q) => q.query<FindingRow>('SELECT * FROM work_order_evidence WHERE id=$1', [id]))).rows[0];
      if (!row) return null;
      if (siteAllowed(p, 'energy.read', row.tenant_id, row.energy_site_id)) return { as: 'energy', work: siteAllowed(p, 'workorders.read', row.tenant_id, row.energy_site_id), row };
      const visits = (await deps.db.tx(all, (q) => q.query<{ id: string }>("SELECT id FROM service_visits WHERE work_order_id=$1 AND state <> 'cancelled'", [row.work_order_id]))).rows;
      for (const { id: visit } of visits) {
        const v = await field.loadVisit(visit);
        if (v && (v.provider_tenant_id == null || row.provider_may_read) && field.live(v) && (field.isWorker(p, v) || field.actsWith(p, v, 'field.review') || field.actsWith(p, v, 'field.dispatch'))) return { as: 'field', work: false, row };
      }
      return null;
    },
    async read(_p, id, { as, work, row }) {
      const ref = `energy.finding:${id}`, ordered = row.finding, on = day(localDate(new Date(row.created_at as string), ordered.timeZone));
      // Readings of the customer, read for a person who may see this finding only: bounded to this facility and these days, and none of them leaves here.
      const { site, now, job, after } = await deps.db.sys(async (q) => {
        const site = (await siteRow(q, row.energy_site_id))!, now = await findingNow(q, site, row, deps.now());
        if (as === 'field') return { site, now, job: null, after: null };
        const job = await workOf(q, row.work_order_id, ordered.timeZone);
        return { site, now, job, after: await recoveryOf(q, site, now.present, job.state === 'completed' ? job.completedAt : null, deps.now(), now.holds) };
      });
      const f = now.present, statements = outputStatements(f, ref, as === 'field' ? 'site' : 'desk'), first = statements[0]!;
      const history = !now.changed ? `The job was ordered on ${on} because of this.`
        : now.holds ? `When the job was ordered on ${on} it was ${ordered.basis === 'irradiance-adjusted' ? `a ratio of ${ordered.ratio!.toFixed(2)}` : `${share(ordered.ratio!, 0.9)}`}; readings were added or corrected since, and this is what they show now.`
        : `The job was ordered on ${on} because the output seemed to be low. Readings were added or corrected since, and they do not show that any more.`;
      statements[0] = { ...first, text: now.changed && !now.holds ? `${history} ${first.text}` : `${first.text} ${history}` };
      if (job && work) statements.push({ slug: 'work:state', kind: 'observation', text: job.text, evidence: [ref], source: 'The work order in Tropos Energy.', uncertainty: 'The state that somebody gave the order.' });
      if (job && after) statements.push({ slug: 'recovery:output', kind: 'observation', text: job.state === 'cancelled' ? 'It is not known whether the output has recovered: the work order was cancelled.' : recoveryText(after, f), evidence: [ref], source: after.finding ? sourceText(after.finding) : 'The readings since the work, and the state of the work order.', uncertainty: 'What changed besides the work, the weather among it, is not known.' });
      return { extra: job && after ? { work: work ? { state: job.state, completedAt: job.completedAt?.toISOString() ?? null } : null, recovery: { state: after.state, reason: after.reason, daysSince: after.daysSince, daysNeeded: f.days } } : undefined, about: about({ ref, kind: 'finding', site, f, validity: now.holds ? 'valid' : f.status === 'unknown' ? 'not_proven' : 'superseded', link: as === 'energy' ? `#/site/${s(site.id)}/performance` : null,
        freshness: { state: now.changed ? 'changed' : 'current', asOf: deps.now().toISOString(), text: now.changed ? 'The readings of these days changed after the job was ordered.' : `The readings of these days are the same as when the job was ordered on ${on}.` } }),
        statements, unknown: outputUnknowns(f), dataClass: site.record_kind === 'synthetic' || f.source === 'simulated' ? 'synthetic' : 'customer' };
    } };
}
