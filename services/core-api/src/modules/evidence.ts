// The doors of the evidence boundary (ADR-0012, docs/119-shared-intelligence.md): what Tropos Energy and Tropos Field show of the same finding, and to
// whom. Who may read what is decided in the sources (services/output-evidence.ts, services/visit-evidence.ts), at every request.
import type { Hono } from 'hono';
import { z } from 'zod';
import { localDate, OUTPUT_DAYS, OUTPUT_QUESTIONS, VISIT_QUESTIONS } from '@tropos/shared';
import { ctxFor, siteAllowed, type Principal } from '../auth/principal';
import type { Queryable } from '../db/db';
import { ApiError, notFound } from '../http/errors';
import type { Offer } from '../services/evidence';
import { evidenceOf } from '../services/evidence-sources';
import { fieldAccess } from '../services/field-access';
import { currentOutput, OUTPUT_METHOD, type OutputFinding } from '../services/output-check';
import { siteRow, type FindingRow } from '../services/output-evidence';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
/** Which statements answer a question of the list. The rest is not offered to a model. */
const only = (required: string[], offered: RegExp): Offer => (slug) => (required.includes(slug) ? 'required' : offered.test(slug) ? 'offered' : null);
const ANSWERS: Record<string, Offer> = {
  [OUTPUT_QUESTIONS[0]]: only(['value:output'], /^value:/), [OUTPUT_QUESTIONS[1]]: only(['value:output'], /^cause:/), [OUTPUT_QUESTIONS[2]]: only(['value:output'], /^check:/),
  [OUTPUT_QUESTIONS[3]]: only(['work:state', 'recovery:output'], /^visit:/),
  [VISIT_QUESTIONS[0]]: only(['value:output'], /^value:/), [VISIT_QUESTIONS[1]]: only(['value:output'], /^(check|cause):/), [VISIT_QUESTIONS[2]]: only([], /^unknown:/),
};
/** The jobs of a facility that are shown with their finding: the last ones. */
const JOBS = 5;

/** What a person says when ordering a job because of the output (POST /v1/work-orders). The finding itself is never taken from them. */
export const OutputFindingIn = z.object({ lastDay: z.iso.date(), providerMayRead: z.boolean() });
/** Was a job for the output of this facility completed after `until`? */
const afterWork = async (q: Queryable, siteId: string, until: Date) => !!(await q.query(`SELECT 1 FROM work_order_evidence e JOIN work_orders w ON w.id=e.work_order_id WHERE e.energy_site_id=$1 AND w.state='done' AND w.completed_at >= $2 LIMIT 1`, [siteId, until.toISOString()])).rows[0];
/** Calculates the finding again and keeps it with the order, in the transaction that makes the order. */
export async function keepFinding(deps: Deps, q: Queryable, p: Principal, o: { siteId: string; tenantId: string; workOrderId: string; asked: z.infer<typeof OutputFindingIn> }): Promise<string> {
  const site = (await siteRow(q, o.siteId))!, f: OutputFinding | null = (await currentOutput(q, site, deps.now())).finding;
  if (!f || f.lastDay !== o.asked.lastDay) throw new ApiError('conflict', 'newer readings have arrived since this was shown; look at the finding again', { reason: 'finding_changed' });
  if (f.status !== 'below') throw new ApiError('conflict', 'the readings do not show that the output is low', { reason: 'finding_not_shown' });
  // One open job for one finding: two people who see the same page do not send two technicians.
  await q.query('SELECT 1 FROM energy_sites WHERE id=$1 FOR UPDATE', [o.siteId]);
  const open = (await q.query<Row>(`SELECT w.id, w.title FROM work_order_evidence e JOIN work_orders w ON w.id=e.work_order_id WHERE e.energy_site_id=$1 AND w.state NOT IN ('done','cancelled') LIMIT 1`, [o.siteId])).rows[0];
  if (open) throw new ApiError('conflict', `there is an open work order for the low output of this facility already: ${s(open.title)}`, { reason: 'finding_has_work_order', workOrderId: open.id });
  // Work that was finished after these readings may have changed what they show: the next job waits for a day that was read since.
  if (await afterWork(q, o.siteId, new Date(f.to))) throw new ApiError('conflict', 'these readings are from before the last job was completed; wait for a whole day that was read since', { reason: 'finding_before_work' });
  const id = newId('wev'), at = deps.now().toISOString();
  await q.query(`INSERT INTO work_order_evidence (id, tenant_id, energy_site_id, work_order_id, kind, period_from, period_to, timezone, finding, methodology, provider_may_read, provider_decided_by, provider_decided_at, created_by, created_at)
    VALUES ($1,$2,$3,$4,'output_below_expected',$5,$6,$7,$8,$9,$10,$11,$12,$11,$12)`, [id, o.tenantId, o.siteId, o.workOrderId, f.from, f.to, f.timeZone, JSON.stringify(f), OUTPUT_METHOD, o.asked.providerMayRead, p.userId, at]);
  return id;
}

export function registerEvidence(app: Hono<Env>, deps: Deps) {
  const evidence = evidenceOf(deps), field = fieldAccess(deps);

  /** Opened by its reference, with a new decision about the right to it. No right and no such evidence are the same answer. */
  app.get('/v1/intelligence/evidence/:ref', async (c) => {
    const p = requireAuth(c), r = await evidence.explain(p, [c.req.param('ref')]);
    if (!r.evidence.length) throw notFound('evidence');
    const { items: _items, ...view } = r;
    return c.json(view);
  });

  // ── Tropos Energy ──
  async function site(p: Principal, id: string): Promise<Row> {
    const e = /^esite_[a-z0-9_]+$/.test(id) ? (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT id, tenant_id, timezone FROM energy_sites WHERE id=$1', [id]))).rows[0] : undefined;
    if (!e || !siteAllowed(p, 'energy.read', s(e.tenant_id), id)) throw notFound('energy site');
    return e;
  }
  /** The jobs that were ordered for a finding of this facility, for whoever may read its work orders. */
  async function jobs(p: Principal, e: Row): Promise<(FindingRow & { title: string; visits: string[] })[]> {
    if (!siteAllowed(p, 'workorders.read', s(e.tenant_id), s(e.id))) return [];
    return deps.db.tx(ctxFor(p, 'workorders.read'), async (q) => (await q.query<FindingRow & { title: string; visits: string[] }>(`SELECT f.*, w.title, coalesce((SELECT array_agg(v.id ORDER BY v.created_at) FROM service_visits v WHERE v.work_order_id=w.id AND v.state <> 'cancelled'), '{}') AS visits
      FROM work_order_evidence f JOIN work_orders w ON w.id=f.work_order_id WHERE f.energy_site_id=$1 ORDER BY f.created_at DESC, f.id LIMIT ${JOBS}`, [e.id])).rows);
  }
  const refsOf = (j: { id: string; visits: string[] }) => [`energy.finding:${j.id}`, ...j.visits.map((v) => `field.visit:${v}`)];

  app.get('/v1/energy/sites/:id/output-check', async (c) => {
    const p = requireAuth(c), e = await site(p, c.req.param('id')), writes = siteAllowed(p, 'workorders.write', s(e.tenant_id), s(e.id));
    const { items, ...current } = await evidence.explain(p, [`energy.current:${s(e.id)}`]), about = items[0]?.about, list = await jobs(p, e);
    const shown = await Promise.all(list.map(async (j) => {
      const { items: parts, ...finding } = await evidence.explain(p, refsOf(j)), extra = parts[0]?.extra as { work: { state: string; completedAt: string | null } | null; recovery: { state: string; reason: string | null; daysSince: number; daysNeeded: number } } | undefined;
      return { findingId: j.id, workOrderId: j.work_order_id, title: j.title, orderedAt: iso(j.created_at), providerMayRead: j.provider_may_read, canShare: writes, ...extra!, ...finding };
    }));
    const status = !about ? 'unknown' : about.validity === 'not_proven' ? 'unknown' : items[0]!.statements.some((x) => x.slug.startsWith('cause:')) ? 'below' : 'normal';
    // Not while a job is open, and not for readings from before the last one was completed.
    const last = about?.period?.to ?? '', open = shown.some((j) => j.work && (!['completed', 'cancelled'].includes(j.work.state) || (j.work.completedAt && localDate(new Date(j.work.completedAt), s(e.timezone)) > last)));
    return c.json({ energySiteId: e.id, timezone: s(e.timezone), days: OUTPUT_DAYS, status, lastDay: about?.period?.to ?? null, canOrder: writes && status === 'below' && !open, current: about ? current : null, jobs: shown, questions: OUTPUT_QUESTIONS });
  });

  const AskOutput = z.object({ question: z.enum(OUTPUT_QUESTIONS), findingId: z.string().regex(/^wev_[A-Za-z0-9]+$/).optional(), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/energy/sites/:id/output-check/ask', async (c) => {
    const p = requireAuth(c), e = await site(p, c.req.param('id')), req = await body(c, AskOutput);
    const j = req.findingId ? (await jobs(p, e)).find((x) => x.id === req.findingId) : null;
    if (req.findingId && !j) throw notFound('finding');
    if (!j && req.question === OUTPUT_QUESTIONS[3]) throw new ApiError('unprocessable', 'choose the job that this question is about');
    return c.json(await evidence.ask(p, { refs: j ? refsOf(j) : [`energy.current:${s(e.id)}`], question: req.question, feature: 'energy.output', tenantId: s(e.tenant_id), offer: ANSWERS[req.question]!, idempotencyKey: req.idempotencyKey }));
  });

  /** Lets the service company of the job see the finding, or takes that back. From then on it is refused at the next request. */
  const Access = z.object({ providerMayRead: z.boolean() });
  app.post('/v1/energy/findings/:id/access', async (c) => {
    const p = requireAuth(c), req = await body(c, Access), ctx = ctxFor(p, 'workorders.write');
    const id = c.req.param('id'), f = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT tenant_id, energy_site_id FROM work_order_evidence WHERE id=$1', [id]))).rows[0];
    if (!f || !siteAllowed(p, 'workorders.write', s(f.tenant_id), s(f.energy_site_id))) throw notFound('finding');
    await deps.db.tx(ctx, async (q) => {
      await q.query('UPDATE work_order_evidence SET provider_may_read=$2, provider_decided_by=$3, provider_decided_at=$4 WHERE id=$1', [id, req.providerMayRead, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s(f.tenant_id), action: req.providerMayRead ? 'energy.finding.shared' : 'energy.finding.unshared', category: 'energy', targetType: 'work_order_evidence', targetId: id });
    });
    return c.json({ findingId: id, providerMayRead: req.providerMayRead });
  });

  // ── Tropos Field ──
  app.get('/v1/field/visits/:id/brief', async (c) => c.json(await visitBrief(deps, requireAuth(c), c.req.param('id'))));
  const AskVisit = z.object({ question: z.enum(VISIT_QUESTIONS), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/field/visits/:id/brief/ask', async (c) => {
    const p = requireAuth(c), req = await body(c, AskVisit), v = await field.loadVisit(c.req.param('id'));
    if (!v || !field.canSee(p, v)) throw notFound('visit');
    const ref = await findingRefOf(deps, p, v);
    return c.json(await evidence.ask(p, { refs: ref ? [ref] : [], question: req.question, feature: 'field.visit', tenantId: field.actorTenant(v), offer: ANSWERS[req.question]!, idempotencyKey: req.idempotencyKey }));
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
  const ref = await findingRefOf(deps, p, v), { items, ...view } = await evidenceOf(deps).explain(p, ref ? [ref] : []);
  // Not whether there is one that this person may not see: whoever ordered the job can say.
  return { visitId, brief: items.length ? { ...view, asOf: deps.now().toISOString() } : null, questions: VISIT_QUESTIONS };
}
