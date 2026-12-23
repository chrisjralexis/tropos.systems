// Tropos Transition data access shared by the API and the seed (Phase 6.2): observations, period inputs (no
// double counting between granularities), and release manifests with database-verified hashes.
import { twelveMonthCoverage, computeIndicators, CURRENT_METHODS, deriveAnnual, granularityOf, METHOD_REGISTER_VERSION, TRANSITION_FACTORS, type CoverageDecl, type DataStatus, type Observation } from '@tropos/shared';
import type { Queryable } from '../db/db';

type Row = Record<string, unknown>;
export const OBS_KINDS = ['generation', 'capacity', 'ev'];
const num = (v: unknown) => (v == null ? 0 : Number(v));
const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());

export async function observations(q: Queryable, ids: string[]): Promise<Observation[]> {
  if (!ids.length) return [];
  return (await q.query<Row>('SELECT * FROM transition_observations WHERE dataset_id = ANY($1) ORDER BY id', [ids])).rows
    .map((o) => ({ systemId: (o.system_id as string | null) ?? null, period: o.period_label as string, metric: o.metric as string, technology: o.technology as string,
      value: o.value == null ? null : num(o.value), dataStatus: o.data_status as DataStatus, coverage: (o.coverage as CoverageDecl) ?? 'complete',
      lower: o.lower_bound == null ? null : num(o.lower_bound), upper: o.upper_bound == null ? null : num(o.upper_bound), uncertaintyPct: o.uncertainty_pct == null ? null : num(o.uncertainty_pct),
      confidence: (o.confidence as Observation['confidence']) ?? null, estimationMethod: (o.estimation_method as string) ?? null, sourceReliability: (o.source_reliability as string) ?? null,
      verification: (o.verification as string) ?? null, missingReason: (o.missing_reason as string) ?? null, coveragePct: o.coverage_pct == null ? null : num(o.coverage_pct) }));
}

/** Insert one validated observation (API and seed share this). */
export async function insertObservation(q: Queryable, datasetId: string, jurisdiction: string, o: Observation) {
  await q.query(`INSERT INTO transition_observations (dataset_id,jurisdiction,system_id,period_label,metric,technology,value,data_status,coverage,lower_bound,upper_bound,uncertainty_pct,confidence,estimation_method,source_reliability,verification,missing_reason,coverage_pct,note)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
    [datasetId, jurisdiction, o.systemId, o.period, o.metric, o.technology, o.value, o.dataStatus, o.coverage ?? 'complete', o.lower ?? null, o.upper ?? null, o.uncertaintyPct ?? null,
      o.confidence ?? null, o.estimationMethod ?? null, o.sourceReliability ?? null, o.verification ?? null, o.missingReason ?? null, o.coveragePct ?? null, o.note ?? null]);
}

/**
 * Inputs for ONE period, with no double counting between granularities. A monthly period uses monthly datasets.
 * An annual period uses, per kind, the annual dataset if published; otherwise it derives the year from twelve
 * monthly datasets (flows summed, stocks at December). Annual and monthly data are never added together.
 */
export async function periodInputs(q: Queryable, used: Row[], period: string) {
  const notes: string[] = []; const obs: Observation[] = []; const datasets: Row[] = [];
  for (const kind of OBS_KINDS) {
    const exact = used.filter((d) => d.kind === kind && d.period_label === period);
    if (exact.length) {
      datasets.push(...exact); obs.push(...await observations(q, exact.map((d) => d.id as string)));
      if (granularityOf(period) === 'annual' && used.some((d) => d.kind === kind && (d.period_label as string).startsWith(`${period}-`))) notes.push(`${kind}: the annual dataset is used; monthly datasets for ${period} are not added to it.`);
      continue;
    }
    if (granularityOf(period) === 'annual') {
      const months = used.filter((d) => d.kind === kind && (d.period_label as string).startsWith(`${period}-`));
      if (months.length) { datasets.push(...months); const der = deriveAnnual(await observations(q, months.map((d) => d.id as string)), period); obs.push(...der.rows); notes.push(`${kind}: ${der.notes.join(' ')}`); }
    }
  }
  return { obs, notes, datasets };
}
export const periodsOf = (used: Row[]) => {
  const labels = used.filter((d) => OBS_KINDS.includes(d.kind as string)).map((d) => d.period_label as string);
  return { annual: [...new Set(labels.map((l) => l.slice(0, 4)))].sort(), monthly: [...new Set(labels.filter((l) => l.length === 7))].sort() };
};

const rowsHash = async (q: Queryable, id: string) => (await q.query<Row>('SELECT transition_rows_sha256($1) h', [id])).rows[0]!.h as string;

/**
 * Release manifest (schema tropos.transition.release/2), written in the publication transaction. The database
 * checks it (migration 0030): dataset, period, every input's row hash, and computes the stored SHA-256 itself.
 * Contents: the dataset; every contributing published dataset with its row hash, evidence and decisions; the
 * electricity-system boundaries; method and factor versions with their per-jurisdiction approvals; the indicators
 * as calculated, with coverage and uncertainty; and three separate publication statements.
 */
export async function writeManifest(q: Queryable, d: Row, publisher: string, nowIso: string) {
  const code = d.jurisdiction as string, period = d.period_label as string;
  const pub = (await q.query<Row>(`SELECT * FROM transition_datasets WHERE jurisdiction=$1 AND state='published' ORDER BY kind, period_label`, [code])).rows;
  const systems = (await q.query<Row>('SELECT id, name, boundary_note FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [code])).rows;
  const forPeriod = OBS_KINDS.includes(d.kind as string) ? await periodInputs(q, pub, period) : null;
  const contributing = forPeriod ? forPeriod.datasets : [];
  if (!contributing.some((x) => x.id === d.id)) contributing.push(d);
  const decisions = async (id: unknown) => (await q.query<Row>('SELECT from_state, to_state, actor_role, at FROM transition_reviews WHERE dataset_id=$1 ORDER BY id', [id])).rows
    .map((h) => ({ from: h.from_state, to: h.to_state, role: h.actor_role, at: iso(h.at) }));
  const inputs = [];
  for (const x of contributing) inputs.push({ id: x.id, kind: x.kind, period: x.period_label, version: num(x.version), register: x.methodology_version, synthetic: !!x.synthetic,
    sourceStatement: x.source_statement, evidenceRef: x.evidence_ref ?? null, rowsSha256: await rowsHash(q, x.id as string), decisions: await decisions(x.id) });
  const sysIds = systems.map((s) => s.id as string);
  const outputs = forPeriod ? computeIndicators(forPeriod.obs, sysIds, { allSystems: sysIds }).map((i) => ({ indicator: i.indicator, method: i.method, value: i.value, unit: i.unit, status: i.status,
    coverage: i.coverage.level, coverageDetail: i.coverage, inputStatus: i.inputStatus, reason: i.reason, factor: i.factor ?? null, uncertainty: (i as { uncertainty?: unknown }).uncertainty ?? null })) : [];
  const approvals = await methodApprovals(q, code);
  const manifest = {
    schema: 'tropos.transition.release/2', jurisdiction: code, period, granularity: granularityOf(period),
    dataset: { id: d.id, kind: d.kind, title: d.title, version: num(d.version), agencyId: d.agency_id, synthetic: !!d.synthetic, sourceStatement: d.source_statement, evidenceRef: d.evidence_ref ?? null,
      submittedRegister: d.methodology_version, validation: d.validation, supersedes: d.supersedes_id ?? null, rowsSha256: await rowsHash(q, d.id as string) },
    inputs, periodNotes: forPeriod?.notes ?? [],
    boundaries: systems.map((s) => ({ systemId: s.id, name: s.name, note: s.boundary_note })),
    methodRegister: METHOD_REGISTER_VERSION,
    methods: CURRENT_METHODS.map((m) => ({ indicator: m.indicator, version: m.version, status: m.status })),
    factors: TRANSITION_FACTORS.map((f) => ({ id: f.id, value: f.value, unit: f.unit, status: f.status, source: f.source })),
    methodApprovals: approvals,
    outputs, decisions: await decisions(d.id),
    publication: { publishedThroughTropos: true, approvedByInstitution: 'approved by the publishing agency\'s designated officer in the Tropos workflow; not a formal government endorsement', officialStatistics: false },
    publishedAt: nowIso,
  };
  const r = await q.query<Row>('INSERT INTO transition_releases (dataset_id, jurisdiction, period_label, manifest, manifest_sha256, published_by, published_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING manifest_sha256',
    [d.id, code, period, JSON.stringify(manifest), '0'.repeat(64), publisher, nowIso]);
  return { sha256: r.rows[0]!.manifest_sha256 as string };
}

/** CONFIRMED per-jurisdiction decisions on methods and factors (Phase 6.2 §7). A proposal without confirmation is
 *  not a decision and is never listed as an approval. */
export async function methodApprovals(q: Queryable, code: string): Promise<Row[]> {
  return (await q.query<Row>(`SELECT d.id, d.subject_kind, d.subject, d.version, d.decision, d.institution, d.reference, d.evidence_ref, d.decided_on::text decided_on, d.effective_from, d.effective_to,
      d.applicability, d.limitations, d.supersedes_id, d.synthetic, c.confirmed_at FROM transition_method_decisions d JOIN transition_method_confirmations c ON c.decision_id=d.id WHERE d.jurisdiction=$1 ORDER BY d.id`, [code])).rows;
}

/** Status of one method or factor version in one jurisdiction for one period: the latest confirmed decision whose
 *  effective range covers the period. Nothing recorded = not approved (never inherited from another country). */
export function approvalFor(decisions: Row[], subject: string, version: string, period: string) {
  const covers = (d: Row) => (d.effective_from as string) <= period.slice(0, (d.effective_from as string).length) && (!d.effective_to || period.slice(0, (d.effective_to as string).length) <= (d.effective_to as string));
  const d = [...decisions].reverse().find((x) => x.subject === subject && x.version === version && covers(x));
  return d && d.decision === 'approved'
    ? { status: 'approved' as const, institution: d.institution as string, reference: d.reference as string, decidedOn: d.decided_on as string, synthetic: !!d.synthetic, decisionId: Number(d.id) }
    : { status: (d ? 'withdrawn' : 'not_approved') as 'withdrawn' | 'not_approved', institution: (d?.institution as string) ?? null, reference: (d?.reference as string) ?? null, decidedOn: (d?.decided_on as string) ?? null, synthetic: d ? !!d.synthetic : null, decisionId: d ? Number(d.id) : null };
}

/**
 * Reproduce a release: verify every recorded input's row hash against the database, then recompute the outputs
 * from exactly those inputs. Recomputation is meaningful only when the methods in force now are the versions the
 * release recorded; otherwise the stored outputs remain authoritative and newer methods are NEVER substituted.
 */
export async function reproduce(q: Queryable, manifest: any) {
  const ids: string[] = (manifest.inputs ?? []).map((i: any) => i.id);
  const changed: string[] = [];
  for (const i of manifest.inputs ?? []) if ((await rowsHash(q, i.id)) !== i.rowsSha256) changed.push(i.id);
  if (changed.length) return { status: 'inputs_changed' as const, detail: `row hash mismatch for ${changed.join(', ')}` };
  const now = new Map(CURRENT_METHODS.map((m) => [m.indicator, m.version]));
  const methodsChanged = (manifest.methods ?? []).filter((m: any) => now.get(m.indicator) !== m.version).map((m: any) => `${m.indicator}@${m.version}`);
  if (!manifest.outputs?.length) return { status: 'no_indicators' as const, detail: 'this release has no calculated indicators (register or NDC data)' };
  if (methodsChanged.length) return { status: 'methods_changed' as const, detail: `issued with ${methodsChanged.join(', ')}; the stored outputs are authoritative and are not recalculated with newer methods` };
  const datasets = ids.length ? (await q.query<Row>('SELECT * FROM transition_datasets WHERE id = ANY($1)', [ids])).rows : [];
  const inp = await periodInputs(q, datasets, manifest.period);
  const sys = (manifest.boundaries ?? []).map((b: any) => b.systemId);
  const again = computeIndicators(inp.obs, sys, { allSystems: sys });
  const diffs = (manifest.outputs as any[]).filter((o) => { const x = again.find((a) => a.indicator === o.indicator); return !x || x.value !== o.value || x.status !== o.status; }).map((o) => o.indicator);
  return diffs.length ? { status: 'differs' as const, detail: `recalculated values differ for ${diffs.join(', ')}` } : { status: 'reproduced' as const, detail: 'all outputs recalculated identically from the recorded inputs' };
}

/**
 * How an annual figure is obtained (Phase 6.2 §4): from the annual dataset; derived from twelve months; or a
 * YEAR-TO-DATE figure through the latest reported month (never presented as a full year).
 */
/**
 * How a calendar year can be presented (Phase 6.3 §8). Generation decides, because every share indicator divides by
 * it: the year is an `annual_dataset` only when generation itself was published annually, and `derived_12_months`
 * only when all twelve monthly generation datasets exist. An annual dataset of ANOTHER kind (say, year-end capacity
 * from the regulator) does not make a part year of monthly generation a full year. Otherwise it is year to date; a
 * year with only annual datasets of other kinds is `annual_other` (Phase 6.4), and a year with nothing is none.
 * Pure: takes the published dataset rows.
 */
export function yearBasis(used: Row[], year: string): { basis: 'annual_dataset' | 'derived_12_months' | 'year_to_date' | 'annual_other' | 'none'; months: string[] } {
  const months = [...new Set(used.filter((d) => OBS_KINDS.includes(d.kind as string) && (d.period_label as string).startsWith(`${year}-`)).map((d) => d.period_label as string))].sort();
  if (used.some((d) => d.kind === 'generation' && d.period_label === year)) return { basis: 'annual_dataset', months };
  if (months.filter((m) => used.some((d) => d.kind === 'generation' && d.period_label === m)).length === 12) return { basis: 'derived_12_months', months };
  if (months.length) return { basis: 'year_to_date', months };
  // Annual datasets of other kinds only (for example capacity), and no generation for the year at all: present what
  // exists, but as `annual_other`, never as a complete year (Phase 6.4 §F): generation-based indicators are unavailable.
  return { basis: used.some((d) => OBS_KINDS.includes(d.kind as string) && d.period_label === year) ? 'annual_other' : 'none', months };
}

export async function yearInputs(q: Queryable, used: Row[], year: string, systems?: string[]) {
  const { basis, months } = yearBasis(used, year);
  if (basis === 'annual_dataset' || basis === 'derived_12_months' || basis === 'annual_other') {
    const inp = await periodInputs(q, used, year);
    const notes = basis === 'annual_other' ? [`No generation was published for ${year}; only annual datasets of other kinds. This is not a complete year of generation.`, ...inp.notes] : inp.notes;
    if (basis === 'derived_12_months') {
      // Phase 6.5: twelve monthly datasets are a complete year only if every system declared generation in every
      // month. Otherwise the year is 'months_incomplete': shown with the gaps named, never as a complete year and
      // never the default "latest complete year" (national annual indicators are then unavailable, not partial sums).
      const genIds = used.filter((d) => d.kind === 'generation' && (d.period_label as string).startsWith(`${year}-`)).map((d) => d.id as string);
      const jur = used.find((d) => d.jurisdiction)?.jurisdiction as string | undefined;
      const all = systems ?? (jur ? (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [jur])).rows.map((r) => r.id as string) : []);
      const cov = twelveMonthCoverage(await observations(q, genIds), year, all);
      if (!cov.complete) {
        const shown = cov.reasons.slice(0, 6).join('; ') + (cov.reasons.length > 6 ? `; and ${cov.reasons.length - 6} more` : '');
        return { ...inp, notes: [`Twelve monthly datasets are published for ${year}, but generation is incomplete for some systems (${shown}). This is not a complete year; national annual figures are unavailable.`, ...notes], basis: 'months_incomplete' as const, through: `${year}-12` };
      }
    }
    return { ...inp, notes, basis, through: `${year}-12` };
  }
  if (basis === 'none') return { obs: [] as Observation[], notes: [`No published data for ${year}.`], datasets: [] as Row[], basis: 'none' as const, through: null };
  // Year to date runs through the latest month whose generation coverage is complete for the given systems; later,
  // incomplete months are named, not silently dropped.
  const last = Number(months.at(-1)!.slice(5));
  for (let m = last; m >= 1; m--) {
    const r = await rangeInputs(q, used, year, m);
    const ok = !systems || computeIndicators(r.obs, systems, { allSystems: systems }).find((i) => i.indicator === 're_generation_share')!.status === 'calculated';
    if (!ok && m === 1) {
      // No month of the year has complete coverage: say so, rather than implying January is complete.
      return { ...r, notes: [`No month of ${year} has complete coverage for the selected systems; year-to-date indicators are unavailable.`, ...r.notes], basis: 'year_to_date' as const, through: `${year}-01` };
    }
    if (ok) {
      const skipped = m < last ? [`Year to date stops at ${year}-${String(m).padStart(2, '0')}: ${months.filter((x) => Number(x.slice(5)) > m).join(', ')} ${last - m === 1 ? 'is' : 'are'} incomplete for the selected systems.`] : [];
      return { ...r, notes: [...skipped, ...r.notes], basis: 'year_to_date' as const, through: `${year}-${String(m).padStart(2, '0')}` };
    }
  }
  return { obs: [] as Observation[], notes: [], datasets: [] as Row[], basis: 'none' as const, through: null };
}

/** January..throughMonth of a year from monthly datasets (flows summed only when every month is present; stocks at the last month). */
export async function rangeInputs(q: Queryable, used: Row[], year: string, through: number) {
  const { derivePeriod } = await import('@tropos/shared');
  const notes: string[] = []; const obs: Observation[] = []; const datasets: Row[] = [];
  for (const kind of OBS_KINDS) {
    const ms = used.filter((d) => d.kind === kind && (d.period_label as string).startsWith(`${year}-`) && Number((d.period_label as string).slice(5)) <= through);
    if (!ms.length) continue;
    datasets.push(...ms);
    const der = derivePeriod(await observations(q, ms.map((d) => d.id as string)), year, through);
    obs.push(...der.rows); notes.push(`${kind}: ${der.notes.join(' ')}`);
  }
  return { obs, notes, datasets };
}
