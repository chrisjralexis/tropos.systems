// C.9.4.4: commissioning checklist and operational acceptance for an Energy facility.
//
// The checklist follows the categories of IEC 62446-1 (grid-connected PV: documentation, commissioning tests and
// inspection). The edition and the pass criteria are the commissioning engineer's to confirm; Tropos records results,
// it does not judge electrical measurements. Rules:
//  • A preparer (energy.write or workorders.write on the site) keeps one open record per facility (draft → submitted).
//  • Submitting needs a result for every item (pass, fail or not applicable): "not tested" cannot be submitted.
//  • Acceptance needs no failed item, an operational-acceptance date, and a DIFFERENT person: the facility's owner
//    representative, its energy manager or the organisation administrator. Rejection records the reason.
//  • Acceptance sets the facility's commissioning date only if none is recorded; an existing date is never moved.
//  • Evidence documents must belong to the same facility, never be rejected or deleted, and be stored (scanned) at
//    submission and acceptance (C.9.6 §15.3; database trigger 0060 is the backstop for every writer).
//  • Every state change locks the facility row first, then the record (one lock order, so the record workflow, the
//    legacy attestation and corrections cannot produce conflicting outcomes; C.9.6 §15.4).
//  • A legacy attestation is confirmed by a second acceptor before it sets a date; a recorded date is cleared only by
//    an approved two-person correction and is never moved (C.9.6 §15.1–15.2). Every step is audited; nothing is deleted.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import { siteAllowed, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { DEFAULT_TIMEZONE, localDate } from '@tropos/shared';

type Row = Record<string, unknown>;
export const STANDARD_REFERENCE = 'Structured on IEC 62446-1 (grid-connected PV systems: documentation, commissioning tests and inspection). Edition and pass criteria to be confirmed by the commissioning engineer.';
export const COMMISSIONING_ITEMS = [
  { key: 'documentation', label: 'System documentation, datasheets and single-line diagram' },
  { key: 'visual_inspection', label: 'Visual inspection of the mechanical and electrical installation' },
  { key: 'earthing_bonding', label: 'Continuity of protective earthing and equipotential bonding' },
  { key: 'polarity', label: 'Polarity of every DC string' },
  { key: 'string_voc', label: 'String open-circuit voltage within the expected range' },
  { key: 'string_current', label: 'String short-circuit or operating current within the expected range' },
  { key: 'insulation_resistance', label: 'DC insulation resistance' },
  { key: 'inverter_function', label: 'Inverter start-up, shutdown and grid-protection settings (as required by the utility)' },
  { key: 'battery_safety', label: 'Battery installation, protection and manufacturer commissioning (where a battery is installed)' },
  { key: 'labelling', label: 'Labels, warning signs and isolation points' },
  { key: 'monitoring', label: 'Monitoring connected and first data received in Tropos' },
  { key: 'handover', label: 'As-built documents and operating instructions handed to the owner' },
] as const;
const KEYS = COMMISSIONING_ITEMS.map((i) => i.key) as [string, ...string[]];
const Item = z.object({ key: z.enum(KEYS), result: z.enum(['pass', 'fail', 'not_applicable', 'not_tested']), note: z.string().max(1000).optional(), evidenceDocumentId: z.string().max(64).optional() }).strict();
export const Save = z.object({ items: z.array(Item).min(1).max(COMMISSIONING_ITEMS.length) }).strict();
const Decision = z.object({ decision: z.enum(['accepted', 'rejected']), note: z.string().max(2000).optional(), operationalAcceptanceDate: z.iso.date().optional() }).strict();
export const ACCEPTOR_ROLES = new Set(['energy_owner', 'energy_manager', 'org_admin']);

type ItemOut = { key: string; label: string; result: string; note: string | null; evidenceDocumentId: string | null };
export const merged = (stored: unknown): ItemOut[] => {
  const s = (Array.isArray(stored) ? stored : []) as ItemOut[];
  return COMMISSIONING_ITEMS.map((t) => { const x = s.find((i) => i.key === t.key); return { key: t.key, label: t.label, result: x?.result ?? 'not_tested', note: x?.note ?? null, evidenceDocumentId: x?.evidenceDocumentId ?? null }; });
};
const dto = (r: Row) => {
  const items = merged(r.checklist);
  return {
    id: r.id as string, siteId: r.energy_site_id as string, status: r.status as string, items, standardReference: r.standard_reference as string,
    summary: { pass: items.filter((i) => i.result === 'pass').length, fail: items.filter((i) => i.result === 'fail').length, notApplicable: items.filter((i) => i.result === 'not_applicable').length, notTested: items.filter((i) => i.result === 'not_tested').length },
    preparedBy: r.prepared_by as string, preparedAt: iso(r.prepared_at), submittedAt: iso(r.submitted_at),
    decidedBy: (r.decided_by as string | null) ?? null, decidedAt: iso(r.decided_at), decisionNote: (r.decision_note as string | null) ?? null,
    operationalAcceptanceDate: r.operational_acceptance_date ? String(r.operational_acceptance_date instanceof Date ? (r.operational_acceptance_date as Date).toISOString() : r.operational_acceptance_date).slice(0, 10) : null,
  };
};

export type Q = { query: <T>(sql: string, args?: unknown[]) => Promise<{ rows: T[] }> };
// The 0060 triggers raise 23514 with a precise message; surface it as a client error instead of a 500.
export const guarded = async <T>(fn: () => Promise<T>): Promise<T> => {
  try { return await fn(); } catch (e) {
    if ((e as { code?: string }).code === '23514') throw new ApiError('unprocessable', String((e as Error).message).replace(/^error:\s*/i, ''));
    throw e;
  }
};
export const lockSite = async (q: Q, id: string) => (await q.query<Row>('SELECT id, tenant_id, created_at, commissioned_on::text AS commissioned_on, commissioning_basis, target_commissioning_on::text AS target_commissioning_on, registered_as_planned FROM energy_sites WHERE id=$1 FOR UPDATE', [id])).rows[0]!;
export const evidenceRefs = (items: { evidenceDocumentId?: string | null }[]) => [...new Set(items.map((i) => i.evidenceDocumentId).filter(Boolean) as string[])];
// final=false (draft): awaiting scan is allowed; final=true (submit/accept): stored and clean (or unscanned dev profile).
export const evidenceProblems = async (q: Q, tenantId: string, siteId: string, refs: string[], final: boolean, allowUnscanned = false) => {
  if (!refs.length) return [];
  const docs = (await q.query<Row>('SELECT id, tenant_id, owner_type, owner_id, state, scan_status, deleted_at FROM documents WHERE id = ANY($1)', [refs])).rows;
  const out: string[] = [];
  for (const ref of refs) {
    const d = docs.find((x) => x.id === ref);
    if (!d || d.tenant_id !== tenantId || d.owner_type !== 'energy_site' || d.owner_id !== siteId) out.push(`${ref} is not a document of this facility`);
    else if (d.deleted_at) out.push(`${ref} was deleted`);
    else if (d.state === 'rejected' || d.scan_status === 'infected') out.push(`${ref} was rejected by the malware scan`);
    else if (final && d.state !== 'stored') out.push(`${ref} is not available yet (${d.state}, scan ${d.scan_status})`);
    else if (final && d.scan_status === 'not_scanned' && !allowUnscanned) out.push(`${ref} was never malware-scanned; only scanned documents can be final evidence here`);
    else if (final && !['clean', 'not_scanned'].includes(d.scan_status as string)) out.push(`${ref} has not passed the malware scan (${d.scan_status})`);
  }
  return out;
};
const legacyDto = (l: Row | undefined) => l ? {
  id: l.id as string, status: l.status as string, inServiceOn: String(l.in_service_on).slice(0, 10), statement: l.statement as string, evidenceDocumentId: (l.evidence_document_id as string | null) ?? null,
  evidenceLevel: l.evidence_level as string, attestedBy: l.attested_by as string, attestedAt: iso(l.attested_at), confirmedBy: (l.confirmed_by as string | null) ?? null,
  confirmedAt: iso(l.confirmed_at), decisionNote: (l.decision_note as string | null) ?? null, singlePersonPre0060: !!l.single_person_pre_0060,
} : null;
const correctionDto = (k: Row) => ({
  id: k.id as string, kind: k.kind as string, status: k.status as string, fromCommissionedOn: String(k.from_commissioned_on).slice(0, 10), fromBasis: k.from_basis as string,
  reason: k.reason as string, requestedBy: k.requested_by as string, requestedAt: iso(k.requested_at), decidedBy: (k.decided_by as string | null) ?? null,
  decidedAt: iso(k.decided_at), decisionNote: (k.decision_note as string | null) ?? null,
});

export function registerEnergyCommissioning(app: Hono<Env>, deps: Deps) {
  // C.9.6.1 (C961-03): documents that were never scanned count as final evidence only in a development or test
  // profile that runs without a scanner. The database enforces the same rule; this transaction-local setting is the
  // only way to relax it, and staging and production never set it.
  const allowUnscanned = ['development', 'test'].includes(deps.cfg.TROPOS_ENV) && deps.scanner.kind === 'none';
  const evidenceMode = async (q: Q) => { if (allowUnscanned) await q.query(`SELECT set_config('tropos.allow_unscanned_evidence', 'on', true)`); };
  const ctx = (tenantId: string, p: Principal) => ({ tenantIds: [tenantId], userId: p.userId });
  const siteOf = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, timezone, commissioned_on::text AS commissioned_on, target_commissioning_on::text AS target_commissioning_on, commissioning_basis FROM energy_sites WHERE id=$1', [id]))).rows[0];
  const canDecide = (p: Principal, s: Row) => p.memberships.some((m) => m.tenantId === s.tenant_id && ACCEPTOR_ROLES.has(m.role));
  const canPrepare = (p: Principal, s: Row) => siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string) || siteAllowed(p, 'workorders.write', s.tenant_id as string, s.id as string);

  const LEGACY_COLS = 'id, status, in_service_on::text AS in_service_on, statement, evidence_document_id, evidence_level, attested_by, attested_at, confirmed_by, confirmed_at, decision_note, single_person_pre_0060';
  const CORR_COLS = 'id, kind, status, from_commissioned_on::text AS from_commissioned_on, from_basis, reason, requested_by, requested_at, decided_by, decided_at, decision_note';

  app.get('/v1/energy/sites/:id/commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    const { rows, legacy, corrections, docs } = await deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      const rows = (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE energy_site_id=$1 ORDER BY prepared_at DESC', [s.id])).rows;
      const legacy = (await q.query<Row>(`SELECT ${LEGACY_COLS} FROM energy_legacy_commissioning WHERE energy_site_id=$1 ORDER BY attested_at DESC`, [s.id])).rows;
      const corrections = (await q.query<Row>(`SELECT ${CORR_COLS} FROM energy_commissioning_corrections WHERE energy_site_id=$1 ORDER BY requested_at DESC`, [s.id])).rows;
      const refs = [...new Set([...rows.flatMap((r) => evidenceRefs(merged(r.checklist))), ...legacy.map((l) => l.evidence_document_id as string).filter(Boolean)])];
      const docs = refs.length ? (await q.query<Row>(`SELECT id, filename, state, scan_status, deleted_at FROM documents WHERE id = ANY($1) AND owner_type='energy_site' AND owner_id=$2`, [refs, s.id])).rows : [];
      return { rows, legacy, corrections, docs };
    });
    const live = legacy.find((l) => l.status !== 'rejected');
    return c.json({ siteId: s.id, commissionedOn: (s.commissioned_on as string | null) ?? null, targetCommissioningOn: (s.target_commissioning_on as string | null) ?? null,
      commissioningBasis: (s.commissioning_basis as string | null) ?? null,
      legacy: legacyDto(live), legacyHistory: legacy.map(legacyDto),
      corrections: corrections.map(correctionDto),
      // Evidence status per referenced document (C.9.6 §15.3): the UI shows "awaiting scan" and blocks submission.
      evidence: Object.fromEntries(docs.map((d) => [d.id as string, { filename: (d.filename as string | null) ?? null, state: d.state as string, scanStatus: d.scan_status as string, deleted: !!d.deleted_at,
        eligibleForSubmission: !d.deleted_at && d.state === 'stored' && ['clean', 'not_scanned'].includes(d.scan_status as string) }])),
      template: COMMISSIONING_ITEMS, standardReference: STANDARD_REFERENCE, canPrepare: canPrepare(p, s), canDecide: canDecide(p, s), userId: p.userId, data: rows.map(dto) });
  });

  // C.9.5 F1 / C.9.6 §15.2: a facility commissioned before Tropos is recorded by attestation, never by a fabricated
  // checklist. An acceptor role attests; a DIFFERENT acceptor confirms before the date is set. Refused for a facility
  // registered as planned (target date), for an in-service date on or after its registration, and while a
  // commissioning record is open or accepted. evidence_level distinguishes records on file from statement-only.
  const Legacy = z.object({ inServiceOn: z.iso.date(), statement: z.string().trim().min(20).max(2000), evidenceDocumentId: z.string().max(80).optional() }).strict();
  app.post('/v1/energy/sites/:id/legacy-commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!canDecide(p, s)) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator attests a legacy commissioning date');
    const req = await body(c, Legacy);
    if (req.inServiceOn > localDate(deps.now(), String(s.timezone ?? DEFAULT_TIMEZONE))) throw new ApiError('bad_request', 'the in-service date cannot be in the future');
    const out = await guarded(() => deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      const cur = await lockSite(q, s.id as string);
      if (cur.commissioned_on) throw new ApiError('conflict', 'this facility already has a commissioning date; it is never moved');
      if (cur.target_commissioning_on || cur.registered_as_planned) throw new ApiError('conflict', 'this facility was registered as planned (it has a target date); a new installation is commissioned through a commissioning record');
      const registered = localDate(new Date(cur.created_at as string), String(s.timezone ?? DEFAULT_TIMEZONE));
      if (req.inServiceOn >= registered) throw new ApiError('unprocessable', `the in-service date must precede the facility's registration in Tropos (${registered}); later installations use a commissioning record`);
      if ((await q.query<Row>(`SELECT 1 FROM energy_commissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted','accepted')`, [s.id])).rows[0]) {
        throw new ApiError('conflict', 'this facility has a commissioning record in progress or accepted; use that workflow');
      }
      if ((await q.query<Row>(`SELECT 1 FROM energy_legacy_commissioning WHERE energy_site_id=$1 AND status IN ('pending','confirmed')`, [s.id])).rows[0]) {
        throw new ApiError('conflict', 'a legacy attestation for this facility is already pending or confirmed');
      }
      if (req.evidenceDocumentId) {
        const bad = await evidenceProblems(q, s.tenant_id as string, s.id as string, [req.evidenceDocumentId], true, allowUnscanned);
        if (bad.length) throw new ApiError('unprocessable', `evidence: ${bad.join('; ')}`);
      }
      const id = newId('elc');
      const at = deps.now().toISOString();
      const level = req.evidenceDocumentId ? 'records_on_file' : 'incomplete';
      await q.query(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, evidence_document_id, evidence_level, attested_by, attested_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, s.tenant_id, s.id, req.inServiceOn, req.statement, req.evidenceDocumentId ?? null, level, p.userId, at]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.legacy_attested', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
        detail: { attestationId: id, inServiceOn: req.inServiceOn, evidenceDocumentId: req.evidenceDocumentId ?? null, evidenceLevel: level, status: 'pending' } });
      return { id, at, level };
    }));
    return c.json({ id: out.id, siteId: s.id, inServiceOn: req.inServiceOn, status: 'pending', evidenceLevel: out.level, attestedAt: out.at,
      note: 'Attestation recorded and awaiting confirmation by a second person (owner representative, energy manager or organisation administrator). No date is set until it is confirmed; no commissioning checklist is created.' }, 201);
  });

  const LegacyDecision = z.object({ decision: z.enum(['confirmed', 'rejected']), note: z.string().trim().max(2000).optional() }).strict();
  app.post('/v1/energy/legacy-commissioning/:id/decision', async (c) => {
    const p = requireAuth(c);
    const l0 = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, energy_site_id FROM energy_legacy_commissioning WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!l0 || !siteAllowed(p, 'energy.read', l0.tenant_id as string, l0.energy_site_id as string)) throw notFound('legacy attestation');
    const s = { id: l0.energy_site_id, tenant_id: l0.tenant_id } as Row;
    if (!canDecide(p, s)) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator confirms a legacy attestation');
    const d = await body(c, LegacyDecision);
    if (d.decision === 'rejected' && (!d.note || d.note.length < 5)) throw new ApiError('bad_request', 'a rejection needs the reason (note)');
    const out = await guarded(() => deps.db.tx(ctx(l0.tenant_id as string, p), async (q) => {
      const site = await lockSite(q, l0.energy_site_id as string);
      await evidenceMode(q);
      const l = (await q.query<Row>(`SELECT ${LEGACY_COLS} FROM energy_legacy_commissioning WHERE id=$1 FOR UPDATE`, [l0.id])).rows[0]!;
      if (l.status !== 'pending') throw new ApiError('conflict', `this attestation is ${l.status}; only a pending attestation can be decided`);
      if (l.attested_by === p.userId) throw new ApiError('forbidden', 'the person who attested cannot confirm or reject their own attestation');
      const at = deps.now().toISOString();
      if (d.decision === 'confirmed') {
        if (site.commissioned_on) throw new ApiError('conflict', 'this facility already has a commissioning date; it is never moved');
        // C961-02: eligibility is re-checked at confirmation, not only when the attestation was filed.
        if (site.registered_as_planned || site.target_commissioning_on) throw new ApiError('conflict', 'this facility has since been recorded as a planned installation; the attestation can only be rejected');
        if (l.evidence_document_id) {
          const bad = await evidenceProblems(q, l0.tenant_id as string, l0.energy_site_id as string, [l.evidence_document_id as string], true, allowUnscanned);
          if (bad.length) throw new ApiError('unprocessable', `evidence: ${bad.join('; ')}`);
        }
      }
      await q.query(`UPDATE energy_legacy_commissioning SET status=$2, confirmed_by=$3, confirmed_at=$4, decision_note=$5 WHERE id=$1`, [l.id, d.decision, p.userId, at, d.note ?? null]);
      if (d.decision === 'confirmed') await q.query(`UPDATE energy_sites SET commissioned_on=$2, commissioning_basis='legacy_attested' WHERE id=$1`, [l0.energy_site_id, l.in_service_on]);
      await audit(q, c, { tenantId: l0.tenant_id as string, action: `energy.commissioning.legacy_${d.decision}`, category: 'energy', targetType: 'energy_site', targetId: l0.energy_site_id as string,
        detail: { attestationId: l.id, inServiceOn: l.in_service_on, evidenceLevel: l.evidence_level } });
      return (await q.query<Row>(`SELECT ${LEGACY_COLS} FROM energy_legacy_commissioning WHERE id=$1`, [l.id])).rows[0];
    }));
    return c.json({ ...legacyDto(out), siteId: l0.energy_site_id,
      note: d.decision === 'confirmed' ? 'Confirmed. The facility is recorded as in service from the attested date (basis: legacy attestation).' : 'Rejected. No date was set; a corrected attestation can be submitted.' });
  });

  // C.9.6 §15.1: a recorded commissioning date is cleared only by a two-person correction (it is never moved: clear,
  // then re-commission through a record or attestation). Request and decision are acceptor roles; the decider differs.
  const CorrectionIn = z.object({ reason: z.string().trim().min(20).max(2000) }).strict();
  app.post('/v1/energy/sites/:id/commissioning-corrections', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!canDecide(p, s)) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator requests a commissioning correction');
    const req = await body(c, CorrectionIn);
    const out = await guarded(() => deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      const cur = await lockSite(q, s.id as string);
      if (!cur.commissioned_on) throw new ApiError('conflict', 'this facility has no commissioning date to correct');
      if ((await q.query<Row>(`SELECT 1 FROM energy_commissioning_corrections WHERE energy_site_id=$1 AND status='requested'`, [s.id])).rows[0]) throw new ApiError('conflict', 'a correction for this facility is already awaiting a decision');
      const id = newId('ecc');
      await q.query(`INSERT INTO energy_commissioning_corrections (id, tenant_id, energy_site_id, kind, from_commissioned_on, from_basis, reason, status, requested_by, requested_at) VALUES ($1,$2,$3,'clear_commissioning_date',$4,$5,$6,'requested',$7,$8)`,
        [id, s.tenant_id, s.id, cur.commissioned_on, cur.commissioning_basis, req.reason, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.correction_requested', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
        detail: { correctionId: id, fromCommissionedOn: cur.commissioned_on, fromBasis: cur.commissioning_basis } });
      return (await q.query<Row>(`SELECT ${CORR_COLS} FROM energy_commissioning_corrections WHERE id=$1`, [id])).rows[0]!;
    }));
    return c.json(correctionDto(out), 201);
  });

  const CorrectionDecision = z.object({ decision: z.enum(['applied', 'rejected']), note: z.string().trim().max(2000).optional() }).strict();
  app.post('/v1/energy/commissioning-corrections/:id/decision', async (c) => {
    const p = requireAuth(c);
    const k0 = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, energy_site_id FROM energy_commissioning_corrections WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!k0 || !siteAllowed(p, 'energy.read', k0.tenant_id as string, k0.energy_site_id as string)) throw notFound('commissioning correction');
    if (!canDecide(p, { id: k0.energy_site_id, tenant_id: k0.tenant_id })) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator decides a correction');
    const d = await body(c, CorrectionDecision);
    if (!d.note || d.note.length < 5) throw new ApiError('bad_request', 'a correction decision needs a note');
    const out = await guarded(() => deps.db.tx(ctx(k0.tenant_id as string, p), async (q) => {
      const cur = await lockSite(q, k0.energy_site_id as string);
      const k = (await q.query<Row>(`SELECT ${CORR_COLS} FROM energy_commissioning_corrections WHERE id=$1 FOR UPDATE`, [k0.id])).rows[0]!;
      if (k.status !== 'requested') throw new ApiError('conflict', `this correction is ${k.status}`);
      if (k.requested_by === p.userId) throw new ApiError('forbidden', 'the person who requested the correction cannot decide it');
      if (d.decision === 'applied' && (cur.commissioned_on !== k.from_commissioned_on || cur.commissioning_basis !== k.from_basis)) {
        throw new ApiError('conflict', 'the facility\'s commissioning date changed after this correction was requested');
      }
      await q.query(`UPDATE energy_commissioning_corrections SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5, applied_txid=CASE WHEN $2='applied' THEN txid_current() ELSE NULL END WHERE id=$1`,
        [k.id, d.decision, p.userId, deps.now().toISOString(), d.note]);
      if (d.decision === 'applied') await q.query(`UPDATE energy_sites SET commissioned_on=NULL, commissioning_basis=NULL WHERE id=$1`, [k0.energy_site_id]);
      // C962-05: the attestation behind a cleared legacy-attested date is superseded (kept, linked to this correction),
      // so the facility can be attested again or commissioned through a record.
      if (d.decision === 'applied' && k.from_basis === 'legacy_attested') {
        await q.query(`UPDATE energy_legacy_commissioning SET status='superseded', superseded_by_correction=$2, superseded_at=$3 WHERE energy_site_id=$1 AND status='confirmed'`, [k0.energy_site_id, k.id, deps.now().toISOString()]);
      }
      await audit(q, c, { tenantId: k0.tenant_id as string, action: `energy.commissioning.correction_${d.decision}`, category: 'energy', targetType: 'energy_site', targetId: k0.energy_site_id as string,
        detail: { correctionId: k.id, fromCommissionedOn: k.from_commissioned_on, fromBasis: k.from_basis } });
      return (await q.query<Row>(`SELECT ${CORR_COLS} FROM energy_commissioning_corrections WHERE id=$1`, [k.id])).rows[0]!;
    }));
    return c.json({ ...correctionDto(out), siteId: k0.energy_site_id,
      note: d.decision === 'applied' ? 'Applied. The commissioning date was cleared; the facility returns to its pre-commissioning status and keeps its full history.' : 'Rejected. The commissioning date is unchanged.' });
  });

  app.post('/v1/energy/sites/:id/commissioning', async (c) => {
    const p = requireAuth(c);
    const s = await siteOf(c.req.param('id'));
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!canPrepare(p, s)) throw new ApiError('forbidden', 'energy.write or workorders.write on this facility is required to prepare a commissioning record');
    const req = await body(c, Save);
    if (new Set(req.items.map((i) => i.key)).size !== req.items.length) throw new ApiError('bad_request', 'each checklist item may appear once');
    const out = await guarded(() => deps.db.tx(ctx(s.tenant_id as string, p), async (q) => {
      await lockSite(q, s.id as string);
      const bad = await evidenceProblems(q, s.tenant_id as string, s.id as string, evidenceRefs(req.items), false);
      if (bad.length) throw new ApiError('unprocessable', `evidence must be a live document of this facility: ${bad.join('; ')}`);
      if ((await q.query<Row>(`SELECT 1 FROM energy_legacy_commissioning WHERE energy_site_id=$1 AND status='pending'`, [s.id])).rows[0]) {
        throw new ApiError('conflict', 'a legacy attestation for this facility is awaiting confirmation; decide it first');
      }
      const open = (await q.query<Row>(`SELECT * FROM energy_commissioning_records WHERE energy_site_id=$1 AND status IN ('draft','submitted') FOR UPDATE`, [s.id])).rows[0];
      if (open && open.status === 'submitted') throw new ApiError('conflict', 'a submitted record is awaiting acceptance; it cannot be edited (reject it to revise)');
      if (open && open.prepared_by !== p.userId) throw new ApiError('conflict', 'another person is preparing the open record for this facility');
      const items = merged([...(open ? merged(open.checklist) : []).filter((x) => !req.items.some((i) => i.key === x.key)), ...req.items]);
      if (open) {
        await q.query('UPDATE energy_commissioning_records SET checklist=$2 WHERE id=$1', [open.id, JSON.stringify(items)]);
        await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.updated', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
          detail: { recordId: open.id, items: req.items.map((i) => ({ key: i.key, result: i.result, evidenceDocumentId: i.evidenceDocumentId ?? null })) } });
        return (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [open.id])).rows[0]!;
      }
      const id = newId('ecr');
      await q.query(`INSERT INTO energy_commissioning_records (id, tenant_id, energy_site_id, status, checklist, standard_reference, prepared_by, prepared_at) VALUES ($1,$2,$3,'draft',$4,$5,$6,$7)`,
        [id, s.tenant_id, s.id, JSON.stringify(items), STANDARD_REFERENCE, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.commissioning.created', category: 'energy', targetType: 'energy_site', targetId: s.id as string, detail: { recordId: id } });
      return (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [id])).rows[0]!;
    }));
    return c.json(dto(out), 201);
  });

  const recordFor = async (p: Principal, id: string) => {
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1', [id]))).rows[0];
    if (!r || !siteAllowed(p, 'energy.read', r.tenant_id as string, r.energy_site_id as string)) throw notFound('commissioning record');
    return r;
  };

  // Validation runs on the row locked FOR UPDATE (after the facility row) inside the transaction that changes its
  // status, so a concurrent draft save, attestation or decision cannot slip between the check and the transition.
  const lockOpen = async (q: Q, id: string) =>
    (await q.query<Row>('SELECT * FROM energy_commissioning_records WHERE id=$1 FOR UPDATE', [id])).rows[0]!;

  app.post('/v1/energy/commissioning/:id/submit', async (c) => {
    const p = requireAuth(c);
    const r0 = await recordFor(p, c.req.param('id'));
    if (r0.prepared_by !== p.userId) throw new ApiError('forbidden', 'only the person preparing the record can submit it');
    await guarded(() => deps.db.tx(ctx(r0.tenant_id as string, p), async (q) => {
      await lockSite(q, r0.energy_site_id as string);
      await evidenceMode(q);
      const r = await lockOpen(q, r0.id as string);
      if (r.status !== 'draft') throw new ApiError('conflict', `this record is ${r.status}; only a draft can be submitted`);
      const items = merged(r.checklist);
      const untested = items.filter((i) => i.result === 'not_tested').map((i) => i.key);
      if (untested.length) throw new ApiError('unprocessable', `every item needs a result before submission (pass, fail or not applicable): ${untested.join(', ')}`);
      const bad = await evidenceProblems(q, r.tenant_id as string, r.energy_site_id as string, evidenceRefs(items), true, allowUnscanned);
      if (bad.length) throw new ApiError('unprocessable', `evidence is not ready for submission: ${bad.join('; ')}`);
      await q.query(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=$2 WHERE id=$1`, [r.id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: r.tenant_id as string, action: 'energy.commissioning.submitted', category: 'energy', targetType: 'energy_site', targetId: r.energy_site_id as string, detail: { recordId: r.id } });
    }));
    return c.json(dto({ ...(await recordFor(p, r0.id as string)) }));
  });

  app.post('/v1/energy/commissioning/:id/decision', async (c) => {
    const p = requireAuth(c);
    const r = await recordFor(p, c.req.param('id'));
    const d = await body(c, Decision);
    const role = p.memberships.find((m) => m.tenantId === r.tenant_id && ACCEPTOR_ROLES.has(m.role));
    if (!role) throw new ApiError('forbidden', 'the facility owner\'s representative, its energy manager or the organisation administrator decides');
    if (r.prepared_by === p.userId) throw new ApiError('forbidden', 'the person who prepared the record cannot accept or reject it');
    if (d.decision === 'accepted') {
      if (!d.operationalAcceptanceDate) throw new ApiError('bad_request', 'operationalAcceptanceDate is required to accept');
      const zone = (await siteOf(r.energy_site_id as string))?.timezone;
      if (d.operationalAcceptanceDate > localDate(deps.now(), String(zone ?? DEFAULT_TIMEZONE))) throw new ApiError('bad_request', 'the operational-acceptance date cannot be in the future');
    } else if (!d.note || d.note.trim().length < 5) throw new ApiError('bad_request', 'a rejection needs the reason (note)');
    const out = await guarded(() => deps.db.tx(ctx(r.tenant_id as string, p), async (q) => {
      const site = await lockSite(q, r.energy_site_id as string);
      await evidenceMode(q);
      const locked = await lockOpen(q, r.id as string);
      if (locked.status !== 'submitted') throw new ApiError('conflict', `this record is ${locked.status}; only a submitted record can be decided`);
      if (d.decision === 'accepted') {
        const items = merged(locked.checklist);
        if (items.some((i) => i.result === 'fail' || i.result === 'not_tested')) {
          throw new ApiError('unprocessable', 'a record with a failed or untested item cannot be accepted; reject it with the corrective action needed');
        }
        const bad = await evidenceProblems(q, r.tenant_id as string, r.energy_site_id as string, evidenceRefs(items), true, allowUnscanned);
        if (bad.length) throw new ApiError('unprocessable', `evidence changed after submission and is no longer eligible: ${bad.join('; ')}. Reject the record so it can be corrected.`);
      }
      await q.query(`UPDATE energy_commissioning_records SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5, operational_acceptance_date=$6 WHERE id=$1`,
        [r.id, d.decision, p.userId, deps.now().toISOString(), d.note ?? null, d.decision === 'accepted' ? d.operationalAcceptanceDate : null]);
      let setDate = false;
      if (d.decision === 'accepted' && !site.commissioned_on) {
        // Never moves an existing commissioning date; the basis lets the database verify the acceptance (0059).
        setDate = (await q.query(`UPDATE energy_sites SET commissioned_on=$2, commissioning_basis='commissioning_record' WHERE id=$1 AND commissioned_on IS NULL RETURNING id`, [r.energy_site_id, d.operationalAcceptanceDate])).rows.length > 0;
      }
      await audit(q, c, { tenantId: r.tenant_id as string, action: `energy.commissioning.${d.decision}`, category: 'energy', targetType: 'energy_site', targetId: r.energy_site_id as string,
        detail: { recordId: r.id, role: role.role, operationalAcceptanceDate: d.operationalAcceptanceDate ?? null, commissioningDateSet: setDate } });
      return setDate;
    }));
    return c.json({ ...dto(await recordFor(p, r.id as string)), commissioningDateSet: out,
      note: d.decision === 'accepted' ? (out ? 'Accepted. The facility is now operating from the operational-acceptance date.' : 'Accepted. The facility already had a commissioning date; it was not changed.') : 'Rejected. The preparer can open a new record with the corrective actions.' });
  });
}
