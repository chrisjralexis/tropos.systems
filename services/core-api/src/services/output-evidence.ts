// Tropos Energy as a source of evidence (services/evidence.ts): the output of the last days, and the finding that a job was ordered for.
//
// Who reads a finding:
//   energy  whoever may read this facility AND its work orders in its own organisation: a finding says that a job was ordered;
//   field   whoever carries out or supervises an open visit for that job: the person it is assigned to, and the dispatcher and the supervisor of the
//           organisation that performs it. When the visit or the order is closed there is nothing left to do with it, and it is closed too. For a
//           service company the delegation has to be in force, and the customer must have named THIS company. The database asks for the same
//           (migration 0098). The first time that somebody of the company opens it, the customer's audit log says so. A company sees the days of the
//           finding and no others, not what was changed at a desk, and nothing once its supervisor has checked the record of the visit.
import { localDate, type EvidenceRef, type WorkState } from '@tropos/shared';
import { ctxFor, siteAllowed, type Principal } from '../auth/principal';
import type { DbContext, Queryable } from '../db/db';
import type { Deps } from '../modules/common';
import { audit, systemActor } from '../modules/common';
import { SITE_SQL } from '../modules/energy';
import type { Item, Place, Source } from './evidence';
import { fieldAccess, tenantsWithAny } from './field-access';
import { alarmStatement, changeOf, currentOutput, forCompany, limitationsOf, OUTPUT_METHOD, outputOf, outputStatements, outputUnknowns, recoveryOf, recoveryText, share, sinceStatement, sourceText, type CurrentOutput, type OutputFinding } from './output-check';
import { day } from './report-words';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
/** Synthetic is a facility of the demonstration, and no other: one simulated quarter hour does not make the readings of a customer synthetic. */
const classOf = (site: Row): Item['dataClass'] => (site.record_kind === 'synthetic' ? 'synthetic' : 'customer');
const known = (f: OutputFinding) => (f.status === 'unknown' ? 'not_proven' : 'valid') as EvidenceRef['validity'];

export async function siteRow(q: Queryable, id: string): Promise<Row | null> { return (await q.query<Row>(`${SITE_SQL} WHERE e.id=$1`, [id])).rows[0] ?? null; }
const about = (o: { ref: string; kind: string; site: Row; f: OutputFinding; validity: EvidenceRef['validity']; freshness: EvidenceRef['freshness']; link: string | null }): EvidenceRef => ({
  ref: o.ref, product: 'energy', kind: o.kind, entity: { kind: 'energy_site', id: s(o.site.id) }, period: { from: o.f.firstDay, to: o.f.lastDay, timeZone: o.f.timeZone }, source: sourceText(o.f),
  freshness: o.freshness, validity: o.validity, coverage: o.f.coverage, methodology: OUTPUT_METHOD, limitations: limitationsOf(o.f), link: o.link });

export function currentItem(site: Row, c: CurrentOutput, now: Date, place: Place): Item {
  const f = c.finding!, ref = `energy.current:${s(site.id)}`, late = c.behind > 0;
  const behind = `The last whole day with readings is ${day(f.lastDay)}. ${c.behind === 1 ? 'The day after it is' : `The ${c.behind} days after it are`} not known here.`;
  const statements = outputStatements(f, ref, place);
  // Said in the same sentence as the finding: output of three weeks ago is not output of today.
  if (late) statements[0] = { ...statements[0]!, text: `${statements[0]!.text} ${behind}` };
  return { about: about({ ref, kind: 'current', site, f, validity: known(f), link: `#/site/${s(site.id)}/performance`, freshness: { state: late ? 'behind' : 'current', asOf: now.toISOString(), text: late ? behind : `Calculated from the readings up to ${day(f.lastDay)}, the last whole day.` } }),
    statements, unknown: [...outputUnknowns(f), ...(late ? [`What happened after ${day(f.lastDay)}: no readings have arrived for it.`] : [])], dataClass: classOf(site) };
}
/** Nothing was ever read. That is an answer as well, and not the answer "zero". */
function nothingRead(site: Row, now: Date, alarms: number): Item {
  const ref = `energy.current:${s(site.id)}`, source = 'The readings that have arrived: none.', limitations = ['Without readings nothing can be said about the output'];
  return { about: { ref, product: 'energy', kind: 'current', entity: { kind: 'energy_site', id: s(site.id) }, period: null, source, freshness: { state: 'behind', asOf: now.toISOString(), text: 'No whole day of generation has been read yet.' }, validity: 'not_proven', coverage: null, methodology: OUTPUT_METHOD, limitations, link: `#/site/${s(site.id)}/performance` },
    statements: [{ slug: 'value:output', kind: 'observation', text: 'No whole day of generation has been read yet, so nothing can be said about the output. That is not zero output.', evidence: [ref], source, uncertainty: 'Not enough is known for a finding.' }, ...(alarms ? [alarmStatement(ref, `${alarms} major or critical alarm${alarms === 1 ? ' is' : 's are'} active (as the equipment reported).`)] : [])], unknown: ['How much was generated.'], dataClass: classOf(site) };
}
/** The output of the last whole days, for somebody who may read the facility. */
export function currentSource(deps: Deps): Source<DbContext> {
  return { product: 'energy', kind: 'current', capability: 'energy_monitoring',
    async authorise(p, id) {
      const ctx = ctxFor(p, 'energy.read'), e = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT tenant_id, id FROM energy_sites WHERE id=$1', [id]))).rows[0];
      return e && siteAllowed(p, 'energy.read', s(e.tenant_id), id) ? ctx : null;
    },
    async read(_p, id, ctx, place) {
      return deps.db.tx(ctx, async (q) => { const site = await siteRow(q, id); if (!site) return null; const c = await currentOutput(q, site, deps.now()); if (c.finding) return currentItem(site, c, deps.now(), place);
        const alarms = site.record_kind !== 'synthetic' ? 0 : (await q.query<{ n: number }>(`SELECT count(*)::int n FROM alarms WHERE energy_site_id=$1 AND severity IN ('major','critical') AND device_id IS NOT NULL AND cleared_at IS NULL`, [id])).rows[0]!.n;
        return nothingRead(site, deps.now(), alarms); });
    } };
}

export interface FindingRow extends Row { id: string; tenant_id: string; energy_site_id: string; work_order_id: string; finding: OutputFinding; shared_with_tenant_id: string | null; first_read_at: unknown }
/** `provider`: the service company through which the reader has the right. */
export type FindingGrant = { as: 'energy' | 'field'; provider: { tenantId: string; visitId: string; userId: string } | null; row: FindingRow };
/** What has happened with a job, for those who may read work orders. A record of a visit does not close it, and closing it says nothing about the output. */
export async function workOf(q: Queryable, workOrderId: string, zone: string): Promise<{ state: WorkState; completedAt: Date | null; text: string }> {
  const w = (await q.query<Row>('SELECT state, completed_at FROM work_orders WHERE id=$1', [workOrderId])).rows[0]!, visits = (await q.query<{ state: string }>('SELECT state FROM service_visits WHERE work_order_id=$1', [workOrderId])).rows.map((v) => v.state);
  const at = w.completed_at ? new Date(w.completed_at as string) : null, has = (...of: string[]) => visits.some((x) => of.includes(x)), recorded = has('submitted', 'verified', 'closed');
  if (w.state === 'cancelled') return { state: 'cancelled', completedAt: null, text: 'The work order was cancelled.' };
  if (w.state === 'done') return { state: 'completed', completedAt: at, text: `The work order was closed on ${day(localDate(at!, zone))}. ${recorded ? 'A visit is recorded for it.' : 'No visit is recorded for it.'} Closing an order says nothing about the output.` };
  if (recorded) return { state: 'recorded', completedAt: null, text: 'A visit was recorded, and the work order is still open.' };
  if (has('in_progress', 'paused', 'changes_requested')) return { state: 'on_site', completedAt: null, text: 'A visit is under way. The work order is open.' };
  return { state: 'ordered', completedAt: null, text: 'The work order is open, and no visit has been recorded.' };
}

/** The finding as the readings show it now, and whether that is what was found when the job was ordered. */
export async function findingNow(q: Queryable, site: Row, row: FindingRow, now: Date, company = false): Promise<{ present: OutputFinding; changed: string | null; holds: boolean }> {
  const present = await outputOf(q, site, new Date(row.period_from as string), new Date(row.period_to as string), now);
  return { present: company ? forCompany(present) : present, changed: changeOf(row.finding, present, company), holds: present.status === 'below' };
}
/** Consent was given for an access that the company had then, approved and begun. It does not pass to one that came later (modules/evidence.ts). */
const hadBegun = (v: Row, row: FindingRow) => { const given = new Date(row.shared_decided_at as string).getTime(); return [v.del_from, v.del_decided].every((t) => t != null && new Date(t as string).getTime() <= given); };
export function findingSource(deps: Deps): Source<FindingGrant> {
  const field = fieldAccess(deps);
  return { product: 'energy', kind: 'finding', capability: 'energy_monitoring',
    async authorise(p: Principal, id) {
      // The outer bound is the database: the row of an organisation the person belongs to, or of a delegated installation when it is shared with theirs.
      const ctx = await field.requestCtx(p), all = { ...ctx, tenantIds: [...new Set([...ctx.tenantIds, ...tenantsWithAny(p, ['energy.read'])])] };
      const row = (await deps.db.tx(all, (q) => q.query<FindingRow>('SELECT * FROM work_order_evidence WHERE id=$1', [id]))).rows[0];
      if (!row) return null;
      if (siteAllowed(p, 'energy.read', row.tenant_id, row.energy_site_id) && siteAllowed(p, 'workorders.read', row.tenant_id, row.energy_site_id)) return { as: 'energy', provider: null, row };
      const visits = (await deps.db.tx(all, (q) => q.query<{ id: string }>("SELECT id FROM service_visits WHERE work_order_id=$1 AND state NOT IN ('closed','cancelled') AND (provider_tenant_id IS NULL OR state <> 'verified')", [row.work_order_id]))).rows;
      for (const { id: visit } of visits) {
        const v = await field.loadVisit(visit), company = (v?.provider_tenant_id as string | null) ?? null;
        if (!v || ['done', 'cancelled'].includes(s(v.wo_state)) || (company != null && (company !== row.shared_with_tenant_id || !hadBegun(v, row))) || !field.live(v)) continue;
        if (field.isWorker(p, v) || field.actsWith(p, v, 'field.review') || field.actsWith(p, v, 'field.dispatch')) return { as: 'field', provider: company == null ? null : { tenantId: company, visitId: visit, userId: p.userId }, row };
      }
      return null;
    },
    async read(_p, id, { as, provider, row }, place) {
      const ref = `energy.finding:${id}`, ordered = row.finding, on = day(localDate(new Date(row.created_at as string), ordered.timeZone)), onSite = as === 'field' || place === 'site';
      // Readings of the customer, read for a person who may see this finding only: bounded to this facility and these days, and none of them leaves here.
      const read = await deps.db.sys(async (q) => {
        // Once for each time that it is shared: who opened it is the customer's to know.
        if (provider && (await q.query('UPDATE work_order_evidence SET first_read_at=$2 WHERE id=$1 AND first_read_at IS NULL AND shared_with_tenant_id=$3 RETURNING id', [id, deps.now().toISOString(), provider.tenantId])).rows.length)
          await audit(q, { ...systemActor(), userId: provider.userId, role: 'service_company' }, { tenantId: row.tenant_id, action: 'energy.finding.read', category: 'data_access', targetType: 'work_order_evidence', targetId: id, detail: { providerTenantId: provider.tenantId, visitId: provider.visitId } });
        // The consent as it is now, and it stays so until this is read: between the decision above and this moment it may have gone to another company.
        if (provider && !(await q.query('SELECT 1 FROM work_order_evidence WHERE id=$1 AND shared_with_tenant_id=$2 AND first_read_at IS NOT NULL FOR SHARE', [id, provider.tenantId])).rows.length) return null;
        const site = (await siteRow(q, row.energy_site_id))!, now = await findingNow(q, site, row, deps.now(), provider != null), job = await workOf(q, row.work_order_id, ordered.timeZone);
        // The output of today was not shared with the finding.
        const since = provider || job.state === 'completed' ? null : sinceStatement(now.present, await currentOutput(q, site, deps.now()), ref);
        return onSite ? { site, now, job: null, after: null, since } : { site, now, job, since, after: await recoveryOf(q, site, now.present, job.state === 'completed' ? job.completedAt : null, deps.now(), now.holds) };
      });
      if (!read) return null;
      const { site, now, job, after, since } = read, f = now.present, statements = outputStatements(f, ref, onSite ? 'site' : 'desk'), first = statements[0]!;
      const history = !now.changed ? `The job was ordered on ${on} because of this.`
        : now.holds ? `When the job was ordered on ${on} it was ${ordered.basis === 'irradiance-adjusted' ? `a ratio of ${ordered.ratio!.toFixed(2)}` : `${share(ordered.ratio!, 0.9)}`}; since then ${now.changed}, and this is what follows from it now.`
        : `The job was ordered on ${on} because the output seemed to be low. Since then ${now.changed}, and that is not shown any more.`;
      statements[0] = { ...first, text: now.changed && !now.holds ? `${history} ${first.text}` : `${first.text} ${history}` };
      if (since) statements.push(since);
      if (job) statements.push({ slug: 'work:state', kind: 'observation', text: job.text, evidence: [ref], source: 'The work order in Tropos Energy.', uncertainty: 'The state that somebody gave the order.' });
      if (job && after) statements.push({ slug: 'recovery:output', kind: 'observation', text: job.state === 'cancelled' ? 'It is not known whether the output has recovered: the work order was cancelled.' : recoveryText(after, f), evidence: [ref], source: after.finding ? sourceText(after.finding) : 'The readings since the work, and the state of the work order.', uncertainty: 'What changed besides the work, the weather among it, is not known.' });
      return { extra: job && after ? { work: { state: job.state, completedAt: job.completedAt?.toISOString() ?? null }, recovery: { state: after.state, reason: after.reason, daysSince: after.daysSince, daysNeeded: f.days } } : undefined, about: about({ ref, kind: 'finding', site, f, validity: now.holds ? 'valid' : f.status === 'unknown' ? 'not_proven' : 'superseded', link: as === 'energy' ? `#/site/${s(site.id)}/performance` : null,
        freshness: { state: now.changed ? 'changed' : 'current', asOf: deps.now().toISOString(), text: now.changed ? `After the job was ordered, ${now.changed}.` : `The same as when the job was ordered on ${on}.` } }),
        statements, unknown: [...outputUnknowns(f), ...(provider ? [`How much the facility generated after ${day(f.lastDay)}: only the finding is shown to a service company.`] : [])], dataClass: classOf(site) };
    } };
}
