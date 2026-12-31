// Cross-product reporting (Phase C.5.5): consenting organisations' Operations and Energy aggregates offered to a
// jurisdiction's institutions. Contract and threat model: docs/75-cross-product-reporting.md.
//
//  • Disabled unless CROSS_PRODUCT_REPORTING=on (default off; production refuses on). Disabled → 503 capability_disabled.
//  • Consent: per organisation, indicator and jurisdiction, granted and revoked only by that organisation's
//    administrator (org_admin). Platform administrators cannot consent for an organisation. Revocation withdraws open
//    contributions that relied on it.
//  • Authority: only a Transition contributor of the jurisdiction prepares a contribution, for their own agency. Review
//    and acceptance follow the Transition rules (different people; nobody decides on their own preparation). Nothing is
//    ever published by Tropos; "accepted" is the institution's decision to use it as an input.
//  • What leaves this module: aggregates by period with small-count (records and organisations) and secondary
//    suppression, a coverage statement and provenance. Never organisation names or ids, sites, sessions, drivers,
//    vehicles, customers or money. The tables have no grant to the application role (migration 0046).
import { inService, usable } from '../services/energy-basis';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { CONTRIBUTION_INDICATORS, CONTRIBUTION_MAX_SHARE, CONTRIBUTION_METHOD_VERSION, CONTRIBUTION_MIN_ORGANISATIONS, CONTRIBUTION_MIN_RECORDS, CONTRIBUTION_RULES, contributionIndicator, localPeriod,
  type ContributionIndicator } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, arg, audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Principal } from '../auth/principal';
import type { Queryable } from '../db/db';
import { CapabilityDisabledError } from '../integrations/disabled';
import { decideRelease, ledgerEntry, type Cell, type DisclosurePolicy, type LedgerEntry, type ReleaseStatus, type Snapshot } from '../services/disclosure';

type Row = Record<string, unknown>;
type TrRole = 'viewer' | 'contributor' | 'reviewer' | 'publisher';
const CODE = z.string().regex(/^[A-Z]{2}$/);
// C.6.0 (defect C): fixed annual granularity. A month is released only as a cell of its year's grid, so a separately
// requested month can never be combined with an annual total to recover a suppressed month.
const YEAR = z.string().regex(/^\d{4}$/, 'contributions are prepared for a calendar year (YYYY); months are shown within the year');
const INDICATOR = z.string().refine((x) => !!contributionIndicator(x), 'unknown indicator');
export const CONTRIBUTION_POLICY: DisclosurePolicy = { minRecords: CONTRIBUTION_MIN_RECORDS, minOrganisations: CONTRIBUTION_MIN_ORGANISATIONS, maxShare: CONTRIBUTION_MAX_SHARE };

export interface ContributionResult {
  indicator: Omit<ContributionIndicator, 'record'> & { record: string };
  jurisdiction: string; period: string; timezone: string;
  status: 'published' | 'partly_suppressed' | 'withheld';
  total: Cell & { organisations: number | null };
  cells: Cell[];
  reasons: string[];
  coverage: { consentingOrganisationsWithData: number | null; note: string };
  quality: { excludedRecords: null; excludedRecordsBand: string | null; note: string };
  suppression: { minRecords: number; minOrganisations: number; maxShare: number; revisions: string; secondary: true; sticky: true; suppressedCells: number; policyStatus: string };
  synthetic: boolean;
  provenance: { products: string[]; methodVersion: string; generatedAt: string; basis: string };
}

/** Aggregate rows for one indicator, jurisdiction and year: month × organisation × record key. For sessions the key is
 *  constant (n counts sessions, each counted once); for generation it is the site, so a site that reports in many months
 *  is still ONE contributor to the year (C.6.0 defect A). Only counts and sums leave the database. */
async function units(q: Queryable, o: { code: string; indicator: ContributionIndicator; from: string; to: string; tz: string; demonstration: boolean }) {
  const args = [o.from, o.to, o.code, o.tz, o.demonstration];
  if (o.indicator.product === 'operations') {
    // C.6.0 (defect B): public indicators count PUBLIC sites only; restricted (fleet, workplace) charging is excluded.
    const rows = (await q.query<Row>(`SELECT to_char(cs.ended_at AT TIME ZONE $4, 'YYYY-MM') m, s.tenant_id t,
        count(*) FILTER (WHERE cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL) n,
        coalesce(sum(cs.meter_stop_wh - cs.meter_start_wh) FILTER (WHERE cs.meter_stop_wh IS NOT NULL AND cs.meter_start_wh IS NOT NULL), 0) / 1e6 mwh,
        count(*) FILTER (WHERE cs.meter_stop_wh IS NULL OR cs.meter_start_wh IS NULL) bad
      FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND s.territory=$3 AND s.access='public' AND cs.simulated = $5
      GROUP BY 1, 2`, args)).rows;
    return rows.map((r) => ({ m: String(r.m), t: String(r.t), key: 's', n: num(r.n), mwh: num(r.mwh), bad: num(r.bad) }));
  }
  // Generation: a site is synthetic for the year if any of its intervals is simulated (a mixed site never counts as real).
  const rows = (await q.query<Row>(`WITH site AS (SELECT e.id, e.tenant_id, e.timezone, e.commissioned_on, e.closed_on, bool_or(i.quality = 'simulated') sim FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id
        WHERE i.interval_start >= $1 AND i.interval_start < $2 AND e.territory=$3 GROUP BY e.id)
      SELECT to_char(i.interval_start AT TIME ZONE $4, 'YYYY-MM') m, s.tenant_id t, s.id k,
        count(${usable('generation_kwh', 'i.')}) good,
        coalesce(sum(${usable('generation_kwh', 'i.')}), 0) / 1000.0 mwh,
        count(*) - count(${usable('generation_kwh', 'i.')}) bad
      FROM energy_intervals i JOIN site s ON s.id=i.energy_site_id
      WHERE i.interval_start >= $1 AND i.interval_start < $2 AND s.sim = $5 AND ${inService('i', 's')}
      GROUP BY 1, 2, 3`, args)).rows;
  return rows.map((r) => ({ m: String(r.m), t: String(r.t), key: String(r.k), n: num(r.good) > 0 ? 1 : 0, mwh: num(r.mwh), bad: num(r.bad) }));
}

/** Compute the release for one year grid, checked against every earlier release of that grid (`ledger`). */
export async function computeContribution(q: Queryable, o: { code: string; indicator: ContributionIndicator; period: string; demonstration: boolean; consenting: string[]; now: Date; ledger?: LedgerEntry[]; linked?: LedgerEntry[]; policy?: DisclosurePolicy }): Promise<ContributionResult> {
  const tz = String((await q.query<Row>('SELECT timezone FROM territories WHERE code=$1', [o.code])).rows[0]?.timezone ?? 'UTC');
  const year = YEAR.safeParse(o.period);
  const p = year.success ? localPeriod(o.period, tz) : null;
  if (!p || p.kind !== 'year') throw new ApiError('bad_request', 'contributions are prepared for a calendar year (YYYY); months are shown within the year');
  const all = await units(q, { code: o.code, indicator: o.indicator, from: p.from, to: p.to, tz, demonstration: o.demonstration });
  const mine = all.filter((r) => o.consenting.includes(r.t));
  const months = Array.from({ length: 12 }, (_, i) => `${o.period}-${String(i + 1).padStart(2, '0')}`);
  const sessions = o.indicator.unit === 'sessions';
  const round = (v: number) => (sessions ? Math.round(v) : Math.round(v * 1000) / 1000);
  const rel = decideRelease(mine.filter((r) => r.n > 0).map((r) => ({ m: r.m, t: r.t, key: r.key, n: r.n, value: sessions ? r.n : r.mwh })), months,
    { policy: o.policy ?? CONTRIBUTION_POLICY, distinctKeys: o.indicator.record === 'site', ledger: o.ledger ?? [], linked: o.linked ?? [], round });
  const bad = mine.reduce((s, r) => s + r.bad, 0);
  const { record, ...ind } = o.indicator;
  const released = rel.total.status === 'published';
  // C.7.1 (C7-06): everything in the response is disclosure-controlled, not just the figures.
  //  • Not released, for whatever reason (no consent, no data, small, dominated, revision): one status, one generic
  //    reason, every cell 'suppressed'. Distinct reasons or a no-data/suppressed pattern would tell the institution which
  //    months a few organisations were active in, or that an organisation's consent or data changed.
  //  • Excluded records: a band only ('0', '1–4', '5+'), only with a released total, and only if it matches every earlier
  //    release of the year (otherwise it would difference); never an exact count.
  const band = bad === 0 ? '0' : bad < CONTRIBUTION_MIN_RECORDS ? `1–${CONTRIBUTION_MIN_RECORDS - 1}` : `${CONTRIBUTION_MIN_RECORDS}+`;
  const bandShown = released && (o.ledger ?? []).every((L) => !L.total || (L as LedgerEntry & { band?: string }).band === undefined || (L as LedgerEntry & { band?: string }).band === band);
  const internal: ReleaseStatus | 'no_consent' = o.consenting.length === 0 ? 'no_consent' : rel.status;
  const out = released
    ? { status: rel.status as ContributionResult['status'], total: rel.total, cells: rel.cells, reasons: rel.reasons }
    : { status: 'withheld' as const, total: { period: 'total', value: null, records: null, status: 'suppressed' as const, organisations: null }, reasons: [WITHHELD_REASON],
      cells: rel.cells.map((c) => ({ period: c.period, value: null, records: null, status: 'suppressed' as const })) };
  return {
    indicator: { ...ind, record: record === 'session' ? 'charging session' : 'monitored site' },
    jurisdiction: o.code, period: o.period, timezone: tz, ...out,
    // Coverage is stated only for released figures, and only for consenting organisations: how many other organisations
    // hold data (and whether any exist) is not disclosed.
    coverage: { consentingOrganisationsWithData: released ? rel.total.organisations : null,
      note: 'Consenting organisations only. Tropos does not state how many other organisations hold data, does not know the jurisdiction\'s total, and never scales figures up.' },
    quality: { excludedRecords: null, excludedRecordsBand: bandShown ? band : null,
      note: (o.indicator.product === 'operations' ? 'Sessions without both meter readings are excluded, never estimated.' : 'Missing and suspect intervals are excluded, never filled.') + ' Only a band is given, and only when it cannot be compared with an earlier release.' },
    suppression: { ...CONTRIBUTION_POLICY, revisions: (o.policy ?? CONTRIBUTION_POLICY).revisions ?? 'frozen', secondary: true, sticky: true, suppressedCells: out.cells.filter((c) => c.status === 'suppressed').length,
      policyStatus: 'Demonstration defaults, not an approved statistical disclosure policy (DEC-C5-01).' },
    synthetic: o.demonstration,
    provenance: { products: [o.indicator.product === 'operations' ? 'Tropos Operations (public charging sessions)' : 'Tropos Energy (monitoring intervals)'], methodVersion: CONTRIBUTION_METHOD_VERSION, generatedAt: o.now.toISOString(),
      basis: o.demonstration ? 'SYNTHETIC demonstration records only (demonstration jurisdiction).' : 'Recorded data of consenting organisations; synthetic records are always excluded.' },
    // Kept for the ledger only; stripped before any response (see `publicView`).
    ...({ _orgs: rel.orgs, _snapshot: rel.snapshot, _status: internal, _band: band, _reasons: rel.reasons } as object),
  };
}

/** The ledger entries of a grid, oldest first. */
async function ledgerOf(q: Queryable, code: string, indicator: string, year: string): Promise<LedgerEntry[]> {
  return (await q.query<Row>('SELECT orgs, release FROM ecosystem_release_ledger WHERE jurisdiction=$1 AND indicator=$2 AND year=$3 ORDER BY id', [code, indicator, year])).rows
    .map((r) => ({ ...(typeof r.release === 'string' ? JSON.parse(r.release) : r.release), orgs: r.orgs as string[] }));
}
const publicView = (r: ContributionResult) => { const { _orgs: _o, _snapshot: _s, _status: _st, _band: _b, _reasons: _r, ...rest } = r as ContributionResult & Record<string, unknown>; return rest as ContributionResult; };
type Internal = { _orgs: string[]; _snapshot: Snapshot; _status: string; _band: string; _reasons: string[] };
/** The one reason given whenever a year is not released (C7-06: the specific cause is recorded for audit only). */
export const WITHHELD_REASON = 'Not released. Either there is not enough consenting data to release this year safely, or releasing it now would reveal a change attributable to a few organisations. Tropos does not say which, because the reason itself could disclose it.';
/** Indicators over the same records (C7-06): their record counts are the same statistic. */
const linkedOf = (id: string) => { const i = contributionIndicator(id)!; return CONTRIBUTION_INDICATORS.filter((x) => x.id !== id && x.product === i.product && x.record === i.record).map((x) => x.id); };

/** Ends the consent of an organisation to be counted; answers how many contributions under review went with it. Also used while a restored system is reconciled. */
export async function endReportingConsent(q: Queryable, c: Context<Env>, cur: Row, userId: string, at: Date, because: Record<string, unknown> = {}): Promise<number> {
  const now = at.toISOString();
  await q.query('UPDATE ecosystem_consents SET revoked_at=$2, revoked_by=$3 WHERE id=$1', [cur.id, now, userId]);
  // Contributions under review that relied on this consent are withdrawn; accepted ones keep their history.
  const w = (await q.query<Row>(`UPDATE ecosystem_contributions SET state='withdrawn', updated_at=$2 WHERE $1 = ANY(consent_ids) AND state IN ('submitted','reviewed') RETURNING id, state`, [cur.id, now])).rows;
  for (const x of w) await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,NULL,'withdrawn',NULL,'system',$2,$3)`, [x.id, 'a contributing organisation revoked its consent', now]);
  await audit(q, c, { tenantId: cur.tenant_id as string, action: 'ecosystem.consent.revoked', category: 'consent', targetType: 'ecosystem_consent', targetId: String(cur.id), detail: { jurisdiction: cur.jurisdiction, indicator: cur.indicator, withdrawnContributions: w.length, ...because } });
  return w.length;
}

export function registerEcosystemReporting(app: Hono<Env>, deps: Deps) {
  const policy = (): DisclosurePolicy => ({ ...CONTRIBUTION_POLICY, revisions: deps.cfg.CONTRIBUTION_REVISIONS ?? 'frozen' });
  const enabled = () => { if (deps.cfg.CROSS_PRODUCT_REPORTING !== 'on') throw new CapabilityDisabledError('cross_product_reporting'); };
  const isOrgAdmin = (p: Principal, tenantId: string) => p.memberships.some((m) => m.tenantId === tenantId && m.role === 'org_admin');
  async function rolesIn(p: Principal, code: string): Promise<Set<TrRole>> {
    // RLS: a person reads only their own membership rows. Non-members get 404 (no existence leak).
    const rows = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT role, agency_id FROM transition_members WHERE user_id=$1 AND jurisdiction=$2', [p.userId, code]))).rows;
    if (!rows.length) throw notFound('jurisdiction');
    return new Set(rows.map((r) => r.role as TrRole));
  }
  const staff = (roles: Set<TrRole>) => { if (!['contributor', 'reviewer', 'publisher'].some((r) => roles.has(r as TrRole))) throw new ApiError('forbidden', 'contributions are visible to contributors, reviewers and publishers of this jurisdiction'); };
  const dto = (r: Row) => ({ id: r.id, jurisdiction: r.jurisdiction, agencyId: r.agency_id, indicator: r.indicator, period: r.period_label, version: num(r.version), state: r.state, synthetic: !!r.synthetic,
    submittedAt: iso(r.created_at), updatedAt: iso(r.updated_at), publishedByTropos: false });
  /** Active consents for a grid: not revoked, not expired, and the organisation operates in the jurisdiction. With
   *  `lock`, the rows are locked FOR SHARE until the transaction ends, so a concurrent revocation (which takes FOR UPDATE)
   *  waits and then withdraws whatever this transaction stored, or this transaction sees the revocation. */
  const activeConsents = (q: Queryable, code: string, indicator: string, lock = false) =>
    q.query<Row>(`SELECT c.id, c.tenant_id FROM ecosystem_consents c JOIN tenants t ON t.id=c.tenant_id
      WHERE c.jurisdiction=$1 AND c.indicator=$2 AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at > $3) AND t.territory=$1
      ORDER BY c.id${lock ? ' FOR SHARE OF c' : ''}`, [code, indicator, deps.now().toISOString()]);

  /** C.7.1 (C7-05): an open contribution (submitted or reviewed) may only advance, or be read, while EVERY consent it
   *  relied on is still active. Lapsed ones are withdrawn here, with a system event saying whether consent expired or was
   *  revoked. Consents are locked FOR SHARE before the contribution (the order revocation uses), so a concurrent
   *  revocation waits for this transaction, or this transaction sees it. Re-granting consent creates a new consent and
   *  never revives a withdrawn contribution. Accepted and returned contributions are not changed (their history is
   *  immutable; what an institution does with an accepted contribution after consent ends is DEC-C7-03). */
  async function withdrawLapsed(q: Queryable, c: Context<Env>, by: { jurisdiction?: string; id?: string }) {
    const now = deps.now().toISOString();
    const open = (await q.query<Row>(`SELECT k.id, k.state, k.consent_ids FROM ecosystem_contributions k
      WHERE k.state IN ('submitted','reviewed') AND ($1::text IS NULL OR k.jurisdiction=$1) AND ($2::text IS NULL OR k.id=$2) ORDER BY k.id`, [by.jurisdiction ?? null, by.id ?? null])).rows;
    const out: string[] = [];
    for (const k of open) {
      const cs = (await q.query<Row>(`SELECT id, revoked_at, expires_at FROM ecosystem_consents WHERE id = ANY($1::bigint[]) ORDER BY id FOR SHARE`, [k.consent_ids])).rows;
      const lapsed = cs.filter((c) => c.revoked_at != null || (c.expires_at != null && iso(c.expires_at)! <= now));
      if (!lapsed.length) continue;
      const expired = lapsed.some((c) => c.expires_at != null && iso(c.expires_at)! <= now && (c.revoked_at == null || iso(c.revoked_at) === iso(c.expires_at)));
      const upd = (await q.query<Row>(`UPDATE ecosystem_contributions SET state='withdrawn', updated_at=$2 WHERE id=$1 AND state=$3 RETURNING id`, [k.id, now, k.state])).rows;
      if (!upd.length) continue;
      const note = expired ? 'a contributing organisation\'s consent expired' : 'a contributing organisation revoked its consent';
      await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,'withdrawn',NULL,'system',$3,$4)`, [k.id, k.state, note, now]);
      await audit(q, c, { tenantId: null, action: 'ecosystem.contribution.withdrawn', category: 'data_access', targetType: 'ecosystem_contribution', targetId: String(k.id), detail: { reason: expired ? 'consent_expired' : 'consent_revoked' } });
      out.push(String(k.id));
    }
    return out;
  }
  /** Whether any consent an (accepted or returned) contribution relied on has ended since. Stated, never acted on. */
  const consentEnded = async (q: Queryable, ids: unknown) => !!(await q.query<Row>(`SELECT 1 FROM ecosystem_consents WHERE id = ANY($1::bigint[]) AND (revoked_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= $2)) LIMIT 1`, [ids, deps.now().toISOString()])).rows[0];

  // ── Commercial side: consent ──
  const ConsentIn = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), jurisdiction: CODE, indicator: INDICATOR });
  const GrantIn = ConsentIn.extend({ expiresOn: z.iso.date().optional() });
  app.get('/v1/ecosystem/consents', async (c) => {
    enabled();
    const p = requireAuth(c);
    const tenantId = c.req.query('tenantId') ?? '';
    if (!isOrgAdmin(p, tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const r = await deps.db.sys(async (q) => ({
      consents: (await q.query<Row>('SELECT id, jurisdiction, indicator, granted_at, revoked_at, expires_at FROM ecosystem_consents WHERE tenant_id=$1 ORDER BY id', [tenantId])).rows,
      jurisdiction: ((await q.query<Row>('SELECT j.code FROM tenants t JOIN transition_jurisdictions j ON j.code=t.territory WHERE t.id=$1', [tenantId])).rows[0]?.code as string) ?? null,
      used: (await q.query<Row>(`SELECT k.id, k.jurisdiction, k.indicator, k.period_label, k.state, k.created_at FROM ecosystem_contributions k
        WHERE k.consent_ids && (SELECT coalesce(array_agg(id), '{}') FROM ecosystem_consents WHERE tenant_id=$1) ORDER BY k.created_at DESC LIMIT 100`, [tenantId])).rows,
    }));
    return c.json({
      // The one jurisdiction this organisation can contribute to (its territory), or null if there is none.
      jurisdiction: r.jurisdiction,
      indicators: CONTRIBUTION_INDICATORS,
      consents: r.consents.map((x) => ({ id: num(x.id), jurisdiction: x.jurisdiction, indicator: x.indicator, grantedAt: iso(x.granted_at), revokedAt: iso(x.revoked_at), expiresAt: iso(x.expires_at),
        active: x.revoked_at == null && (x.expires_at == null || new Date(iso(x.expires_at)!) > deps.now()) })),
      // Transparency: every contribution that used this organisation's data (aggregated with others).
      usedIn: r.used.map((x) => ({ id: x.id, jurisdiction: x.jurisdiction, indicator: x.indicator, period: x.period_label, state: x.state, at: iso(x.created_at) })),
    });
  });

  app.post('/v1/ecosystem/consents', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, GrantIn);
    if (!isOrgAdmin(p, req.tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const expires = req.expiresOn ? new Date(`${req.expiresOn}T00:00:00Z`) : null;
    if (expires && expires <= deps.now()) throw new ApiError('unprocessable', 'the expiry date must be in the future');
    const grant = () => deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT territory FROM tenants WHERE id=$1', [req.tenantId])).rows[0];
      const j = (await q.query<Row>('SELECT code FROM transition_jurisdictions WHERE code=$1', [req.jurisdiction])).rows[0];
      if (!t || !j) throw notFound('jurisdiction');
      if (t.territory !== req.jurisdiction) throw new ApiError('unprocessable', 'an organisation contributes only to the jurisdiction it operates in');
      // An expired consent is closed (as revoked by nobody) so that the one-active-consent index admits the new grant.
      await q.query(`UPDATE ecosystem_consents SET revoked_at=expires_at, revoked_by=granted_by WHERE tenant_id=$1 AND jurisdiction=$2 AND indicator=$3 AND revoked_at IS NULL AND expires_at <= $4`,
        [req.tenantId, req.jurisdiction, req.indicator, deps.now().toISOString()]);
      const cur = (await q.query<Row>('SELECT id FROM ecosystem_consents WHERE tenant_id=$1 AND jurisdiction=$2 AND indicator=$3 AND revoked_at IS NULL', [req.tenantId, req.jurisdiction, req.indicator])).rows[0];
      if (cur) return { id: num(cur.id), changed: false };
      const id = num((await q.query<Row>(`INSERT INTO ecosystem_consents (tenant_id,jurisdiction,indicator,granted_by,granted_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [req.tenantId, req.jurisdiction, req.indicator, p.userId, deps.now().toISOString(), expires?.toISOString() ?? null])).rows[0]!.id);
      await audit(q, c, { tenantId: req.tenantId, action: 'ecosystem.consent.granted', category: 'consent', targetType: 'ecosystem_consent', targetId: String(id), detail: { jurisdiction: req.jurisdiction, indicator: req.indicator, expiresOn: req.expiresOn ?? null } });
      return { id, changed: true };
    });
    // Two concurrent grants: the unique index admits one; the other retries once and finds it (idempotent, one audit row).
    const out = await grant().catch((e) => { if ((e as { code?: string }).code === '23505') return grant(); throw e; });
    return c.json({ ...out, active: true }, out.changed ? 201 : 200);
  });

  app.post('/v1/ecosystem/consents/revoke', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, ConsentIn);
    if (!isOrgAdmin(p, req.tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const out = await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM ecosystem_consents WHERE tenant_id=$1 AND jurisdiction=$2 AND indicator=$3 AND revoked_at IS NULL FOR UPDATE', [req.tenantId, req.jurisdiction, req.indicator])).rows[0];
      if (!cur) throw notFound('consent');
      return { id: num(cur.id), withdrawnContributions: await endReportingConsent(q, c, cur, p.userId, deps.now()) };
    });
    return c.json({ ...out, active: false });
  });

  // C.6.3: what an organisation would contribute: ITS OWN figures only (no other organisation's data, so no disclosure
  // control is needed and nothing is recorded in the release ledger). Institutions never see this view; they see only
  // the combined, suppressed aggregate.
  app.get('/v1/ecosystem/own-preview', async (c) => {
    enabled();
    const p = requireAuth(c);
    const parsed = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), indicator: INDICATOR, period: YEAR }).safeParse({ tenantId: c.req.query('tenantId'), indicator: c.req.query('indicator'), period: c.req.query('period') });
    if (!parsed.success) throw new ApiError('bad_request', parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    const q0 = parsed.data;
    if (!isOrgAdmin(p, q0.tenantId)) throw new ApiError('forbidden', 'only the organisation\'s administrator manages its reporting consent');
    const r = await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT territory FROM tenants WHERE id=$1', [q0.tenantId])).rows[0];
      const j = t && (await q.query<Row>('SELECT code, demonstration FROM transition_jurisdictions WHERE code=$1', [t.territory])).rows[0];
      if (!j) throw new ApiError('unprocessable', 'there is no Tropos Transition jurisdiction for this organisation\'s territory');
      const tz = String((await q.query<Row>('SELECT timezone FROM territories WHERE code=$1', [j.code])).rows[0]?.timezone ?? 'UTC');
      const per = localPeriod(q0.period, tz)!;
      const ind = contributionIndicator(q0.indicator)!;
      const rows = (await units(q, { code: String(j.code), indicator: ind, from: per.from, to: per.to, tz, demonstration: !!j.demonstration })).filter((x) => x.t === q0.tenantId);
      const sessions = ind.unit === 'sessions', round = (v: number) => (sessions ? Math.round(v) : Math.round(v * 1000) / 1000);
      const months = Array.from({ length: 12 }, (_, i) => `${q0.period}-${String(i + 1).padStart(2, '0')}`).map((m) => {
        const rs = rows.filter((x) => x.m === m && x.n > 0);
        const records = ind.record === 'site' ? new Set(rs.map((x) => x.key)).size : rs.reduce((a, x) => a + x.n, 0);
        return { period: m, value: records ? round(rs.reduce((a, x) => a + (sessions ? x.n : x.mwh), 0)) : null, records: records || null };
      });
      const active = (await activeConsents(q, String(j.code), q0.indicator)).rows.some((x) => x.tenant_id === q0.tenantId);
      return { jurisdiction: j.code, demonstration: !!j.demonstration, ind, months, active, excluded: rows.reduce((a, x) => a + x.bad, 0) };
    });
    return c.json({ indicator: r.ind, jurisdiction: r.jurisdiction, period: q0.period, synthetic: r.demonstration, consentActive: r.active,
      ownFigures: r.months, excludedRecords: r.excluded,
      note: 'Your organisation\'s own figures, shown only to you. The institution never sees them separately: it sees one combined figure for all consenting organisations, and only when at least 3 organisations, 5 records and no single organisation above 75 % are involved (otherwise it is withheld).' });
  });

  // ── Institutional side ──
  const Prep = z.object({ indicator: INDICATOR, period: YEAR });
  /** Compute a release in ONE transaction: the grid is serialised (advisory lock), active consents are locked FOR SHARE,
   *  the release is checked against the grid's ledger, and anything shown is appended to the ledger before commit.
   *  `store` runs in the same transaction (a submission), so consent, ledger and contribution are consistent. */
  async function release<T>(p: Principal, code: string, req: z.infer<typeof Prep>, kind: 'preview' | 'submission', store?: (q: Queryable, r: ContributionResult, consentIds: number[], demonstration: boolean) => Promise<T>) {
    const j = (await deps.db.sys((q) => q.query<Row>('SELECT demonstration FROM transition_jurisdictions WHERE code=$1', [code]))).rows[0];
    if (!j) throw notFound('jurisdiction');
    if (j.demonstration && deps.cfg.REPORTS_INCLUDE_SYNTHETIC !== 'on') throw new ApiError('conflict', 'demonstration jurisdictions hold synthetic data only, which this environment does not report');
    return deps.db.sys(async (q) => {
      // One lock for the indicator and its linked indicators, so linked releases are also serialised.
      await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tropos.contrib:${code}:${[req.indicator, ...linkedOf(req.indicator)].sort().join('+')}:${req.period}`]);
      const consents = (await activeConsents(q, code, req.indicator, true)).rows;
      const ledger = await ledgerOf(q, code, req.indicator, req.period);
      const linked = (await Promise.all(linkedOf(req.indicator).map((x) => ledgerOf(q, code, x, req.period)))).flat();
      const result = await computeContribution(q, { code, indicator: contributionIndicator(req.indicator)!, period: req.period, demonstration: !!j.demonstration, consenting: consents.map((x) => String(x.tenant_id)), now: deps.now(), ledger, linked, policy: policy() });
      const shown = publicView(result);
      const stored = store && result.status !== 'withheld' ? await store(q, shown, consents.map((x) => num(x.id)), !!j.demonstration) : null;
      if (result.total.status === 'published' && (kind === 'preview' || stored)) {
        const x = result as unknown as Internal;
        const e = ledgerEntry({ status: x._status as ReleaseStatus, total: result.total, cells: result.cells, reasons: result.reasons, orgs: x._orgs, snapshot: x._snapshot });
        await q.query(`INSERT INTO ecosystem_release_ledger (jurisdiction,indicator,year,kind,orgs,release,actor_user_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [code, req.indicator, req.period, kind, e.orgs, JSON.stringify({ total: e.total, cells: e.cells, hidden: e.hidden, snapshot: e.snapshot, band: x._band, mode: policy().revisions }), p.userId, deps.now().toISOString()]);
      }
      return { result: shown, stored, internal: { status: (result as unknown as Internal)._status, reasons: (result as unknown as Internal)._reasons } };
    });
  }

  app.post('/v1/transition/jurisdictions/:code/contributions/preview', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    if (!(await rolesIn(p, code)).has('contributor')) throw new ApiError('forbidden', 'the contributor role is required for this jurisdiction');
    const req = await body(c, Prep);
    const { result, internal } = await release(p, code, req, 'preview');
    // The specific cause is kept in the audit trail (platform administrators only), never in the institution's response.
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'ecosystem.contribution.previewed', category: 'data_access', targetType: 'jurisdiction', targetId: code, detail: { indicator: req.indicator, period: req.period, status: result.status, cause: internal.status } }));
    return c.json({ ...result, stored: false, note: 'Preview only: no contribution was stored, but the figures shown are recorded as released (they constrain later releases of this year). Submitting hands it to this jurisdiction\'s reviewers; Tropos never publishes it.' });
  });

  const SubmitIn = Prep.extend({ agencyId: z.string().max(64), note: z.string().max(1000).optional() });
  app.post('/v1/transition/jurisdictions/:code/contributions', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    if (!(await rolesIn(p, code)).has('contributor')) throw new ApiError('forbidden', 'the contributor role is required for this jurisdiction');
    const req = await body(c, SubmitIn);
    const own = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>(`SELECT 1 FROM transition_members WHERE user_id=$1 AND jurisdiction=$2 AND agency_id=$3 AND role='contributor'`, [p.userId, code, req.agencyId]))).rows[0];
    if (!own) throw new ApiError('forbidden', 'you can submit only on behalf of your own agency');
    const { result, stored } = await release(p, code, req, 'submission', async (q, r, consentIds, demonstration) => {
      if ((await q.query<Row>(`SELECT 1 FROM ecosystem_contributions WHERE jurisdiction=$1 AND indicator=$2 AND period_label=$3 AND state IN ('submitted','reviewed')`, [code, req.indicator, req.period])).rows[0])
        throw new ApiError('conflict', 'a contribution for this indicator and year is already under review');
      const prev = (await q.query<Row>('SELECT max(version) v FROM ecosystem_contributions WHERE jurisdiction=$1 AND indicator=$2 AND period_label=$3', [code, req.indicator, req.period])).rows[0];
      const id = newId('ctb'), now = deps.now().toISOString();
      await q.query(`INSERT INTO ecosystem_contributions (id,jurisdiction,agency_id,indicator,period_label,version,state,synthetic,payload,consent_ids,submitted_by,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,'submitted',$7,$8,$9,$10,$11,$11)`, [id, code, req.agencyId, req.indicator, req.period, num(prev?.v) + 1, demonstration, JSON.stringify(r), consentIds, p.userId, now]);
      await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,NULL,'submitted',$2,'contributor',$3,$4)`, [id, p.userId, req.note ?? null, now]);
      await audit(q, c, { tenantId: null, action: 'ecosystem.contribution.submitted', category: 'data_access', targetType: 'ecosystem_contribution', targetId: id, detail: { jurisdiction: code, indicator: req.indicator, period: req.period, status: r.status } });
      return { id, version: num(prev?.v) + 1 };
    }).catch((e) => { if ((e as { code?: string }).code === '23505') throw new ApiError('conflict', 'a contribution for this indicator and year is already under review'); throw e; });
    if (!stored) throw new ApiError('unprocessable', 'nothing to contribute: the year is not released; nothing was stored', { status: result.status, reasons: result.reasons });
    return c.json({ ...stored, state: 'submitted', status: result.status }, 201);
  });

  app.get('/v1/transition/jurisdictions/:code/contributions', async (c) => {
    enabled();
    const p = requireAuth(c);
    const code = arg(CODE, c.req.param('code'));
    staff(await rolesIn(p, code));
    const { rows, truncated } = cut((await deps.db.sys(async (q) => { await withdrawLapsed(q, c, { jurisdiction: code }); return q.query<Row>('SELECT * FROM ecosystem_contributions WHERE jurisdiction=$1 ORDER BY (state NOT IN (\'submitted\',\'reviewed\')), created_at DESC, id LIMIT 201', [code]); })).rows);
    return c.json({ truncated, data: rows.map(dto) });
  });

  const load = async (p: Principal, id: string) => {
    const r = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM ecosystem_contributions WHERE id=$1', [id]))).rows[0];
    if (!r) throw notFound('contribution');
    const roles = await rolesIn(p, String(r.jurisdiction)).catch(() => { throw notFound('contribution'); });
    return { r, roles };
  };
  app.get('/v1/transition/contributions/:id', async (c) => {
    enabled();
    const p = requireAuth(c);
    const { r: r0, roles } = await load(p, c.req.param('id'));
    staff(roles);
    const { r, ev, ended } = await deps.db.sys(async (q) => {
      await withdrawLapsed(q, c, { id: String(r0.id) });
      const r = (await q.query<Row>('SELECT * FROM ecosystem_contributions WHERE id=$1', [r0.id])).rows[0]!;
      return { r, ended: await consentEnded(q, r.consent_ids),
        ev: (await q.query<Row>('SELECT from_state, to_state, actor_user_id, actor_role, note, at FROM ecosystem_contribution_events WHERE contribution_id=$1 ORDER BY id', [r.id])).rows };
    });
    const payload = typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload;
    // C.7.1 (C7-05): once a relied-on consent has ended, the figures of a withdrawn or returned contribution are no longer
    // shown. An accepted contribution keeps its figures (immutable history) and says that consent has since ended.
    const hide = r.state === 'withdrawn' || (r.state === 'returned' && ended);
    return c.json({ ...dto(r), contribution: hide ? null : payload, ...(hide ? { figuresWithheld: 'A contributing organisation\'s consent has ended; the figures are no longer shown.' } : {}),
      consentEndedSinceAcceptance: r.state === 'accepted' ? ended : undefined,
      history: ev.map((e) => ({ from: e.from_state, to: e.to_state, role: e.actor_role, actorIsYou: e.actor_user_id === p.userId, note: e.note, at: iso(e.at) })) });
  });

  const Decide = z.object({ action: z.enum(['review', 'return', 'accept']), note: z.string().max(1000).optional() });
  app.post('/v1/transition/contributions/:id/decision', async (c) => {
    enabled();
    const p = requireAuth(c);
    const req = await body(c, Decide);
    const { r, roles } = await load(p, c.req.param('id'));
    const rule = CONTRIBUTION_RULES[req.action];
    const role = rule.role.find((x) => roles.has(x as TrRole));
    if (!role) throw new ApiError('forbidden', `the ${rule.role.join(' or ')} role is required`);
    if (r.submitted_by === p.userId) throw new ApiError('forbidden', 'separation of duties: you prepared this contribution');
    if (req.action === 'accept' && r.reviewed_by === p.userId) throw new ApiError('forbidden', 'separation of duties: the reviewer does not also accept');
    if (!(rule.from as readonly string[]).includes(String(r.state))) throw new ApiError('conflict', `a ${r.state} contribution cannot be ${req.action === 'accept' ? 'accepted' : req.action === 'review' ? 'reviewed' : 'returned'}`);
    if (req.action === 'return' && !req.note) throw new ApiError('unprocessable', 'say why it is returned');
    const now = deps.now().toISOString();
    const lapsed = await deps.db.sys(async (q) => {
      // C.7.1 (C7-05): consents are revalidated (and locked) in the same transaction as the decision.
      if ((await withdrawLapsed(q, c, { id: String(r.id) })).length) return true;
      const upd = await q.query(`UPDATE ecosystem_contributions SET state=$2, updated_at=$3, reviewed_by=CASE WHEN $4='review' THEN $5 ELSE reviewed_by END, accepted_by=CASE WHEN $4='accept' THEN $5 ELSE accepted_by END
        WHERE id=$1 AND state=$6 RETURNING id`, [r.id, rule.to, now, req.action, p.userId, r.state]);
      if (!upd.rows.length) throw new ApiError('conflict', 'the contribution changed meanwhile; reload it');
      await q.query(`INSERT INTO ecosystem_contribution_events (contribution_id,from_state,to_state,actor_user_id,actor_role,note,at) VALUES ($1,$2,$3,$4,$5,$6,$7)`, [r.id, r.state, rule.to, p.userId, role, req.note ?? null, now]);
      await audit(q, c, { tenantId: null, action: `ecosystem.contribution.${rule.to}`, category: 'data_access', targetType: 'ecosystem_contribution', targetId: String(r.id), detail: { jurisdiction: r.jurisdiction, role } });
      return false;
    }).catch((e) => { if ((e as { code?: string }).code === '23514') throw new ApiError('forbidden', 'separation of duties'); throw e; });
    if (lapsed) throw new ApiError('conflict', 'a contributing organisation\'s consent has ended; the contribution was withdrawn and cannot be decided. A new contribution can be prepared.');
    return c.json({ id: r.id, state: rule.to, publishedByTropos: false });
  });
}
