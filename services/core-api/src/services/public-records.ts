// Storage of one parsed public-data record, shared by every source adapter (Phase 6.7.3). The decision (insert,
// revise, confirm, ignore as older, report a conflict) is the pure `decideVersion` in @tropos/shared; this module
// reads the record's history and applies the decision inside the caller's transaction (which holds the per-source
// advisory lock). Observations are immutable; a revision adds a row and sets `superseded_by` on the old one, a
// repeat from a newer version adds a confirmation (0039).
import { decideVersion, type ParsedRecord, type VersionDecision } from '@tropos/shared';
import type { Queryable } from '../db/db';

export interface RecordContext {
  sourceId: string;
  version: string;
  retrievedAt: string;
  originalRef: string;
  methodVersion: string;
  licenceRef: string;
  runId: number;
  /** True only when the licence permits displaying this indicator. Otherwise diagnostics never quote values: an
   *  ingestion report or error message is a disclosure like any other (C.4.0; admins see run reports). */
  valuesInDiagnostics?: boolean;
}

export interface RecordCounts { seen: number; inserted: number; unchanged: number; revised: number; rejected: number; older: number; conflicts: number }
export const emptyCounts = (): RecordCounts => ({ seen: 0, inserted: 0, unchanged: 0, revised: 0, rejected: 0, older: 0, conflicts: 0 });

const KEY = `source_id=$1 AND indicator_code=$2 AND territory=$3 AND boundary=$4 AND point_id=$5 AND temporal=$6 AND period=$7`;

export async function recordObservation(q: Queryable, rec: ParsedRecord, ctx: RecordContext, counts: RecordCounts, errors: string[]): Promise<VersionDecision> {
  counts.seen++;
  const key = [ctx.sourceId, rec.indicator, rec.territory, rec.boundary, rec.pointId, rec.temporal, rec.period];
  const history = (await q.query<{ id: number; value: string | null; version: string; current: boolean }>(
    `SELECT o.id, o.value::text AS value, o.dataset_version AS version, o.superseded_by IS NULL AS current FROM public_observations o WHERE ${KEY.replace(/(\w+)=/g, 'o.$1=')}
     UNION ALL
     SELECT o.id, o.value::text, c.dataset_version, o.superseded_by IS NULL
       FROM public_observation_confirmations c JOIN public_observations o ON o.id = c.observation_id WHERE ${KEY.replace(/(\w+)=/g, 'o.$1=')}`, key)).rows
    .map((h) => ({ ...h, id: Number(h.id) }));
  const d = decideVersion(history, ctx.version, rec.value);
  const label = `${rec.indicator} ${rec.territory}${rec.pointId ? `/${rec.pointId}` : ''} ${rec.period}`;
  switch (d.kind) {
    case 'conflict':
      counts.conflicts++; counts.rejected++;
      errors.push(ctx.valuesInDiagnostics
        ? `${label}: version ${ctx.version} already recorded with value ${d.recorded ?? 'none'}; this bundle says ${rec.value ?? 'none'} (conflict, not applied)`
        : `${label}: version ${ctx.version} differs from the recorded value (values withheld: not cleared for display; conflict, not applied)`);
      return d;
    case 'older':
      counts.older++;
      return d;
    case 'unchanged':
      if (d.confirm !== null) {
        await q.query(`INSERT INTO public_observation_confirmations (observation_id, dataset_version, run_id, retrieved_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
          [d.confirm, ctx.version, ctx.runId, ctx.retrievedAt]);
      }
      counts.unchanged++;
      return d;
    default: {
      const ins = await q.query<{ id: number }>(
        `INSERT INTO public_observations (source_id, indicator_code, territory, boundary, point_id, temporal, latitude, longitude, period, value, unit, provenance,
           original_ref, publication_date, retrieved_at, method_version, quality_flags, dataset_version, licence_ref, run_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
        [ctx.sourceId, rec.indicator, rec.territory, rec.boundary, rec.pointId, rec.temporal, rec.latitude, rec.longitude, rec.period, rec.value, rec.unit,
          rec.value === null ? 'unavailable' : rec.provenance, ctx.originalRef, /^\d{4}-\d{2}-\d{2}$/.test(ctx.version) ? ctx.version : null, ctx.retrievedAt,
          ctx.methodVersion, rec.flags, ctx.version, ctx.licenceRef, ctx.runId]);
      if (d.kind === 'revise') { await q.query(`UPDATE public_observations SET superseded_by=$1 WHERE id=$2`, [ins.rows[0]!.id, d.supersede]); counts.revised++; }
      else counts.inserted++;
      return d;
    }
  }
}
