// Phase C.9.6.2 (B31, B32): controlled engineering reports.
//
// A report (site + kind + period, or a commissioning record / attestation) has revisions. A revision is generated as a
// draft holding an immutable material SNAPSHOT; it is submitted, reviewed by a different person (approve or return
// with comments), issued (artifacts stored once with SHA-256) and, when corrected, superseded by a later revision.
// The database (migration 0064) enforces the states, the two-person rule, immutability and one-issued-at-a-time; this
// module adds the permission checks, which are server-side only:
//   view report list / issued documents   energy.read on the site
//   see drafts, prepare, submit, comment   energy.write on the site (preparers and reviewers)
//   approve / return                        energy.write on the site AND not the preparer of the snapshot
//   issue / withdraw / start a revision     energy.write on the site
//   acknowledge or dispute                  the organisation's customer roles (energy_owner, site_owner)
//   financial figures                       reports.tenant in the report's organisation; everyone else receives the
//                                           restricted variant and the restricted digest (never a digest of figures
//                                           they may not see; C962-10)
// Issuing records the issue; it never sends anything (no e-mail, no delivery). Scheduled jobs create drafts only.
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, queryParams, requireAuth, localStart } from './common';
import { ApiError, notFound } from '../http/errors';
import { hasPerm, siteAllowed, type Principal } from '../auth/principal';
import { buildReportInput } from './assets';
import { COMMISSIONING_ITEMS, STANDARD_REFERENCE } from './energy-commissioning';
import { reportCsv, reportHtml, RENDERER_VERSION, type ReportControl, type ReportInput, type ReportKind } from '../services/energy-report';
import { commissioningReportCsv, commissioningReportHtml, type CommissioningReportInput, type CommissioningBasis } from '../services/commissioning-report';
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
type Snapshot = (ReportInput & { kind: ReportKind }) | CommissioningReportInput;
export const REPORT_KINDS = ['performance', 'annual', 'maintenance', 'inspection', 'commissioning'] as const;
const KIND_CODE: Record<string, string> = { performance: 'PERF', annual: 'ANN', maintenance: 'OM', inspection: 'INSP', commissioning: 'COMM' };
const CUSTOMER_ROLES = new Set(['energy_owner', 'site_owner']);

/** Canonical JSON: object keys sorted at every level, so the same content always yields the same digest. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
}
export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/** The variant a viewer without financial visibility receives: savings, tariffs and money KPIs removed. */
export function restrictSnapshot(s: Snapshot): Snapshot {
  if (s.kind === 'commissioning') return s;
  return { ...s, showMoney: false, financial: null, site: { ...s.site, estimatedSavings: null },
    kpis: s.kpis?.map((k) => (k.id === 'estimated_savings' ? { ...k, value: null } : k)) };
}
const containsFinancial = (s: Snapshot) => s.kind !== 'commissioning' && (s.site.estimatedSavings != null || s.financial?.importTariffMinorPerKwh != null || s.financial?.exportCreditMinorPerKwh != null);

/** Material snapshot of a non-commissioning report, built from current data with full financial visibility. */
export async function periodSnapshot(deps: Deps, siteId: string, kind: ReportKind, from: Date, to: Date): Promise<Snapshot> {
  const built = await buildReportInput(deps, null, siteId, from, to, true, kind);
  if (!built) throw notFound('energy site');
  const t = (await deps.db.sys((q) => q.query<Row>('SELECT import_tariff_minor_per_kwh, export_credit_minor_per_kwh FROM energy_sites WHERE id=$1', [siteId]))).rows[0] ?? {};
  const num = (x: unknown) => (x == null ? null : Number(x));
  return { ...built.input, kind, methodology: 'tropos.energy.v1',
    financial: { importTariffMinorPerKwh: num(t.import_tariff_minor_per_kwh), exportCreditMinorPerKwh: num(t.export_credit_minor_per_kwh), currency: built.input.site.estimatedSavings?.currency ?? null } };
}

const names = async (q: Queryable, ids: (string | null | undefined)[]) => {
  const list = [...new Set(ids.filter(Boolean))] as string[];
  if (!list.length) return new Map<string, string>();
  const rows = (await q.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [list])).rows;
  return new Map(rows.map((r) => [r.id as string, (r.display_name as string) || (r.id as string)]));
};
const d10 = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/** Material snapshot of a commissioning summary (record or attestation), with names resolved at capture. */
async function commissioningSnapshot(deps: Deps, siteId: string, ref: { recordId?: string; attestationId?: string }): Promise<Snapshot> {
  return deps.db.sys(async (q) => {
    const s = (await q.query<Row>(`SELECT e.*, p.name AS portfolio_name, t.name AS tenant_name FROM energy_sites e JOIN portfolios p ON p.id = e.portfolio_id JOIN tenants t ON t.id = e.tenant_id WHERE e.id=$1`, [siteId])).rows[0];
    if (!s) throw notFound('energy site');
    const devices = (await q.query<Row>('SELECT kind, manufacturer, model, serial FROM energy_devices WHERE energy_site_id=$1 ORDER BY kind, manufacturer, serial', [siteId])).rows;
    const rec = ref.recordId ? (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1 AND energy_site_id=$2', [ref.recordId, siteId])).rows[0] : undefined;
    const leg = ref.attestationId ? (await q.query<Row>('SELECT * FROM energy_legacy_commissioning WHERE id=$1 AND energy_site_id=$2', [ref.attestationId, siteId])).rows[0] : undefined;
    if (ref.recordId && rec?.status !== 'accepted') throw new ApiError('unprocessable', 'a commissioning summary is prepared from an accepted commissioning record');
    if (ref.attestationId && !['confirmed', 'superseded'].includes(String(leg?.status))) throw new ApiError('unprocessable', 'a commissioning summary is prepared from a confirmed attestation');
    const corr = (await q.query<Row>('SELECT * FROM energy_commissioning_corrections WHERE energy_site_id=$1 ORDER BY requested_at', [siteId])).rows;
    const items = rec ? COMMISSIONING_ITEMS.map((t) => { const x = (rec.checklist as Row[]).find((i) => i.key === t.key) ?? {}; return { key: t.key, label: t.label, result: String(x.result ?? 'not_tested'), note: (x.note as string) ?? null, evidenceId: (x.evidenceDocumentId as string) ?? null }; }) : [];
    const docIds = [...items.map((i) => i.evidenceId), leg?.evidence_document_id as string | undefined].filter(Boolean) as string[];
    const docs = docIds.length ? new Map((await q.query<Row>('SELECT id, filename, sha256 FROM documents WHERE id = ANY($1)', [docIds])).rows.map((d) => [d.id as string, d])) : new Map<string, Row>();
    const ev = (id: string | null | undefined) => (id ? { id, filename: (docs.get(id)?.filename as string) ?? null, sha256: (docs.get(id)?.sha256 as string) ?? null } : null);
    const who = await names(q, [rec?.prepared_by, rec?.decided_by, leg?.attested_by, leg?.confirmed_by, ...corr.flatMap((c) => [c.requested_by, c.decided_by])] as string[]);
    const n = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
    const basis: CommissioningBasis = rec ? 'record' : leg ? (leg.single_person_pre_0060 ? 'legacy_single_person' : 'legacy_attested') : 'planned';
    const history: { at: string; what: string }[] = [];
    if (rec) { history.push({ at: iso(rec.prepared_at)!, what: `Record prepared by ${n(rec.prepared_by)}` }); if (rec.decided_at) history.push({ at: iso(rec.decided_at)!, what: `Record ${rec.status} by ${n(rec.decided_by)}` }); }
    if (leg) { history.push({ at: iso(leg.attested_at)!, what: `Attestation by ${n(leg.attested_by)}` }); if (leg.confirmed_at) history.push({ at: iso(leg.confirmed_at)!, what: `Attestation ${leg.status} by ${n(leg.confirmed_by)}` }); if (leg.superseded_at) history.push({ at: iso(leg.superseded_at)!, what: `Attestation superseded by correction ${leg.superseded_by_correction}` }); }
    for (const c of corr) { history.push({ at: iso(c.requested_at)!, what: `Correction ${c.id} requested by ${n(c.requested_by)}` }); if (c.decided_at) history.push({ at: iso(c.decided_at)!, what: `Correction ${c.id} ${c.status} by ${n(c.decided_by)}` }); }
    history.sort((a, b) => a.at.localeCompare(b.at));
    const snap: CommissioningReportInput = {
      kind: 'commissioning', clientName: (s.tenant_name as string) ?? null, generatedAt: deps.now().toISOString(), basis,
      site: { id: s.id as string, name: s.name as string, portfolio: s.portfolio_name as string, parish: s.parish as string, dcKwp: Number(s.dc_kwp), acKw: s.ac_kw == null ? null : Number(s.ac_kw),
        recordKind: s.record_kind as string, lifecycle: s.commissioned_on ? 'operating' : 'planned', commissionedOn: d10(s.commissioned_on), commissioningBasis: (s.commissioning_basis as string) ?? null,
        targetCommissioningOn: d10(s.target_commissioning_on), devices: devices.map((d) => ({ kind: d.kind as string, manufacturer: d.manufacturer as string, model: d.model as string, serial: (d.serial as string) ?? null })) },
      record: rec ? { id: rec.id as string, status: rec.status as string, standardReference: (rec.standard_reference as string) ?? STANDARD_REFERENCE, preparedBy: n(rec.prepared_by)!, preparedAt: iso(rec.prepared_at)!,
        submittedAt: iso(rec.submitted_at), decidedBy: n(rec.decided_by), decidedAt: iso(rec.decided_at), decisionNote: (rec.decision_note as string) ?? null, operationalAcceptanceDate: d10(rec.operational_acceptance_date),
        items: items.map((i) => ({ key: i.key, label: i.label, result: i.result, note: i.note, evidence: ev(i.evidenceId) })) } : null,
      legacy: leg ? { id: leg.id as string, status: leg.status as string, inServiceOn: d10(leg.in_service_on)!, statement: leg.statement as string, attestedBy: n(leg.attested_by)!, attestedAt: iso(leg.attested_at)!,
        confirmedBy: n(leg.confirmed_by), confirmedAt: iso(leg.confirmed_at), singlePersonPre0060: !!leg.single_person_pre_0060, evidenceLevel: leg.evidence_level as string, evidence: ev(leg.evidence_document_id as string) } : null,
      corrections: corr.map((c) => ({ id: c.id as string, status: c.status as string, reason: c.reason as string, requestedBy: n(c.requested_by)!, requestedAt: iso(c.requested_at)!, decidedBy: n(c.decided_by), decidedAt: iso(c.decided_at), previousDate: d10(c.from_commissioned_on) })),
      history,
    };
    return snap;
  });
}

async function snapshotFor(deps: Deps, r: Row): Promise<Snapshot> {
  if (r.kind === 'commissioning') return commissioningSnapshot(deps, r.energy_site_id as string, { recordId: (r.commissioning_record_id as string) ?? undefined, attestationId: (r.legacy_attestation_id as string) ?? undefined });
  return periodSnapshot(deps, r.energy_site_id as string, r.kind as ReportKind, localStart(d10(r.period_from)!), localStart(d10(r.period_to)!));
}
const digests = (snap: Snapshot) => ({ full: sha256(canonical(snap)), restricted: sha256(canonical(restrictSnapshot(snap))) });

/** Rendered document. No byte-order mark: drivers differ on stripping one when reading text, which would break the
 *  stored digest; the served bytes are exactly the stored ones (charset declared in the content type). */
function render(snap: Snapshot, control: ReportControl, format: 'html' | 'csv'): string {
  const x = { ...snap, control };
  const out = snap.kind === 'commissioning'
    ? (format === 'html' ? commissioningReportHtml(x as CommissioningReportInput) : commissioningReportCsv(x as CommissioningReportInput))
    : (format === 'html' ? reportHtml(x as ReportInput) : reportCsv(x as ReportInput));
  return out.replace(/^\uFEFF/, '');
}

/** Create a report and its first draft revision. Shared by the API and the scheduled job (drafts only). */
export async function createReportDraft(deps: Deps, q: Queryable, args: { tenantId: string; siteId: string; kind: string; from: string | null; to: string | null; recordId?: string; attestationId?: string; userId: string; snapshot: Snapshot }) {
  const id = newId('rpt');
  const ym = (args.from ?? deps.now().toISOString()).slice(0, 7).replace('-', '');
  const reference = `TRP-${KIND_CODE[args.kind]}-${ym}-${id.slice(4, 10).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
  const now = deps.now().toISOString();
  await q.query(`INSERT INTO energy_reports (id, tenant_id, energy_site_id, kind, period_from, period_to, commissioning_record_id, legacy_attestation_id, reference, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, args.tenantId, args.siteId, args.kind, args.from, args.to, args.recordId ?? null, args.attestationId ?? null, reference, args.userId, now]);
  const vid = await insertRevision(deps, q, { reportId: id, tenantId: args.tenantId, revision: 1, snapshot: args.snapshot, userId: args.userId, reason: null });
  return { id, reference, revisionId: vid };
}
async function insertRevision(deps: Deps, q: Queryable, a: { reportId: string; tenantId: string; revision: number; snapshot: Snapshot; userId: string; reason: string | null }) {
  const vid = newId('rrev'); const dg = digests(a.snapshot); const now = deps.now().toISOString();
  await q.query(`INSERT INTO energy_report_revisions (id, report_id, tenant_id, revision, state, snapshot, content_sha256, content_sha256_restricted, contains_financial, renderer_version, reason, prepared_by, prepared_at)
    VALUES ($1,$2,$3,$4,'draft',$5,$6,$7,$8,$9,$10,$11,$12)`, [vid, a.reportId, a.tenantId, a.revision, JSON.stringify(a.snapshot), dg.full, dg.restricted, containsFinancial(a.snapshot), RENDERER_VERSION, a.reason, a.userId, now]);
  await event(q, vid, a.tenantId, a.revision === 1 ? 'created' : 'revision_started', a.userId, a.reason);
  return vid;
}
/** Serialises every state change of one report (reports are never updated, so a row lock is not available). */
const lockReport = (q: Queryable, reportId: string) => q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tropos.report:${reportId}`]);
const event = (q: Queryable, revisionId: string, tenantId: string, action: string, actor: string, note: string | null = null) =>
  q.query('INSERT INTO energy_report_events (id, revision_id, tenant_id, action, actor, note, at) VALUES ($1,$2,$3,$4,$5,$6,now())', [newId('rev'), revisionId, tenantId, action, actor, note]);

export function registerEnergyReports(app: Hono<Env>, deps: Deps) {
  const site = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, record_kind FROM energy_sites WHERE id=$1', [id]))).rows[0];
  const canView = (p: Principal, s: Row) => hasPerm(p, 'energy.read', s.tenant_id as string) && siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string);
  const canPrepare = (p: Principal, s: Row) => hasPerm(p, 'energy.write', s.tenant_id as string) && siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string);
  const seesMoney = (p: Principal, tenantId: string) => hasPerm(p, 'reports.tenant', tenantId);
  const isCustomer = (p: Principal, tenantId: string) => p.memberships.some((m) => m.tenantId === tenantId && CUSTOMER_ROLES.has(m.role));
  const VISIBLE_TO_CUSTOMERS = new Set(['issued', 'superseded']);

  // A revision and its report, with the site; 404 for anyone who may not view the site (cross-tenant included).
  const loadRevision = async (p: Principal, vid: string, lock = false) => {
    const r = (await deps.db.sys((q) => q.query<Row>(`SELECT v.*, e.energy_site_id, e.kind, e.reference, e.period_from, e.period_to, e.commissioning_record_id, e.legacy_attestation_id
      FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id=$1`, [vid]))).rows[0];
    if (!r) throw notFound('report revision');
    const s = await site(r.energy_site_id as string);
    if (!s || !canView(p, s)) throw notFound('report revision');
    if (!canPrepare(p, s) && !VISIBLE_TO_CUSTOMERS.has(r.state as string)) throw notFound('report revision');
    void lock;
    return { r, s };
  };
  // Pure: names are resolved beforehand (users are read in system scope, never inside a tenant transaction).
  const control = (who: Map<string, string>, r: Row, s: Row, overrides: Partial<ReportControl> = {}, restricted = false): ReportControl => {
    const nm = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
    return { reference: r.reference as string, revision: Number(r.revision), state: r.state as ReportControl['state'],
      preparedBy: nm(r.prepared_by)!, preparedAt: iso(r.prepared_at)!, approvedBy: nm(r.approved_by), approvedAt: iso(r.approved_at),
      issuedBy: nm(r.issued_by), issuedAt: iso(r.issued_at),
      contentSha256: (restricted ? r.content_sha256_restricted : r.content_sha256) as string, synthetic: s.record_kind === 'synthetic', ...overrides };
  };
  const peopleOf = (r: Row, extra: string[] = []) => deps.db.sys((q) => names(q, [r.prepared_by, r.approved_by, r.issued_by, ...extra] as string[]));
  const revDto = (r: Row, money: boolean) => ({
    id: r.id as string, revision: Number(r.revision), state: r.state as string, reason: (r.reason as string | null) ?? null,
    contentSha256: (money ? r.content_sha256 : r.content_sha256_restricted) as string, variant: money ? 'full' : 'restricted', containsFinancial: !!r.contains_financial,
    rendererVersion: r.renderer_version as string, preparedBy: r.prepared_by as string, preparedAt: iso(r.prepared_at), submittedAt: iso(r.submitted_at),
    reviewedBy: (r.reviewed_by as string | null) ?? null, reviewedAt: iso(r.reviewed_at), approvedBy: (r.approved_by as string | null) ?? null, approvedAt: iso(r.approved_at),
    issuedBy: (r.issued_by as string | null) ?? null, issuedAt: iso(r.issued_at), supersededAt: iso(r.superseded_at),
    withdrawnBy: (r.withdrawn_by as string | null) ?? null, withdrawnAt: iso(r.withdrawn_at), withdrawnReason: (r.withdrawn_reason as string | null) ?? null,
  });
  const reportDto = (e: Row) => ({ id: e.id as string, reference: e.reference as string, kind: e.kind as string, siteId: e.energy_site_id as string,
    from: d10(e.period_from), to: d10(e.period_to), commissioningRecordId: (e.commissioning_record_id as string | null) ?? null, legacyAttestationId: (e.legacy_attestation_id as string | null) ?? null, createdAt: iso(e.created_at) });
  // The 0064 triggers raise 23514 with a precise message; unique violations mean "already exists / concurrently changed".
  const guarded = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try { return await fn(); } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === '23514') throw new ApiError('conflict', String((e as Error).message).replace(/^error:\s*/i, ''));
      if (code === '23505') throw new ApiError('conflict', 'this report or revision already exists or was changed at the same time; reload it');
      throw e;
    }
  };

  app.get('/v1/energy/sites/:id/reports', async (c) => {
    const p = requireAuth(c);
    const s = await site(c.req.param('id'));
    if (!s || !canView(p, s)) throw notFound('energy site');
    const prep = canPrepare(p, s); const money = seesMoney(p, s.tenant_id as string);
    const { reps, revs, acks } = await deps.db.sys(async (q) => {
      const reps = (await q.query<Row>('SELECT * FROM energy_reports WHERE energy_site_id=$1 ORDER BY created_at DESC LIMIT 200', [s.id])).rows;
      const revs = reps.length ? (await q.query<Row>(`SELECT id, report_id, revision, state, reason, content_sha256, content_sha256_restricted, contains_financial, renderer_version, prepared_by, prepared_at, submitted_at, reviewed_by, reviewed_at,
        approved_by, approved_at, issued_by, issued_at, superseded_at, withdrawn_by, withdrawn_at, withdrawn_reason FROM energy_report_revisions WHERE report_id = ANY($1) ORDER BY revision`, [reps.map((r) => r.id)])).rows : [];
      const acks = revs.length ? (await q.query<Row>('SELECT revision_id, status, acknowledged_at FROM report_acknowledgements WHERE revision_id = ANY($1) ORDER BY acknowledged_at', [revs.map((r) => r.id)])).rows : [];
      return { reps, revs, acks };
    });
    const data = reps.map((e) => {
      const rs = revs.filter((v) => v.report_id === e.id && (prep || VISIBLE_TO_CUSTOMERS.has(v.state as string)));
      return { ...reportDto(e), revisions: rs.map((v) => ({ ...revDto(v, money), acknowledgements: acks.filter((a) => a.revision_id === v.id).map((a) => ({ status: a.status, at: iso(a.acknowledged_at) })) })) };
    }).filter((x) => x.revisions.length);
    return c.json({ data, canPrepare: prep, canAcknowledge: isCustomer(p, s.tenant_id as string), financialVisible: money });
  });

  const Create = z.object({ kind: z.enum(REPORT_KINDS), from: z.iso.date().optional(), to: z.iso.date().optional(), commissioningRecordId: z.string().max(64).optional(), legacyAttestationId: z.string().max(64).optional() }).strict();
  app.post('/v1/energy/sites/:id/reports', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Create);
    const s = await site(c.req.param('id'));
    if (!s || !canView(p, s)) throw notFound('energy site');
    if (!canPrepare(p, s)) throw new ApiError('forbidden', 'preparing reports needs energy.write on this facility');
    let from: string | null = null, to: string | null = null;
    if (req.kind === 'commissioning') {
      if ((req.commissioningRecordId ? 1 : 0) + (req.legacyAttestationId ? 1 : 0) !== 1) throw new ApiError('bad_request', 'a commissioning summary names one accepted commissioning record or one confirmed attestation');
    } else {
      if (!req.from || !req.to || !(req.from < req.to)) throw new ApiError('bad_request', 'from and to (from before to) are required');
      if (localStart(req.to).getTime() - localStart(req.from).getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'period too long (max 400 days)');
      from = req.from; to = req.to;
    }
    const existing = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM energy_reports WHERE energy_site_id=$1 AND kind=$2 AND (
      ($2 <> 'commissioning' AND period_from=$3 AND period_to=$4) OR commissioning_record_id=$5 OR legacy_attestation_id=$6)`, [s.id, req.kind, from, to, req.commissioningRecordId ?? null, req.legacyAttestationId ?? null]))).rows[0];
    if (existing) throw new ApiError('conflict', `a ${req.kind} report for this period already exists (${existing.id}); open it or start a new revision`);
    const snapshot = req.kind === 'commissioning'
      ? await commissioningSnapshot(deps, s.id as string, { recordId: req.commissioningRecordId, attestationId: req.legacyAttestationId })
      : await periodSnapshot(deps, s.id as string, req.kind, localStart(from!), localStart(to!));
    const out = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      const r = await createReportDraft(deps, q, { tenantId: s.tenant_id as string, siteId: s.id as string, kind: req.kind, from, to, recordId: req.commissioningRecordId, attestationId: req.legacyAttestationId, userId: p.userId, snapshot });
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.report.draft_created', category: 'energy', targetType: 'energy_report', targetId: r.id, detail: { kind: req.kind, reference: r.reference } });
      return r;
    }));
    return c.json(out, 201);
  });

  app.get('/v1/energy/reports/:rid', async (c) => {
    const p = requireAuth(c);
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [c.req.param('rid')]))).rows[0];
    const s = e ? await site(e.energy_site_id as string) : undefined;
    if (!e || !s || !canView(p, s)) throw notFound('report');
    const prep = canPrepare(p, s); const money = seesMoney(p, s.tenant_id as string);
    const { revs, events, acks, who } = await deps.db.sys(async (q) => {
      const revs = (await q.query<Row>('SELECT * FROM energy_report_revisions WHERE report_id=$1 ORDER BY revision', [e.id])).rows.filter((v) => prep || VISIBLE_TO_CUSTOMERS.has(v.state as string));
      const events = prep && revs.length ? (await q.query<Row>('SELECT * FROM energy_report_events WHERE revision_id = ANY($1) ORDER BY at, id', [revs.map((v) => v.id)])).rows : [];
      const acks = revs.length ? (await q.query<Row>('SELECT * FROM report_acknowledgements WHERE revision_id = ANY($1) ORDER BY acknowledged_at', [revs.map((v) => v.id)])).rows : [];
      const who = await names(q, [...revs.flatMap((v) => [v.prepared_by, v.approved_by, v.issued_by, v.withdrawn_by]), ...events.map((x) => x.actor), ...acks.map((a) => a.acknowledged_by)] as string[]);
      return { revs, events, acks, who };
    });
    if (!revs.length) throw notFound('report');
    const nm = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
    return c.json({ ...reportDto(e), viewerId: p.userId, canPrepare: prep, canAcknowledge: isCustomer(p, s.tenant_id as string), financialVisible: money,
      revisions: revs.map((v) => ({ ...revDto(v, money), preparedByName: nm(v.prepared_by), approvedByName: nm(v.approved_by), issuedByName: nm(v.issued_by), withdrawnByName: nm(v.withdrawn_by),
        events: events.filter((x) => x.revision_id === v.id).map((x) => ({ action: x.action, actor: nm(x.actor), note: x.note ?? null, at: iso(x.at) })),
        acknowledgements: acks.filter((a) => a.revision_id === v.id).map((a) => ({ id: a.id, status: a.status, note: a.note ?? null, by: nm(a.acknowledged_by), at: iso(a.acknowledged_at), contentSha256: a.report_sha256 })) })) });
  });

  // Every state change: lock the report row, then the revision (one lock order), re-check inside the transaction.
  const change = async (c: Context<Env>, vid: string, fn: (q: Queryable, r: Row, p: Principal, s: Row, who: Map<string, string>) => Promise<string>) => {
    const p = requireAuth(c);
    const { r: before, s } = await loadRevision(p, vid);
    if (!canPrepare(p, s)) throw new ApiError('forbidden', 'needs energy.write on this facility');
    const who = await peopleOf(before, [p.userId]);
    const action = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      const rid = (await q.query<Row>('SELECT report_id FROM energy_report_revisions WHERE id=$1', [vid])).rows[0]!.report_id as string;
      await lockReport(q, rid);
      const r = (await q.query<Row>(`SELECT v.*, e.reference, e.kind, e.energy_site_id FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id=$1 FOR UPDATE OF v`, [vid])).rows[0]!;
      const a = await fn(q, r, p, s, who);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.${a}`, category: 'energy', targetType: 'energy_report_revision', targetId: vid, detail: { reference: r.reference, revision: r.revision } });
      return a;
    }));
    const { r } = await loadRevision(p, vid);
    return c.json({ action, ...revDto(r, seesMoney(p, s.tenant_id as string)) });
  };
  const need = (r: Row, states: string[], what: string) => { if (!states.includes(r.state as string)) throw new ApiError('conflict', `this revision is ${String(r.state).replace('_', ' ')}; ${what}`); };

  app.post('/v1/energy/report-revisions/:id/regenerate', async (c) => {
    // The snapshot is built from current data before the transaction (system-scope reads must not nest in it).
    const { r: cur, s: site0 } = await loadRevision(requireAuth(c), c.req.param('id'));
    if (!canPrepare(requireAuth(c), site0)) throw new ApiError('forbidden', 'needs energy.write on this facility');
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [cur.report_id]))).rows[0]!;
    const snap = await snapshotFor(deps, e); const dg = digests(snap);
    return change(c, c.req.param('id'), async (q, r, p) => {
    need(r, ['draft', 'changes_requested'], 'only a draft or a returned revision is regenerated');
    await q.query(`UPDATE energy_report_revisions SET snapshot=$2, content_sha256=$3, content_sha256_restricted=$4, contains_financial=$5, renderer_version=$6, prepared_by=$7, prepared_at=$8 WHERE id=$1`,
      [r.id, JSON.stringify(snap), dg.full, dg.restricted, containsFinancial(snap), RENDERER_VERSION, p.userId, deps.now().toISOString()]);
    await event(q, r.id as string, r.tenant_id as string, 'regenerated', p.userId);
    return 'regenerated';
  });
  });
  app.post('/v1/energy/report-revisions/:id/submit', (c) => change(c, c.req.param('id'), async (q, r, p) => {
    need(r, ['draft', 'changes_requested'], 'only a draft or a returned revision is submitted');
    await q.query(`UPDATE energy_report_revisions SET state='in_review', submitted_at=$2 WHERE id=$1`, [r.id, deps.now().toISOString()]);
    await event(q, r.id as string, r.tenant_id as string, 'submitted', p.userId);
    return 'submitted';
  }));
  const Note = z.object({ note: z.string().trim().min(3).max(4000) }).strict();
  app.post('/v1/energy/report-revisions/:id/comments', async (c) => { const req = await body(c, Note); return change(c, c.req.param('id'), async (q, r, p) => {
    need(r, ['draft', 'in_review', 'changes_requested', 'approved'], 'comments are added before issue');
    await event(q, r.id as string, r.tenant_id as string, 'comment', p.userId, req.note);
    return 'comment';
  }); });
  const Decision = z.object({ decision: z.enum(['approved', 'changes_requested']), note: z.string().trim().max(4000).optional() }).strict();
  app.post('/v1/energy/report-revisions/:id/decision', async (c) => { const req = await body(c, Decision); return change(c, c.req.param('id'), async (q, r, p) => {
    need(r, ['in_review'], 'only a revision in review is decided');
    if (r.prepared_by === p.userId) throw new ApiError('forbidden', 'a different person reviews and approves a report than the one who prepared it');
    if (req.decision === 'changes_requested' && !req.note) throw new ApiError('unprocessable', 'say what needs to change');
    const now = deps.now().toISOString();
    if (req.decision === 'approved') await q.query(`UPDATE energy_report_revisions SET state='approved', reviewed_by=$2, reviewed_at=$3, approved_by=$2, approved_at=$3 WHERE id=$1`, [r.id, p.userId, now]);
    else await q.query(`UPDATE energy_report_revisions SET state='changes_requested', reviewed_by=$2, reviewed_at=$3 WHERE id=$1`, [r.id, p.userId, now]);
    await event(q, r.id as string, r.tenant_id as string, req.decision, p.userId, req.note ?? null);
    return req.decision;
  }); });
  app.post('/v1/energy/report-revisions/:id/issue', (c) => change(c, c.req.param('id'), async (q, r, p, s, who) => {
    need(r, ['approved'], 'only an approved revision is issued');
    const now = deps.now().toISOString();
    const snap = r.snapshot as Snapshot;
    for (const variant of ['full', 'restricted'] as const) {
      const ctl = control(who, r, s, { state: 'issued', issuedBy: who.get(p.userId) ?? p.userId, issuedAt: now }, variant === 'restricted');
      const sn = variant === 'full' ? snap : restrictSnapshot(snap);
      for (const format of ['html', 'csv'] as const) {
        const content = render(sn, ctl, format);
        await q.query(`INSERT INTO energy_report_artifacts (revision_id, tenant_id, variant, format, content, sha256, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [r.id, r.tenant_id, variant, format, content, sha256(content), now]);
      }
    }
    const prev = (await q.query<Row>(`SELECT id FROM energy_report_revisions WHERE report_id=$1 AND state='issued' FOR UPDATE`, [r.report_id])).rows[0];
    if (prev) {
      await q.query(`UPDATE energy_report_revisions SET state='superseded', superseded_at=$2 WHERE id=$1`, [prev.id, now]);
      await event(q, prev.id as string, r.tenant_id as string, 'superseded', p.userId, `superseded by revision ${r.revision}`);
    }
    await q.query(`UPDATE energy_report_revisions SET state='issued', issued_by=$2, issued_at=$3 WHERE id=$1`, [r.id, p.userId, now]);
    await event(q, r.id as string, r.tenant_id as string, 'issued', p.userId, 'Issued in Tropos; nothing was sent.');
    return 'issued';
  }));
  const Reason = z.object({ reason: z.string().trim().min(10).max(2000) }).strict();
  app.post('/v1/energy/report-revisions/:id/withdraw', async (c) => { const req = await body(c, Reason); return change(c, c.req.param('id'), async (q, r, p) => {
    need(r, ['draft', 'changes_requested', 'approved', 'issued'], 'this revision cannot be withdrawn');
    await q.query(`UPDATE energy_report_revisions SET state='withdrawn', withdrawn_by=$2, withdrawn_at=$3, withdrawn_reason=$4 WHERE id=$1`, [r.id, p.userId, deps.now().toISOString(), req.reason]);
    await event(q, r.id as string, r.tenant_id as string, 'withdrawn', p.userId, req.reason);
    return 'withdrawn';
  }); });

  // A correction: a new revision from current data; the issued revision stays issued (and acknowledged) until the new
  // one is issued, which supersedes it.
  app.post('/v1/energy/reports/:rid/revisions', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Reason);
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [c.req.param('rid')]))).rows[0];
    const s = e ? await site(e.energy_site_id as string) : undefined;
    if (!e || !s || !canView(p, s)) throw notFound('report');
    if (!canPrepare(p, s)) throw new ApiError('forbidden', 'needs energy.write on this facility');
    const snap = await snapshotFor(deps, e);
    const vid = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      await lockReport(q, e.id as string);
      const revs = (await q.query<Row>('SELECT revision, state FROM energy_report_revisions WHERE report_id=$1 ORDER BY revision', [e.id])).rows;
      if (revs.some((v) => ['draft', 'in_review', 'changes_requested', 'approved'].includes(v.state as string))) throw new ApiError('conflict', 'a revision of this report is already in preparation');
      if (!revs.some((v) => ['issued', 'withdrawn', 'superseded'].includes(v.state as string))) throw new ApiError('conflict', 'nothing to revise yet');
      const id = await insertRevision(deps, q, { reportId: e.id as string, tenantId: s.tenant_id as string, revision: Math.max(...revs.map((v) => Number(v.revision))) + 1, snapshot: snap, userId: p.userId, reason: req.reason });
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.report.revision_started', category: 'energy', targetType: 'energy_report', targetId: e.id as string, detail: { reason: req.reason } });
      return id;
    }));
    return c.json({ id: vid, reportId: e.id }, 201);
  });

  const DocQ = z.object({ format: z.enum(['html', 'csv']).default('html') });
  app.get('/v1/energy/report-revisions/:id/document', async (c) => {
    const p = requireAuth(c);
    const { format } = queryParams(c, DocQ);
    const { r, s } = await loadRevision(p, c.req.param('id'));
    const money = seesMoney(p, s.tenant_id as string);
    const variant = money ? 'full' : 'restricted';
    let content: string; let digest: string;
    const art = (await deps.db.sys((q) => q.query<Row>('SELECT content, sha256 FROM energy_report_artifacts WHERE revision_id=$1 AND variant=$2 AND format=$3', [r.id, variant, format]))).rows[0];
    if (art) {
      // Issued (or later superseded / withdrawn after issue): the stored artifact, verified against its digest.
      if (sha256(art.content as string) !== art.sha256) throw new ApiError('internal', 'the stored report failed its integrity check');
      content = art.content as string; digest = art.sha256 as string;
    } else {
      const ctl = control(await peopleOf(r), r, s, {}, !money);
      content = render(money ? (r.snapshot as Snapshot) : restrictSnapshot(r.snapshot as Snapshot), ctl, format); digest = sha256(content);
    }
    await deps.db.sys((q) => audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.revision_${format}`, category: 'data_access', targetType: 'energy_report_revision', targetId: r.id as string, detail: { variant, state: r.state } }));
    const fname = `${r.reference}-rev${r.revision}${art ? '' : `-${r.state}`}`;
    const headers = { 'x-report-artifact-sha256': digest, 'x-report-content-sha256': (money ? r.content_sha256 : r.content_sha256_restricted) as string, 'x-report-variant': variant, 'cache-control': 'no-store' };
    if (format === 'csv') return c.body(content, 200, { ...headers, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${fname}.csv"` });
    return c.body(content, 200, { ...headers, 'content-type': 'text/html; charset=utf-8', 'content-disposition': `inline; filename="${fname}.html"`, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" });
  });

  const Ack = z.object({ status: z.enum(['accepted', 'disputed']), note: z.string().trim().max(2000).optional() }).strict();
  app.post('/v1/energy/report-revisions/:id/acknowledgements', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Ack);
    const { r, s } = await loadRevision(p, c.req.param('id'));
    if (!isCustomer(p, s.tenant_id as string)) throw new ApiError('forbidden', "acknowledgement is made by the customer's representative (asset owner or site owner)");
    if (r.state !== 'issued') throw new ApiError('conflict', 'only the current issued revision can be acknowledged');
    if (req.status === 'disputed' && !req.note) throw new ApiError('unprocessable', 'say what is disputed');
    const id = newId('rack'); const money = seesMoney(p, s.tenant_id as string);
    await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO report_acknowledgements (id, tenant_id, energy_site_id, kind, period_from, period_to, status, note, report_sha256, acknowledged_by, acknowledged_at, revision_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, s.tenant_id, s.id, r.kind, d10(r.period_from), d10(r.period_to), req.status, req.note ?? null, money ? r.content_sha256 : r.content_sha256_restricted, p.userId, deps.now().toISOString(), r.id]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.${req.status}`, category: 'energy', targetType: 'energy_report_revision', targetId: r.id as string, detail: { reference: r.reference, revision: r.revision } });
    }));
    if (req.status === 'disputed') deps.alerts.alert(`energy.report_disputed.${id}`, `Customer disputed report ${r.reference} revision ${r.revision}`, { site: s.id as string, ack: id });
    return c.json({ id, status: req.status, revisionId: r.id, note: req.status === 'accepted' ? 'Acknowledged. This records that the report was received and accepted; it is not an engineering approval.' : 'Dispute recorded. The issued revision is kept; a corrected revision can be prepared and issued.' }, 201);
  });
}
