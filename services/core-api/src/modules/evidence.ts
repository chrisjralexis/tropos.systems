// The doors of the evidence boundary (ADR-0013, docs/119-shared-intelligence.md): what Tropos Energy and Tropos Field show of the same finding, and to
// whom; and one door for the evidence of the other products (docs/120), which each answers a few questions of its own. Who may read what is decided in
// the sources (services/*-evidence.ts), at every request.
import type { Hono } from 'hono';
import { z } from 'zod';
import { localDate, OUTPUT_DAYS, OUTPUT_QUESTIONS, PRODUCT_QUESTIONS, VISIT_QUESTIONS } from '@tropos/shared';
import { ctxFor, siteAllowed, type Principal } from '../auth/principal';
import type { Queryable } from '../db/db';
import { ApiError, notFound } from '../http/errors';
import { only, type Answers } from '../services/evidence';
import { evidenceOf } from '../services/evidence-sources';
import { fieldAccess } from '../services/field-access';
import { currentOutput, OUTPUT_METHOD, type OutputFinding } from '../services/output-check';
import { siteRow, type FindingRow } from '../services/output-evidence';
import { lifecycleAt } from './energy';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
const FOUND = ['value:output', 'value:alarms'];
const ANSWERS: Record<string, Answers> = {
  [OUTPUT_QUESTIONS[0]]: { offer: only(['value:output'], /^value:/) }, [OUTPUT_QUESTIONS[1]]: { offer: only(FOUND, /^cause:/), needs: 'hypothesis' }, [OUTPUT_QUESTIONS[2]]: { offer: only(FOUND, /^check:/), needs: 'check' },
  [OUTPUT_QUESTIONS[3]]: { offer: only(['work:state', 'recovery:output'], /^visit:/) },
  [VISIT_QUESTIONS[0]]: { offer: only(['value:output', 'value:latest'], /^value:/) }, [VISIT_QUESTIONS[1]]: { offer: only(FOUND, /^(check|cause):/), needs: 'check' }, [VISIT_QUESTIONS[2]]: { offer: only([], /^unknown:/) },
};
/** The jobs of a facility that are shown with their finding, and the visits of a job: the last ones. */
const JOBS = 5, VISITS = 5;

/** What a person says when ordering a job because of the output (POST /v1/work-orders). The finding itself is never taken from them. `shareWith`: the one
 *  service company that may see it. */
const Company = z.string().regex(/^ten_[a-z0-9_]{1,60}$/).nullable();
export const OutputFindingIn = z.object({ lastDay: z.iso.date(), shareWith: Company });
/** Who gives data of a facility to another organisation: the people who also decide which organisation has access to it at all, and who may read what
 *  they give. */
const mayShare = (p: Principal, tenantId: string, siteId: string) => siteAllowed(p, 'delegations.approve', tenantId, siteId) && siteAllowed(p, 'energy.read', tenantId, siteId);
/** The service companies with access in force to this facility. */
async function companies(q: Queryable, tenantId: string, siteId: string, now: Date): Promise<{ id: string; name: string }[]> {
  return (await q.query<{ id: string; name: string }>(`SELECT DISTINCT t.id, t.name FROM service_delegations d JOIN tenants t ON t.id=d.provider_tenant_id WHERE d.status='active' AND d.customer_tenant_id=$1 AND $2 = ANY(d.energy_site_ids) AND d.effective_from <= $3 AND d.expires_at > $3 ORDER BY t.name, t.id`, [tenantId, siteId, now.toISOString()])).rows;
}
/** The day on which the last job for the output of this facility was completed, on its own clock. */
async function workedOn(q: Queryable, siteId: string, zone: string): Promise<string | null> {
  const at = (await q.query<{ at: unknown }>(`SELECT max(w.completed_at) AS at FROM work_order_evidence e JOIN work_orders w ON w.id=e.work_order_id WHERE e.energy_site_id=$1 AND w.state='done'`, [siteId])).rows[0]?.at;
  return at ? localDate(new Date(at as string), zone) : null;
}
/** Before the transaction that makes the order: who may order for a finding, and whom it may be shown to. */
export async function mayOrderFor(deps: Deps, p: Principal, o: { siteId: string; tenantId: string; shareWith: string | null }) {
  if (!siteAllowed(p, 'energy.read', o.tenantId, o.siteId)) throw notFound('energy site');
  if (o.shareWith && !mayShare(p, o.tenantId, o.siteId)) throw new ApiError('forbidden', 'showing a finding to a service company needs the right to approve its access');
  if (o.shareWith) await knownCompany(deps, o.tenantId, o.siteId, o.shareWith);
}
/** One order at a time for a facility, so that two people who see the same page do not send two technicians. Before the order is written: afterwards two
 *  of them would wait for each other. NO KEY: whatever only refers to the facility, a warranty claim for example, does not wait for it. */
export const oneAtATime = (q: Queryable, siteId: string) => q.query('SELECT 1 FROM energy_sites WHERE id=$1 FOR NO KEY UPDATE', [siteId]);
/** Consent was given for the access that the company had then: approved, and begun. It ends with that access, and a later one does not bring it back, also
 *  when the first one runs out by its date (services/output-evidence.ts asks the same). Called in the transaction that ends an access or begins one. */
export async function endConsent(q: Queryable, by: Parameters<typeof audit>[1], d: { id: string; provider: string; customer: string; sites: string[] }, now: Date) {
  const ended = (await q.query<{ id: string }>(`UPDATE work_order_evidence f SET shared_with_tenant_id=NULL, shared_decided_by=NULL, shared_decided_at=NULL, first_read_at=NULL
    WHERE f.tenant_id=$1 AND f.shared_with_tenant_id=$2 AND f.energy_site_id = ANY($3::text[]) AND NOT EXISTS (SELECT 1 FROM service_delegations x WHERE x.id <> $4 AND x.status='active' AND x.provider_tenant_id=$2
      AND x.customer_tenant_id=$1 AND f.energy_site_id = ANY(x.energy_site_ids) AND x.effective_from <= $5 AND x.expires_at > $5 AND x.effective_from <= f.shared_decided_at AND x.decided_at <= f.shared_decided_at) RETURNING f.id`, [d.customer, d.provider, d.sites, d.id, now.toISOString()])).rows;
  for (const f of ended) await audit(q, by, { tenantId: d.customer, action: 'energy.finding.unshared', category: 'energy', targetType: 'work_order_evidence', targetId: f.id, detail: { providerTenantId: d.provider, because: 'access_ended' } });
}
async function knownCompany(deps: Deps, tenantId: string, siteId: string, company: string) {
  if (!(await deps.db.sys((q) => companies(q, tenantId, siteId, deps.now()))).some((x) => x.id === company)) throw new ApiError('unprocessable', 'that organisation has no access in force to this facility');
}
/** Calculates the finding again and keeps it with the order, in the transaction that makes the order. */
export async function keepFinding(deps: Deps, q: Queryable, p: Principal, o: { siteId: string; tenantId: string; workOrderId: string; asked: z.infer<typeof OutputFindingIn> }): Promise<string> {
  const site = (await siteRow(q, o.siteId))!, f: OutputFinding | null = (await currentOutput(q, site, deps.now())).finding;
  if (!f || f.lastDay !== o.asked.lastDay) throw new ApiError('conflict', 'newer readings have arrived since this was shown; look at the finding again', { reason: 'finding_changed' });
  if (f.status !== 'below') throw new ApiError('conflict', 'the readings do not show that the output is low', { reason: 'finding_not_shown' });
  const open = (await q.query<Row>(`SELECT w.id, w.title FROM work_order_evidence e JOIN work_orders w ON w.id=e.work_order_id WHERE e.energy_site_id=$1 AND w.state NOT IN ('done','cancelled') LIMIT 1`, [o.siteId])).rows[0];
  if (open) throw new ApiError('conflict', `there is an open work order for the low output of this facility already: ${s(open.title)}`, { reason: 'finding_has_work_order', workOrderId: open.id });
  // Work may have changed what days from before it show: the next job rests on days that were read since, all of them.
  const worked = await workedOn(q, o.siteId, f.timeZone);
  if (worked && worked >= f.firstDay) throw new ApiError('conflict', `some of these days are from before the last job was completed; wait for ${f.days} whole days that were read since`, { reason: 'finding_before_work' });
  const id = newId('wev'), at = deps.now().toISOString();
  await q.query(`INSERT INTO work_order_evidence (id, tenant_id, energy_site_id, work_order_id, kind, period_from, period_to, timezone, finding, methodology, shared_with_tenant_id, shared_decided_by, shared_decided_at, created_by, created_at)
    VALUES ($1,$2,$3,$4,'output_below_expected',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`, [id, o.tenantId, o.siteId, o.workOrderId, f.from, f.to, f.timeZone, JSON.stringify(f), OUTPUT_METHOD, o.asked.shareWith, o.asked.shareWith ? p.userId : null, o.asked.shareWith ? at : null, p.userId, at]);
  return id;
}

export function registerEvidence(app: Hono<Env>, deps: Deps) {
  const evidence = evidenceOf(deps), field = fieldAccess(deps);

  /** Opened by its reference, with a new decision about the right to it. No right and no such evidence are the same answer. */
  app.get('/v1/intelligence/evidence/:ref', async (c) => {
    const p = requireAuth(c), r = await evidence.explain(p, [c.req.param('ref')]);
    if (!r.evidence.length) throw notFound('evidence');
    const { items: _items, ...view } = r;
    return c.json({ ...view, questions: evidence.questionsOf(c.req.param('ref')) });
  });
  /** One of the questions of the list that this evidence answers. It reads and explains; it changes nothing. */
  const AskProduct = z.object({ question: z.enum(PRODUCT_QUESTIONS), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/intelligence/evidence/:ref/ask', async (c) => {
    const p = requireAuth(c), req = await body(c, AskProduct), a = await evidence.askOf(p, c.req.param('ref'), req.question, req.idempotencyKey);
    if (!a) throw notFound('evidence');
    return c.json(a);
  });

  // ── Tropos Energy ──
  async function site(p: Principal, id: string): Promise<Row> {
    const e = /^esite_[a-z0-9_]+$/.test(id) ? (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT id, tenant_id, timezone, commissioned_on, closed_on FROM energy_sites WHERE id=$1', [id]))).rows[0] : undefined;
    if (!e || !siteAllowed(p, 'energy.read', s(e.tenant_id), id)) throw notFound('energy site');
    return e;
  }
  /** The jobs that were ordered for a finding of this facility, for whoever may read its work orders. */
  type Job = FindingRow & { title: string; visits: string[]; shared_name: string | null; may_see: boolean; total: number };
  async function jobs(p: Principal, e: Row): Promise<Job[]> {
    if (!siteAllowed(p, 'workorders.read', s(e.tenant_id), s(e.id))) return [];
    return deps.db.tx(ctxFor(p, 'workorders.read'), async (q) => (await q.query<Job>(`SELECT f.*, w.title, (count(*) OVER ())::int AS total, (SELECT t.name FROM tenants t WHERE t.id=f.shared_with_tenant_id) AS shared_name,
        w.state NOT IN ('done','cancelled') AND EXISTS (SELECT 1 FROM service_delegations d WHERE d.status='active' AND d.provider_tenant_id=f.shared_with_tenant_id AND d.customer_tenant_id=f.tenant_id AND f.energy_site_id = ANY(d.energy_site_ids) AND d.effective_from <= $2 AND d.expires_at > $2 AND d.effective_from <= f.shared_decided_at AND d.decided_at <= f.shared_decided_at) AS may_see,
        coalesce((SELECT array_agg(x.id ORDER BY x.created_at) FROM (SELECT v.id, v.created_at FROM service_visits v WHERE v.work_order_id=w.id AND v.state <> 'cancelled' ORDER BY v.created_at DESC LIMIT ${VISITS}) x), '{}') AS visits
      FROM work_order_evidence f JOIN work_orders w ON w.id=f.work_order_id WHERE f.energy_site_id=$1 ORDER BY f.created_at DESC, f.id LIMIT ${JOBS}`, [e.id, deps.now().toISOString()])).rows);
  }
  const refsOf = (j: { id: string; visits: string[] }) => [`energy.finding:${j.id}`, ...j.visits.map((v) => `field.visit:${v}`)];

  app.get('/v1/energy/sites/:id/output-check', async (c) => {
    const p = requireAuth(c), e = await site(p, c.req.param('id')), tenant = s(e.tenant_id), id = s(e.id), zone = s(e.timezone), gives = mayShare(p, tenant, id);
    const { items, ...current } = await evidence.explain(p, [`energy.current:${id}`]), about = items[0]?.about, list = await jobs(p, e), choice = gives ? await deps.db.sys((q) => companies(q, tenant, id, deps.now())) : [];
    const shown = await Promise.all(list.map(async (j) => {
      const { items: parts, ...finding } = await evidence.explain(p, refsOf(j)), extra = parts[0]?.extra as { work: { state: string; completedAt: string | null }; recovery: { state: string; reason: string | null; daysSince: number; daysNeeded: number } } | undefined;
      const open = extra != null && !['completed', 'cancelled'].includes(extra.work.state);
      return { findingId: j.id, workOrderId: j.work_order_id, title: j.title, orderedAt: iso(j.created_at), sharedWith: j.shared_with_tenant_id && j.may_see ? { id: j.shared_with_tenant_id, name: j.shared_name ?? j.shared_with_tenant_id, firstReadAt: j.first_read_at ? iso(j.first_read_at) : null } : null, canShare: gives && open, ...extra!, ...finding };
    }));
    const status = about?.validity !== 'valid' ? 'unknown' : items[0]!.statements.some((x) => x.slug.startsWith('cause:')) ? 'below' : 'normal', orders = siteAllowed(p, 'workorders.write', tenant, id) && status === 'below';
    // Not while a job is open, and not for days from before the last one was completed: said, so that nobody looks for the button.
    const worked = orders ? await deps.db.tx(ctxFor(p, 'workorders.read'), (q) => workedOn(q, id, zone)) : null;
    const wait = !orders ? null : lifecycleAt(e, deps.now(), deps.now()) === 'closed' ? 'closed' : shown.some((j) => !['completed', 'cancelled'].includes(j.work?.state)) ? 'job_open' : worked && worked >= about!.period!.from ? 'after_work' : null;
    return c.json({ energySiteId: e.id, timezone: zone, days: OUTPUT_DAYS, status, lastDay: about?.period?.to ?? null, canOrder: orders && !wait, wait, companies: choice, current: about ? current : null, jobs: shown, olderJobs: Math.max(0, (list[0]?.total ?? 0) - list.length), questions: OUTPUT_QUESTIONS });
  });

  const AskOutput = z.object({ question: z.enum(OUTPUT_QUESTIONS), findingId: z.string().regex(/^wev_[A-Za-z0-9]+$/).optional(), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/energy/sites/:id/output-check/ask', async (c) => {
    const p = requireAuth(c), e = await site(p, c.req.param('id')), req = await body(c, AskOutput);
    const list = req.findingId || req.question === OUTPUT_QUESTIONS[3] ? await jobs(p, e) : [], j = req.findingId ? list.find((x) => x.id === req.findingId) : null;
    if (req.findingId && !j) throw notFound('finding');
    // Not "there is no job": this person may not know.
    if (!j && req.question === OUTPUT_QUESTIONS[3] && !siteAllowed(p, 'workorders.read', s(e.tenant_id), s(e.id))) throw new ApiError('forbidden', 'this question is about the work, and work orders are not part of your access');
    if (!j && req.question === OUTPUT_QUESTIONS[3]) throw new ApiError('unprocessable', list.length ? 'this question is about a job that was ordered for a finding: say which (findingId)' : 'no job was ordered for the output of this facility, so there is nothing to compare');
    return c.json(await evidence.ask(p, { refs: j ? refsOf(j) : [`energy.current:${s(e.id)}`], question: req.question, feature: 'energy.output', tenantId: s(e.tenant_id), ...ANSWERS[req.question]!, idempotencyKey: req.idempotencyKey }));
  });

  /** Names the one service company that may see the finding, or nobody. From then on every other is refused at its next request. */
  const Access = z.object({ shareWith: Company });
  app.post('/v1/energy/findings/:id/access', async (c) => {
    const p = requireAuth(c), req = await body(c, Access), ctx = ctxFor(p, 'delegations.approve'), id = c.req.param('id');
    const f = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT tenant_id, energy_site_id, shared_with_tenant_id FROM work_order_evidence WHERE id=$1', [id]))).rows[0];
    if (!f || !mayShare(p, s(f.tenant_id), s(f.energy_site_id))) throw notFound('finding');
    if (req.shareWith) await knownCompany(deps, s(f.tenant_id), s(f.energy_site_id), req.shareWith);
    await deps.db.tx(ctx, async (q) => {
      if (req.shareWith && (await q.query(`SELECT 1 FROM work_orders w JOIN work_order_evidence x ON x.work_order_id=w.id WHERE x.id=$1 AND w.state IN ('done','cancelled')`, [id])).rows.length) throw new ApiError('conflict', 'the work order is closed, so nobody in a service company has anything left to do with this finding', { reason: 'work_order_closed' });
      // `holds`: it counts for an access in force. Otherwise naming the same company again is a new decision.
      const { was, holds } = (await q.query<{ was: string | null; holds: boolean }>(`SELECT f.shared_with_tenant_id AS was, EXISTS (SELECT 1 FROM service_delegations d WHERE d.status='active' AND d.provider_tenant_id=f.shared_with_tenant_id AND d.customer_tenant_id=f.tenant_id
        AND f.energy_site_id = ANY(d.energy_site_ids) AND d.effective_from <= $2 AND d.expires_at > $2 AND d.effective_from <= f.shared_decided_at AND d.decided_at <= f.shared_decided_at) AS holds FROM work_order_evidence f WHERE f.id=$1 FOR UPDATE OF f`, [id, deps.now().toISOString()])).rows[0]!;
      if (was === req.shareWith && (was == null || holds)) return;
      await q.query('UPDATE work_order_evidence SET shared_with_tenant_id=$2, shared_decided_by=$3, shared_decided_at=$4, first_read_at=NULL WHERE id=$1', [id, req.shareWith, p.userId, deps.now().toISOString()]);
      if (was && was !== req.shareWith) await audit(q, c, { tenantId: s(f.tenant_id), action: 'energy.finding.unshared', category: 'energy', targetType: 'work_order_evidence', targetId: id, detail: { providerTenantId: was } });
      if (req.shareWith) await audit(q, c, { tenantId: s(f.tenant_id), action: 'energy.finding.shared', category: 'energy', targetType: 'work_order_evidence', targetId: id, detail: { providerTenantId: req.shareWith } });
    });
    return c.json({ findingId: id, sharedWith: req.shareWith });
  });

  // ── Tropos Field ──
  app.get('/v1/field/visits/:id/brief', async (c) => c.json(await visitBrief(deps, requireAuth(c), c.req.param('id'))));
  const AskVisit = z.object({ question: z.enum(VISIT_QUESTIONS), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/field/visits/:id/brief/ask', async (c) => {
    const p = requireAuth(c), req = await body(c, AskVisit), v = await field.loadVisit(c.req.param('id'));
    if (!v || !field.canSee(p, v)) throw notFound('visit');
    const ref = await findingRefOf(deps, p, v);
    return c.json(await evidence.ask(p, { refs: ref ? [ref] : [], place: 'site', question: req.question, feature: 'field.visit', tenantId: field.readerTenant(p, v), ...ANSWERS[req.question]!, idempotencyKey: req.idempotencyKey }));
  });
}

async function findingRefOf(deps: Deps, p: Principal, v: Row): Promise<string | null> {
  const f = (await deps.db.tx(await fieldAccess(deps).requestCtx(p), (q) => q.query<{ id: string }>('SELECT id FROM work_order_evidence WHERE work_order_id=$1', [v.work_order_id]))).rows[0];
  return f ? `energy.finding:${f.id}` : null;
}
/** Why a visit was ordered and what to look at, for the people who carry it out. Also part of the copy that a telephone takes to the site. */
export async function visitBrief(deps: Deps, p: Principal, visitId: string) {
  const field = fieldAccess(deps), v = await field.loadVisit(visitId);
  if (!v || !field.canSee(p, v)) throw notFound('visit');
  const ref = await findingRefOf(deps, p, v), { items, ...view } = await evidenceOf(deps).explain(p, ref ? [ref] : [], 'site');
  // Not whether there is one that this person may not see: whoever ordered the job can say.
  return { visitId, brief: items.length ? { ...view, asOf: deps.now().toISOString() } : null, questions: VISIT_QUESTIONS };
}
