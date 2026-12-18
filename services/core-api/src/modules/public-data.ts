// Public reference data (Phase 6.7): read-only API over the public_* tables (migrations 0037, 0038).
//
// - Signed-in users only; the data is the same for every organisation (not tenant data).
// - Each use has its own licence flag, set from the shared policy at ingestion (licensing matrix):
//     /profile and /compare   display in Tropos screens      customer_visible (also enforced by row-level security)
//     /observations           customer API (redistribution)  api_permitted
//     /observations.csv       export                         exportable
//     rankings in /compare    derived figures                derivatives_permitted
//   Phase 6.7.1 closeout: /observations used to return every display-cleared indicator, so an indicator cleared for
//   display only (IEA-derived World Bank series) was redistributed through the API. It now needs api_permitted.
//   Phase 6.7.3 (finding B): separating a display endpoint from an API endpoint does not by itself settle the rights
//   question, because a screen's JSON payload is also a copy on the user's device. Display therefore needs its own
//   confirmed grant (commercialDisplay, which covers delivering values to signed-in users for viewing), and an
//   indicator without it is returned by /profile only as a REFERENCE (name, provider, link, reason) with no values.
//   IEA-derived series are in that position until the IEA's terms are confirmed.
// - Every value carries its source, attribution, licence, dataset version and retrieval time; a missing value is
//   null with provenance 'unavailable' (rendered "—"), never 0.
// - Public figures are reference statistics, not activity on Tropos-connected assets: responses say so.
import type { Hono } from 'hono';
import { CARIBBEAN_TERRITORIES, CARICOM_TERRITORIES, connectorFamily, NATIONAL_STAT_SOURCES, OCM_ATTRIBUTION, staleness, POWER_ATTRIBUTION, POWER_PARAMETERS, POWER_POINTS, powerPoint, csvCell, KNOWN_GAPS, MEMBERSHIP_COUNTS, membershipVerified, PUBLIC_DOCUMENTS, PUBLIC_SOURCES, WB_INDICATORS } from '@tropos/shared';
import type { Deps, Env } from './common';
import { iso, requireAuth } from './common';
import { ctxFor } from '../auth/principal';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const NOTE = 'Public reference statistics from the cited source. They describe the country, not Tropos-connected assets, and are not independently verified by Tropos.';

/**
 * Attribution for one indicator: the publisher and dataset with its licence and version, the original data provider
 * named in the indicator's own metadata (for example the IEA behind World Bank energy series), and a no-endorsement
 * statement (CC BY 4.0 forbids implying endorsement).
 */
export function indicatorAttribution(i: Row, datasetVersion: string | null): string {
  const provider = i.provider ? String(i.provider).split(';')[0]!.replace(/,\s*uri:.*$/, '').trim() : null;
  return `Source: ${i.publisher}, ${i.dataset_name}${i.licence_name ? ` (${i.licence_name})` : ''}${datasetVersion ? `, dataset version ${datasetVersion}` : ''}.`
    + (provider ? ` Original data: ${provider}.` : '')
    + ' Shown by Tropos without endorsement by the publisher or the data provider.';
}

const indicatorDto = (i: Row, version: string | null) => ({
  source: i.source_id, code: i.code, name: i.name, unit: i.unit, decimals: i.decimals ?? null,
  definition: i.definition ?? null, methodology: i.methodology ?? null, limitations: i.limitations ?? null, periodicity: i.periodicity ?? null,
  provider: i.provider ?? null, originalUrl: i.original_url ?? null, metadataRef: i.metadata_ref ?? null,
  licence: { status: i.licence_status, name: i.licence_name ?? null, url: i.licence_url ?? null, evidence: i.licence_evidence ?? null },
  uses: { display: !!i.customer_visible, api: !!i.api_permitted, export: !!i.exportable, derive: !!i.derivatives_permitted },
  attribution: indicatorAttribution(i, version), exportable: !!i.exportable,
});

const obsDto = (r: Row) => ({
  territory: r.territory, indicator: r.indicator_code, period: r.period, value: r.value == null ? null : Number(r.value), unit: r.unit,
  provenance: r.provenance, datasetVersion: r.dataset_version, retrievedAt: iso(r.retrieved_at), originalRef: r.original_ref, qualityFlags: r.quality_flags ?? [],
  superseded: r.superseded_by != null,
});

export function registerPublicData(app: Hono<Env>, deps: Deps) {
  /** The source register: what each source is, its licence status and why. Describes sources; returns no data values.
   *  The code register (packages/shared) is the source of truth; the database adds runtime state (last ingestion,
   *  suspension, per-indicator licence evidence), so the register is complete even before any ingestion. */
  app.get('/v1/public-data/sources', async (c) => {
    const p = requireAuth(c);
    const { rows, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      rows: (await q.query<Row>('SELECT id, last_ingested_at, suspended FROM public_data_sources')).rows,
      ind: (await q.query<Row>('SELECT * FROM public_indicators ORDER BY source_id, code')).rows,
    }));
    return c.json({
      data: PUBLIC_SOURCES.map((s) => {
        const db = rows.find((r) => r.id === s.id);
        const dbInd = ind.filter((i) => i.source_id === s.id);
        const indicators = s.id === 'worldbank.wdi'
          ? WB_INDICATORS.map((w) => { const i = dbInd.find((x) => x.code === w.code); return { code: w.code, name: w.name, unit: w.unit, licenceStatus: i?.licence_status ?? s.status, licenceEvidence: i?.licence_evidence ?? 'no indicator metadata reviewed yet', customerVisible: !!i?.customer_visible, exportable: !!i?.exportable }; })
          : [];
        return {
          id: s.id, publisher: s.publisher, datasetName: s.datasetName, originalUrl: s.originalUrl, accessUrl: s.accessUrl,
          licence: { status: s.status, name: s.licenceName, url: s.licenceUrl, commercialReuse: s.commercialReuse, storageCaching: s.storageCaching, commercialDisplay: s.commercialDisplay, derivatives: s.derivatives, redistribution: s.redistribution, exportDownload: s.exportDownload, publicRepository: s.publicRepository, attribution: s.attribution, thirdPartyRestrictions: s.thirdPartyRestrictions },
          coverage: { geographic: s.geographicCoverage, temporal: s.temporalCoverage }, updateFrequency: s.updateFrequency,
          lastIngestedAt: iso(db?.last_ingested_at), lastLicenceReview: s.lastLicenceReview, verification: s.verification, qualityLimitations: s.qualityLimitations,
          reviewer: s.reviewer, suspended: !!db?.suspended, integration: s.integration, note: s.note, indicators,
        };
      }),
      territories: CARIBBEAN_TERRITORIES, membershipVerified, membershipCounts: MEMBERSHIP_COUNTS, knownGaps: KNOWN_GAPS,
      // Document references only (no extracted content); kept apart from the institutional submission workflow.
      documents: PUBLIC_DOCUMENTS,
    });
  });

  const territoryParam = (c: { req: { query: (k: string) => string | undefined } }) => {
    const t = (c.req.query('territory') ?? '').toUpperCase();
    if (!CARIBBEAN_TERRITORIES.some((x) => x.iso2 === t)) throw new ApiError('bad_request', 'territory must be a supported ISO 3166-1 alpha-2 code');
    return t;
  };
  /** Indicators allowed for one use (flag column), with their current (or full) observations for a territory. */
  const forUse = (flag: 'customer_visible' | 'api_permitted') => async (c: any) => {
    const p = requireAuth(c);
    const territory = territoryParam(c);
    const indicator = c.req.query('indicator') as string | undefined;
    const history = c.req.query('history') === '1';
    const { obs, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      obs: (await q.query<Row>(
        `SELECT * FROM public_observations WHERE territory=$1 AND boundary <> 'point' AND source_id = ANY($4) AND ($2::text IS NULL OR indicator_code=$2) AND ($3 OR superseded_by IS NULL)
         ORDER BY indicator_code, period, id`, [territory, indicator ?? null, history, NATIONAL_STAT_SOURCES])).rows,
      ind: (await q.query<Row>(`SELECT i.*, s.publisher, s.dataset_name, s.original_url FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id
         WHERE i.${flag} AND i.customer_visible AND NOT s.suspended AND i.source_id = ANY($1) ORDER BY i.code`, [NATIONAL_STAT_SOURCES])).rows,
    }));
    // Reference-only: indicators held for internal licence review. Metadata only; no observation leaves the database
    // (row-level security already hides their rows from the application role).
    const restricted = flag === 'customer_visible' ? await deps.db.tx(ctxFor(p), async (q) => (await q.query<Row>(
      `SELECT i.source_id, i.code, i.name, i.unit, i.provider, i.licence_status, i.licence_evidence, s.publisher, s.dataset_name, s.original_url
         FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id
        WHERE NOT i.customer_visible AND NOT s.suspended AND i.source_id = ANY($2) AND ($1::text IS NULL OR i.code = $1) ORDER BY i.code`, [indicator ?? null, NATIONAL_STAT_SOURCES])).rows) : [];
    c.header('cache-control', 'no-store');
    return c.json({
      territory, note: NOTE, use: flag === 'api_permitted' ? 'api' : 'display',
      restricted: flag === 'customer_visible' ? restricted.map((i) => ({
        source: i.source_id, code: i.code, name: i.name, unit: i.unit, provider: i.provider ?? null, publisher: i.publisher, dataset: i.dataset_name,
        originalUrl: i.original_url ?? null, licenceStatus: i.licence_status, evidence: i.licence_evidence ?? null,
        reason: 'Values held for internal licence review only: commercial display is not yet confirmed for this indicator. See the original source.',
      })) : undefined,
      indicators: ind.filter((i) => !indicator || i.code === indicator).map((i) => {
        const o = obs.filter((x) => x.indicator_code === i.code && x.source_id === i.source_id);
        const cur = o.filter((x) => x.superseded_by == null);
        return { ...indicatorDto(i, cur.length ? String(cur[cur.length - 1]!.dataset_version) : null), observations: o.map(obsDto) };
      }),
    });
  };

  /** Customer API: only indicators whose licence allows redistribution through an API. */
  app.get('/v1/public-data/observations', forUse('api_permitted'));
  /** Tropos screens: indicators whose licence allows display (with attribution); not a redistribution interface. */
  app.get('/v1/public-data/profile', forUse('customer_visible'));

  /**
   * Regional comparison: one indicator, one observation year, several territories. Each territory gets its value
   * for that year, or a reason there is none ('unavailable' = published without a value, 'no_series' = the source
   * has no series for it, e.g. Montserrat). No regional average is computed: national percentages cannot be averaged
   * without population or energy weights and full coverage. `rankable` tells the screen whether ordering the values
   * (a derived figure) is allowed by the licence.
   */
  app.get('/v1/public-data/compare', async (c) => {
    const p = requireAuth(c);
    const indicator = c.req.query('indicator') ?? '';
    const wanted = (c.req.query('territories') ?? '').toUpperCase().split(',').map((x) => x.trim()).filter(Boolean);
    const terrs = wanted.length ? wanted : CARICOM_TERRITORIES.map((t) => t.iso2); // default: CARICOM full and associate members
    if (terrs.some((t) => !CARIBBEAN_TERRITORIES.some((x) => x.iso2 === t)) || terrs.length > 40) throw new ApiError('bad_request', 'territories must be supported ISO 3166-1 alpha-2 codes');
    const year = c.req.query('year');
    if (year && !/^\d{4}$/.test(year)) throw new ApiError('bad_request', 'year must be YYYY');
    const { obs, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      ind: (await q.query<Row>(`SELECT i.*, s.publisher, s.dataset_name, s.original_url FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id
         WHERE i.code=$1 AND i.customer_visible AND NOT s.suspended AND i.source_id = ANY($2)`, [indicator, NATIONAL_STAT_SOURCES])).rows[0],
      obs: (await q.query<Row>(`SELECT * FROM public_observations WHERE indicator_code=$1 AND territory = ANY($2) AND boundary <> 'point' AND superseded_by IS NULL ORDER BY period`, [indicator, terrs])).rows,
    }));
    if (!ind) throw new ApiError('not_found', 'indicator not available for display');
    const withValue = obs.filter((o) => o.value != null);
    // Default year: the latest year in which at least one selected territory has a published value.
    const chosen = year ?? (withValue.length ? String(withValue.map((o) => o.period).sort().pop()) : null);
    const newest = withValue.length ? Number(withValue.map((o) => o.period).sort().pop()) : null;
    const rows = terrs.map((t) => {
      const mine = obs.filter((o) => o.territory === t);
      const at = mine.find((o) => o.period === chosen);
      const latest = [...mine].reverse().find((o) => o.value != null);
      const meta = CARIBBEAN_TERRITORIES.find((x) => x.iso2 === t)!;
      return {
        territory: t, name: meta.name, wbCovered: !!meta.wbCode,
        status: !mine.length ? 'no_series' : at && at.value != null ? 'value' : 'unavailable',
        value: at && at.value != null ? Number(at.value) : null,
        latest: latest ? { period: latest.period, value: Number(latest.value) } : null,
        // Stale: the territory's latest value is more than 3 years older than the newest value in the selection.
        stale: !!latest && newest != null && newest - Number(latest.period) > 3,
      };
    });
    const versions = [...new Set(obs.map((o) => String(o.dataset_version)))];
    c.header('cache-control', 'no-store');
    return c.json({
      indicator: indicatorDto(ind, versions.sort().pop() ?? null), year: chosen, rows,
      coverage: { selected: terrs.length, withValue: rows.filter((r) => r.status === 'value').length, noSeries: rows.filter((r) => r.status === 'no_series').length },
      rankable: !!ind.derivatives_permitted,
      // series=1: every published year per territory (values as published; nothing derived), for trend views.
      series: c.req.query('series') === '1' ? Object.fromEntries(terrs.map((t) => [t, obs.filter((o) => o.territory === t).map((o) => ({ period: o.period, value: o.value == null ? null : Number(o.value) }))])) : undefined,
      note: 'Same indicator and the same observation year for every territory. No regional average is computed. The selection is not complete CARICOM coverage unless every member is listed with a value.',
    });
  });

  /** Public-data quality. Everyone signed in sees the summary (no raw data); platform admins also see the runs
   *  with their error lists. */
  app.get('/v1/public-data/quality', async (c) => {
    const p = requireAuth(c);
    const admin = p.memberships.some((m) => m.role === 'platform_admin');
    const { counts, inds } = await deps.db.tx(ctxFor(p), async (q) => ({
      counts: (await q.query<Row>(`SELECT indicator_code, territory, count(*)::int AS years, count(value)::int AS with_value, max(period) FILTER (WHERE value IS NOT NULL) AS latest
         FROM public_observations WHERE superseded_by IS NULL AND boundary <> 'point' GROUP BY indicator_code, territory`)).rows,
      inds: (await q.query<Row>(`SELECT code, name, licence_status, customer_visible, api_permitted, exportable, derivatives_permitted, provider FROM public_indicators ORDER BY code`)).rows,
    }));
    // Ingestion runs are not readable by the application role (they hold raw error text); platform admins only,
    // checked above, through the reviewed privileged path.
    const adm = admin ? await deps.db.sys(async (q) => ({
      revisions: (await q.query<Row>(`SELECT count(*)::int AS n FROM public_observations WHERE superseded_by IS NOT NULL`)).rows[0]?.n ?? 0,
      latestRun: (await q.query<Row>(`SELECT finished_at, status, seen FROM public_ingestion_runs WHERE status IN ('succeeded','partial') ORDER BY id DESC LIMIT 1`)).rows[0],
      runList: (await q.query<Row>(`SELECT id, source_id, mode, status, started_at, finished_at, seen, inserted, unchanged, revised, rejected, snapshot_sha256, report->'errors' AS errors FROM public_ingestion_runs ORDER BY id DESC LIMIT 20`)).rows,
    })) : null;
    const revisions = adm?.revisions ?? null, latestRun = adm?.latestRun, runList = adm?.runList ?? [];
    return c.json({
      sources: PUBLIC_SOURCES.length,
      indicators: inds.map((i) => ({ code: i.code, name: i.name, licenceStatus: i.licence_status, uses: { display: !!i.customer_visible, api: !!i.api_permitted, export: !!i.exportable, derive: !!i.derivatives_permitted }, provider: i.provider ?? null })),
      cleared: inds.filter((i) => i.customer_visible).length, uncleared: inds.filter((i) => !i.customer_visible).length,
      records: counts.reduce((a, r) => a + Number(r.years), 0), withValue: counts.reduce((a, r) => a + Number(r.with_value), 0),
      missing: counts.reduce((a, r) => a + Number(r.years) - Number(r.with_value), 0),
      territories: [...new Set(counts.filter((r) => Number(r.with_value) > 0).map((r) => r.territory))].sort(),
      latestYear: counts.map((r) => r.latest).filter(Boolean).sort().pop() ?? null,
      // Visible figures only: counts come through row-level security, so uncleared indicators are not counted.
      admin: admin ? { revisions, latestRun: latestRun ? { finishedAt: iso(latestRun.finished_at), status: latestRun.status, seen: latestRun.seen } : null,
        runs: runList.map((r) => ({ id: Number(r.id), source: r.source_id, mode: r.mode, status: r.status, startedAt: iso(r.started_at), finishedAt: iso(r.finished_at), seen: r.seen, inserted: r.inserted, unchanged: r.unchanged, revised: r.revised, rejected: r.rejected, sha256: r.snapshot_sha256, errors: Array.isArray(r.errors) ? (r.errors as string[]).slice(0, 20) : [] })) } : null,
    });
  });

  /**
   * Solar resource at one registered point (Phase 6.7.3, Tropos Energy). Modelled NASA POWER values, kept apart from
   * national statistics and from measured site telemetry: boundary 'point', provenance 'modelled', and the point's
   * coordinates and limitations in every response. A parameter is returned with values only when its licence
   * confirms commercial display (row-level security also enforces this); otherwise it is listed under `restricted`
   * without values. `uses.derive` tells the screen whether it may compute a PV estimate from the values.
   */
  app.get('/v1/public-data/solar-resource', async (c) => {
    const p = requireAuth(c);
    const point = powerPoint(c.req.query('point') ?? '');
    if (!point) throw new ApiError('bad_request', 'point must be a registered solar-resource point');
    const { obs, ind } = await deps.db.tx(ctxFor(p), async (q) => ({
      ind: (await q.query<Row>(`SELECT i.*, s.publisher, s.dataset_name, s.original_url, s.suspended FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id WHERE i.source_id = 'nasa.power' ORDER BY i.code`)).rows,
      obs: (await q.query<Row>(`SELECT * FROM public_observations WHERE source_id = 'nasa.power' AND boundary = 'point' AND point_id = $1 AND temporal = 'climatology' AND superseded_by IS NULL ORDER BY indicator_code, period`, [point.id])).rows,
    }));
    const src = PUBLIC_SOURCES.find((x) => x.id === 'nasa.power')!;
    const visible = ind.filter((i) => i.customer_visible && !i.suspended);
    c.header('cache-control', 'no-store');
    return c.json({
      point: { id: point.id, name: point.name, territory: point.territory, latitude: point.latitude, longitude: point.longitude, note: point.note },
      points: POWER_POINTS.map((x) => ({ id: x.id, name: x.name, territory: x.territory, latitude: x.latitude, longitude: x.longitude })),
      source: { id: src.id, publisher: src.publisher, dataset: src.datasetName, licenceStatus: src.status, verification: src.verification, originalUrl: src.originalUrl, referencingUrl: src.licenceUrl, attribution: POWER_ATTRIBUTION },
      quality: 'modelled_resource',
      limitations: [
        'Modelled satellite and reanalysis values for one grid cell around the point: not measured at any site.',
        'One point does not represent the whole territory; terrain and local cloud can differ markedly within a grid cell.',
        'Long-term monthly averages, not a forecast for any particular year.',
        'Not a substitute for measured inverter or meter production, which Tropos keeps separately.',
      ],
      parameters: visible.map((i) => {
        const o = obs.filter((x) => x.indicator_code === i.code);
        const meta = POWER_PARAMETERS.find((x) => x.code === i.code);
        return {
          code: i.code, name: i.name, unit: i.unit, decimals: i.decimals ?? null, verifiedAgainstDocs: meta?.verifiedAgainstDocs ?? false,
          uses: { display: true, api: !!i.api_permitted, export: !!i.exportable, derive: !!i.derivatives_permitted },
          datasetVersion: o.length ? String(o.map((x) => x.dataset_version).sort().pop()) : null,
          retrievedAt: o.length ? iso(o.map((x) => x.retrieved_at as Date).sort((a, b) => +b - +a)[0]) : null,
          methodVersion: o[0]?.method_version ?? null,
          climatology: o.map((x) => ({ period: x.period, value: x.value == null ? null : Number(x.value), provenance: x.provenance })),
        };
      }),
      restricted: ind.filter((i) => !i.customer_visible || i.suspended).map((i) => ({ code: i.code, name: i.name, unit: i.unit,
        reason: i.suspended ? 'Source suspended.' : `Licence status ${String(i.licence_status).toUpperCase()}: data-use conditions not yet confirmed, so values are not shown.` })),
      note: 'Modelled public resource data. Kept apart from national statistics and from measured site production.',
    });
  });

  /**
   * Publicly reported charging locations (Phase 6.7.3; Open Charge Map). Read-only and third-party: every item says
   * so (kind 'public_third_party', controllable/bookable/payable false), carries its data provider and licence, and
   * reports status as last reported, never as live availability. Only records whose provider licence allows display
   * are returned (row-level security); the number withheld is reported so the list is not mistaken for complete.
   * Tropos-managed chargers are served elsewhere (/v1/sites, /v1/chargers) and never mixed in here.
   */
  app.get('/v1/public-data/charging-sites', async (c) => {
    const p = requireAuth(c);
    const territory = territoryParam(c);
    const connector = c.req.query('connector');
    const FAMILIES = ['Type 2', 'CCS', 'CHAdeMO', 'Type 1', 'Tesla', 'Domestic', 'Other'];
    if (connector && !FAMILIES.includes(connector)) throw new ApiError('bad_request', `connector must be one of ${FAMILIES.join(', ')}`);
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT * FROM public_charging_sites WHERE territory=$1 AND superseded_by IS NULL ORDER BY name NULLS LAST, source_record_id LIMIT 1000`, [territory]))).rows;
    // How many current listings exist but are not cleared for display (count only; no content leaves the database).
    const withheld = await deps.db.sys(async (q) => Number((await q.query<Row>(
      `SELECT count(*)::int AS n FROM public_charging_sites WHERE territory=$1 AND superseded_by IS NULL AND NOT display_permitted`, [territory])).rows[0]?.n ?? 0));
    const src = PUBLIC_SOURCES.find((x) => x.id === 'openchargemap')!;
    const now = deps.now();
    const items = rows.map((r) => {
      const conns = (Array.isArray(r.connectors) ? r.connectors : []) as { type: string | null; powerKw: number | null; current: string | null; quantity: number | null }[];
      return {
        id: r.source_record_id, kind: 'public_third_party' as const, controllable: false, bookable: false, payable: false,
        name: r.name ?? null, town: r.town ?? null, latitude: Number(r.latitude), longitude: Number(r.longitude),
        connectors: conns.map((x) => ({ ...x, family: connectorFamily(x.type) })),
        access: r.access ?? {}, operator: r.operator ?? null,
        dataProvider: { title: r.data_provider ?? null, licence: r.provider_licence ?? null, url: r.provider_url ?? null },
        reportedStatus: r.reported_operational === true ? 'reported_operational' : r.reported_operational === false ? 'reported_not_operational' : 'unknown',
        lastVerified: iso(r.date_last_verified), lastStatusUpdate: iso(r.date_last_status_update),
        // A listing not verified for over a year is stale; no verification date at all is unknown, never fresh.
        freshness: staleness(iso(r.date_last_verified), now, 365),
        retrievedAt: iso(r.retrieved_at), datasetVersion: r.dataset_version,
      };
    }).filter((x) => !connector || x.connectors.some((k) => k.family === connector));
    c.header('cache-control', 'no-store');
    return c.json({
      territory, source: { id: src.id, publisher: src.publisher, licenceStatus: src.status, verification: src.verification, originalUrl: src.originalUrl },
      attribution: OCM_ATTRIBUTION, items, withheld,
      note: 'Third-party listings for discovery only. Status is as last reported, not live availability. Tropos cannot start, reserve, pay for or control these chargers.',
    });
  });

  /** CSV of exportable indicators for one territory, with the attribution and licence in the file. */
  app.get('/v1/public-data/observations.csv', async (c) => {
    const p = requireAuth(c);
    const territory = (c.req.query('territory') ?? '').toUpperCase();
    if (!CARIBBEAN_TERRITORIES.some((t) => t.iso2 === territory)) throw new ApiError('bad_request', 'territory must be a supported ISO 3166-1 alpha-2 code');
    const rows = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>(
      `SELECT o.*, i.name, i.licence_name, i.provider, s.publisher, s.dataset_name FROM public_observations o
       JOIN public_indicators i ON i.source_id = o.source_id AND i.code = o.indicator_code JOIN public_data_sources s ON s.id = o.source_id
       WHERE o.territory=$1 AND o.boundary <> 'point' AND o.superseded_by IS NULL AND i.exportable AND NOT s.suspended ORDER BY o.indicator_code, o.period`, [territory]))).rows;
    const attributions = [...new Set(rows.map((r) => indicatorAttribution(r, String(r.dataset_version))))];
    // Comment lines are fixed register text (not user input), written as-is; data cells go through csvCell.
    const comments = [...attributions.map((a) => `# ${a.replace(/[\r\n]/g, ' ')}`), '# Public reference statistics; not Tropos-connected activity. Empty value = not published by the source (not zero).'];
    const lines = [
      ['territory', 'indicator_code', 'indicator', 'period', 'value', 'unit', 'provenance', 'dataset_version', 'retrieved_at', 'licence', 'source_url'],
      ...rows.map((r) => [r.territory, r.indicator_code, r.name, r.period, r.value == null ? '' : String(r.value), r.unit, r.provenance, r.dataset_version, iso(r.retrieved_at), r.licence_name, r.original_ref]),
    ];
    c.header('content-type', 'text/csv; charset=utf-8');
    c.header('content-disposition', `attachment; filename="tropos-public-${territory}.csv"`);
    return c.body([...comments, ...lines.map((l) => l.map(csvCell).join(','))].join('\r\n'));
  });
}
