// Phase C.9.6.2 (B31, B32): controlled engineering reports.
//
// A report (site + kind + period, or a commissioning record / attestation) has revisions. A revision is generated as a
// draft holding an immutable material SNAPSHOT; it is submitted, reviewed by a different person (approve or return
// with comments), issued (artifacts stored once with SHA-256) and, when corrected, superseded by a later revision.
// The database (migration 0064) enforces the states, the two-person rule, immutability and one-issued-at-a-time; this
// module adds the permission checks, which are server-side only:
//   view report list / issued documents     energy.read on the site
//   see drafts, prepare, submit, comment    reports.prepare on the site; whoever may approve or issue sees them as well
//   approve / return                        reports.approve on the site AND not the preparer of the snapshot
//   issue / withdraw                        reports.issue on the site
//   each of these three also needs reports.tenant, because a snapshot holds amounts (reportAuthority, below)
//   acknowledge or dispute                  the organisation's customer roles (energy_owner, site_owner)
//   financial figures                       reports.tenant in the report's organisation; everyone else receives the
//                                           restricted variant and the restricted digest (never a digest of figures
//                                           they may not see; C962-10)
// Issuing records the issue; it never sends anything (no e-mail, no delivery). Scheduled jobs create drafts only.
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Deps, Env } from './common';
import { dateOnly, audit, body, iso, newId, queryParams, requireAuth, localStart, REPORT_ZONE } from './common';
import { ApiError, notFound } from '../http/errors';
import { hasPerm, loadPrincipal, siteAllowed, type Principal } from '../auth/principal';
import { buildReportInput } from '../services/energy-report-input';
import { ENERGY_METHODOLOGY, KPI_METHODS, localDate } from '@tropos/shared';
import { COMMISSIONING_ITEMS, STANDARD_REFERENCE } from './energy-commissioning';
import { tariffRecord } from '../services/energy-tariff';
import { reportCsv, reportHtml, restricted, RENDERER_VERSION, type ReportControl, type ReportInput, type ReportKind } from '../services/energy-report';
import { day, dayAt } from '../services/report-words';
import { commissioningReportCsv, commissioningReportHtml, type CommissioningReportInput, type CommissioningBasis } from '../services/commissioning-report';
import { diagnosticReportCsv, diagnosticReportHtml, type DiagnosticReportInput } from '../services/diagnostic-report';
import { visitDiagnostics } from './field-diagnostics';
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
/** The issued revision before this one, and what the customer was told about the correction: a corrected document says so itself (renderer 3.2). */
const REPLACES = `, (SELECT jsonb_build_object('revision', x.revision, 'issuedAt', x.issued_at) FROM energy_report_revisions x WHERE x.report_id = v.report_id AND x.revision < v.revision AND x.issued_at IS NOT NULL ORDER BY x.revision DESC LIMIT 1) AS replaces,
      (SELECT n.body FROM energy_report_notices n WHERE n.revision_id = v.id AND n.kind = 'correction' ORDER BY n.created_at LIMIT 1) AS correction_notice`;
type Snapshot = (ReportInput & { kind: ReportKind }) | CommissioningReportInput | DiagnosticReportInput;
export const REPORT_KINDS = ['performance', 'annual', 'maintenance', 'inspection', 'commissioning', 'diagnostic'] as const;
const KIND_CODE: Record<string, string> = { performance: 'PERF', annual: 'ANN', maintenance: 'OM', inspection: 'INSP', commissioning: 'COMM', diagnostic: 'DIAG' };

/** Canonical JSON: object keys sorted at every level, so the same content always yields the same digest. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v as object).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
}
export const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

/** The variant a viewer without financial visibility receives: savings, tariffs and money KPIs removed. */
export function restrictSnapshot(s: Snapshot): Snapshot {
  if (s.kind === 'commissioning' || s.kind === 'diagnostic') return s; // neither holds financial figures
  const { settled: _marks, ...rest } = s; // marks of amounts are not for somebody who may not see the amounts
  return { ...rest, ...restricted(s) };
}
const containsFinancial = (s: Snapshot) => s.kind !== 'commissioning' && s.kind !== 'diagnostic' && (s.site.estimatedSavings != null || s.site.systemSavings != null || s.financial?.importTariffMinorPerKwh != null || s.financial?.exportCreditMinorPerKwh != null);

/** Material snapshot of a non-commissioning report, built from current data with full financial visibility.
 *  C.9.6.3: `from`/`to` are LOCAL calendar dates of the site, [from, to) (C963-10); every input, including the tariffs
 *  behind the savings, is read from one consistent database snapshot (C963-06). */
export async function periodSnapshot(deps: Deps, siteId: string, kind: ReportKind, from: string, to: string, settle = true): Promise<Snapshot> {
  const tz = String((await deps.db.sys((q) => q.query<Row>('SELECT timezone FROM energy_sites WHERE id=$1', [siteId]))).rows[0]?.timezone ?? REPORT_ZONE);
  const built = await buildReportInput(deps, null, siteId, localStart(from, tz), localStart(to, tz), true, kind, true);
  if (!built) throw notFound('energy site');
  const t = built.s;
  const num = (x: unknown) => (x == null ? null : Number(x));
  // A month that is not over goes on changing; what was over is kept by marks, so that a correction of it can be told from tomorrow's readings.
  const over = settle ? daysOver(from, to, tz, deps.now()) : null, settled = over ? { until: localStart(over, tz).toISOString(), marks: marksOf(await periodSnapshot(deps, siteId, kind, from, over, false) as Period) } : undefined;
  return { ...built.input, kind, methodology: ENERGY_METHODOLOGY, ...(settled ? { settled } : {}),
    financial: { importTariffMinorPerKwh: num(t.import_tariff_minor_per_kwh), exportCreditMinorPerKwh: num(t.export_credit_minor_per_kwh), currency: (t.territory_currency as string | null) ?? null,
      // Only what is recorded: a report prepared before migration 0101 keeps the mark of its tariffs.
      ...Object.fromEntries(Object.entries(tariffRecord(t)).filter(([, v]) => v != null)) } };
}

const names = async (q: Queryable, ids: (string | null | undefined)[]) => {
  const list = [...new Set(ids.filter(Boolean))] as string[];
  if (!list.length) return new Map<string, string>();
  const rows = (await q.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [list])).rows;
  return new Map(rows.map((r) => [r.id as string, (r.display_name as string) || (r.id as string)]));
};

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
        recordKind: s.record_kind as string, lifecycle: s.closed_on ? 'closed' : s.commissioned_on ? 'operating' : 'planned', commissionedOn: dateOnly(s.commissioned_on), commissioningBasis: (s.commissioning_basis as string) ?? null,
        targetCommissioningOn: dateOnly(s.target_commissioning_on), devices: devices.map((d) => ({ kind: d.kind as string, manufacturer: d.manufacturer as string, model: d.model as string, serial: (d.serial as string) ?? null })) },
      record: rec ? { id: rec.id as string, status: rec.status as string, standardReference: (rec.standard_reference as string) ?? STANDARD_REFERENCE, preparedBy: n(rec.prepared_by)!, preparedAt: iso(rec.prepared_at)!,
        submittedAt: iso(rec.submitted_at), decidedBy: n(rec.decided_by), decidedAt: iso(rec.decided_at), decisionNote: (rec.decision_note as string) ?? null, operationalAcceptanceDate: dateOnly(rec.operational_acceptance_date),
        items: items.map((i) => ({ key: i.key, label: i.label, result: i.result, note: i.note, evidence: ev(i.evidenceId) })) } : null,
      legacy: leg ? { id: leg.id as string, status: leg.status as string, inServiceOn: dateOnly(leg.in_service_on)!, statement: leg.statement as string, attestedBy: n(leg.attested_by)!, attestedAt: iso(leg.attested_at)!,
        confirmedBy: n(leg.confirmed_by), confirmedAt: iso(leg.confirmed_at), singlePersonPre0060: !!leg.single_person_pre_0060, evidenceLevel: leg.evidence_level as string, evidence: ev(leg.evidence_document_id as string) } : null,
      corrections: corr.map((c) => ({ id: c.id as string, status: c.status as string, reason: c.reason as string, requestedBy: n(c.requested_by)!, requestedAt: iso(c.requested_at)!, decidedBy: n(c.decided_by), decidedAt: iso(c.decided_at), previousDate: dateOnly(c.from_commissioned_on) })),
      history,
    };
    return snap;
  });
}

/** C.9EF: material snapshot of a diagnostic summary from a verified or closed visit with at least one ended session. */
async function diagnosticSnapshot(deps: Deps, siteId: string, visitId: string): Promise<Snapshot> {
  const v = (await deps.db.sys((q) => q.query<Row>(`SELECT v.*, w.title AS wo_title, e.name AS site_name, pf.name AS portfolio_name, e.parish, e.record_kind, t.name AS tenant_name, pt.name AS provider_name
    FROM service_visits v JOIN work_orders w ON w.id=v.work_order_id JOIN energy_sites e ON e.id=v.energy_site_id JOIN portfolios pf ON pf.id=e.portfolio_id JOIN tenants t ON t.id=v.tenant_id LEFT JOIN tenants pt ON pt.id=v.provider_tenant_id
    WHERE v.id=$1 AND v.energy_site_id=$2`, [visitId, siteId]))).rows[0];
  if (!v) throw new ApiError('unprocessable', 'no visit by that id at this facility');
  if (!['verified', 'closed'].includes(String(v.state))) throw new ApiError('unprocessable', 'a diagnostic summary is prepared from a visit a supervisor has verified (or closed)');
  const d = await visitDiagnostics(deps, visitId);
  if (!d.sessions.some((x) => !x.open)) throw new ApiError('unprocessable', 'the visit has no ended diagnostic session');
  const who = await deps.db.sys((q) => names(q, [v.assignee_user_id, v.verified_by] as string[]));
  const nm = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
  return {
    kind: 'diagnostic', clientName: (v.tenant_name as string) ?? null, generatedAt: deps.now().toISOString(),
    site: { id: siteId, name: v.site_name as string, portfolio: (v.portfolio_name as string) ?? '', parish: (v.parish as string) ?? '', recordKind: (v.record_kind as string) ?? 'real' },
    visit: { id: visitId, title: v.title as string, activity: v.activity as string, workOrder: { id: v.work_order_id as string, title: (v.wo_title as string) ?? null },
      performedBy: nm(v.assignee_user_id), provider: (v.provider_name as string) ?? null, submittedAt: iso(v.submitted_at), verifiedBy: nm(v.verified_by), verifiedAt: iso(v.verified_at),
      reviewNote: (v.review_note as string) ?? null, state: v.state as string },
    sessions: d.sessions.filter((x) => !x.open), basis: d.basis,
  };
}

type Period = Extract<Snapshot, { kpis?: unknown }>;
const ofPeriod = (s: Snapshot): s is Period => s.kind !== 'commissioning' && s.kind !== 'diagnostic';
/** What a reader of a report relies on: its figures and what they were calculated from. Not in it: remarks, the state of today and the time. Rounded, because
 *  a database adds the same numbers up in another order from one day to the next. */
const FIGURES = ['dcKwp', 'commissionedOn', 'closedOn', 'recordKind', 'generationKwh', 'consumptionKwh', 'gridImportKwh', 'gridExportKwh', 'selfConsumption', 'selfSufficiency', 'performanceRatio', 'avoidedKgCo2', 'emissionFactorId', 'estimatedSavings', 'systemSavings', 'tariffsConfirmed', 'dataCompleteness'] as const;
const FIGURE_NAMES: Partial<Record<(typeof FIGURES)[number], string>> = { dcKwp: 'Capacity', commissionedOn: 'In service since', closedOn: 'Closed after', consumptionKwh: 'Consumption', gridImportKwh: 'Grid import', gridExportKwh: 'Grid export', emissionFactorId: 'Emission factor', tariffsConfirmed: 'Tariffs' };
/** One mark for each figure, by the name that a person knows it under. Marks and not values: they are kept beside the figures of a month that is not
 *  over, and no amount should stand there a second time. A name that begins with "~" is said only when no other figure changed. */
export function marksOf(s: Period): Record<string, string> {
  const out: Record<string, string> = {}, put = (name: string, v: unknown) => { out[name] = sha256(`${out[name] ?? ''}${canonical(JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === 'number' ? Number(x.toPrecision(9)) : x))))}`).slice(0, 20); };
  for (const m of KPI_METHODS) { const k = s.kpis?.find((x) => x.id === m.id); if (k) put(m.name, [k.value, k.provenance]); }
  for (const k of FIGURES) put(FIGURE_NAMES[k] ?? `~${k}`, (s.site as unknown as Row)[k]);
  put('Tariffs', s.financial); put('Daily figures', s.daily); put('Monthly figures', s.monthly);
  // What these reports are about. In the others, work that goes on after the period is not their subject.
  if (s.kind === 'maintenance') { put('Work orders', s.workOrders); put('Alarms', s.alarms); }
  if (s.kind === 'maintenance' || s.kind === 'inspection') put('Inspections and findings', s.inspections);
  return out;
}
/** The names of the figures that are not the same any more. */
export function changedFigures(then: Record<string, string>, now: Record<string, string>): string[] {
  const names = [...new Set([...Object.keys(then), ...Object.keys(now)])].filter((k) => then[k] !== now[k]), said = names.filter((k) => !k.startsWith('~'));
  return said.length ? said : names.length ? ['Figures of the facility'] : [];
}
/** Readings that contradict each other are not a gap in a figure but a question about the meters: somebody has to look before the report is approved. */
export const openQuestions = (s: Snapshot): string[] => (!ofPeriod(s) ? [] : [...new Set((s.kpis ?? []).filter((k) => k.reason === 'readings_contradict' || k.reason === 'export_above_sources' || /left out because the readings contradict/.test(k.note ?? '')).map((k) => (k.note ?? '').replace(/^minor currency units; /, '').replace(/; site tariffs are.*$/, '')))]);
/**
 * Stage 1: whether a revision still says what its evidence supports. Called before it is submitted, approved and issued, for drafts that a schedule
 * made as for any other. An issued document is never looked at again: it stays what was issued (C.9.6.2).
 */
async function outOfDate(deps: Deps, r: Row): Promise<{ why: string | null; mark: string | null; until: Date | null }> {
  const s = r.snapshot as Snapshot; if (!ofPeriod(s)) return { why: null, mark: null, until: null };
  const zone = s.timezone ?? REPORT_ZONE, until = s.settled ? new Date(s.settled.until) : null, mark = await deps.db.sys((q) => holdings(q, r, zone, until));
  return { mark, until, why: await reasonOf(deps, r, s) };
}
/** What Tropos holds for the period, or for the days of it that were over (`until`): a mark that is another one as soon as a reading arrives or changes. */
async function holdings(q: Queryable, r: Row, zone: string, until: Date | null): Promise<string> {
  const end = until ?? localStart(dateOnly(r.period_to)!, zone);
  return String((await q.query<Row>(`SELECT count(*) || ' ' || coalesce(max(received_at)::text, '') AS mark FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3`,
    [r.energy_site_id, localStart(dateOnly(r.period_from)!, zone).toISOString(), end.toISOString()])).rows[0]!.mark);
}
/** The days of a period that were over when it was looked at, and one hour for their last readings to arrive. null: the period itself is over, or none is. */
const daysOver = (from: string, to: string, zone: string, now: Date): string | null => { const today = localDate(new Date(now.getTime() - 3_600_000), zone); return today >= to || today <= from ? null : today; };
/**
 * Why a revision may not go on. Its figures are calculated again and compared, not the times at which readings arrived: a connection that delivers the
 * same values twice changes nothing, and an import that began earlier and wrote later does. In a month that is not over, new readings are expected; what
 * is compared is the part of it that was over when the revision was prepared.
 */
async function reasonOf(deps: Deps, r: Row, s: Period): Promise<string | null> {
  if (s.methodology !== ENERGY_METHODOLOGY) return `it was prepared with an earlier method of calculation (${s.methodology ?? 'unknown'}; now ${ENERGY_METHODOLOGY}), which could take energy from the grid for solar energy and call unknown savings zero`;
  const zone = s.timezone ?? REPORT_ZONE, end = new Date(s.site.period.to), running = new Date(s.generatedAt) < end, kind = r.kind as ReportKind, from = dateOnly(r.period_from)!, to = dateOnly(r.period_to)!;
  if (running && deps.now() >= end) return `it was prepared on ${day(localDate(new Date(s.generatedAt), zone))}, before its period was over. The period is over now, and the rest of it is not in the report`;
  if (running && !s.settled) return null; // prepared on the first day of its period: no day of it was over
  const now = await periodSnapshot(deps, r.energy_site_id as string, kind, from, running ? localDate(new Date(s.settled!.until), zone) : to, false) as Period, changed = changedFigures(running ? s.settled!.marks : marksOf(s), marksOf(now));
  return changed.length ? `the readings or the settings behind it have changed since. Different now: ${changed.slice(0, 6).join(', ')}${changed.length > 6 ? ` and ${changed.length - 6} more` : ''}${changed.includes('Tariffs') ? '. A tariff has no date in Tropos: a corrected report uses the tariff of today for the whole period, so enter the one that applied before you prepare it' : ''}` : null;
}
const NEXT_STEP: Record<string, string> = { draft: 'Regenerate the draft', changes_requested: 'Regenerate the draft', in_review: 'Return it to the preparer, who regenerates it', approved: 'Withdraw this revision and start a corrected one' };

async function snapshotFor(deps: Deps, r: Row): Promise<Snapshot> {
  if (r.kind === 'diagnostic') return diagnosticSnapshot(deps, r.energy_site_id as string, r.service_visit_id as string);
  if (r.kind === 'commissioning') return commissioningSnapshot(deps, r.energy_site_id as string, { recordId: (r.commissioning_record_id as string) ?? undefined, attestationId: (r.legacy_attestation_id as string) ?? undefined });
  return periodSnapshot(deps, r.energy_site_id as string, r.kind as ReportKind, dateOnly(r.period_from)!, dateOnly(r.period_to)!);
}
const digests = (snap: Snapshot) => ({ full: sha256(canonical(snap)), restricted: sha256(canonical(restrictSnapshot(snap))) });

/** Rendered document. No byte-order mark: drivers differ on stripping one when reading text, which would break the
 *  stored digest; the served bytes are exactly the stored ones (charset declared in the content type). Held in an
 *  object so a test can stand in a changed renderer, as an application upgrade would (C963-04). */
export const reportRendering = {
  render(snap: Snapshot, control: ReportControl, format: 'html' | 'csv'): string {
    const x = { ...snap, control };
    const out = snap.kind === 'diagnostic'
      ? (format === 'html' ? diagnosticReportHtml(x as DiagnosticReportInput) : diagnosticReportCsv(x as DiagnosticReportInput))
      : snap.kind === 'commissioning'
      ? (format === 'html' ? commissioningReportHtml(x as CommissioningReportInput) : commissioningReportCsv(x as CommissioningReportInput))
      : (format === 'html' ? reportHtml(x as ReportInput) : reportCsv(x as ReportInput));
    return out.replace(/^\uFEFF/, '');
  },
};
const render = (snap: Snapshot, control: ReportControl, format: 'html' | 'csv') => reportRendering.render(snap, control, format);

/**
 * C963-04: digest of the engineering content as rendered for review. The four renderings (full and restricted, HTML
 * and CSV) are made with a NEUTRAL document-control block (no status, approver or issue details; people by account
 * id), so the digest changes only if the material content or its presentation changes, never because of document
 * control. Approval records it; issue must reproduce it with the running renderer.
 */
export function materialDigest(snap: Snapshot, r: Row, synthetic: boolean): string {
  const neutral = (restricted: boolean): ReportControl => ({ reference: r.reference as string, revision: Number(r.revision), state: 'in_review',
    preparedBy: r.prepared_by as string, preparedAt: iso(r.prepared_at)!, approvedBy: null, approvedAt: null, issuedBy: null, issuedAt: null,
    contentSha256: (restricted ? r.content_sha256_restricted : r.content_sha256) as string, synthetic });
  const parts = (['full', 'restricted'] as const).flatMap((v) => (['html', 'csv'] as const).map((f) =>
    sha256(render(v === 'full' ? snap : restrictSnapshot(snap), neutral(v === 'restricted'), f))));
  return sha256(canonical(parts));
}

/** The principal a user holds NOW (memberships, roles, site scopes), for jobs acting on that user's behalf (C963-05). */
export async function principalForUser(deps: Deps, userId: string): Promise<Principal | null> {
  const u = (await deps.db.sys((q) => q.query<Row>('SELECT session_epoch FROM users WHERE id=$1', [userId]))).rows[0];
  if (!u) return null;
  return loadPrincipal(deps.db, userId, 'session', Number(u.session_epoch), deps.now());
}

/**
 * C.9.6.3 (C963-02): controlled report authority on one facility. Report staff must also see financial figures in the
 * organisation, because a snapshot holds them. Two-person rule: approve is refused for the revision's preparer.
 */
export function reportAuthority(p: Principal, s: Record<string, unknown>) {
  const t = s.tenant_id as string, id = s.id as string;
  const on = (perm: Parameters<typeof hasPerm>[1]) => hasPerm(p, perm, t) && siteAllowed(p, perm, t, id);
  const view = on('energy.read');
  const money = siteAllowed(p, 'reports.tenant', t, id);
  const prepare = view && money && on('reports.prepare');
  const approve = view && money && on('reports.approve');
  const issue = view && money && on('reports.issue');
  return { view, money, prepare, approve, issue, staff: prepare || approve || issue, acknowledge: view && on('reports.acknowledge') };
}

/** Create a report and its first draft revision. Shared by the API and the scheduled job (drafts only). */
export async function createReportDraft(deps: Deps, q: Queryable, args: { tenantId: string; siteId: string; kind: string; from: string | null; to: string | null; recordId?: string; attestationId?: string; visitId?: string; userId: string; snapshot: Snapshot }) {
  const id = newId('rpt');
  const ym = (args.from ?? deps.now().toISOString()).slice(0, 7).replace('-', '');
  const reference = `TRP-${KIND_CODE[args.kind]}-${ym}-${id.slice(4, 10).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
  const now = deps.now().toISOString();
  await q.query(`INSERT INTO energy_reports (id, tenant_id, energy_site_id, kind, period_from, period_to, commissioning_record_id, legacy_attestation_id, service_visit_id, reference, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, args.tenantId, args.siteId, args.kind, args.from, args.to, args.recordId ?? null, args.attestationId ?? null, args.visitId ?? null, reference, args.userId, now]);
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
  const site = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, record_kind, timezone, closed_on::text AS closed_on FROM energy_sites WHERE id=$1', [id]))).rows[0];
  // C963-08: what a customer may see. Drafts and reviews are internal; an issued revision stays visible after it is
  // superseded or withdrawn, with that status, so nobody unknowingly relies on a replaced or withdrawn report.
  const customerVisible = (v: Row) => v.state === 'issued' || v.state === 'superseded' || (v.state === 'withdrawn' && v.issued_at != null);
  const visibleTo = (au: ReturnType<typeof reportAuthority>) => (v: Row) => au.staff || customerVisible(v);

  // A revision and its report, with the site; 404 for anyone who may not view it (cross-tenant included).
  const loadRevision = async (p: Principal, vid: string) => {
    const r = (await deps.db.sys((q) => q.query<Row>(`SELECT v.*, e.energy_site_id, e.kind, e.reference, e.period_from, e.period_to, e.commissioning_record_id, e.legacy_attestation_id, e.service_visit_id${REPLACES}
      FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id=$1`, [vid]))).rows[0];
    if (!r) throw notFound('report revision');
    const s = await site(r.energy_site_id as string);
    if (!s) throw notFound('report revision');
    const au = reportAuthority(p, s);
    if (!au.view || !visibleTo(au)(r)) throw notFound('report revision');
    return { r, s, au };
  };
  // Pure: names are resolved beforehand (users are read in system scope, never inside a tenant transaction).
  const control = (who: Map<string, string>, r: Row, s: Row, overrides: Partial<ReportControl> = {}, restricted = false): ReportControl => {
    const nm = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
    return { reference: r.reference as string, revision: Number(r.revision), state: r.state as ReportControl['state'],
      preparedBy: nm(r.prepared_by)!, preparedAt: iso(r.prepared_at)!, approvedBy: nm(r.approved_by), approvedAt: iso(r.approved_at),
      issuedBy: nm(r.issued_by), issuedAt: iso(r.issued_at),
      contentSha256: (restricted ? r.content_sha256_restricted : r.content_sha256) as string, synthetic: s.record_kind === 'synthetic',
      replaces: r.replaces ? { revision: Number((r.replaces as Row).revision), issuedAt: new Date((r.replaces as Row).issuedAt as string).toISOString() } : null,
      notice: restricted ? null : (r.correction_notice as string | null) ?? null, // as in the list of revisions: a word to the customer may name amounts
      ...overrides };
  };
  const peopleOf = (r: Row, extra: string[] = []) => deps.db.sys((q) => names(q, [r.prepared_by, r.approved_by, r.issued_by, ...extra] as string[]));
  // C.9R RC-04: the current status of a revision, in words, for anyone holding or opening an earlier issued document.
  // The original artifact is never changed; this sentence travels beside it.
  const statusNotice = (v: Row, all: Row[]) => {
    const rep = all.find((x) => Number(x.revision) > Number(v.revision) && x.issued_at != null && x.report_id === v.report_id);
    const keep = 'This is the original issued document, kept unchanged as a record; do not rely on it.';
    if (v.state === 'superseded') return `Superseded${v.superseded_at ? ` on ${dayAt(iso(v.superseded_at)!, REPORT_ZONE)}` : ''}${rep ? ` by revision ${rep.revision}` : ''}. ${keep}${rep ? ` Use revision ${rep.revision}.` : ''}`;
    if (v.state === 'withdrawn' && v.issued_at != null) return `Withdrawn on ${dayAt(iso(v.withdrawn_at)!, REPORT_ZONE)}. ${keep}${rep ? ` Revision ${rep.revision} has since been issued.` : ''}`;
    return null;
  };
  // C963-03: a viewer without financial visibility sees only restricted digests; full-variant metadata is never sent.
  // C.9R RC-03: free text is classified, never scanned. Reasons and withdrawal reasons are internal (report staff only);
  // customer-facing notices written for the customer go to viewers with financial visibility; restricted viewers get
  // the standard status sentence only.
  type Au = ReturnType<typeof reportAuthority>;
  const revDto = (r: Row, au: Au, notices: Row[] = [], all: Row[] = []) => ({
    id: r.id as string, revision: Number(r.revision), state: r.state as string, reason: au.staff ? ((r.reason as string | null) ?? null) : null,
    customerNotices: au.staff || au.money ? notices.filter((x) => x.revision_id === r.id).map((x) => ({ kind: x.kind as string, body: x.body as string, at: iso(x.created_at) })) : [],
    statusNotice: statusNotice(r, all),
    contentSha256: (au.money ? r.content_sha256 : r.content_sha256_restricted) as string, variant: au.money ? 'full' : 'restricted', containsFinancial: !!r.contains_financial,
    rendererVersion: r.renderer_version as string, preparedBy: r.prepared_by as string, preparedAt: iso(r.prepared_at), submittedAt: iso(r.submitted_at),
    reviewedBy: (r.reviewed_by as string | null) ?? null, reviewedAt: iso(r.reviewed_at), approvedBy: (r.approved_by as string | null) ?? null, approvedAt: iso(r.approved_at),
    issuedBy: (r.issued_by as string | null) ?? null, issuedAt: iso(r.issued_at), supersededAt: iso(r.superseded_at),
    withdrawnBy: (r.withdrawn_by as string | null) ?? null, withdrawnAt: iso(r.withdrawn_at), withdrawnReason: au.staff ? ((r.withdrawn_reason as string | null) ?? null) : null,
  });
  // RC-03: an acknowledgement note is seen by its author, report staff and viewers with financial visibility.
  const ackDto = (a: Row, au: Au, viewerId: string, nm?: (id: unknown) => string | null) => {
    const money = au.money;
    const own = money || a.variant === 'restricted';
    const noteVisible = au.staff || money || a.acknowledged_by === viewerId;
    return { id: a.id as string, status: a.status as string, at: iso(a.acknowledged_at), mine: a.acknowledged_by === viewerId, variant: (a.variant as string | null) ?? null, format: (a.artifact_format as string | null) ?? null,
      ...(nm ? { note: noteVisible ? ((a.note as string | null) ?? null) : null, noteWithheld: !noteVisible && a.note != null, by: nm(a.acknowledged_by) } : {}),
      // The digest of what this person acknowledged, only when the viewer may see that variant.
      contentSha256: own ? (a.report_sha256 as string) : null, artifactSha256: own ? ((a.artifact_sha256 as string | null) ?? null) : null };
  };
  const reportDto = (e: Row) => ({ id: e.id as string, reference: e.reference as string, kind: e.kind as string, siteId: e.energy_site_id as string,
    from: dateOnly(e.period_from), to: dateOnly(e.period_to), commissioningRecordId: (e.commissioning_record_id as string | null) ?? null, legacyAttestationId: (e.legacy_attestation_id as string | null) ?? null, serviceVisitId: (e.service_visit_id as string | null) ?? null, createdAt: iso(e.created_at) });
  /** C.10.8: readings of its period that arrived or were corrected after the newest revision was prepared (a late file, a gateway that was offline). An
   *  issued report stays what was issued; the people who prepare reports have to know that it no longer says what Tropos holds. */
  const changedAfter = async (q: Queryable, s: Row, reports: Row[], revs: Row[]) => {
    const zone = String(s.timezone ?? REPORT_ZONE), of = reports.filter((e) => e.period_from && e.period_to), out = new Map<string, string>(); if (!of.length) return out;
    const rows = (await q.query<Row>(`SELECT p.id, max(i.received_at) AS at FROM unnest($2::text[],$3::timestamptz[],$4::timestamptz[]) AS p(id, a, b) JOIN energy_intervals i ON i.energy_site_id=$1 AND i.interval_start >= p.a AND i.interval_start < p.b GROUP BY p.id`,
      [s.id, of.map((e) => e.id), of.map((e) => localStart(dateOnly(e.period_from)!, zone).toISOString()), of.map((e) => localStart(dateOnly(e.period_to)!, zone).toISOString())])).rows;
    for (const r of rows) {
      const live = revs.filter((v) => v.report_id === r.id && v.state !== 'withdrawn'), prepared = Math.max(0, ...live.map((v) => new Date(v.prepared_at as string).getTime()));
      if (prepared && r.at && new Date(r.at as string).getTime() > prepared) out.set(r.id as string, iso(r.at)!);
    }
    return out;
  };
  // The 0064/0065 triggers raise 23514 with a precise message; unique violations mean "already exists / concurrently changed".
  const guarded = async <T,>(fn: () => Promise<T>, dup = 'this report or revision already exists or was changed at the same time; reload it'): Promise<T> => {
    try { return await fn(); } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === '23514') throw new ApiError('conflict', String((e as Error).message).replace(/^error:\s*/i, ''));
      if (code === '23505') throw new ApiError('conflict', dup);
      throw e;
    }
  };
  const authorityOut = (au: ReturnType<typeof reportAuthority>) => ({ canPrepare: au.prepare, canApprove: au.approve, canIssue: au.issue, canAcknowledge: au.acknowledge, financialVisible: au.money });

  app.get('/v1/energy/sites/:id/reports', async (c) => {
    const p = requireAuth(c);
    const s = await site(c.req.param('id'));
    if (!s) throw notFound('energy site');
    const au = reportAuthority(p, s);
    if (!au.view) throw notFound('energy site');
    const { reps, revs, acks, notices, late } = await deps.db.sys(async (q) => {
      const reps = (await q.query<Row>('SELECT * FROM energy_reports WHERE energy_site_id=$1 ORDER BY created_at DESC LIMIT 200', [s.id])).rows;
      const revs = reps.length ? (await q.query<Row>(`SELECT id, report_id, revision, state, reason, content_sha256, content_sha256_restricted, contains_financial, renderer_version, prepared_by, prepared_at, submitted_at, reviewed_by, reviewed_at,
        approved_by, approved_at, issued_by, issued_at, superseded_at, withdrawn_by, withdrawn_at, withdrawn_reason FROM energy_report_revisions WHERE report_id = ANY($1) ORDER BY revision`, [reps.map((r) => r.id)])).rows : [];
      const acks = revs.length ? (await q.query<Row>('SELECT * FROM report_acknowledgements WHERE revision_id = ANY($1) ORDER BY acknowledged_at', [revs.map((r) => r.id)])).rows : [];
      const notices = revs.length ? (await q.query<Row>('SELECT * FROM energy_report_notices WHERE revision_id = ANY($1) ORDER BY created_at, id', [revs.map((r) => r.id)])).rows : [];
      return { reps, revs, acks, notices, late: au.prepare ? await changedAfter(q, s, reps, revs) : new Map<string, string>() };
    });
    const data = reps.map((e) => {
      const rs = revs.filter((v) => v.report_id === e.id && visibleTo(au)(v));
      return { ...reportDto(e), readingsChangedAt: late.get(e.id as string) ?? null, revisions: rs.map((v) => ({ ...revDto(v, au, notices, rs), acknowledgements: acks.filter((a) => a.revision_id === v.id).map((a) => ackDto(a, au, p.userId)) })) };
    }).filter((x) => x.revisions.length);
    return c.json({ data, ...authorityOut(au) });
  });

  const Create = z.object({ kind: z.enum(REPORT_KINDS), from: z.iso.date().optional(), to: z.iso.date().optional(), commissioningRecordId: z.string().max(64).optional(), legacyAttestationId: z.string().max(64).optional(), visitId: z.string().max(64).optional() }).strict();
  app.post('/v1/energy/sites/:id/reports', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Create);
    const s = await site(c.req.param('id'));
    if (!s) throw notFound('energy site');
    const au = reportAuthority(p, s);
    if (!au.view) throw notFound('energy site');
    if (!au.prepare) throw new ApiError('forbidden', 'preparing reports needs report preparation authority (and financial visibility) on this facility');
    let from: string | null = null, to: string | null = null;
    if (req.kind === 'diagnostic') {
      if (!req.visitId) throw new ApiError('bad_request', 'a diagnostic summary names one verified field visit (visitId)');
    } else if (req.kind === 'commissioning') {
      if ((req.commissioningRecordId ? 1 : 0) + (req.legacyAttestationId ? 1 : 0) !== 1) throw new ApiError('bad_request', 'a commissioning summary names one accepted commissioning record or one confirmed attestation');
    } else {
      if (!req.from || !req.to || !(req.from < req.to)) throw new ApiError('bad_request', 'from and to (from before to) are required; to is the day after the last day reported');
      if (localStart(req.to).getTime() - localStart(req.from).getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'period too long (max 400 days)');
      if (s.closed_on && req.from > (s.closed_on as string)) throw new ApiError('unprocessable', `this facility was closed after ${s.closed_on as string}; there is no operation to report in a period after that`);
      from = req.from; to = req.to;
    }
    const existing = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM energy_reports WHERE energy_site_id=$1 AND kind=$2 AND (
      ($2 NOT IN ('commissioning','diagnostic') AND period_from=$3 AND period_to=$4) OR commissioning_record_id=$5 OR legacy_attestation_id=$6 OR service_visit_id=$7)`, [s.id, req.kind, from, to, req.commissioningRecordId ?? null, req.legacyAttestationId ?? null, req.visitId ?? null]))).rows[0];
    if (existing) throw new ApiError('conflict', `a ${req.kind} report for this ${req.kind === 'diagnostic' ? 'visit' : req.kind === 'commissioning' ? 'record' : 'period'} already exists (${existing.id}); open it or start a new revision`);
    const snapshot = req.kind === 'diagnostic' ? await diagnosticSnapshot(deps, s.id as string, req.visitId!) : req.kind === 'commissioning'
      ? await commissioningSnapshot(deps, s.id as string, { recordId: req.commissioningRecordId, attestationId: req.legacyAttestationId })
      : await periodSnapshot(deps, s.id as string, req.kind, from!, to!);
    const out = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      const r = await createReportDraft(deps, q, { tenantId: s.tenant_id as string, siteId: s.id as string, kind: req.kind, from, to, recordId: req.commissioningRecordId, attestationId: req.legacyAttestationId, visitId: req.visitId, userId: p.userId, snapshot });
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.report.draft_created', category: 'energy', targetType: 'energy_report', targetId: r.id, detail: { kind: req.kind, reference: r.reference } });
      return r;
    }), 'a report for this period already exists; open it or start a new revision');
    return c.json(out, 201);
  });

  app.get('/v1/energy/reports/:rid', async (c) => {
    const p = requireAuth(c);
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [c.req.param('rid')]))).rows[0];
    const s = e ? await site(e.energy_site_id as string) : undefined;
    const au = s ? reportAuthority(p, s) : null;
    if (!e || !s || !au?.view) throw notFound('report');
    const { revs, events, acks, notices, who, late } = await deps.db.sys(async (q) => {
      const revs = (await q.query<Row>('SELECT * FROM energy_report_revisions WHERE report_id=$1 ORDER BY revision', [e.id])).rows.filter(visibleTo(au));
      // Review history (comments, decisions) is internal: report staff only, all of whom see financial figures.
      const events = au.staff && revs.length ? (await q.query<Row>('SELECT * FROM energy_report_events WHERE revision_id = ANY($1) ORDER BY at, id', [revs.map((v) => v.id)])).rows : [];
      const acks = revs.length ? (await q.query<Row>('SELECT * FROM report_acknowledgements WHERE revision_id = ANY($1) ORDER BY acknowledged_at', [revs.map((v) => v.id)])).rows : [];
      const notices = revs.length ? (await q.query<Row>('SELECT * FROM energy_report_notices WHERE revision_id = ANY($1) ORDER BY created_at, id', [revs.map((v) => v.id)])).rows : [];
      const who = await names(q, [...revs.flatMap((v) => [v.prepared_by, v.approved_by, v.issued_by, v.withdrawn_by]), ...events.map((x) => x.actor), ...acks.map((a) => a.acknowledged_by)] as string[]);
      return { revs, events, acks, notices, who, late: au.prepare ? (await changedAfter(q, s, [e], revs)).get(e.id as string) ?? null : null };
    });
    if (!revs.length) throw notFound('report');
    const nm = (id: unknown) => (id ? who.get(id as string) ?? (id as string) : null);
    const current = revs.find((v) => v.state === 'issued');
    return c.json({ ...reportDto(e), readingsChangedAt: late, viewerId: p.userId, ...authorityOut(au), currentIssuedRevisionId: (current?.id as string | undefined) ?? null,
      revisions: revs.map((v) => ({ ...revDto(v, au, notices, revs), openQuestions: au.staff ? openQuestions(v.snapshot as Snapshot) : [], preparedByName: nm(v.prepared_by), approvedByName: nm(v.approved_by), issuedByName: nm(v.issued_by), withdrawnByName: nm(v.withdrawn_by),
        replacedBy: v.state === 'superseded' ? ((revs.find((x) => Number(x.revision) > Number(v.revision) && x.issued_at != null)?.id as string | undefined) ?? null) : null,
        events: events.filter((x) => x.revision_id === v.id).map((x) => ({ action: x.action, actor: nm(x.actor), note: x.note ?? null, at: iso(x.at) })),
        acknowledgements: acks.filter((a) => a.revision_id === v.id).map((a) => ackDto(a, au, p.userId, nm)) })) });
  });

  type Need = 'prepare' | 'approve' | 'issue' | 'staff';
  const NEED_TEXT: Record<Need, string> = { prepare: 'report preparation authority', approve: 'report approval authority', issue: 'report issue authority', staff: 'report preparation or approval authority' };
  // Every state change: serialise on the report, lock the revision, re-check inside the transaction.
  // `forward`: a step towards the customer. It is refused when the revision no longer says what its evidence supports (outOfDate).
  const change = async (c: Context<Env>, vid: string, needs: Need, fn: (q: Queryable, r: Row, p: Principal, s: Row, who: Map<string, string>) => Promise<string>, forward = false) => {
    const p = requireAuth(c);
    const { r: before, s, au } = await loadRevision(p, vid);
    if (!au[needs]) throw new ApiError('forbidden', `needs ${NEED_TEXT[needs]} on this facility`);
    const who = await peopleOf(before, [p.userId]), now = forward ? await outOfDate(deps, before) : null;
    const stop = (why: string, state: unknown): never => { throw new ApiError('conflict', `This revision cannot go on: ${why}. ${NEXT_STEP[String(state)] ?? 'Start a corrected revision'}. Documents that were issued before stay unchanged.`); };
    const action = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      const rid = (await q.query<Row>('SELECT report_id FROM energy_report_revisions WHERE id=$1', [vid])).rows[0]!.report_id as string;
      await lockReport(q, rid);
      const r = (await q.query<Row>(`SELECT v.*, e.reference, e.kind, e.energy_site_id, e.period_from, e.period_to${REPLACES} FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id=$1 FOR UPDATE OF v`, [vid])).rows[0]!;
      const a = await fn(q, r, p, s, who);
      // After the step's own refusals ("only a draft is submitted"), and before anything is kept: an error takes the whole step back.
      if (now?.why) stop(now.why, r.state);
      if (now?.mark && await holdings(q, r, String(s.timezone ?? REPORT_ZONE), now.until) !== now.mark) throw new ApiError('conflict', 'readings of this period arrived at this very moment; try again');
      await audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.${a}`, category: 'energy', targetType: 'energy_report_revision', targetId: vid, detail: { reference: r.reference, revision: r.revision } });
      return a;
    }));
    const { r } = await loadRevision(p, vid);
    return c.json({ action, ...revDto(r, reportAuthority(p, s)) });
  };
  const need = (r: Row, states: string[], what: string) => { if (!states.includes(r.state as string)) throw new ApiError('conflict', `this revision is ${String(r.state).replace('_', ' ')}; ${what}`); };

  app.post('/v1/energy/report-revisions/:id/regenerate', async (c) => {
    // The snapshot is built from current data before the transaction (system-scope reads must not nest in it).
    const p = requireAuth(c);
    const { r: cur, au } = await loadRevision(p, c.req.param('id'));
    if (!au.prepare) throw new ApiError('forbidden', `needs ${NEED_TEXT.prepare} on this facility`);
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [cur.report_id]))).rows[0]!;
    const snap = await snapshotFor(deps, e); const dg = digests(snap);
    return change(c, c.req.param('id'), 'prepare', async (q, r, pp) => {
      need(r, ['draft', 'changes_requested'], 'only a draft or a returned revision is regenerated');
      await q.query(`UPDATE energy_report_revisions SET snapshot=$2, content_sha256=$3, content_sha256_restricted=$4, contains_financial=$5, renderer_version=$6, prepared_by=$7, prepared_at=$8 WHERE id=$1`,
        [r.id, JSON.stringify(snap), dg.full, dg.restricted, containsFinancial(snap), RENDERER_VERSION, pp.userId, deps.now().toISOString()]);
      await event(q, r.id as string, r.tenant_id as string, 'regenerated', pp.userId);
      return 'regenerated';
    });
  });
  app.post('/v1/energy/report-revisions/:id/submit', (c) => change(c, c.req.param('id'), 'prepare', async (q, r, p) => {
    need(r, ['draft', 'changes_requested'], 'only a draft or a returned revision is submitted');
    await q.query(`UPDATE energy_report_revisions SET state='in_review', submitted_at=$2 WHERE id=$1`, [r.id, deps.now().toISOString()]);
    await event(q, r.id as string, r.tenant_id as string, 'submitted', p.userId);
    return 'submitted';
  }, true));
  const Note = z.object({ note: z.string().trim().min(3).max(4000) }).strict();
  app.post('/v1/energy/report-revisions/:id/comments', async (c) => { requireAuth(c); const req = await body(c, Note); return change(c, c.req.param('id'), 'staff', async (q, r, p) => {
    need(r, ['draft', 'in_review', 'changes_requested', 'approved'], 'comments are added before issue');
    await event(q, r.id as string, r.tenant_id as string, 'comment', p.userId, req.note);
    return 'comment';
  }); });
  // C963-04: approval names the rendering the reviewer opened (x-report-material-sha256 of the preview). The server
  // recomputes it from the immutable snapshot with the running renderer; a mismatch means the presentation changed
  // after the preview, and the reviewer must look again.
  const Decision = z.object({ decision: z.enum(['approved', 'changes_requested']), note: z.string().trim().max(4000).optional(),
    reviewedSha256: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict();
  app.post('/v1/energy/report-revisions/:id/decision', async (c) => { requireAuth(c); const req = await body(c, Decision); return change(c, c.req.param('id'), 'approve', async (q, r, p, s) => {
    need(r, ['in_review'], 'only a revision in review is decided');
    if (r.prepared_by === p.userId) throw new ApiError('forbidden', 'a different person reviews and approves a report than the one who prepared it');
    if (req.decision === 'changes_requested' && !req.note) throw new ApiError('unprocessable', 'say what needs to change');
    const now = deps.now().toISOString();
    if (req.decision === 'approved') {
      if (!req.reviewedSha256) throw new ApiError('unprocessable', 'open the revision before approving it (the approval names the rendering reviewed)');
      const open = openQuestions(r.snapshot as Snapshot);
      if (open.length && (req.note ?? '').length < 10) throw new ApiError('unprocessable', `the evidence of this report has an open question: ${open[0]}. Say in a note what was checked and why the report can be approved, or return it`);
      const material = materialDigest(r.snapshot as Snapshot, r, s.record_kind === 'synthetic');
      if (material !== req.reviewedSha256) throw new ApiError('conflict', 'the rendering has changed since you opened it; open the revision again before approving');
      await q.query(`UPDATE energy_report_revisions SET state='approved', reviewed_by=$2, reviewed_at=$3, approved_by=$2, approved_at=$3, approved_rendering_sha256=$4 WHERE id=$1`, [r.id, p.userId, now, material]);
    } else await q.query(`UPDATE energy_report_revisions SET state='changes_requested', reviewed_by=$2, reviewed_at=$3 WHERE id=$1`, [r.id, p.userId, now]);
    await event(q, r.id as string, r.tenant_id as string, req.decision, p.userId, req.note ?? null);
    return req.decision;
  }, req.decision === 'approved'); });
  app.post('/v1/energy/report-revisions/:id/issue', (c) => change(c, c.req.param('id'), 'issue', async (q, r, p, s, who) => {
    need(r, ['approved'], 'only an approved revision is issued');
    const snap = r.snapshot as Snapshot;
    // C963-04: the running renderer must reproduce exactly the engineering content that was approved.
    if (!r.approved_rendering_sha256 || materialDigest(snap, r, s.record_kind === 'synthetic') !== r.approved_rendering_sha256) {
      throw new ApiError('conflict', 'the report presentation has changed since approval (for example after an application update); withdraw this revision and start a corrected revision for review');
    }
    const now = deps.now().toISOString();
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
  }, true));
  // RC-03: `reason` is internal (report staff only). `customerNotice` is optional text written FOR the customer; it is
  // shown to customer viewers with financial visibility, never to restricted viewers.
  const Reason = z.object({ reason: z.string().trim().min(10).max(2000), customerNotice: z.string().trim().min(10).max(1000).optional() }).strict();
  const addNotice = (q: Queryable, revisionId: string, tenantId: string, kind: 'withdrawal' | 'correction', text: string | undefined, userId: string) =>
    text ? q.query('INSERT INTO energy_report_notices (id, revision_id, tenant_id, kind, body, created_by) VALUES ($1,$2,$3,$4,$5,$6)', [newId('rnt'), revisionId, tenantId, kind, text, userId]) : Promise.resolve();
  app.post('/v1/energy/report-revisions/:id/withdraw', async (c) => { requireAuth(c); const req = await body(c, Reason); return change(c, c.req.param('id'), 'issue', async (q, r, p) => {
    need(r, ['draft', 'changes_requested', 'approved', 'issued'], 'this revision cannot be withdrawn');
    await q.query(`UPDATE energy_report_revisions SET state='withdrawn', withdrawn_by=$2, withdrawn_at=$3, withdrawn_reason=$4 WHERE id=$1`, [r.id, p.userId, deps.now().toISOString(), req.reason]);
    await event(q, r.id as string, r.tenant_id as string, 'withdrawn', p.userId, req.reason);
    await addNotice(q, r.id as string, r.tenant_id as string, 'withdrawal', req.customerNotice, p.userId);
    return 'withdrawn';
  }); });

  // A correction: a new revision from current data; the issued revision stays issued (and acknowledged) until the new
  // one is issued, which supersedes it.
  app.post('/v1/energy/reports/:rid/revisions', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Reason);
    const e = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_reports WHERE id=$1', [c.req.param('rid')]))).rows[0];
    const s = e ? await site(e.energy_site_id as string) : undefined;
    const au = s ? reportAuthority(p, s) : null;
    if (!e || !s || !au?.view) throw notFound('report');
    if (!au.issue || !au.prepare) throw new ApiError('forbidden', 'a corrected revision needs report issue and preparation authority on this facility');
    const snap = await snapshotFor(deps, e);
    const vid = await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      await lockReport(q, e.id as string);
      const revs = (await q.query<Row>('SELECT revision, state FROM energy_report_revisions WHERE report_id=$1 ORDER BY revision', [e.id])).rows;
      if (revs.some((v) => ['draft', 'in_review', 'changes_requested', 'approved'].includes(v.state as string))) throw new ApiError('conflict', 'a revision of this report is already in preparation');
      if (!revs.some((v) => ['issued', 'withdrawn', 'superseded'].includes(v.state as string))) throw new ApiError('conflict', 'nothing to revise yet');
      const id = await insertRevision(deps, q, { reportId: e.id as string, tenantId: s.tenant_id as string, revision: Math.max(...revs.map((v) => Number(v.revision))) + 1, snapshot: snap, userId: p.userId, reason: req.reason });
      await addNotice(q, id, s.tenant_id as string, 'correction', req.customerNotice, p.userId);
      // RC-03: the internal reason is not copied into the audit log (a customer administrator can read the log).
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.report.revision_started', category: 'energy', targetType: 'energy_report', targetId: e.id as string, detail: { revisionId: id, customerNotice: !!req.customerNotice } });
      return id;
    }));
    return c.json({ id: vid, reportId: e.id }, 201);
  });

  /** The evidence itself is damaged: nobody gets a replacement for it, and somebody who looks after the system is told. */
  const broken = (r: Row, what: string) => { deps.alerts.alert(`energy.report_document.${r.id as string}`, `Report ${r.reference as string} revision ${Number(r.revision)}: ${what}`, { revision: r.id as string }); return new ApiError('internal', what); };
  const DocQ = z.object({ format: z.enum(['html', 'csv']).default('html') });
  app.get('/v1/energy/report-revisions/:id/document', async (c) => {
    const p = requireAuth(c);
    const { format } = queryParams(c, DocQ);
    const { r, s, au } = await loadRevision(p, c.req.param('id'));
    const variant = au.money ? 'full' : 'restricted';
    let content: string; let digest: string;
    const art = (await deps.db.sys((q) => q.query<Row>('SELECT content, sha256 FROM energy_report_artifacts WHERE revision_id=$1 AND variant=$2 AND format=$3', [r.id, variant, format]))).rows[0];
    if (art) {
      // Issued (or later superseded / withdrawn after issue): the stored artifact, verified against its digest.
      if (sha256(art.content as string) !== art.sha256) throw broken(r, 'the stored report failed its integrity check');
      content = art.content as string; digest = art.sha256 as string;
    } else if (r.issued_at) {
      // The database issues nothing without its four documents (0064), so one that is not there was lost. Writing it anew would look like the original,
      // with today's status and wording, and nobody would notice the loss (Stage 5, found by the examination of the recovery rehearsal).
      throw broken(r, 'the document of this issued report is missing in the storage; it is not made again, because it would not be the one that was issued');
    } else {
      const ctl = control(await peopleOf(r), r, s, {}, !au.money);
      content = render(au.money ? (r.snapshot as Snapshot) : restrictSnapshot(r.snapshot as Snapshot), ctl, format); digest = sha256(content);
    }
    await deps.db.sys((q) => audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.revision_${format}`, category: 'data_access', targetType: 'energy_report_revision', targetId: r.id as string, detail: { variant, state: r.state } }));
    const fname = `${r.reference}-rev${r.revision}${art ? '' : `-${r.state}`}`;
    const headers: Record<string, string> = { 'x-report-artifact-sha256': digest, 'x-report-content-sha256': (au.money ? r.content_sha256 : r.content_sha256_restricted) as string, 'x-report-variant': variant,
      'x-report-state': r.state as string, 'x-report-stored': art ? 'yes' : 'no', 'cache-control': 'no-store' };
    // Reviewers approve exactly what they opened: the material digest of this rendering (staff only; C963-04).
    if (au.staff && r.state === 'in_review') headers['x-report-material-sha256'] = materialDigest(r.snapshot as Snapshot, r, s.record_kind === 'synthetic');
    if (format === 'csv') return c.body(content, 200, { ...headers, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${fname}.csv"` });
    return c.body(content, 200, { ...headers, 'content-type': 'text/html; charset=utf-8', 'content-disposition': `inline; filename="${fname}.html"`, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" });
  });

  // C963-07: the acknowledgement names the stored document the customer opened (format and its SHA-256, from the
  // x-report-artifact-sha256 header); one decision per person per revision. It is not engineering approval.
  // C.9R RC-04: the CURRENT status of one revision and of the original document stored for it. The stored artifact is
  // never rewritten when a revision is later withdrawn or superseded; this answer travels beside it. A copy downloaded
  // earlier cannot be changed remotely: whoever holds one checks it here (signed in, same visibility rules; no public
  // verification service exists).
  app.get('/v1/energy/report-revisions/:id/status', async (c) => {
    const p = requireAuth(c);
    const { r, au } = await loadRevision(p, c.req.param('id'));
    const { all, arts, notices } = await deps.db.sys(async (q) => ({
      all: (await q.query<Row>('SELECT id, report_id, revision, state, issued_at, superseded_at, withdrawn_at FROM energy_report_revisions WHERE report_id=$1 ORDER BY revision', [r.report_id])).rows.filter(visibleTo(au)),
      arts: (await q.query<Row>('SELECT format, sha256 FROM energy_report_artifacts WHERE revision_id=$1 AND variant=$2 ORDER BY format', [r.id, au.money ? 'full' : 'restricted'])).rows,
      notices: (await q.query<Row>('SELECT * FROM energy_report_notices WHERE revision_id=$1 ORDER BY created_at, id', [r.id])).rows,
    }));
    const current = all.find((v) => v.state === 'issued');
    const me = { ...r, report_id: r.report_id };
    return c.json({
      revisionId: r.id, reference: r.reference, revision: Number(r.revision), state: r.state, issuedAt: iso(r.issued_at), supersededAt: iso(r.superseded_at), withdrawnAt: iso(r.withdrawn_at),
      currentIssuedRevisionId: (current?.id as string | undefined) ?? null, currentIssuedRevision: current ? Number(current.revision) : null,
      reliable: r.state === 'issued',
      statusNotice: statusNotice(me, all) ?? (r.state === 'issued' ? 'Issued and current.' : 'Not issued: a working revision, not a report to rely on.'),
      customerNotices: au.staff || au.money ? notices.map((x) => ({ kind: x.kind as string, body: x.body as string, at: iso(x.created_at) })) : [],
      variant: au.money ? 'full' : 'restricted',
      originalArtifacts: arts.map((a) => ({ format: a.format as string, sha256: a.sha256 as string })),
      checkedAt: deps.now().toISOString(),
      note: 'The original issued file is never modified. A copy downloaded earlier cannot be changed remotely; compare its SHA-256 with originalArtifacts and rely only on the current issued revision.',
    });
  });

  const Ack = z.object({ status: z.enum(['accepted', 'disputed']), note: z.string().trim().max(2000).optional(),
    format: z.enum(['html', 'csv']), artifactSha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
  app.post('/v1/energy/report-revisions/:id/acknowledgements', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Ack);
    const { r, s, au } = await loadRevision(p, c.req.param('id'));
    if (!au.acknowledge) throw new ApiError('forbidden', "acknowledgement is made by the customer's representative (asset owner or site owner)");
    if (r.state !== 'issued') throw new ApiError('conflict', r.state === 'superseded' ? 'this revision has been replaced; open the current revision' : r.state === 'withdrawn' ? 'this revision has been withdrawn' : 'only the current issued revision can be acknowledged');
    if (req.status === 'disputed' && !req.note) throw new ApiError('unprocessable', 'say what is disputed');
    const variant = au.money ? 'full' : 'restricted';
    const id = newId('rack');
    await guarded(() => deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO report_acknowledgements (id, tenant_id, energy_site_id, kind, period_from, period_to, status, note, report_sha256, acknowledged_by, acknowledged_at, revision_id, variant, artifact_format, artifact_sha256)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [id, s.tenant_id, s.id, r.kind, dateOnly(r.period_from), dateOnly(r.period_to), req.status, req.note ?? null, au.money ? r.content_sha256 : r.content_sha256_restricted, p.userId, deps.now().toISOString(), r.id, variant, req.format, req.artifactSha256]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `energy.report.${req.status}`, category: 'energy', targetType: 'energy_report_revision', targetId: r.id as string, detail: { reference: r.reference, revision: r.revision, variant, format: req.format } });
    }), 'you have already recorded a decision on this revision');
    if (req.status === 'disputed') deps.alerts.alert(`energy.report_disputed.${id}`, `Customer disputed report ${r.reference} revision ${r.revision}`, { site: s.id as string, ack: id });
    return c.json({ id, status: req.status, revisionId: r.id, variant, format: req.format, note: req.status === 'accepted'
      ? `Accepted: your explicit decision is recorded against revision ${r.revision} (${req.format.toUpperCase()}, ${variant} version) exactly as stored. It does not show that the document was read in full, and it is not an engineering approval.`
      : `Dispute recorded against revision ${r.revision} exactly as stored. It does not show that the document was read in full. The issued revision is kept; a corrected revision can be prepared and issued.` }, 201);
  });
}
