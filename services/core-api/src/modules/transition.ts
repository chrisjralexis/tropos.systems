// Tropos Transition API (/v1/transition) — energy-transition MRV for governments, utilities, regulators and regional
// institutions (Phase 6 WS8). Owned by the `transition_mrv` capability (off in every commercial profile).
//
// Isolation: jurisdiction memberships (transition_members) under PostgreSQL RLS, never commercial tenant
// memberships. Nothing here reads charging, payment, wallet, vehicle or private Energy-client tables.
// Workflow: submitted → validated → reviewed → approved → published → superseded (or returned), with distinct
// contributor, reviewer and publisher roles; published data is immutable (migration 0027 trigger).
import { DEFAULT_TIMEZONE, localDate, csvCell } from '@tropos/shared';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { assessComparability, COMPARISON_MEASURES, comparisonValues, computeIndicators, defaultComparisonPeriod, generationMix, type RegionalEntry, parseSystemSelection, CURRENT_METHODS, DATASET_KINDS, deriveAnnual, monthRange, GENERATION_TECH, granularityOf, METHOD_REGISTER_VERSION, ndcProgress, PERIOD_RE, RENEWABLE_TECH, methodFor,
  TRANSITION_FACTORS, TRANSITION_METHODS, validateSubmission, CSV_HEADERS, INSTALLED_STAGES, PIPELINE_STAGES, PROJECT_STAGES, type CoverageDecl, type DataStatus, type IndicatorValue, type Observation } from '@tropos/shared';
import { createHash } from 'node:crypto';
import { CALENDAR, FLOW_METRICS, fiscalYears, type Convention } from '../services/fiscal-years';
import { approvalFor, insertObservation, methodApprovals, observations, OBS_KINDS, periodInputs, periodsOf, rangeInputs, reproduce, writeManifest, yearInputs } from '../services/transition-data';
import type { Deps, Env } from './common';
import { arg, audit, body, iso, newId, num, queryParams, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Principal } from '../auth/principal';
import type { Queryable } from '../db/db';

/** Today's date in the jurisdiction's own zone (territories.timezone; Phase 6.4 §6). Deadlines and "overdue" are local:
 *  at 21:00 on a due date in Grenada it is already the next day in UTC, and the item is not yet overdue. */
export async function jurisdictionToday(db: { query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }> }, code: string, now: Date): Promise<string> {
  const tz = (await db.query<{ timezone: string }>('SELECT timezone FROM territories WHERE code=$1', [code])).rows[0]?.timezone ?? DEFAULT_TIMEZONE;
  return localDate(now, tz);
}


type Row = Record<string, unknown>;
type Role = 'viewer' | 'contributor' | 'reviewer' | 'publisher';
const CODE = z.string().regex(/^[A-Z]{2}$/);
const PERIOD = z.string().regex(PERIOD_RE, 'period must be YYYY or YYYY-MM with a month from 01 to 12');
const DISCLAIMER = 'Tropos Transition presents data submitted and approved through this platform. It does not by itself satisfy any UNFCCC reporting obligation, '
  + 'and energy-sector indicators are not economy-wide emissions progress.';

/** C.9.4.7: when each electricity system was in service (null = not recorded). */
type Lifecycle = Map<string, { commissioned: string | null; retired: string | null }>;
async function lifecycleOf(q: Queryable, code?: string): Promise<Lifecycle> {
  const rows = (await q.query<Row>(`SELECT id, commissioned_on::text AS c, retired_on::text AS r FROM transition_systems${code ? ' WHERE jurisdiction=$1' : ''}`, code ? [code] : [])).rows;
  return new Map(rows.map((x) => [x.id as string, { commissioned: (x.c as string | null) ?? null, retired: (x.r as string | null) ?? null }]));
}
/** First and last day of a period label (YYYY or YYYY-MM). */
export function periodBounds(period: string): [string, string] {
  if (period.length === 4) return [`${period}-01-01`, `${period}-12-31`];
  const [y, m] = period.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${period}-01`, `${period}-${String(last).padStart(2, '0')}`];
}
/**
 * C.9.4.7: the systems that were in service at some point in the period. A system retired before the period starts (or
 * commissioned after it ends) is not part of that period's boundary, so its absence never makes a later period
 * "partial"; its own earlier data is unaffected.
 */
export function activeIn(lc: Lifecycle, ids: string[], period: string | null): string[] {
  if (!period) return ids;
  const [a, b] = periodBounds(period);
  return ids.filter((id) => { const l = lc.get(id); return !l || (!(l.retired && a > l.retired) && !(l.commissioned && b < l.commissioned)); });
}

export function registerTransition(app: Hono<Env>, deps: Deps) {
  const ctx = (p: Principal) => ({ tenantIds: [] as string[], userId: p.userId });
  const tx = <T>(p: Principal, fn: (q: Queryable) => Promise<T>) => deps.db.tx(ctx(p), fn);
  const includeSynthetic = () => deps.cfg.REPORTS_INCLUDE_SYNTHETIC === 'on';

  /** The caller's roles in a jurisdiction (RLS: own membership rows only). Non-members get 404 (no existence leak). */
  async function rolesIn(p: Principal, code: string, inTx?: Queryable): Promise<Set<Role>> {
    const read = (q: Queryable) => q.query<Row>('SELECT role FROM transition_members WHERE user_id=$1 AND jurisdiction=$2', [p.userId, code]);
    // Inside an open transaction, reuse it (a second transaction on the single PGlite connection would deadlock).
    const rows = (inTx ? await read(inTx) : await tx(p, read)).rows;
    if (!rows.length) throw notFound('jurisdiction');
    return new Set(rows.map((r) => r.role as Role));
  }
  /** A CSV download, audited, with the data basis and disclaimer as trailing lines (never silently dropped). */
  const download = async (c: Context<Env>, code: string, kind: string, detail: Record<string, unknown>, lines: unknown[][], b: { official: boolean; reasons: string[] }) => {
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: `transition.export.${kind}`, category: 'data_access', targetType: 'jurisdiction', targetId: code, detail }));
    const all = [...lines, [], ['data_basis', b.official ? 'official' : `not official: ${b.reasons.join(' ')}`], ['disclaimer', DISCLAIMER]];
    return c.body(toCsv(all), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="tropos-transition-${code}-${kind}.csv"` });
  };
  const need = (roles: Set<Role>, r: Role) => { if (!roles.has(r)) throw new ApiError('forbidden', `the ${r} role is required for this jurisdiction`); };

  /** Published (non-superseded) datasets of a jurisdiction, optionally of one kind and period. Synthetic ones are
   *  excluded unless REPORTS_INCLUDE_SYNTHETIC is on (demo/test), and the exclusion is counted. */
  async function published(q: Queryable, code: string, filter: { kind?: string; period?: string } = {}) {
    const all = (await q.query<Row>(`SELECT * FROM transition_datasets WHERE jurisdiction=$1 AND state='published' AND ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR period_label=$3) ORDER BY period_label, kind`,
      [code, filter.kind ?? null, filter.period ?? null])).rows;
    const used = includeSynthetic() ? all : all.filter((d) => !d.synthetic);
    return { used, excludedSynthetic: all.length - used.length };
  }
  /** Targets of the latest published NDC tracker (for checking policy milestones and projections against them). */
  const ndcTargets = async (q: Queryable, code: string) => {
    const nd = (await q.query<Row>(`SELECT id FROM transition_datasets WHERE jurisdiction=$1 AND kind='ndc' AND state='published' ORDER BY period_label DESC, version DESC LIMIT 1`, [code])).rows[0];
    return nd ? (await q.query<Row>('SELECT code, unit FROM transition_ndc_targets WHERE dataset_id=$1', [nd.id])).rows.map((t) => ({ code: t.code as string, unit: (t.unit as string) ?? null })) : [];
  };
  const basis = (datasets: Row[], excluded: number) => {
    const synthetic = datasets.some((d) => d.synthetic);
    const reasons = [
      ...(synthetic ? ['Contains SYNTHETIC demonstration data: not supplied by any government, utility or regulator.'] : []),
      'Methodology approval is recorded per jurisdiction by its own institutions (see Methodology); Tropos does not approve definitions.',
      ...(TRANSITION_FACTORS.some((f) => f.status !== 'verified') ? ['Emission factors are unverified.'] : []),
      'Publication through Tropos does not make a statistic official; only the national statistics authority can designate official statistics.',
    ];
    return {
      synthetic, excludedSyntheticDatasets: excluded,
      // Three separate statements, never conflated.
      publication: {
        publishedThroughTropos: datasets.length > 0 && datasets.every((d) => d.state === 'published' || d.state === 'superseded'),
        approvedByInstitution: datasets.length > 0 && datasets.every((d) => d.state === 'published' || d.state === 'superseded') ? 'approved by the publishing agency\'s designated officer in the Tropos workflow; not a formal government endorsement' : null,
        officialStatistics: false,
      },
      methodRegister: METHOD_REGISTER_VERSION,
      datasetRegisters: [...new Set(datasets.map((d) => d.methodology_version as string))],
      official: false, reasons,
    };
  };

  // ── who am I in Transition ──
  app.get('/v1/transition/me', async (c) => {
    const p = requireAuth(c);
    const r = await tx(p, async (q) => ({
      members: (await q.query<Row>(`SELECT m.jurisdiction, m.role, m.agency_id, a.name agency, j.name jname, j.regional_opt_in FROM transition_members m JOIN transition_agencies a ON a.id=m.agency_id
        JOIN transition_jurisdictions j ON j.code=m.jurisdiction WHERE m.user_id=$1 ORDER BY 1, 2`, [p.userId])).rows,
      regional: (await q.query<Row>('SELECT agency_id FROM transition_regional_members WHERE user_id=$1', [p.userId])).rows[0] ?? null,
    }));
    // C.5.2: a platform administrator holds no institutional role (and cannot be given one), but may open the app
    // for onboarding only. Every data route still refuses them; `platformAdmin` only unlocks /v1/transition/admin.
    const platformAdmin = p.memberships.some((m) => m.role === 'platform_admin');
    if (!r.members.length && !r.regional && !platformAdmin) throw new ApiError('forbidden', 'no Tropos Transition access for this account');
    const byJ = new Map<string, { code: string; name: string; agency: string; agencyId: string; roles: string[]; regionalOptIn: boolean }>();
    for (const m of r.members) { const k = m.jurisdiction as string; const e = byJ.get(k) ?? { code: k, name: m.jname as string, agency: m.agency as string, agencyId: m.agency_id as string, roles: [], regionalOptIn: !!m.regional_opt_in }; e.roles.push(m.role as string); byJ.set(k, e); }
    return c.json({ jurisdictions: [...byJ.values()], regional: !!r.regional, platformAdmin, contributionsEnabled: deps.cfg.CROSS_PRODUCT_REPORTING === 'on', methods: TRANSITION_METHODS, factors: TRANSITION_FACTORS, methodRegister: METHOD_REGISTER_VERSION, synthetic: includeSynthetic(), disclaimer: DISCLAIMER });
  });

  // ── country dashboard (published data only, for every role) ──
  app.get('/v1/transition/jurisdictions/:code/dashboard', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const periodQ = c.req.query('period');
    const r = await tx(p, async (q) => {
      const systems = (await q.query<Row>('SELECT id, name, boundary_note, commissioned_on::text AS commissioned_on, retired_on::text AS retired_on, retirement_note FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [code])).rows;
      const lc = await lifecycleOf(q, code);
      const pub = await published(q, code);
      const avail = periodsOf(pub.used);
      const periods = avail.annual;
      // Default: the latest COMPLETE year (annual dataset or twelve months), never a part-year.
      const complete = [];
      for (const y of periods) { const b = (await yearInputs(q, pub.used, y)).basis; if (b === 'annual_dataset' || b === 'derived_12_months') complete.push(y); }
      const period = periodQ ? arg(PERIOD, periodQ) : complete.at(-1) ?? periods.at(-1) ?? null;
      const all = systems.map((x) => x.id as string);
      const pick = parseSystemSelection(c.req.query('systems'), all); // MRV-01: a set, validated, canonical order
      if (!pick.ok) throw new ApiError('bad_request', pick.error);
      const sel = pick.systems;
      const inputs = period ? await periodInputs(q, pub.used, period) : { obs: [], notes: [], datasets: [] };
      const periodObs = inputs.obs;
      const indicators = period ? computeIndicators(periodObs, activeIn(lc, sel as string[], period), { allSystems: activeIn(lc, all, period) }) : [];
      // Generation by technology over the selected systems (battery excluded; a missing input makes that technology null).
      const mix = generationMix(periodObs, activeIn(lc, sel, period), activeIn(lc, all, period)); // MRV-02: coverage, missing systems and subtotal basis per technology
      const trend = [];
      for (const per of periods) {
        const yi = await yearInputs(q, pub.used, per, activeIn(lc, sel as string[], per));
        // A year-to-date figure is never plotted as a year: the annual trend shows complete years only.
        const ind = yi.basis === 'year_to_date' ? null : computeIndicators(yi.obs, activeIn(lc, sel as string[], per), { allSystems: activeIn(lc, all, per) });
        const g = ind?.find((x) => x.indicator === 're_generation_share'), k = ind?.find((x) => x.indicator === 're_capacity_share');
        trend.push({ period: per, basis: yi.basis, through: yi.through, reGenerationShare: g?.value ?? null, reCapacityShare: k?.value ?? null,
          coverage: { generation: g?.coverage.level ?? 'unavailable', capacity: k?.coverage.level ?? 'unavailable' } });
      }
      const status = DATASET_KINDS.map((k) => { const d = pub.used.filter((x) => x.kind === k).at(-1); return { kind: k, latestPublishedPeriod: (d?.period_label as string) ?? null, version: d ? num(d.version) : null, synthetic: d ? !!d.synthetic : null }; });
      return { systems, period, sel, indicators, trend, status, pub, mix, inputs, avail, approvals: await methodApprovals(q, code) };
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.dashboard.viewed', category: 'data_access', targetType: 'jurisdiction', targetId: code, detail: { period: r.period } }));
    return c.json({
      jurisdiction: code, period: r.period, systems: r.systems.map((s) => ({ id: s.id, name: s.name, boundaryNote: s.boundary_note, selected: r.sel.includes(s.id as string) })),
      periods: r.avail, granularity: r.period ? granularityOf(r.period) : null,
      indicators: r.indicators.map((i) => { const [k, v] = i.method.split('@'); return { ...i, approval: r.period ? approvalFor(r.approvals, k!, v!, r.period) : null }; }), generationMix: r.mix, trend: r.trend, reportingStatus: r.status, periodNotes: r.inputs.notes,
      datasetsUsed: r.inputs.datasets.map(dsRef), dataBasis: basis(r.inputs.datasets.length ? r.inputs.datasets : r.pub.used, r.pub.excludedSynthetic), disclaimer: DISCLAIMER,
    });
  });

  // ── monthly and annual analytics (Phase 6.2 §4) ──
  // Each point is computed from published data for exactly that period, with its coverage, method and provenance.
  // Missing months are gaps (value null with a reason), never zero and never interpolated. Stocks (capacity, storage,
  // vehicles) are levels at the period end and are never summed across months.
  const SERIES_KEYS = ['re_generation_share', 're_supply_share', 'fossil_generation_share', 'electricity_supplied', 're_capacity_share', 'storage_capacity', 'diesel_generation_co2', 'power_sector_co2', 'ev_stock'];
  const Series = z.object({ granularity: z.enum(['monthly', 'annual']).default('monthly'), from: z.string().optional(), to: z.string().optional(), systems: z.string().optional(), bySystem: z.enum(['0', '1']).optional() });
  app.get('/v1/transition/jurisdictions/:code/series', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const rq = queryParams(c, Series);
    const M = /^\d{4}-(0[1-9]|1[0-2])$/, Y = /^\d{4}$/;
    // C.10.3C: a start or end of the wrong form is refused. It used to be left out, and the answer covered another range.
    for (const k of ['from', 'to'] as const) if (rq[k] && !(rq.granularity === 'monthly' ? M : Y).test(rq[k])) throw new ApiError('bad_request', `${k} must be a ${rq.granularity === 'monthly' ? 'month (YYYY-MM)' : 'year (YYYY)'}`);
    const r = await tx(p, async (q) => {
      const systems = (await q.query<Row>('SELECT id, name FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [code])).rows;
      const lc = await lifecycleOf(q, code);
      const all = systems.map((x) => x.id as string);
      const pick = parseSystemSelection(rq.systems, all); // MRV-01
      if (!pick.ok) throw new ApiError('bad_request', pick.error);
      const sel = pick.systems;
      const pub = await published(q, code);
      const avail = periodsOf(pub.used);
      const point = (period: string, ind: IndicatorValue[], obs: Observation[], extra: object) => ({
        period, ...extra,
        indicators: Object.fromEntries(SERIES_KEYS.map((k) => { const i = ind.find((x) => x.indicator === k); return [k, i ? { value: i.value, unit: i.unit, status: i.status, coverage: i.coverage.level, method: i.method, inputStatus: i.inputStatus,
          numerator: i.numerator, denominator: i.denominator, reason: i.reason, secondary: i.secondary ?? null } : null]; })),
        mix: generationMix(obs, sel, all), // MRV-02
      });
      if (rq.granularity === 'monthly') {
        const months = avail.monthly;
        const to = rq.to || months.at(-1);
        if (!to) return { granularity: 'monthly', points: [], systems, sel, pub, months, years: avail.annual };
        const from = rq.from || (monthRange(`${Number(to.slice(0, 4)) - 1}-${to.slice(5)}`, to)[1] ?? to);
        if (from > to) throw new ApiError('bad_request', 'from must not be after to');
        const points = [];
        for (const m of monthRange(from, to)) {
          const has = pub.used.some((d) => d.period_label === m && OBS_KINDS.includes(d.kind as string));
          const inp = has ? await periodInputs(q, pub.used, m) : { obs: [], notes: [], datasets: [] };
          const ind = has ? computeIndicators(inp.obs, activeIn(lc, sel, m), { allSystems: activeIn(lc, all, m) }) : [];
          const prev = `${Number(m.slice(0, 4)) - 1}-${m.slice(5)}`;
          const prevHas = pub.used.some((d) => d.period_label === prev && d.kind === 'generation');
          const prevInd = prevHas ? computeIndicators((await periodInputs(q, pub.used, prev)).obs, activeIn(lc, sel, prev), { allSystems: activeIn(lc, all, prev) }) : [];
          const pv = (k: string) => prevInd.find((x) => x.indicator === k);
          const bySys = rq.bySystem === '1' && has ? Object.fromEntries(activeIn(lc, sel, m).map((s) => { const x = computeIndicators(inp.obs, [s], { allSystems: activeIn(lc, all, m) }).find((i) => i.indicator === 're_generation_share')!; return [s, { value: x.value, coverage: x.coverage.level, reason: x.reason }]; })) : null;
          points.push(point(m, ind, inp.obs, { hasData: has, reason: has ? null : 'no published dataset for this month', datasets: inp.datasets.map(dsRef), notes: inp.notes, bySystem: bySys,
            previousYear: { period: prev, reGenerationShare: pv('re_generation_share')?.status === 'calculated' ? pv('re_generation_share')!.value : null,
              electricitySupplied: pv('electricity_supplied')?.status === 'calculated' ? pv('electricity_supplied')!.value : null } }));
        }
        return { granularity: 'monthly', from, to, points, systems, sel, pub, months, years: avail.annual };
      }
      const years = avail.annual;
      const fromY = rq.from || years[0], toY = rq.to || years.at(-1);
      const points = [];
      for (const y of years.filter((x) => (!fromY || x >= fromY) && (!toY || x <= toY))) {
        const yi = await yearInputs(q, pub.used, y, activeIn(lc, sel, y));
        const ind = computeIndicators(yi.obs, activeIn(lc, sel, y), { allSystems: activeIn(lc, all, y) });
        let ytdComparison = null;
        if (yi.basis === 'year_to_date' && yi.through) {
          // Same months of the previous year, from its monthly datasets only (comparable year-to-date).
          const prev = await rangeInputs(q, pub.used, String(Number(y) - 1), Number(yi.through.slice(5)));
          const py = String(Number(y) - 1);
          const pind = prev.datasets.length ? computeIndicators(prev.obs, activeIn(lc, sel, py), { allSystems: activeIn(lc, all, py) }) : [];
          ytdComparison = { period: `${Number(y) - 1} January–${yi.through.slice(5)}`, indicators: Object.fromEntries(SERIES_KEYS.map((k) => { const i = pind.find((x) => x.indicator === k); return [k, i ? { value: i.value, status: i.status, coverage: i.coverage.level } : null]; })), notes: prev.notes };
        }
        points.push(point(y, ind, yi.obs, { basis: yi.basis, through: yi.through, notes: yi.notes, datasets: yi.datasets.map(dsRef), ytdComparison }));
      }
      return { granularity: 'annual', from: fromY, to: toY, points, systems, sel, pub, months: avail.monthly, years };
    });
    const dataBasis = basis(r.pub.used, r.pub.excludedSynthetic);
    if (c.req.query('format') === 'csv') {
      const lines: unknown[][] = [['jurisdiction', 'period', 'basis', 'indicator', 'value', 'unit', 'status', 'coverage', 'input_status', 'method', 'reason', 'datasets']];
      for (const pt of r.points as any[]) {
        const b = r.granularity === 'monthly' ? (pt.hasData ? 'month' : 'gap') : pt.basis;
        for (const k of SERIES_KEYS) { const i = pt.indicators[k];
          lines.push([code, pt.period, b, k, i?.value ?? null, i?.unit ?? null, i?.status ?? 'unavailable', i?.coverage ?? null, i?.inputStatus ?? null, i?.method ?? null, i?.reason ?? pt.reason ?? null, (pt.datasets ?? []).map((d: any) => `${d.id} v${d.version}`).join(' ')]); }
      }
      return download(c, code, `${r.granularity}-series`, { from: r.from ?? null, to: r.to ?? null }, lines, dataBasis);
    }
    return c.json({
      jurisdiction: code, granularity: r.granularity, from: r.from ?? null, to: r.to ?? null, systems: r.systems.map((s) => ({ id: s.id, name: s.name, selected: r.sel.includes(s.id as string) })),
      availableMonths: r.months, availableYears: r.years, points: r.points,
      rules: ['Missing months are gaps, never zero or interpolated.', 'Capacity, storage and vehicles are end-of-period levels and are never summed across months.', 'A year-to-date figure covers January to the stated month and is not a full year.',
        'Annual figures come from the annual dataset, or from twelve monthly datasets only when every month is present.'],
      dataBasis, disclaimer: DISCLAIMER,
    });
  });

  // ── C.9.4.7: reporting conventions (fiscal year) and fiscal-year views ──
  // Tropos never chooses a convention. The default is the calendar year; a publisher of the jurisdiction may record
  // the institution's own convention with its authority reference. Every change is a new version; fiscal-year figures
  // are derived from published monthly data and never stored, so published releases are never edited.
  const conventionDto = (r: Row | undefined): Convention & { authorityReference: string | null; decidedAt: string | null; note: string | null } => r
    ? { fiscalYearStartMonth: num(r.fiscal_year_start_month), labelRule: r.label_rule as Convention['labelRule'], version: num(r.version), source: 'recorded', authorityReference: r.authority_reference as string, decidedAt: iso(r.decided_at), note: (r.note as string | null) ?? null }
    : { ...CALENDAR, authorityReference: null, decidedAt: null, note: null };
  app.get('/v1/transition/jurisdictions/:code/reporting-convention', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const rows = (await tx(p, (q) => q.query<Row>('SELECT * FROM transition_reporting_conventions WHERE jurisdiction=$1 ORDER BY version DESC', [code]))).rows;
    return c.json({ jurisdiction: code, current: conventionDto(rows.find((r) => r.status === 'active')), history: rows.map((r) => ({ ...conventionDto(r), status: r.status })),
      rule: 'Monthly observations are the stored record. Fiscal-year figures are derived from them under the convention in force and are never stored; changing the convention never edits a published release.' });
  });
  const ConventionIn = z.object({
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    labelRule: z.enum(['start_year', 'end_year', 'span']),
    authorityReference: z.string().trim().min(5).max(300),
    note: z.string().max(1000).optional(),
    confirm: z.literal(true),
  }).strict();
  app.post('/v1/transition/jurisdictions/:code/reporting-convention', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    const roles = await rolesIn(p, code);
    need(roles, 'publisher');
    const req = await body(c, ConventionIn);
    if (req.fiscalYearStartMonth === 1 && req.labelRule !== 'start_year') throw new ApiError('bad_request', 'a January start is the calendar year; use labelRule start_year');
    const out = await tx(p, async (q) => {
      const cur = (await q.query<Row>(`SELECT * FROM transition_reporting_conventions WHERE jurisdiction=$1 AND status='active' FOR UPDATE`, [code])).rows[0];
      const curStart = cur ? num(cur.fiscal_year_start_month) : 1, curRule = cur ? (cur.label_rule as string) : 'start_year';
      if (curStart === req.fiscalYearStartMonth && curRule === req.labelRule) return { unchanged: true as const, version: cur ? num(cur.version) : null };
      const max = num((await q.query<Row>('SELECT max(version) v FROM transition_reporting_conventions WHERE jurisdiction=$1', [code])).rows[0]?.v);
      if (cur) await q.query(`UPDATE transition_reporting_conventions SET status='superseded' WHERE id=$1`, [cur.id]);
      const id = newId('trc');
      await q.query(`INSERT INTO transition_reporting_conventions (id, jurisdiction, version, fiscal_year_start_month, label_rule, status, authority_reference, note, decided_by, decided_at) VALUES ($1,$2,$3,$4,$5,'active',$6,$7,$8,$9)`,
        [id, code, max + 1, req.fiscalYearStartMonth, req.labelRule, req.authorityReference, req.note ?? null, p.userId, deps.now().toISOString()]);
      return { unchanged: false as const, version: max + 1 };
    });
    if (!out.unchanged) await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.reporting_convention.recorded', category: 'config', targetType: 'jurisdiction', targetId: code,
      detail: { version: out.version, fiscalYearStartMonth: req.fiscalYearStartMonth, labelRule: req.labelRule, authorityReference: req.authorityReference } }));
    return c.json({ jurisdiction: code, unchanged: out.unchanged, version: out.version,
      note: 'Published releases are unchanged. Fiscal-year views are recomputed from the published monthly data under this convention.' }, out.unchanged ? 200 : 201);
  });
  const FiscalQ = z.object({ metric: z.enum(FLOW_METRICS).default('generation_mwh'), systems: z.string().optional() });
  app.get('/v1/transition/jurisdictions/:code/fiscal-years', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const level = c.req.query('metric');
    if (level && !(FLOW_METRICS as readonly string[]).includes(level)) throw new ApiError('bad_request', `fiscal-year totals are given for flow metrics only (${FLOW_METRICS.join(', ')}); capacity, storage and vehicle stock are levels and are never summed across months`);
    const rq = queryParams(c, FiscalQ);
    const today = await jurisdictionToday(deps.db, code, deps.now());
    const r = await tx(p, async (q) => {
      const conv = conventionDto((await q.query<Row>(`SELECT * FROM transition_reporting_conventions WHERE jurisdiction=$1 AND status='active'`, [code])).rows[0]);
      const systems = (await q.query<Row>('SELECT id, name, retired_on::text AS retired_on FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [code])).rows;
      const lc = await lifecycleOf(q, code);
      const pick = parseSystemSelection(rq.systems, systems.map((x) => x.id as string));
      if (!pick.ok) throw new ApiError('bad_request', pick.error);
      const pub = await published(q, code);
      const monthly = pub.used.filter((d) => /^\d{4}-\d{2}$/.test(d.period_label as string) && OBS_KINDS.includes(d.kind as string));
      const obs = monthly.length ? (await q.query<Row>(`SELECT period_label, system_id, technology, value FROM transition_observations WHERE dataset_id = ANY($1) AND metric=$2`, [monthly.map((d) => d.id), rq.metric])).rows : [];
      const values = obs.map((o) => ({ period: o.period_label as string, systemId: o.system_id as string, technology: o.technology as string, value: o.value == null ? null : Number(o.value) }));
      // Each month counts only the systems in service that month (a retired system never makes later years partial).
      const years = fiscalYears(values, pick.systems, conv, today.slice(0, 7), (m) => activeIn(lc, pick.systems, m));
      return { conv, years, systems, sel: pick.systems, datasets: monthly.length, excluded: pub.excludedSynthetic, pub };
    });
    return c.json({
      jurisdiction: code, metric: rq.metric, convention: r.conv,
      systems: r.systems.map((s) => ({ id: s.id, name: s.name, selected: r.sel.includes(s.id as string), retiredOn: s.retired_on ?? null })),
      fiscalYears: r.years,
      rules: ['Derived from published MONTHLY datasets under the convention shown; never stored, so published releases are unchanged.', 'A total is given only when all twelve months have a value for every selected system in service; otherwise it is null and the year is labelled partial or in progress.',
        'Missing months are never zero or interpolated.', 'A change from the previous fiscal year is given only when both years are complete.', 'Capacity, storage and vehicle stock are levels and are never summed across months.'],
      dataBasis: basis(r.pub.used, r.excluded), disclaimer: DISCLAIMER,
    });
  });

  // ── methodology and factor governance, per jurisdiction (Phase 6.2 §7) ──
  app.get('/v1/transition/jurisdictions/:code/methods', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    const roles = await rolesIn(p, code);
    const period = c.req.query('period') ? arg(PERIOD, c.req.query('period')) : String(deps.now().getUTCFullYear());
    const r = await tx(p, async (q) => ({
      confirmed: await methodApprovals(q, code),
      all: (await q.query<Row>(`SELECT d.*, d.decided_on::text decided_on, c.confirmed_at, (d.proposed_by=$2) mine FROM transition_method_decisions d LEFT JOIN transition_method_confirmations c ON c.decision_id=d.id WHERE d.jurisdiction=$1 ORDER BY d.id DESC`, [code, p.userId])).rows,
      demo: !!(await q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [code])).rows[0]?.demonstration,
    }));
    const subjects = [...TRANSITION_METHODS.map((m) => ({ kind: 'method', subject: m.indicator, version: m.version, name: m.name, globalStatus: m.status })),
      ...TRANSITION_FACTORS.map((f) => ({ kind: 'factor', subject: f.id, version: '1', name: `${f.fuel}: ${f.value} ${f.unit}`, globalStatus: f.status }))];
    return c.json({
      jurisdiction: code, period, demonstration: r.demo,
      note: 'Definitions are global; approval is recorded per jurisdiction by its own institutions and never carries over to another country. Tropos records decisions; it does not make them and is not a statistics authority.',
      subjects: subjects.map((x) => ({ ...x, approval: approvalFor(r.confirmed, x.subject, x.version, period) })),
      decisions: r.all.map((d) => ({ id: Number(d.id), subjectKind: d.subject_kind, subject: d.subject, version: d.version, decision: d.decision, institution: d.institution, reference: d.reference, evidenceRef: d.evidence_ref,
        decidedOn: d.decided_on, effectiveFrom: d.effective_from, effectiveTo: d.effective_to, applicability: d.applicability, limitations: d.limitations, supersedesId: d.supersedes_id == null ? null : Number(d.supersedes_id),
        synthetic: !!d.synthetic, state: d.confirmed_at ? 'confirmed' : 'awaiting_confirmation', proposedByYou: !!d.mine, confirmedAt: iso(d.confirmed_at) })),
      canPropose: roles.has('reviewer') || roles.has('publisher'), canConfirm: roles.has('publisher'),
    });
  });
  const Decision = z.object({ subjectKind: z.enum(['method', 'factor']), subject: z.string().regex(/^[a-z0-9_]+$/), version: z.string().max(20), decision: z.enum(['approved', 'withdrawn']),
    institution: z.string().min(3).max(200), reference: z.string().min(2).max(200), evidenceRef: z.string().max(300).optional(), decidedOn: z.iso.date(), effectiveFrom: PERIOD, effectiveTo: PERIOD.optional(),
    applicability: z.string().max(1000).optional(), limitations: z.string().max(1000).optional(), supersedesId: z.number().int().positive().optional() });
  app.post('/v1/transition/jurisdictions/:code/method-decisions', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    const req = await body(c, Decision);
    const roles = await rolesIn(p, code);
    if (!roles.has('reviewer') && !roles.has('publisher')) throw new ApiError('forbidden', 'a reviewer or publisher records a methodology decision');
    const known = req.subjectKind === 'method' ? TRANSITION_METHODS.some((m) => m.indicator === req.subject && m.version === req.version) : TRANSITION_FACTORS.some((f) => f.id === req.subject && req.version === '1');
    if (!known) throw new ApiError('bad_request', `${req.subject}@${req.version} is not in the global register`);
    if (req.decision === 'approved' && req.subjectKind === 'method' && methodFor(req.subject, req.version)?.status === 'retired') throw new ApiError('conflict', 'a retired definition cannot be newly approved');
    if (req.decidedOn > deps.now().toISOString().slice(0, 10)) throw new ApiError('bad_request', 'a decision date cannot be in the future');
    const out = await tx(p, async (q) => {
      const demo = !!(await q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [code])).rows[0]?.demonstration;
      return (await q.query<Row>(`INSERT INTO transition_method_decisions (jurisdiction,subject_kind,subject,version,decision,institution,reference,evidence_ref,decided_on,effective_from,effective_to,applicability,limitations,supersedes_id,synthetic,proposed_by,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`, [code, req.subjectKind, req.subject, req.version, req.decision, req.institution, req.reference, req.evidenceRef ?? null, req.decidedOn,
        req.effectiveFrom, req.effectiveTo ?? null, req.applicability ?? null, req.limitations ?? null, req.supersedesId ?? null, demo, p.userId, deps.now().toISOString()])).rows[0]!.id;
    }).catch(dbRule);
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.method_decision.proposed', category: 'config', targetType: 'jurisdiction', targetId: code, detail: { id: Number(out), subject: req.subject, version: req.version, decision: req.decision } }));
    return c.json({ id: Number(out), state: 'awaiting_confirmation' }, 201);
  });
  app.post('/v1/transition/method-decisions/:id/confirm', async (c) => {
    const p = requireAuth(c);
    const id = arg(z.coerce.number().int().positive(), c.req.param('id'));
    const out = await tx(p, async (q) => {
      const d = (await q.query<Row>('SELECT jurisdiction, proposed_by FROM transition_method_decisions WHERE id=$1', [id])).rows[0];
      if (!d) throw notFound('decision');
      const roles = await rolesIn(p, d.jurisdiction as string, q);
      if (!roles.has('publisher')) throw new ApiError('forbidden', 'a publisher confirms a methodology decision');
      if (d.proposed_by === p.userId) throw new ApiError('forbidden', 'separation of duties: a decision is confirmed by someone other than its proposer');
      if ((await q.query<Row>('SELECT 1 FROM transition_method_confirmations WHERE decision_id=$1', [id])).rows.length) throw new ApiError('conflict', 'already confirmed');
      await q.query('INSERT INTO transition_method_confirmations (decision_id, jurisdiction, confirmed_by, confirmed_at) VALUES ($1,$2,$3,$4)', [id, d.jurisdiction, p.userId, deps.now().toISOString()]);
      return d.jurisdiction as string;
    }).catch(dbRule);
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.method_decision.confirmed', category: 'config', targetType: 'jurisdiction', targetId: out, detail: { id } }));
    return c.json({ id, state: 'confirmed' });
  });

  // ── national data-quality dashboard (Phase 6.2 §6) ──
  // Reporting deadlines are ILLUSTRATIVE until agreed with the institutions: annual generation, capacity and vehicle
  // data by 31 March of the following year; the project register and NDC tracker by 30 June; monthly generation 45
  // days after the month ends.
  const DUE = { annual: (y: string, k: string) => (k === 'projects' || k === 'ndc' ? `${Number(y) + 1}-06-30` : `${Number(y) + 1}-03-31`),
    monthly: (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1) + 44 * 86_400_000).toISOString().slice(0, 10) };
  app.get('/v1/transition/jurisdictions/:code/quality', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    const roles = await rolesIn(p, code);
    const today = await jurisdictionToday(deps.db, code, deps.now());
    const r = await tx(p, async (q) => {
      const visible = (await q.query<Row>('SELECT * FROM transition_datasets WHERE jurisdiction=$1 ORDER BY period_label, kind, version', [code])).rows;
      const pub = await published(q, code);
      const systems = (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [code])).rows.map((x) => x.id as string);
      const lc = await lifecycleOf(q, code);
      const avail = periodsOf(pub.used);
      const years = avail.annual.length ? Array.from({ length: Number(avail.annual.at(-1)) - Number(avail.annual[0]) + 1 }, (_, i) => String(Number(avail.annual[0]) + i)) : [];
      const expected: { kind: string; period: string; dueBy: string }[] = [];
      for (const y of years) for (const k of DATASET_KINDS) if (DUE.annual(y, k) <= today || pub.used.some((d) => d.kind === k && (d.period_label as string).startsWith(y))) expected.push({ kind: k, period: y, dueBy: DUE.annual(y, k) });
      if (avail.monthly.length) for (const m of monthRange(avail.monthly[0]!, today.slice(0, 7))) expected.push({ kind: 'generation', period: m, dueBy: DUE.monthly(m) });
      const datasets = expected.map((e) => {
        const isYear = e.period.length === 4;
        const pubd = pub.used.find((d) => d.kind === e.kind && d.period_label === e.period) ?? (isYear && e.kind !== 'projects' && e.kind !== 'ndc' && pub.used.filter((d) => d.kind === e.kind && (d.period_label as string).startsWith(`${e.period}-`)).length === 12 ? { id: 'monthly' } : null);
        const pending = visible.find((d) => d.kind === e.kind && d.period_label === e.period && ['submitted', 'validated', 'reviewed', 'approved'].includes(d.state as string));
        const state = pubd ? 'published' : pending ? `in review (${pending.state})` : roles.size === 1 && roles.has('viewer') ? 'not published' : 'not submitted';
        return { ...e, state, overdue: !pubd && e.dueBy < today };
      });
      const coverage = [];
      for (const per of [...years, ...avail.monthly.slice(-12)]) {
        const act = activeIn(lc, systems, per);
        const inp = per.length === 4 ? await yearInputs(q, pub.used, per, act) : await periodInputs(q, pub.used, per);
        if (!inp.datasets.length) continue;
        const ind = computeIndicators(inp.obs, act, { allSystems: act });
        for (const i of ind) if (i.coverage.level !== 'complete' && ['re_generation_share', 're_capacity_share', 'storage_capacity', 'ev_stock'].includes(i.indicator))
          coverage.push({ period: (inp as { basis?: string }).basis === 'year_to_date' ? `${per} (year to date)` : per, indicator: i.indicator, level: i.coverage.level, reason: i.reason });
      }
      const latest = years.filter((y) => DUE.annual(y, 'generation') <= today).at(-1) ?? null;
      const latestInd = latest ? computeIndicators((await yearInputs(q, pub.used, latest, activeIn(lc, systems, latest))).obs, activeIn(lc, systems, latest), { allSystems: activeIn(lc, systems, latest) }) : [];
      const obsLatest = avail.monthly.length ? await observations(q, pub.used.filter((d) => d.period_label === avail.monthly.at(-1)).map((d) => d.id as string)) : [];
      const valued = obsLatest.filter((o) => o.value != null);
      return {
        datasets, awaitingReview: visible.filter((d) => ['submitted', 'validated', 'reviewed', 'approved'].includes(d.state as string)).map(dsDto),
        coverage, approvals: await methodApprovals(q, code), latest, latestInd,
        revisions: visible.filter((d) => num(d.version) > 1 || d.state === 'superseded').map((d) => ({ id: d.id, kind: d.kind, period: d.period_label, version: num(d.version), state: d.state, supersedesId: d.supersedes_id ?? null, createdAt: iso(d.created_at) })),
        uncertainty: { period: avail.monthly.at(-1) ?? null, values: valued.length, withStatedUncertainty: valued.filter((o) => (o.lower != null && o.upper != null) || o.uncertaintyPct != null || o.value === 0).length,
          withConfidence: valued.filter((o) => o.confidence).length, verified: valued.filter((o) => o.verification === 'third_party_verified').length },
        pub,
      };
    });
    const year = String(deps.now().getUTCFullYear());
    if (c.req.query('format') === 'csv') {
      const lines: unknown[][] = [['section', 'subject', 'period', 'status', 'detail']];
      for (const d of r.datasets) lines.push(['dataset', d.kind, d.period, d.overdue ? `${d.state} (overdue)` : d.state, `illustrative deadline ${d.dueBy}`]);
      for (const g of r.coverage) lines.push(['coverage_gap', g.indicator, g.period, g.level, g.reason]);
      for (const m of CURRENT_METHODS) { const a = approvalFor(r.approvals, m.indicator, m.version, year); lines.push(['method_approval', `${m.indicator}@${m.version}`, year, a.status, (a as { reference?: string }).reference ?? null]); }
      for (const v of r.revisions) lines.push(['revision', `${v.kind} v${v.version}`, v.period, v.state, v.supersedesId ? `supersedes ${v.supersedesId}` : null]);
      for (const i of r.latestInd.filter((x) => x.status !== 'calculated')) lines.push(['unavailable_indicator', i.indicator, r.latest, i.status, i.reason]);
      lines.push(['uncertainty', 'latest month values', r.uncertainty.period, `${r.uncertainty.withStatedUncertainty} of ${r.uncertainty.values} with stated uncertainty`, `${r.uncertainty.verified} third-party verified`]);
      lines.push(['note', 'deadlines', null, null, 'Deadlines are illustrative until agreed with the institutions.']);
      return download(c, code, 'data-quality', { asOf: today }, lines, basis(r.pub.used, r.pub.excludedSynthetic));
    }
    return c.json({
      jurisdiction: code, asOf: today, deadlinesNote: 'Deadlines are illustrative until agreed with the institutions.',
      summary: { overdue: r.datasets.filter((d) => d.overdue).length, awaitingReview: r.awaitingReview.length, coverageGaps: r.coverage.length, revisions: r.revisions.length,
        methodsApproved: CURRENT_METHODS.filter((m) => approvalFor(r.approvals, m.indicator, m.version, year).status === 'approved').length, methodsTotal: CURRENT_METHODS.length },
      datasets: r.datasets, awaitingReview: r.awaitingReview, coverageGaps: r.coverage,
      methods: CURRENT_METHODS.map((m) => ({ indicator: m.indicator, version: m.version, approval: approvalFor(r.approvals, m.indicator, m.version, year) })),
      factors: TRANSITION_FACTORS.map((f) => ({ id: f.id, globalStatus: f.status, approval: approvalFor(r.approvals, f.id, '1', year) })),
      revisions: r.revisions,
      unavailableIndicators: { period: r.latest, indicators: r.latestInd.filter((i) => i.status !== 'calculated').map((i) => ({ indicator: i.indicator, status: i.status, reason: i.reason })) },
      uncertainty: r.uncertainty, dataBasis: basis(r.pub.used, r.pub.excludedSynthetic),
    });
  });

  // ── national renewable energy register (published) ──
  app.get('/v1/transition/jurisdictions/:code/register', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const r = await tx(p, async (q) => {
      const pub = await published(q, code);
      const latest = pub.used.filter((d) => d.kind === 'projects').at(-1);
      const rows = latest ? (await q.query<Row>('SELECT * FROM transition_projects WHERE dataset_id=$1 ORDER BY status, technology, name', [latest.id])).rows : [];
      // Baseline for the pipeline scenario: the latest complete year's operational capacity (published, coverage-checked).
      const systems = (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [code])).rows.map((x) => x.id as string);
      let baseline: { period: string; reMw: number; totalMw: number; share: number } | null = null;
      const lc = await lifecycleOf(q, code);
      for (const y of [...periodsOf(pub.used).annual].reverse()) {
        const act = activeIn(lc, systems, y);
        const yi = await yearInputs(q, pub.used, y, act);
        if (yi.basis === 'year_to_date' || yi.basis === 'none') continue;
        const k = computeIndicators(yi.obs, act, { allSystems: act }).find((i) => i.indicator === 're_capacity_share')!;
        if (k.status === 'calculated') { baseline = { period: y, reMw: k.numerator!, totalMw: k.denominator!, share: k.value! }; break; }
      }
      const capTarget = (await q.query<Row>(`SELECT t.code, t.target_value, t.target_year, t.unit FROM transition_ndc_targets t JOIN transition_datasets d ON d.id=t.dataset_id WHERE d.jurisdiction=$1 AND d.state='published' AND t.indicator='re_capacity_share' ORDER BY d.period_label DESC LIMIT 1`, [code])).rows[0] ?? null;
      return { latest, rows, pub, baseline, capTarget };
    });
    const sum = (f: (x: Row) => boolean, k: string) => { const v = r.rows.filter(f).map((x) => x[k]).filter((x) => x != null).map(num); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) * 100) / 100 : null; };
    const installed = (x: Row) => (INSTALLED_STAGES as readonly string[]).includes(x.status as string), pipe = (x: Row) => (PIPELINE_STAGES as readonly string[]).includes(x.status as string);
    const totalsFor = (f: (x: Row) => boolean) => ({ acMw: sum((x) => f(x) && x.technology !== 'battery', 'ac_mw'), dcMwp: sum((x) => f(x) && x.technology !== 'battery', 'dc_mwp'), storageMw: sum((x) => f(x) && x.technology === 'battery', 'storage_mw'), storageMwh: sum((x) => f(x) && x.technology === 'battery', 'storage_mwh') });
    // Scenario, never presented as capacity: approved-or-later renewable projects added in their planned year, with
    // fossil capacity held constant. Proposed and feasibility-stage projects are not counted.
    const firm = r.rows.filter((x) => ['approved', 'procurement', 'under_construction'].includes(x.status as string) && x.technology !== 'battery' && (RENEWABLE_TECH as readonly string[]).includes(x.technology as string) && x.ac_mw != null && x.planned_commissioning);
    const years = [...new Set(firm.map((x) => String(x.planned_commissioning).slice(0, 4)))].sort();
    let add = 0;
    const scenario = r.baseline ? years.map((y) => { add += firm.filter((x) => String(x.planned_commissioning).startsWith(y)).reduce((a, x) => a + num(x.ac_mw), 0);
      return { year: y, addedReMw: Math.round(add * 100) / 100, projectedReCapacityShare: Math.round(((r.baseline!.reMw + add) / (r.baseline!.totalMw + add)) * 1000) / 10 }; }) : [];
    if (c.req.query('format') === 'csv') {
      const n = (v: unknown) => (v == null ? null : num(v));
      const lines: unknown[][] = [['name', 'system', 'technology', 'segment', 'stage', 'stage_group', 'ac_mw', 'dc_mwp', 'storage_mw', 'storage_mwh', 'commissioned_year', 'planned_commissioning', 'responsible_org', 'data_status'],
        ...r.rows.map((x) => [x.name, x.system_id, x.technology, x.segment, x.status, installed(x) ? 'installed' : pipe(x) ? 'pipeline' : x.status, n(x.ac_mw), n(x.dc_mwp), n(x.storage_mw), n(x.storage_mwh), x.commissioned_year ?? null, x.planned_commissioning ?? null, x.responsible_org ?? null, x.data_status]),
        [], ['note', 'Installed and pipeline capacity are listed separately and never added together. AC, DC, storage power and storage energy are separate columns.'],
        ['scenario', r.baseline ? `SCENARIO, not installed capacity: ${scenario.map((x) => `${x.year} ${x.projectedReCapacityShare}%`).join('; ') || 'no approved-or-later projects with a planned date'}` : 'no complete baseline year']];
      return download(c, code, 'pipeline', { dataset: r.latest?.id ?? null }, lines, basis(r.latest ? [r.latest] : [], r.pub.excludedSynthetic));
    }
    return c.json({
      jurisdiction: code, dataset: r.latest ? { id: r.latest.id, period: r.latest.period_label, version: num(r.latest.version) } : null,
      stages: PROJECT_STAGES.filter((st) => st !== 'planned' || r.rows.some((x) => x.status === 'planned')).map((st) => ({ stage: st, projects: r.rows.filter((x) => x.status === st).length, ...totalsFor((x) => x.status === st) })),
      totals: {
        commissioned: totalsFor(installed), pipeline: totalsFor(pipe), decommissioned: totalsFor((x) => x.status === 'decommissioned'),
        note: 'Installed (commissioned, operational) and pipeline (proposed to under construction) capacity are never added together. AC, DC, storage power and storage energy are separate.',
      },
      pipelineScenario: { label: 'SCENARIO — not installed capacity', baseline: r.baseline, steps: scenario,
        assumptions: ['Only approved, procurement and under-construction renewable projects with a planned commissioning date are counted, in that year.', 'Proposed and feasibility-stage projects are excluded.', 'Fossil capacity is held at the baseline level; retirements are not modelled.', 'Battery storage is not generation capacity and is excluded.'],
        target: r.capTarget ? { code: r.capTarget.code, value: r.capTarget.target_value == null ? null : num(r.capTarget.target_value), year: r.capTarget.target_year, unit: r.capTarget.unit } : null },
      projects: r.rows.map((x) => ({ name: x.name, systemId: x.system_id, technology: x.technology, segment: x.segment, status: x.status, stageGroup: installed(x) ? 'installed' : pipe(x) ? 'pipeline' : x.status, acMw: x.ac_mw == null ? null : num(x.ac_mw), dcMwp: x.dc_mwp == null ? null : num(x.dc_mwp),
        storageMw: x.storage_mw == null ? null : num(x.storage_mw), storageMwh: x.storage_mwh == null ? null : num(x.storage_mwh), commissionedYear: x.commissioned_year ?? null, dataStatus: x.data_status,
        responsibleOrg: x.responsible_org ?? null, plannedCommissioning: x.planned_commissioning ?? null, milestones: x.milestones == null ? [] : (typeof x.milestones === 'string' ? JSON.parse(x.milestones as string) : x.milestones) })),
      dataBasis: basis(r.latest ? [r.latest] : [], r.pub.excludedSynthetic),
    });
  });

  // ── NDC tracker (published targets; progress only where an energy indicator is linked) ──
  app.get('/v1/transition/jurisdictions/:code/ndc', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const r = await tx(p, async (q) => {
      const pub = await published(q, code);
      const ndc = pub.used.filter((d) => d.kind === 'ndc').at(-1);
      const targets = ndc ? (await q.query<Row>('SELECT * FROM transition_ndc_targets WHERE dataset_id=$1 ORDER BY code', [ndc.id])).rows : [];
      const systems = (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [code])).rows.map((x) => x.id as string);
      // National indicators for every annual period with published data (stock/flow rules and coverage apply).
      // Complete years only are comparable with an annual target; a year to date is shown in the trajectory, labelled.
      const byYear = new Map<string, { ind: IndicatorValue[]; datasets: Row[] }>();
      const ytd = new Map<string, { ind: IndicatorValue[]; through: string | null }>();
      const lc = await lifecycleOf(q, code);
      for (const y of periodsOf(pub.used).annual) {
        const act = activeIn(lc, systems, y);
        const inp = await yearInputs(q, pub.used, y, act);
        const ind = computeIndicators(inp.obs, act, { allSystems: act });
        if (inp.basis === 'year_to_date') ytd.set(y, { ind, through: inp.through }); else if (inp.basis !== 'none') byYear.set(y, { ind, datasets: inp.datasets });
      }
      const pol = pub.used.filter((d) => d.kind === 'policy').at(-1);
      const items = pol ? (await q.query<Row>('SELECT * FROM transition_policy_items WHERE dataset_id=$1 ORDER BY record_type, ref', [pol.id])).rows : [];
      return { ndc, targets, byYear, ytd, pub, pol, items };
    });
    const years = [...r.byYear.keys()].sort();
    const item = (x: Row) => ({ type: x.record_type, ref: x.ref, targetCode: x.target_code ?? null, title: x.title, date: x.item_date == null ? null : String(x.item_date instanceof Date ? (x.item_date as Date).toISOString().slice(0, 10) : x.item_date).slice(0, 10),
      period: x.period_label ?? null, value: x.value == null ? null : num(x.value), unit: x.unit ?? null, status: x.status, responsible: x.responsible ?? null, evidenceRef: x.evidence_ref ?? null,
      conditionality: x.conditionality ?? null, policyVersion: x.policy_version ?? null, scenario: x.scenario ?? null, note: x.note ?? null });
    const today = await jurisdictionToday(deps.db, code, deps.now());
    return c.json({
      jurisdiction: code, dataset: r.ndc ? { id: r.ndc.id, period: r.ndc.period_label, version: num(r.ndc.version), evidenceRef: r.ndc.evidence_ref ?? null, source: r.ndc.source_statement } : null,
      targets: r.targets.map((t) => {
        const target = { ndcVersion: t.ndc_version, code: t.code, scope: t.scope, description: t.description, conditionality: t.conditionality, baselineYear: t.baseline_year ?? null, baselineValue: t.baseline_value == null ? null : num(t.baseline_value),
          targetYear: t.target_year, target: t.target_value == null ? null : { value: num(t.target_value), unit: t.unit }, direction: t.target_direction ?? null, responsibleAgency: t.responsible_agency, evidenceRef: t.evidence_ref,
          // Declared by the responsible institution; NOT calculated by Tropos.
          declaredStatus: { implementationStatus: t.implementation_status, declaredBy: t.responsible_agency ?? 'the responsible institution', note: 'Implementation status as declared by the institution, not calculated.' },
          implementationStatus: t.implementation_status,
          targetProvenance: r.ndc ? { datasetId: r.ndc.id, version: num(r.ndc.version), evidenceRef: t.evidence_ref ?? r.ndc.evidence_ref ?? null, synthetic: !!r.ndc.synthetic } : null };
        const linked = r.items.filter((x) => x.target_code === t.code).map(item);
        Object.assign(target, { group: ['economy_wide', 'other_sector'].includes(t.scope as string) ? 'economy_wide_and_other' : 'energy_and_transport',
          milestones: linked.filter((x) => x.type === 'milestone'), projections: linked.filter((x) => x.type === 'projection'), actions: linked.filter((x) => x.type === 'action'), contributions: linked.filter((x) => x.type === 'contribution') });
        if (t.scope === 'economy_wide') return { ...target, progress: { assessed: false, note: 'Economy-wide progress needs the national greenhouse-gas inventory; Tropos does not infer it from energy indicators.' } };
        if (!t.indicator) return { ...target, progress: { assessed: false, note: 'No indicator is linked to this target.' } };
        const m = methodFor(t.indicator as string);
        if (!m || m.unit !== t.unit) return { ...target, progress: { assessed: false, note: `The target unit (${t.unit ?? 'none'}) is not comparable with ${t.indicator} (${m?.unit ?? 'unknown'}).` } };
        // Latest comparable observation: the most recent year whose indicator is calculated with complete coverage.
        const latestYear = [...years].reverse().find((y) => r.byYear.get(y)!.ind.find((i) => i.indicator === t.indicator)?.status === 'calculated');
        const latestInd = latestYear ? r.byYear.get(latestYear)!.ind.find((i) => i.indicator === t.indicator)! : null;
        const newest = years.at(-1) ? r.byYear.get(years.at(-1)!)!.ind.find((i) => i.indicator === t.indicator) : null;
        const baseInd = t.baseline_year != null && r.byYear.has(String(t.baseline_year)) ? r.byYear.get(String(t.baseline_year))!.ind.find((i) => i.indicator === t.indicator) : null;
        const prog = ndcProgress({ baselineYear: t.baseline_year == null ? null : num(t.baseline_year), baselineValue: t.baseline_value == null ? null : num(t.baseline_value), targetValue: t.target_value == null ? null : num(t.target_value), targetDirection: (t.target_direction as string) ?? null },
          latestInd ? { value: latestInd.value, period: latestYear! } : null, baseInd?.status === 'calculated' ? { value: baseInd.value, period: String(t.baseline_year) } : null);
        return { ...target, progress: {
          assessed: !!latestInd, indicator: t.indicator, method: latestInd?.method ?? `${m.indicator}@${m.version}`, methodStatus: m.status,
          period: latestYear ?? null, value: latestInd?.value ?? null, unit: m.unit, inputStatus: latestInd?.inputStatus ?? null, coverage: latestInd?.coverage.level ?? newest?.coverage.level ?? 'unavailable',
          reason: latestInd ? null : newest?.reason ?? 'no published data for this indicator',
          laterUnavailable: latestYear && newest && years.at(-1) !== latestYear ? { period: years.at(-1), reason: newest.reason } : null,
          baseline: prog.baseline, gap: prog.gap, progressPct: prog.progressPct,
          indicatorProvenance: latestYear ? r.byYear.get(latestYear)!.datasets.map(dsRef) : [],
          // Observed trajectory: complete years (comparable) and any year to date (labelled, not comparable).
          trajectory: [...years.map((y) => { const i = r.byYear.get(y)!.ind.find((x) => x.indicator === t.indicator); return { period: y, kind: 'observed_complete_year', value: i?.status === 'calculated' ? i.value : null, coverage: i?.coverage.level ?? 'unavailable' }; }),
            ...[...r.ytd.entries()].map(([y, v]) => { const i = v.ind.find((x) => x.indicator === t.indicator); return { period: `${y} (to ${v.through?.slice(5) ?? '—'})`, kind: 'observed_year_to_date', value: i?.status === 'calculated' ? i.value : null, coverage: i?.coverage.level ?? 'unavailable' }; })],
          note: 'Calculated indicator against the target. Tropos never declares a target achieved; the responsible institution does.' } };
      }),
      policy: r.pol ? {
        dataset: { id: r.pol.id, period: r.pol.period_label, version: num(r.pol.version), synthetic: !!r.pol.synthetic },
        policies: r.items.filter((x) => x.record_type === 'policy').map(item),
        deadlines: r.items.filter((x) => x.record_type === 'deadline').map((x) => ({ ...item(x), overdue: x.status === 'upcoming' && item(x).date! < today })),
        actions: r.items.filter((x) => x.record_type === 'action').map(item),
        distinctions: { observations: 'calculated from published data', projections: 'scenarios declared by the institution, never observations', declaredStatus: 'implementation status as declared by the institution, not calculated' },
      } : null,
      dataBasis: basis([...(r.ndc ? [r.ndc] : []), ...(r.pol ? [r.pol] : [])], r.pub.excludedSynthetic),
      disclaimer: DISCLAIMER,
    });
  });

  // ── submissions: CSV → validation → workflow ──
  const Submit = z.object({
    jurisdiction: CODE, agencyId: z.string().max(64), kind: z.enum(DATASET_KINDS), period: PERIOD, title: z.string().min(5).max(200),
    csv: z.string().min(10).max(2_000_000, 'CSV file larger than 2 MB; split it by period or agency'), sourceStatement: z.string().min(10).max(500), evidenceRef: z.string().max(300).optional(), synthetic: z.boolean(),
  });
  app.post('/v1/transition/submissions', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Submit);
    const roles = await rolesIn(p, req.jurisdiction);
    need(roles, 'contributor');
    // Synthetic data may only be submitted where synthetic data is allowed in reports (demo/test).
    if (req.synthetic && !includeSynthetic()) throw new ApiError('conflict', 'synthetic datasets are not accepted in this environment');
    const out = await tx(p, async (q) => {
      const agency = (await q.query<Row>('SELECT 1 FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND agency_id=$3 AND role=$4', [p.userId, req.jurisdiction, req.agencyId, 'contributor'])).rows[0];
      if (!agency) throw new ApiError('forbidden', 'you can submit only on behalf of your own agency');
      const j = (await q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [req.jurisdiction])).rows[0]!;
      if (!!j.demonstration !== req.synthetic) throw new ApiError('conflict', j.demonstration
        ? 'this is a demonstration jurisdiction: it holds only synthetic data, so the submission must be marked synthetic'
        : 'synthetic data cannot be submitted to a real jurisdiction (demonstration jurisdictions only)');
      // C.9.4.7: a system retired before this period (or not yet in service) is not offered and is refused.
      const systems = activeIn(await lifecycleOf(q, req.jurisdiction), (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [req.jurisdiction])).rows.map((x) => x.id as string), req.period);
      const v = validateSubmission(req.kind, req.csv, { systems, period: req.period, synthetic: req.synthetic, targets: req.kind === 'policy' ? await ndcTargets(q, req.jurisdiction) : undefined });
      if (!v.ok || !v.parsed) return { invalid: v };
      const series = `${req.jurisdiction}|${req.kind}|${req.period}`;
      const prev = (await q.query<Row>('SELECT max(version) v FROM transition_datasets WHERE series_key=$1', [series])).rows[0];
      const id = newId('tds');
      const version = num(prev?.v) + 1;
      const now = deps.now().toISOString();
      const record = (from: string | null, to: string, role: string, note: string | null) =>
        q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, req.jurisdiction, from, to, p.userId, role, note, now]);
      // State machine enforced by the database (0028): insert as submitted, write rows, then validated.
      await q.query(`INSERT INTO transition_datasets (id,jurisdiction,agency_id,kind,title,period_label,methodology_version,series_key,version,state,synthetic,source_statement,evidence_ref,validation,submitted_by,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted',$10,$11,$12,$13,$14,$15)`,
        [id, req.jurisdiction, req.agencyId, req.kind, req.title, req.period, METHOD_REGISTER_VERSION, series, version, req.synthetic, req.sourceStatement, req.evidenceRef ?? null,
          JSON.stringify({ ok: true, rows: v.rowCount, issues: [] }), p.userId, now]);
      await record(null, 'submitted', 'contributor', null);
      const P = v.parsed;
      if (P.kind === 'observations') for (const o of P.rows) await insertObservation(q, id, req.jurisdiction, o);
      if (P.kind === 'projects') for (const o of P.rows) await q.query(`INSERT INTO transition_projects (dataset_id,jurisdiction,system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status,responsible_org,planned_commissioning,milestones) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [id, req.jurisdiction, o.systemId, o.name, o.technology, o.segment, o.status, o.acMw, o.dcMwp, o.storageMw, o.storageMwh, o.commissionedYear, o.dataStatus, o.responsibleOrg, o.plannedCommissioning, o.milestones ? JSON.stringify(o.milestones) : null]);
      if (P.kind === 'policy') for (const o of P.rows) await q.query(`INSERT INTO transition_policy_items (dataset_id,jurisdiction,record_type,ref,target_code,title,item_date,period_label,value,unit,status,responsible,evidence_ref,conditionality,policy_version,scenario,note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [id, req.jurisdiction, o.recordType, o.ref, o.targetCode, o.title, o.date, o.period, o.value, o.unit, o.status, o.responsible, o.evidenceRef, o.conditionality, o.policyVersion, o.scenario, o.note]);

      if (P.kind === 'ndc') for (const o of P.rows) await q.query(`INSERT INTO transition_ndc_targets (dataset_id,jurisdiction,ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref,baseline_value,target_direction) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [id, req.jurisdiction, o.ndcVersion, o.code, o.scope, o.description, o.conditionality, o.baselineYear, o.targetYear, o.indicator, o.targetValue, o.unit, o.responsibleAgency, o.implementationStatus, o.evidenceRef, o.baselineValue, o.targetDirection]);
      await q.query(`UPDATE transition_datasets SET state='validated' WHERE id=$1`, [id]);
      await record('submitted', 'validated', 'system', `automatic validation passed (${v.rowCount} rows)`);
      return { id, version, rows: v.rowCount };
    }).catch(dbRule);
    if ('invalid' in out) throw new ApiError('unprocessable', 'the submission did not pass validation; nothing was stored', { issues: out.invalid!.issues.slice(0, 200), rows: out.invalid!.rowCount });
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.submission.created', category: 'data_access', targetType: 'transition_dataset', targetId: out.id, detail: { jurisdiction: req.jurisdiction, kind: req.kind, period: req.period, version: out.version } }));
    return c.json({ id: out.id, state: 'validated', version: out.version, rows: out.rows }, 201);
  });

  // ── submission templates and preview (Phase 6.2 §8) ──
  // A template lists EVERY system × technology the dataset needs, with value, data_status and coverage left BLANK:
  // the submitter must state each one (a value, 0, unavailable with a reason, or not_applicable). Nothing is
  // pre-declared not applicable; where the last published release declared a technology not applicable, the note
  // column says so as a hint only.
  const TEMPLATE_SCOPES = ['generation', 'imports_exports', 'capacity', 'ev', 'projects', 'ndc', 'policy'] as const;
  app.get('/v1/transition/jurisdictions/:code/templates/:scope', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const scope = arg(z.enum(TEMPLATE_SCOPES), c.req.param('scope'));
    const period = arg(PERIOD, c.req.query('period') ?? String(deps.now().getUTCFullYear() - 1));
    const r = await tx(p, async (q) => {
      const lc = await lifecycleOf(q, code);
      const systems = (await q.query<Row>('SELECT id, name FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [code])).rows.filter((x) => activeIn(lc, [x.id as string], period).length);
      const pub = await published(q, code);
      const kind = scope === 'imports_exports' ? 'generation' : scope;
      const last = pub.used.filter((d) => d.kind === kind && String(d.period_label).length === period.length).at(-1);
      const prevNa = last ? (await observations(q, [last.id as string])).filter((o) => o.coverage === 'not_applicable').map((o) => `${o.systemId}|${o.metric}|${o.technology}`) : [];
      return { systems, last, prevNa };
    });
    const kind = scope === 'imports_exports' ? 'generation' : scope;
    const header = CSV_HEADERS[kind as keyof typeof CSV_HEADERS];
    const rows: string[][] = [];
    const add = (sys: string, metric: string, tech: string) => {
      const hint = r.prevNa.includes(`${sys}|${metric}|${tech}`) ? `hint: declared not_applicable in ${r.last!.period_label}; confirm or report a value` : '';
      rows.push([sys, period, metric, tech, '', '', hint, ...Array(header.length - 7).fill('')]);
    };
    for (const s of r.systems.map((x) => x.id as string)) {
      if (scope === 'generation') { for (const t of [...GENERATION_TECH, 'battery']) add(s, 'generation_mwh', t); add(s, 'diesel_litres', 'diesel'); }
      if (scope === 'imports_exports') { add(s, 'imports_mwh', 'all'); add(s, 'exports_mwh', 'all'); }
      if (scope === 'capacity') { for (const t of GENERATION_TECH) add(s, 'capacity_mw_ac', t); add(s, 'storage_mw', 'battery'); add(s, 'storage_mwh', 'battery'); }
      if (scope === 'ev') { add(s, 'ev_stock', 'ev_bev'); add(s, 'ev_stock', 'ev_phev'); }
    }
    if (scope === 'ev') { rows.push(['', period, 'ev_stock', 'ev_bev', '', '', 'national registry total (leave out if you report by island only)', ...Array(header.length - 7).fill('')]); }
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = [header.join(','), ...rows.map((x) => x.map(esc).join(','))].join('\n') + '\n';
    return c.body(csv, 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="tropos-transition-${code}-${scope}-${period}-template.csv"` });
  });

  // Validate without storing: row-level issues with correction guidance, the version this would create, and what the
  // indicators would look like (coverage) if this file were published alone for its period.
  const Preview = z.object({ jurisdiction: CODE, kind: z.enum(DATASET_KINDS), period: PERIOD, csv: z.string().min(10).max(2_000_000, 'CSV file larger than 2 MB; split it by period or agency'), synthetic: z.boolean() });
  app.post('/v1/transition/submissions/preview', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Preview);
    need(await rolesIn(p, req.jurisdiction), 'contributor');
    const r = await tx(p, async (q) => ({
      systems: activeIn(await lifecycleOf(q, req.jurisdiction), (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1 ORDER BY id', [req.jurisdiction])).rows.map((x) => x.id as string), req.period),
      prev: (await q.query<Row>('SELECT max(version) v FROM transition_datasets WHERE series_key=$1', [`${req.jurisdiction}|${req.kind}|${req.period}`])).rows[0],
      publishedPrev: (await q.query<Row>(`SELECT id, version FROM transition_datasets WHERE series_key=$1 AND state='published'`, [`${req.jurisdiction}|${req.kind}|${req.period}`])).rows[0] ?? null,
      demo: !!(await q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [req.jurisdiction])).rows[0]?.demonstration,
      targets: req.kind === 'policy' ? await ndcTargets(q, req.jurisdiction) : undefined,
    }));
    const v = validateSubmission(req.kind, req.csv, { systems: r.systems, period: req.period, synthetic: req.synthetic, targets: r.targets });
    const guidance = (m: string) => /duplicate row/.test(m) ? 'Keep one row per system, period, metric and technology. If a utility and a developer both report the same plant, agree which source is authoritative and submit only that row.'
      : /missing is never zero|data_status must be one of/.test(m) ? 'State every row. If the quantity is unknown, set data_status to unavailable (optionally with missing_reason). If it is truly zero, enter 0. If the technology does not exist in the system, set coverage to not_applicable.'
      : /not applicable/.test(m) ? 'A not_applicable declaration has no value. Use 0 for a confirmed zero.'
      : /period .* must equal/.test(m) ? 'Monthly figures go in a monthly dataset (period YYYY-MM); annual figures in an annual dataset (YYYY).'
      : /unknown electricity system/.test(m) ? `Use one of: ${r.systems.join(', ')}.` : null;
    const issues = v.issues.slice(0, 500).map((i) => ({ ...i, guidance: guidance(i.message) }));
    const coverage = v.ok && v.parsed?.kind === 'observations' ? computeIndicators(v.parsed.rows, r.systems, { allSystems: r.systems }).map((i) => ({ indicator: i.indicator, status: i.status, coverage: i.coverage.level, reason: i.reason })) : [];
    const blankStatus = (req.csv.split('\n').slice(1).filter((l) => l.trim() && l.split(',')[5]?.trim() === '').length);
    return c.json({
      ok: v.ok && r.demo === req.synthetic, rows: v.rowCount, issues,
      provenance: r.demo === req.synthetic ? null : (r.demo ? 'This is a demonstration jurisdiction: the submission must be marked synthetic.' : 'Synthetic data cannot be submitted to a real jurisdiction.'),
      wouldCreate: { version: num(r.prev?.v) + 1, supersedesOnPublication: r.publishedPrev ? { id: r.publishedPrev.id, version: num(r.publishedPrev.version) } : null },
      blankRows: blankStatus, indicatorPreview: coverage,
      note: 'Nothing was stored. The preview shows this file alone; on the dashboard it is combined with the other published datasets for the period.',
    });
  });

  app.get('/v1/transition/submissions', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.query('jurisdiction') ?? '');
    await rolesIn(p, code);
    // RLS: viewers see published/superseded only; contributors, reviewers and publishers see the whole queue.
    const rows = (await tx(p, (q) => q.query<Row>(`SELECT d.*, (SELECT count(*) FROM transition_reviews r WHERE r.dataset_id=d.id)::int steps FROM transition_datasets d WHERE d.jurisdiction=$1 ORDER BY d.created_at DESC LIMIT 200`, [code]))).rows;
    return c.json({ data: rows.map(dsDto) });
  });

  app.get('/v1/transition/submissions/:id', async (c) => {
    const p = requireAuth(c);
    const r = await tx(p, async (q) => {
      const d = (await q.query<Row>('SELECT * FROM transition_datasets WHERE id=$1', [c.req.param('id')])).rows[0];
      if (!d) return null;
      const table = d.kind === 'projects' ? 'transition_projects' : d.kind === 'ndc' ? 'transition_ndc_targets' : d.kind === 'policy' ? 'transition_policy_items' : 'transition_observations';
      return { d, rows: (await q.query<Row>(`SELECT * FROM ${table} WHERE dataset_id=$1 ORDER BY id LIMIT 5000`, [d.id])).rows, history: (await q.query<Row>('SELECT * FROM transition_reviews WHERE dataset_id=$1 ORDER BY at, id', [d.id])).rows };
    });
    if (!r) throw notFound('submission');
    return c.json({ ...dsDto(r.d), rows: r.rows.map(({ id: _i, dataset_id: _d, ...x }) => x), history: r.history.map((h) => ({ from: h.from_state, to: h.to_state, role: h.actor_role, actorIsYou: h.actor_user_id === p.userId, note: h.note, at: iso(h.at) })) });
  });

  // Decisions. Separation of duties: a reviewer or publisher never decides on their own submission.
  const Decide = z.object({ action: z.enum(['review', 'return', 'approve', 'publish']), note: z.string().max(1000).optional() });
  const RULES: Record<'review' | 'return' | 'approve' | 'publish', { roles: Role[]; from: string[]; to: string }> = {
    review: { roles: ['reviewer'], from: ['validated'], to: 'reviewed' },
    return: { roles: ['reviewer', 'publisher'], from: ['validated', 'reviewed'], to: 'returned' },
    approve: { roles: ['publisher'], from: ['reviewed'], to: 'approved' },
    publish: { roles: ['publisher'], from: ['approved'], to: 'published' },
  };
  app.post('/v1/transition/submissions/:id/decision', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Decide);
    const out = await tx(p, async (q) => {
      const seen = (await q.query<Row>('SELECT jurisdiction FROM transition_datasets WHERE id=$1', [c.req.param('id')])).rows[0];
      if (!seen) throw notFound('submission');
      const roles = await rolesIn(p, seen.jurisdiction as string, q);
      // Lock only after the role check: FOR UPDATE needs the UPDATE policy (reviewers and publishers).
      // Publication locks the whole series first, in version order, so that competing publications serialise
      // without deadlocking (locking the dataset row first, then the series, deadlocked under PostgreSQL).
      if (req.action === 'publish' && roles.has('publisher'))
        await q.query('SELECT id FROM transition_datasets WHERE series_key=(SELECT series_key FROM transition_datasets WHERE id=$1) ORDER BY version FOR UPDATE', [c.req.param('id')]);
      const d = roles.has('reviewer') || roles.has('publisher') ? (await q.query<Row>('SELECT * FROM transition_datasets WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0] : seen;
      if (!d) throw notFound('submission');
      const rule = RULES[req.action];
      const role = rule.roles.find((r) => roles.has(r));
      if (!role) throw new ApiError('forbidden', `${req.action} needs the ${rule.roles.join(' or ')} role`);
      if (d.submitted_by === p.userId) throw new ApiError('forbidden', 'separation of duties: you cannot review, approve or publish your own submission');
      if (!rule.from.includes(d.state as string)) throw new ApiError('conflict', `cannot ${req.action} a dataset that is ${d.state}`);
      if (req.action === 'return' && !req.note) throw new ApiError('bad_request', 'a returned dataset needs a note for the contributor');
      if (req.action === 'publish' && d.synthetic && !includeSynthetic()) throw new ApiError('conflict', 'synthetic data can never be published in this environment');
      if (req.action === 'approve' && (await q.query<Row>(`SELECT 1 FROM transition_reviews WHERE dataset_id=$1 AND to_state='reviewed' AND actor_user_id=$2`, [d.id, p.userId])).rows.length)
        throw new ApiError('forbidden', 'separation of duties: the reviewer of a dataset cannot also approve it');
      let supersedes: string | null = null;
      if (req.action === 'publish') {
        // Lock the whole series so that competing publications serialise; then refuse a stale version.
        const series = (await q.query<Row>('SELECT id, version, state FROM transition_datasets WHERE series_key=$1 ORDER BY version FOR UPDATE', [d.series_key])).rows;
        if (series.some((x) => num(x.version) > num(d.version) && (x.state === 'published' || x.state === 'superseded')))
          throw new ApiError('conflict', 'a newer version of this release has already been published; this version is stale and cannot be published');
        if ((series.find((x) => x.id === d.id)?.state ?? d.state) !== 'approved') throw new ApiError('conflict', 'this dataset is no longer awaiting publication');
        // Never overwrite: the release it replaces is superseded, and stays readable.
        const old = (await q.query<Row>(`UPDATE transition_datasets SET state='superseded' WHERE series_key=$1 AND state='published' RETURNING id`, [d.series_key])).rows;
        for (const o of old) await q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,'published','superseded',$3,'publisher',$4,$5)`, [o.id, d.jurisdiction, p.userId, `superseded by ${d.id}`, deps.now().toISOString()]);
        supersedes = (old[0]?.id as string) ?? null;
      }
      await q.query('UPDATE transition_datasets SET state=$2, supersedes_id=coalesce($3, supersedes_id) WHERE id=$1', [d.id, rule.to, supersedes]);
      await q.query(`INSERT INTO transition_reviews (dataset_id,jurisdiction,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [d.id, d.jurisdiction, d.state, rule.to, p.userId, role, req.note ?? null, deps.now().toISOString()]);
      let manifest: { sha256: string } | null = null;
      if (req.action === 'publish') manifest = await writeManifest(q, { ...d, state: 'published', supersedes_id: supersedes ?? d.supersedes_id }, p.userId, deps.now().toISOString());
      return { id: d.id as string, jurisdiction: d.jurisdiction as string, from: d.state as string, to: rule.to, manifest };
    }).catch(dbRule);
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: `transition.dataset.${req.action}`, category: 'data_access', targetType: 'transition_dataset', targetId: out.id, detail: { jurisdiction: out.jurisdiction, from: out.from, to: out.to } }));
    return c.json({ id: out.id, state: out.to, ...(out.manifest ? { manifestSha256: out.manifest.sha256 } : {}) });
  });

  // A release manifest: the database-computed hash is re-checked, and the outputs are reproduced from the recorded
  // inputs (or the stored outputs stand when the methods have changed since issue). Legacy releases say so.
  app.get('/v1/transition/releases/:datasetId', async (c) => {
    const p = requireAuth(c);
    const out = await tx(p, async (q) => {
      const row = (await q.query<Row>('SELECT r.*, transition_manifest_sha256(r.manifest) recomputed FROM transition_releases r WHERE dataset_id=$1', [c.req.param('datasetId')])).rows[0];
      if (!row) {
        const legacy = (await q.query<Row>('SELECT * FROM transition_legacy_releases WHERE dataset_id=$1', [c.req.param('datasetId')])).rows[0];
        return legacy ? { legacy } : null;
      }
      const manifest = typeof row.manifest === 'string' ? JSON.parse(row.manifest) : row.manifest;
      return { row, manifest, reproduction: await reproduce(q, manifest) };
    });
    if (!out) throw notFound('release');
    if ('legacy' in out) return c.json({ datasetId: out.legacy!.dataset_id, legacy: true, manifest: null, reason: out.legacy!.reason, verified: null });
    const { row, manifest, reproduction } = out;
    return c.json({ datasetId: row.dataset_id, jurisdiction: row.jurisdiction, period: row.period_label, legacy: false, manifest, sha256: row.manifest_sha256,
      hashBasis: 'SHA-256 of the manifest as PostgreSQL jsonb text, computed by the database', verified: row.recomputed === row.manifest_sha256, reproduction, publishedAt: iso(row.published_at) });
  });

  // Release history: every issued release of the jurisdiction (current and superseded), each with its manifest hash
  // checked against the database, or marked legacy. Each manifest downloads from /releases/:datasetId.
  app.get('/v1/transition/jurisdictions/:code/releases', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const rows = await tx(p, async (q) => (await q.query<Row>(`SELECT d.id, d.kind, d.title, d.period_label, d.version, d.state, d.synthetic, d.methodology_version, d.supersedes_id,
        r.manifest_sha256, r.published_at, transition_manifest_sha256(r.manifest) = r.manifest_sha256 AS verified, l.reason AS legacy_reason
      FROM transition_datasets d LEFT JOIN transition_releases r ON r.dataset_id=d.id LEFT JOIN transition_legacy_releases l ON l.dataset_id=d.id
      WHERE d.jurisdiction=$1 AND d.state IN ('published','superseded') ORDER BY d.period_label DESC, d.kind, d.version DESC`, [code])).rows);
    const shown = includeSynthetic() ? rows : rows.filter((d) => !d.synthetic);
    return c.json({ jurisdiction: code, releases: shown.map((d) => ({ datasetId: d.id, kind: d.kind, title: d.title, period: d.period_label, version: num(d.version), state: d.state, synthetic: !!d.synthetic,
      methodologyVersion: d.methodology_version, supersedesId: d.supersedes_id ?? null, manifestSha256: d.manifest_sha256 ?? null, publishedAt: iso(d.published_at), verified: d.manifest_sha256 ? d.verified === true : null,
      legacy: d.legacy_reason != null, legacyReason: d.legacy_reason ?? null })), excludedSyntheticReleases: rows.length - shown.length,
      note: 'A superseded release stays readable and is never overwritten. Legacy releases were issued before manifests were recorded and have none.' });
  });

  // Country-owned regional sharing decision (publishers only).
  const Share = z.object({ optIn: z.boolean(), reason: z.string().min(3).max(300) });
  app.post('/v1/transition/jurisdictions/:code/sharing', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    const req = await body(c, Share);
    need(await rolesIn(p, code), 'publisher');
    // The app role has no write grant on jurisdictions: the publisher check above is the authorisation.
    await deps.db.sys(async (q) => {
      await q.query('UPDATE transition_jurisdictions SET regional_opt_in=$2, opt_in_decided_by=$3, opt_in_decided_at=$4 WHERE code=$1', [code, req.optIn, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: `transition.sharing.${req.optIn ? 'opt_in' : 'opt_out'}`, category: 'config', targetType: 'jurisdiction', targetId: code, detail: { reason: req.reason } });
    });
    return c.json({ jurisdiction: code, regionalOptIn: req.optIn });
  });

  // ── CARICOM regional comparison: published, opted-in, harmonised data only ──
  app.get('/v1/transition/regional', async (c) => {
    const p = requireAuth(c);
    // C.10.3C: `period` may be left out (the latest year two countries share); `jurisdictions` limits the comparison to
    // the countries asked for, so comparability is judged over exactly those.
    const periodQ = c.req.query('period');
    const asked = periodQ == null ? null : arg(PERIOD, periodQ);
    const only = arg(z.array(CODE).min(1).max(8).optional(), c.req.query('jurisdictions') ? [...new Set(c.req.query('jurisdictions')!.split(','))] : undefined);
    const member = await tx(p, async (q) => ({ codes: (await q.query<Row>('SELECT DISTINCT jurisdiction FROM transition_members WHERE user_id=$1', [p.userId])).rows.map((x) => x.jurisdiction as string),
      regional: (await q.query<Row>('SELECT 1 FROM transition_regional_members WHERE user_id=$1 LIMIT 1', [p.userId])).rows.length > 0 }));
    if (!member.regional && !member.codes.length) throw new ApiError('forbidden', 'no Tropos Transition access for this account');
    // Cross-country by design, so read with the system role, but ONLY published datasets of jurisdictions that opted
    // in. Nothing unpublished, nothing from a jurisdiction that has not opted in, no row-level data returned.
    const { shared, selectable, period, r } = await deps.db.sys(async (q) => {
      const js = (await q.query<Row>('SELECT code, name, regional_opt_in FROM transition_jurisdictions ORDER BY code')).rows;
      const unknown = (only ?? []).filter((x) => !js.some((j) => j.code === x));
      if (unknown.length) throw new ApiError('bad_request', `unknown jurisdiction: ${unknown.join(', ')}`);
      const all = (await q.query<Row>(`SELECT d.jurisdiction, d.kind, d.period_label, d.synthetic FROM transition_datasets d JOIN transition_jurisdictions j ON j.code=d.jurisdiction WHERE j.regional_opt_in AND d.state='published' AND d.kind IN ('generation','capacity','ev')`)).rows;
      const selectable = all.filter((d) => includeSynthetic() || !d.synthetic).map((d) => ({ jurisdiction: d.jurisdiction as string, kind: d.kind as string, period: d.period_label as string }));
      const period = asked ?? defaultComparisonPeriod(selectable) ?? String(deps.now().getUTCFullYear() - 1);
      return { shared: js, selectable, period, r: {
        js: js.filter((j) => !only || only.includes(j.code as string)),
        ds: (await q.query<Row>(`SELECT d.*, rel.published_at FROM transition_datasets d JOIN transition_jurisdictions j ON j.code=d.jurisdiction LEFT JOIN transition_releases rel ON rel.dataset_id=d.id
          WHERE j.regional_opt_in AND d.state='published' AND (d.period_label=$1 OR d.period_label LIKE $1 || '-%') AND d.kind IN ('generation','capacity','ev') AND ($2::text[] IS NULL OR d.jurisdiction = ANY($2))`, [period, only ?? null])).rows,
        sys: (await q.query<Row>(`SELECT s.id, s.jurisdiction, s.name, s.commissioned_on::text AS commissioned_on, s.retired_on::text AS retired_on FROM transition_systems s JOIN transition_jurisdictions j ON j.code=s.jurisdiction WHERE j.regional_opt_in`)).rows,
      } };
    });
    const ds = includeSynthetic() ? r.ds : r.ds.filter((d) => !d.synthetic);
    const perJ = new Map<string, Awaited<ReturnType<typeof periodInputs>>>();
    await deps.db.sys(async (q) => { for (const j of new Set(ds.map((d) => d.jurisdiction as string))) perJ.set(j, await periodInputs(q, ds.filter((d) => d.jurisdiction === j), period)); });
    const versions = new Set(ds.map((d) => d.methodology_version as string));
    const rows = r.js.map((j) => {
      if (!j.regional_opt_in) return { jurisdiction: j.code, name: j.name, included: false, reason: 'Not shared: the country has not opted in to regional sharing.' };
      const mine = ds.filter((d) => d.jurisdiction === j.code);
      if (!mine.length) return { jurisdiction: j.code, name: j.name, included: false, reason: `No published data for ${period}.` };
      const jsys = r.sys.filter((s) => s.jurisdiction === j.code);
      const systems = activeIn(new Map(jsys.map((s) => [s.id as string, { commissioned: (s.commissioned_on as string | null) ?? null, retired: (s.retired_on as string | null) ?? null }])), jsys.map((s) => s.id as string), period);
      const input = perJ.get(j.code as string)!;
      const ind = computeIndicators(input.obs, systems, { allSystems: systems });
      const measures = comparisonValues(ind, generationMix(input.obs, systems, systems));
      // What this country published for the period, of the three kinds that may be compared across countries.
      const reporting = ['generation', 'capacity', 'ev'].map((kind) => {
        const used = input.datasets.filter((d) => d.kind === kind);
        return { kind, published: used.length > 0, datasets: used.length, version: used.length === 1 ? num(used[0]!.version) : null, publishedAt: iso(used.map((d) => d.published_at).filter(Boolean).sort().at(-1) ?? null) };
      });
      const pick = (k: string) => { const x = ind.find((i) => i.indicator === k)!; return { value: x.value, unit: x.unit, inputStatus: x.inputStatus, reason: x.reason, coverage: x.coverage.level, method: x.method }; };
      const periods = [...new Set(mine.filter((d) => OBS_KINDS.includes(d.kind as string)).map((d) => d.period_label as string))].sort();
      return { jurisdiction: j.code, name: j.name, included: true, measures, reporting, systems: jsys.filter((s) => systems.includes(s.id as string)).map((s) => s.name), synthetic: mine.some((d) => d.synthetic), methodologyVersions: [...new Set(mine.map((d) => d.methodology_version))],
        compatibility: { periodBasis: periods.includes(period) ? (period.length === 4 ? 'annual dataset' : 'monthly dataset') : periods.length ? `${periods.length} monthly datasets` : 'none', boundary: systems,
          methods: Object.fromEntries(['re_generation_share', 're_capacity_share'].map((k) => [k, ind.find((i) => i.indicator === k)?.method ?? null])) },
        reGenerationShare: pick('re_generation_share'), reSupplyShare: pick('re_supply_share'), reCapacityShare: pick('re_capacity_share'), fossilGenerationShare: pick('fossil_generation_share'), evStock: pick('ev_stock') };
    });
    // MRV-03: comparability is assessed per indicator over the countries with usable values (shared, unit-tested).
    const REGIONAL_KEYS = ['re_generation_share', 're_supply_share', 're_capacity_share', 'fossil_generation_share', 'ev_stock'] as const;
    const FIELD: Record<(typeof REGIONAL_KEYS)[number], string> = { re_generation_share: 'reGenerationShare', re_supply_share: 'reSupplyShare', re_capacity_share: 'reCapacityShare', fossil_generation_share: 'fossilGenerationShare', ev_stock: 'evStock' };
    const entries: RegionalEntry[] = rows.filter((x) => x.included).map((x: any) => ({ jurisdiction: x.jurisdiction, synthetic: x.synthetic, periodBasis: x.compatibility.periodBasis,
      registerVersions: x.methodologyVersions, indicators: Object.fromEntries(REGIONAL_KEYS.map((k) => [k, x[FIELD[k]]])) }));
    const assessed = assessComparability(entries, REGIONAL_KEYS);
    // C.10.3C: the same assessment for every comparison measure, over exactly the countries asked for.
    const comparability = assessComparability(rows.filter((x) => x.included).map((x: any) => ({ jurisdiction: x.jurisdiction, synthetic: x.synthetic, periodBasis: x.compatibility.periodBasis,
      registerVersions: x.methodologyVersions, indicators: x.measures })), COMPARISON_MEASURES.map((m) => m.key));
    const issues = [...assessed.issues, ...(entries.length === 0 ? ['No country has published, shared data for this period.'] : [])];
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'transition.regional.viewed', category: 'data_access', targetType: 'region', targetId: 'CARICOM', detail: { period, jurisdictions: only ?? 'all' } }));
    return c.json({
      // The countries to choose from, and whether this account can open their own dashboard (its own membership only).
      countries: shared.map((j) => ({ code: j.code, name: j.name, shared: !!j.regional_opt_in, dashboardAccess: member.codes.includes(j.code as string) })),
      // Every period with shared data and the countries that published it, so a choice says how many it can compare.
      availablePeriods: [...new Set(selectable.map((d) => d.period))].sort().map((x) => ({ period: x, granularity: granularityOf(x), countries: [...new Set(selectable.filter((d) => d.period === x).map((d) => d.jurisdiction))].sort() })),
      measures: COMPARISON_MEASURES, comparability: comparability.indicators,
      period, region: 'CARICOM', harmonised: versions.size <= 1, methodologyVersions: [...versions], jurisdictions: rows,
      compatibility: { comparable: assessed.comparable, assessment: assessed.assessment, indicators: assessed.indicators, issues,
        boundaryNote: 'Each country is shown for its own declared electricity systems; boundaries are listed per country and are not adjusted.' },
      dataBasis: basis(ds, r.ds.length - ds.length),
      note: 'Only published data that each country has chosen to share regionally, calculated with one methodology version. Not official regional statistics unless stated by the institutions concerned.',
    });
  });

  // ── annual report card and machine-readable export ──
  app.get('/v1/transition/jurisdictions/:code/report', async (c) => {
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    await rolesIn(p, code);
    const period = arg(PERIOD, c.req.query('period') ?? '');
    const format = c.req.query('format') === 'csv' ? 'csv' : c.req.query('format') === 'evidence' ? 'evidence' : 'json';
    const r = await tx(p, async (q) => {
      const all = await published(q, code);
      const inputs = await periodInputs(q, all.used, period);
      const others = all.used.filter((d) => !OBS_KINDS.includes(d.kind as string) && d.period_label === period);
      const used = [...inputs.datasets, ...others];
      const pub = { used, excludedSynthetic: all.excludedSynthetic };
      const systems = activeIn(await lifecycleOf(q, code), (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [code])).rows.map((x) => x.id as string), period);
      const ind = computeIndicators(inputs.obs, systems, { allSystems: systems });
      const ids = used.map((d) => d.id);
      const approvals = used.length ? (await q.query<Row>(`SELECT dataset_id, to_state, actor_role, at FROM transition_reviews WHERE dataset_id = ANY($1) AND to_state IN ('reviewed','approved','published') ORDER BY at`, [ids])).rows : [];
      const releases = used.length ? (await q.query<Row>('SELECT dataset_id, manifest_sha256, published_at, manifest FROM transition_releases WHERE dataset_id = ANY($1) ORDER BY published_at', [ids])).rows : [];
      const legacy = used.length ? (await q.query<Row>('SELECT dataset_id FROM transition_legacy_releases WHERE dataset_id = ANY($1)', [ids])).rows.map((x) => x.dataset_id) : [];
      const decisions = format === 'evidence' ? await methodApprovals(q, code) : [];
      return { pub, ind, approvals, releases, legacy, notes: inputs.notes, decisions };
    });
    const datasets = r.pub.used.map((d) => ({ id: d.id, kind: d.kind, title: d.title, period: d.period_label, version: num(d.version), methodologyVersion: d.methodology_version, source: d.source_statement, evidenceRef: d.evidence_ref ?? null, synthetic: !!d.synthetic,
      approvals: r.approvals.filter((a) => a.dataset_id === d.id).map((a) => ({ step: a.to_state, role: a.actor_role, at: iso(a.at) })),
      release: (() => { const x = r.releases.find((y) => y.dataset_id === d.id); return x ? { manifestSha256: x.manifest_sha256, publishedAt: iso(x.published_at), legacy: false } : r.legacy.includes(d.id) ? { manifestSha256: null, publishedAt: null, legacy: true } : null; })() }));
    // The latest issued release for this period, with its outputs AS ISSUED. Live figures use the current register;
    // where a method version differs from the one issued, both are shown and the issued figure is not replaced.
    const latest = [...r.releases].reverse().find((x) => { const m = typeof x.manifest === 'string' ? JSON.parse(x.manifest) : x.manifest; return m?.outputs?.length; });
    const issuedManifest = latest ? (typeof latest.manifest === 'string' ? JSON.parse(latest.manifest as string) : latest.manifest) : null;
    const asIssued = issuedManifest ? { datasetId: latest!.dataset_id, manifestSha256: latest!.manifest_sha256, outputs: (issuedManifest.outputs as any[]).map((o) => {
      const live = r.ind.find((i) => i.indicator === o.indicator);
      return { indicator: o.indicator, method: o.method, value: o.value, status: o.status, coverage: o.coverage, liveMethod: live?.method ?? null, sameMethod: live?.method === o.method, liveValue: live?.value ?? null };
    }) } : null;
    const report = { jurisdiction: code, period, granularity: granularityOf(period), periodNotes: r.notes, indicators: r.ind, asIssued, datasets, methodRegister: METHOD_REGISTER_VERSION, methodologyRegister: TRANSITION_METHODS, factors: TRANSITION_FACTORS, dataBasis: basis(r.pub.used, r.pub.excludedSynthetic), disclaimer: DISCLAIMER, generatedAt: deps.now().toISOString() };
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: `transition.report.${format}`, category: 'data_access', targetType: 'jurisdiction', targetId: code, detail: { period } }));
    if (format === 'evidence') {
      // Methodology and evidence package: everything a reviewer needs to re-check the figures, with full manifests.
      return c.json({ ...report, packageKind: 'tropos.transition.evidence/1', methodApprovals: r.decisions,
        manifests: r.releases.map((x) => ({ datasetId: x.dataset_id, sha256: x.manifest_sha256, manifest: typeof x.manifest === 'string' ? JSON.parse(x.manifest as string) : x.manifest })),
        verify: 'Each manifest hash is the SHA-256 of the manifest as PostgreSQL jsonb text; GET /v1/transition/releases/{datasetId} re-checks it and reproduces the outputs.' }, 200,
        { 'content-disposition': `attachment; filename="tropos-transition-${code}-${period}-evidence.json"` });
    }
    if (format === 'csv') {
      const lines = [['jurisdiction', 'period', 'indicator', 'value', 'unit', 'status', 'coverage', 'input_status', 'numerator', 'denominator', 'method', 'factor', 'reason'],
        ...r.ind.map((i) => [code, period, i.indicator, i.value, i.unit, i.status, i.coverage.level, i.inputStatus, i.numerator, i.denominator, i.method, i.factor ? `${i.factor.id} (${i.factor.status})` : null, i.reason]),
        [], ['data_basis', report.dataBasis.official ? 'official' : `not official: ${report.dataBasis.reasons.join(' ')}`], ['disclaimer', DISCLAIMER]];
      return c.body(toCsv(lines), 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="tropos-transition-${code}-${period}.csv"` });
    }
    return c.json(report);
  });
}

/** A database integrity rule (migration 0028 triggers) refused the change: report it as a conflict or a refusal,
 *  never as a server error. Concurrent submissions racing for the same version surface as a conflict too. */
function dbRule(e: unknown): never {
  const code = (e as { code?: string }).code;
  const msg = (e as Error).message;
  if (code === '42501') throw new ApiError('forbidden', msg);
  if (code === '23514') throw new ApiError('conflict', msg);
  if (code === '23505') throw new ApiError('conflict', 'another submission or decision for this release happened at the same time; reload and try again');
  throw e;
}

/** CSV with spreadsheet formula injection neutralised (a leading = + - @ is quoted). Unknown values stay empty. */
export function toCsv(lines: unknown[][]): string {
  const esc = csvCell; // shared formula-safe encoder (Phase 6.6)
  return lines.map((l) => l.map(esc).join(',')).join('\n');
}
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** Canonical JSON: keys sorted at every level, so the same manifest always hashes the same. */
function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
}
const dsRef = (d: Row) => ({ id: d.id, kind: d.kind, period: d.period_label, version: num(d.version), register: d.methodology_version, synthetic: !!d.synthetic });

function dsDto(d: Row) {
  return { id: d.id, jurisdiction: d.jurisdiction, agencyId: d.agency_id, kind: d.kind, title: d.title, period: d.period_label, version: num(d.version), state: d.state, synthetic: !!d.synthetic,
    methodologyVersion: d.methodology_version, source: d.source_statement, evidenceRef: d.evidence_ref ?? null, validation: d.validation, supersedesId: d.supersedes_id ?? null, createdAt: iso(d.created_at) };
}
