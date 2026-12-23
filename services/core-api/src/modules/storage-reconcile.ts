// C.9.5 (A19), revised C.9.6 §15.5: safe reconciliation of orphaned objects in document storage.
//
// An orphan is a stored object that no document row refers to — for example a quarantined upload whose database insert
// failed and whose clean-up also failed (alert `documents.orphan`). Deletion is now a reviewed, two-person, one-time
// operation bound to the exact candidate set an administrator saw:
//   1. Dry run (POST /v1/admin/storage/orphans) — the default and the only way to discover candidates. It stores the
//      candidate set as a review (valid two hours) and deletes nothing. Excluded from candidates, always:
//        • keys not shaped like Tropos document keys (`<tenant>/doc_<id>`): "not recognised", never touched;
//        • keys referenced by ANY document row, including soft-deleted rows kept for audit;
//        • keys claimed by an upload in progress (storage_upload_intents) — an old claim with no document is reported
//          as an interrupted upload for a person to resolve, never deleted automatically;
//        • objects younger than minAgeHours (default 24): an upload writes the object before its row.
//   2. Approval by a DIFFERENT platform administrator, who may exclude keys. Only reviews discovered with an age
//      threshold of at least 24 hours can be approved, and only before they expire.
//   3. Execution once ({ confirm: "delete-orphans" }), only on a store whose deletion is conditional on the object's
//      identity (C.9.6.1, C961-05: S3 needs S3_CONDITIONAL_DELETE=if-match, set after verifying the provider). Each
//      key is re-validated under an advisory lock: still unreferenced, still unclaimed, and the object's identity
//      (ETag or SHA-256, size, full-precision last-modified time) unchanged since the review. The deletion itself is
//      conditional on the ETag, so a rewrite between the check and the delete is kept. An error or unexpected answer
//      from the store is recorded as ambiguous and never retried as a deletion.
//   4. C961-06: every candidate has a ledger row (storage_orphan_review_items). The intent to delete is committed
//      before the store is called and the outcome after, so an interruption never loses what happened. The executor
//      renews a lease; when it lapses the review shows as interrupted, and a platform administrator runs recovery,
//      which only inspects the store and records what it finds — it never resumes or retries a deletion.
// Every step is audited. Nothing is deleted on a schedule. A nightly look that only reports can be switched on (nightlyStorageLook, B29).
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth, systemActor } from './common';
import { ApiError, notFound } from '../http/errors';
import type { Principal } from '../auth/principal';

type Row = Record<string, unknown>;
const DOC_KEY = /^[a-z0-9_]+\/doc_[A-Za-z0-9_-]+$/;
const REVIEW_TTL_MS = 2 * 3_600_000;
const APPROVABLE_MIN_AGE = 24;
const Req = z.object({ dryRun: z.boolean().default(true), minAgeHours: z.number().int().min(1).max(24 * 365).default(24), confirm: z.string().optional(), limit: z.number().int().min(1).max(5000).default(1000) }).strict();
const keyOf = (ref: string) => ref.replace(/^(local|s3):\/\//, '');
const LEASE_MS = 5 * 60_000;
/**
 * C.9.6.3 (C963-09): fencing of the external delete. Database fencing (execution_token) cannot fence an object store:
 * a request already sent by an executor that lost its lease could still land after recovery. Two bounds narrow that:
 * an executor only SENDS a delete while at least DELETE_BUDGET_MS of its lease remains (the store request times out
 * after 60 s, objects.ts), so every request it starts legitimately has ended before its lease ends; and recovery only
 * takes over once the lease has been lapsed for RECOVERY_MARGIN_MS (clock skew between hosts). What remains is an
 * executor process frozen between that check and the network send for longer than both: that is NOT fenced by the
 * store, so recovery never claims certainty about an object that was mid-deletion. S3 deletion stays disabled until
 * the provider's conditional delete is verified (S3_CONDITIONAL_DELETE, owner action OA-C961-01).
 */
/** C.9R RC-08: deletion of orphaned objects needs an explicit STORAGE_RECONCILE_DESTRUCTIVE=enabled outside development/test. */
export function destructiveReconcileAllowed(cfg: { TROPOS_ENV: string; STORAGE_RECONCILE_DESTRUCTIVE?: 'enabled' | 'disabled' }) {
  return cfg.STORAGE_RECONCILE_DESTRUCTIVE ? cfg.STORAGE_RECONCILE_DESTRUCTIVE === 'enabled' : cfg.TROPOS_ENV === 'development' || cfg.TROPOS_ENV === 'test';
}
export const DELETE_BUDGET_MS = 90_000;
export const RECOVERY_MARGIN_MS = 2 * 60_000;
/** Wall clock for leases (process liveness, not the business clock); replaceable in tests to simulate a pause. */
export const reconcileClock = { now: () => Date.now() };
// Reviews stored before C.9.6.1 have no etag/size: they cannot be executed (the object cannot be identified).
type Candidate = { key: string; lastModified: string; ageHours: number; etag?: string; size?: number };
type Outcome = { key: string; outcome: 'deleted' | 'excluded' | 'kept' | 'already_absent' | 'ambiguous' | 'not_attempted' | 'absent_after_interruption' | 'present_after_interruption'; reason?: string };
const countBy = (xs: string[]) => xs.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {});

const reviewDto = (r: Row, full: boolean, now: Date) => {
  const candidates = r.candidates as Candidate[];
  const expired = ['open', 'approved'].includes(r.status as string) && new Date(r.expires_at as string).getTime() <= now.getTime();
  // The lease is wall-clock time (process liveness), not the business clock.
  const interrupted = r.status === 'executing' && (!r.lease_until || new Date(r.lease_until as string).getTime() <= reconcileClock.now());
  return {
    id: r.id as string, store: r.store as string, minAgeHours: Number(r.min_age_hours), status: expired ? 'expired' : interrupted ? 'interrupted' : r.status as string,
    candidateCount: candidates.length, excludedKeys: r.excluded_keys as string[], summary: r.summary,
    createdBy: r.created_by as string, createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), approvedBy: (r.approved_by as string | null) ?? null, approvedAt: iso(r.approved_at),
    executedBy: (r.executed_by as string | null) ?? null, executedAt: iso(r.executed_at), approvable: Number(r.min_age_hours) >= APPROVABLE_MIN_AGE,
    recoveredBy: (r.recovered_by as string | null) ?? null, recoveredAt: iso(r.recovered_at), leaseUntil: iso(r.lease_until),
    resultSummary: r.result ? countBy((r.result as Outcome[]).map((o) => o.outcome)) : null,
    ...(full ? { candidates, result: (r.result as Outcome[] | null) ?? null } : {}),
  };
};

/** Looks at the store and the records. Reads only: what it finds decides nothing. */
async function inspectStorage(deps: Deps, minAgeHours: number) {
  const now = deps.now();
  const objects = await deps.objects.list();
  const { refs, claims } = await deps.db.sys(async (q) => ({
    refs: new Set((await q.query<Row>('SELECT storage_ref FROM documents')).rows.map((r) => keyOf(String(r.storage_ref)))),
    claims: new Map((await q.query<Row>('SELECT object_key, created_at FROM storage_upload_intents')).rows.map((r) => [r.object_key as string, new Date(r.created_at as string)])),
  }));
  const unrecognised: string[] = []; const referenced: string[] = []; const tooRecent: string[] = []; const inProgress: string[] = []; const interrupted: string[] = [];
  const orphans: Candidate[] = [];
  for (const o of objects) {
    if (!DOC_KEY.test(o.key)) { unrecognised.push(o.key); continue; }
    if (refs.has(o.key)) { referenced.push(o.key); continue; }
    const claim = claims.get(o.key);
    if (claim) { (Date.now() - claim.getTime() > 3_600_000 ? interrupted : inProgress).push(o.key); continue; }
    const ageHours = Math.floor((now.getTime() - o.lastModified.getTime()) / 3_600_000);
    if (ageHours < minAgeHours) { tooRecent.push(o.key); continue; }
    orphans.push({ key: o.key, lastModified: o.lastModified.toISOString(), ageHours, etag: o.etag, size: o.size });
  }
  orphans.sort((a, b) => a.key.localeCompare(b.key));
  return { orphans, unrecognised, interrupted,
    counts: { scanned: objects.length, referenced: referenced.length, unrecognised: unrecognised.length, tooRecent: tooRecent.length, uploadInProgress: inProgress.length, interruptedUploads: interrupted.length, orphans: orphans.length } };
}

const NIGHTLY = 'storage.orphans.nightly_look';
/**
 * C.10.6 (B29): the nightly look, off unless STORAGE_RECONCILE_SCHEDULE=dry-run. It writes one line of the audit log and, when a file
 * without a record or an interrupted upload was found, one alert. It creates NO review: a review can be approved and executed, and
 * that has to begin with a person's own dry run, seen by that person. It never deletes, and has no way to.
 */
export async function nightlyStorageLook(deps: Deps): Promise<Record<string, number>> {
  const { counts } = await inspectStorage(deps, APPROVABLE_MIN_AGE);
  const day = deps.now().toISOString().slice(0, 10);
  await deps.db.sys((q) => audit(q, systemActor(`storage-look-${day}`), { tenantId: null, action: NIGHTLY, category: 'config', targetType: 'object_storage', targetId: deps.objects.kind, detail: { ...counts, minAgeHours: APPROVABLE_MIN_AGE } }));
  if (counts.orphans || counts.interruptedUploads) {
    deps.alerts.alert(`storage.orphans.${day}`, `Stored files need a look: ${counts.orphans} without a record, ${counts.interruptedUploads} interrupted upload(s). Nothing was deleted; run a dry run in Operations → Integrations & jobs`, { orphans: counts.orphans, interruptedUploads: counts.interruptedUploads });
  }
  return counts;
}

export function registerStorageReconcile(app: Hono<Env>, deps: Deps) {
  const admin = (p: Principal) => { if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only'); };
  // Reviewed privileged access (inventory): platform-wide object references, upload claims and reviews, always after
  // the platform-admin check. Only object keys (tenant id prefix + document id) are returned, never contents or names.
  const load = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [id]))).rows[0];
  const ledger = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT object_key, state, reason, updated_at FROM storage_orphan_review_items WHERE review_id=$1 ORDER BY object_key', [id]))).rows
    .map((x) => ({ key: x.object_key as string, state: x.state as string, reason: (x.reason as string | null) ?? null, updatedAt: iso(x.updated_at) }));
  const toOutcomes = (rows: { key: string; state: string; reason: string | null }[]): Outcome[] =>
    rows.map((x) => ({ key: x.key, outcome: x.state as Outcome['outcome'], ...(x.reason ? { reason: x.reason } : {}) }));

  app.post('/v1/admin/storage/orphans', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const req = await body(c, Req);
    if (!req.dryRun) throw new ApiError('bad_request', 'deletion is not done in one step: review this dry run, have a second platform administrator approve it (POST /v1/admin/storage/orphan-reviews/{id}/approve), then execute it');
    const now = deps.now();
    const { orphans, unrecognised, interrupted, counts } = await inspectStorage(deps, req.minAgeHours);
    const selected = orphans.slice(0, req.limit);
    const summary = { ...counts, truncated: orphans.length > selected.length };
    const id = newId('sor');
    const expiresAt = new Date(now.getTime() + REVIEW_TTL_MS).toISOString();
    await deps.db.sys(async (q) => {
      await q.query(`INSERT INTO storage_orphan_reviews (id, store, min_age_hours, status, candidates, summary, created_by, created_at, expires_at) VALUES ($1,$2,$3,'open',$4,$5,$6,$7,$8)`,
        [id, deps.objects.kind, req.minAgeHours, JSON.stringify(selected), JSON.stringify(summary), p.userId, now.toISOString(), expiresAt]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.dry_run', category: 'config', targetType: 'object_storage', targetId: deps.objects.kind, detail: { reviewId: id, ...summary, minAgeHours: req.minAgeHours } });
    });
    return c.json({
      dryRun: true, reviewId: id, store: deps.objects.kind, minAgeHours: req.minAgeHours, ...summary, expiresAt, approvable: req.minAgeHours >= APPROVABLE_MIN_AGE,
      deletionAvailable: deps.objects.conditionalDelete,
      candidates: selected, unrecognisedKeys: unrecognised.slice(0, 50), interruptedUploadKeys: interrupted.slice(0, 50),
      note: 'Dry run: nothing was deleted. The candidate set is saved as a review for two hours; a second platform administrator approves it before it can be executed. Referenced, recent, claimed and unrecognised objects are never candidates.',
    });
  });

  app.get('/v1/admin/storage/orphan-reviews', async (c) => {
    admin(requireAuth(c));
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM storage_orphan_reviews ORDER BY created_at DESC LIMIT 20'))).rows;
    const last = (await deps.db.sys((q) => q.query<Row>('SELECT occurred_at, detail FROM audit_events WHERE action=$1 AND tenant_id IS NULL ORDER BY occurred_at DESC LIMIT 1', [NIGHTLY]))).rows[0];
    return c.json({ data: rows.map((r) => reviewDto(r, false, deps.now())), nightly: { scheduled: deps.cfg.STORAGE_RECONCILE_SCHEDULE === 'dry-run',
      last: last ? { at: iso(last.occurred_at), orphans: Number((last.detail as Row).orphans), interruptedUploads: Number((last.detail as Row).interruptedUploads), scanned: Number((last.detail as Row).scanned) } : null } });
  });

  app.get('/v1/admin/storage/orphan-reviews/:id', async (c) => {
    admin(requireAuth(c));
    const r = await load(c.req.param('id'));
    if (!r) throw notFound('orphan review');
    return c.json({ ...reviewDto(r, true, deps.now()), ledger: await ledger(r.id as string) });
  });

  const Approve = z.object({ excludeKeys: z.array(z.string().max(300)).max(5000).default([]) }).strict();
  app.post('/v1/admin/storage/orphan-reviews/:id/approve', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const req = await body(c, Approve);
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (r.status !== 'open') throw new ApiError('conflict', `this review is ${r.status}`);
      if (new Date(r.expires_at as string).getTime() <= deps.now().getTime()) throw new ApiError('conflict', 'this review has expired; run a new dry run');
      if (r.created_by === p.userId) throw new ApiError('forbidden', 'a second platform administrator approves a reviewed candidate set');
      if (Number(r.min_age_hours) < APPROVABLE_MIN_AGE) throw new ApiError('unprocessable', `only a dry run with minAgeHours of at least ${APPROVABLE_MIN_AGE} can be approved`);
      const keys = new Set((r.candidates as Candidate[]).map((x) => x.key));
      const unknown = req.excludeKeys.filter((k) => !keys.has(k));
      if (unknown.length) throw new ApiError('unprocessable', `excluded keys must be candidates of this review: ${unknown.slice(0, 5).join(', ')}`);
      await q.query(`UPDATE storage_orphan_reviews SET status='approved', approved_by=$2, approved_at=$3, excluded_keys=$4 WHERE id=$1`, [r.id, p.userId, deps.now().toISOString(), JSON.stringify(req.excludeKeys)]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.approved', category: 'config', targetType: 'object_storage', targetId: r.id as string, detail: { candidates: keys.size, excluded: req.excludeKeys.length } });
      return (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [r.id])).rows[0]!;
    });
    return c.json(reviewDto(out, false, deps.now()));
  });

  app.post('/v1/admin/storage/orphan-reviews/:id/cancel', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const out = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (!['open', 'approved'].includes(r.status as string)) throw new ApiError('conflict', `this review is ${r.status}`);
      await q.query(`UPDATE storage_orphan_reviews SET status='cancelled' WHERE id=$1`, [r.id]);
      await audit(q, c, { tenantId: null, action: 'storage.orphans.cancelled', category: 'config', targetType: 'object_storage', targetId: r.id as string, detail: {} });
      return (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1', [r.id])).rows[0]!;
    });
    return c.json(reviewDto(out, false, deps.now()));
  });

  const Execute = z.object({ confirm: z.literal('delete-orphans') }).strict();
  app.post('/v1/admin/storage/orphan-reviews/:id/execute', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const ok = Execute.safeParse(await c.req.json().catch(() => null));
    if (!ok.success) throw new ApiError('bad_request', 'send { "confirm": "delete-orphans" } to execute an approved review');
    if (!destructiveReconcileAllowed(deps.cfg)) throw new ApiError('conflict', 'destructive reconciliation is switched off for this environment (STORAGE_RECONCILE_DESTRUCTIVE is not enabled; the default outside development and test). Dry runs, reviews and recovery inspection remain available.');
    if (!deps.objects.conditionalDelete) throw new ApiError('conflict', 'destructive reconciliation is disabled: this object store has not been verified to delete only an unchanged object (S3_CONDITIONAL_DELETE). Dry runs and reviews remain available.');
    const token = newId('sox');
    // Claim the review exactly once: approved → executing, under a row lock, and write a ledger row per candidate.
    const r = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!r) throw notFound('orphan review');
      if (r.status !== 'approved') throw new ApiError('conflict', r.status === 'open' ? 'this review has not been approved by a second platform administrator' : `this review is ${r.status}; a review runs once`);
      if (new Date(r.expires_at as string).getTime() <= deps.now().getTime()) throw new ApiError('conflict', 'this review has expired; run a new dry run');
      if (r.store !== deps.objects.kind) throw new ApiError('conflict', 'this review was made against a different object store');
      const excluded = new Set(r.excluded_keys as string[]);
      for (const cand of r.candidates as Candidate[]) {
        await q.query(`INSERT INTO storage_orphan_review_items (review_id, object_key, state) VALUES ($1,$2,$3)`, [r.id, cand.key, excluded.has(cand.key) ? 'excluded' : 'pending']);
      }
      await q.query(`UPDATE storage_orphan_reviews SET status='executing', executed_by=$2, execution_token=$3, lease_until=$4 WHERE id=$1`,
        [r.id, p.userId, token, new Date(reconcileClock.now() + LEASE_MS).toISOString()]);
      return r;
    });
    // Records an outcome only while this execution still owns the review; false means recovery has taken over.
    const settle = async (key: string, state: Outcome['outcome'], reason?: string) => (await deps.db.sys((q) =>
      q.query(`UPDATE storage_orphan_review_items i SET state=$3, reason=$4, updated_at=now() WHERE i.review_id=$1 AND i.object_key=$2 AND i.state IN ('pending','deleting')
        AND EXISTS (SELECT 1 FROM storage_orphan_reviews r WHERE r.id=$1 AND r.status='executing' AND r.execution_token=$5) RETURNING 1`, [r.id, key, state, reason ?? null, token]))).rows.length === 1;
    let stopped = false;
    for (const cand of r.candidates as Candidate[]) {
      // 1. Re-validate and record the intent to delete, committed before the store is touched.
      let step: { stop: true } | { settled: true } | { delete: true; etag: string; leaseUntil: number };
      try {
        step = await deps.db.sys(async (q) => {
          const leaseUntil = reconcileClock.now() + LEASE_MS;
          // Serialise with any other reconciliation of the same key (advisory lock released at commit).
          await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`storage-orphan:${cand.key}`]);
          const live = (await q.query<Row>(`UPDATE storage_orphan_reviews SET lease_until=$3 WHERE id=$1 AND status='executing' AND execution_token=$2 RETURNING id`,
            [r.id, token, new Date(leaseUntil).toISOString()])).rows[0];
          if (!live) return { stop: true as const }; // recovered or otherwise taken over: never continue deleting
          const item = (await q.query<Row>(`SELECT state FROM storage_orphan_review_items WHERE review_id=$1 AND object_key=$2 FOR UPDATE`, [r.id, cand.key])).rows[0];
          if (item?.state !== 'pending') return { settled: true as const };
          const keep = async (state: Outcome['outcome'], reason?: string) => {
            await q.query(`UPDATE storage_orphan_review_items SET state=$3, reason=$4, updated_at=now() WHERE review_id=$1 AND object_key=$2`, [r.id, cand.key, state, reason ?? null]);
            return { settled: true as const };
          };
          if (!cand.etag || cand.size === undefined) return keep('kept', 'the review predates object identity checks; run a new dry run');
          if ((await q.query<Row>('SELECT 1 FROM documents WHERE storage_ref = ANY($1) LIMIT 1', [[`local://${cand.key}`, `s3://${cand.key}`]])).rows[0]) return keep('kept', 'a document now refers to it');
          if ((await q.query<Row>('SELECT 1 FROM storage_upload_intents WHERE object_key=$1', [cand.key])).rows[0]) return keep('kept', 'an upload has claimed this key');
          let head: Awaited<ReturnType<typeof deps.objects.head>>;
          try { head = await deps.objects.head(cand.key); } catch (e) { return keep('ambiguous', `store did not confirm the object: ${(e as Error).message}`); }
          if (!head) return keep('already_absent');
          if (head.etag !== cand.etag || head.size !== cand.size || head.lastModified.getTime() !== new Date(cand.lastModified).getTime()) return keep('kept', 'the object changed after the review');
          await q.query(`UPDATE storage_orphan_review_items SET state='deleting', updated_at=now() WHERE review_id=$1 AND object_key=$2`, [r.id, cand.key]);
          return { delete: true as const, etag: cand.etag, leaseUntil };
        });
      } catch (e) {
        if (!(await settle(cand.key, 'ambiguous', `re-validation failed: ${(e as Error).message}`))) { stopped = true; break; }
        continue;
      }
      if ('stop' in step) { stopped = true; break; }
      if ('settled' in step) continue;
      // 2. Conditional deletion, then record the outcome. A crash leaves the ledger at 'deleting' for recovery.
      let outcome: [Outcome['outcome'], string?];
      // C963-09: never send a delete unless the whole request (with its timeout) fits inside the lease still held.
      if (step.leaseUntil - reconcileClock.now() < DELETE_BUDGET_MS) {
        if (!(await settle(cand.key, 'ambiguous', 'the executor was paused before sending the delete; it was not sent (lease too short to finish safely)'))) { stopped = true; break; }
        continue;
      }
      try {
        const res = await deps.objects.deleteIfMatch(cand.key, step.etag);
        if (res === 'changed') outcome = ['kept', 'the object changed after the review (conditional delete refused)'];
        else if (res === 'absent') outcome = ['already_absent'];
        else {
          try {
            const after = await deps.objects.head(cand.key);
            outcome = after && after.etag === step.etag ? ['ambiguous', 'the object is still present after deletion'] : ['deleted'];
          } catch (e) { outcome = ['ambiguous', `deletion not confirmed: ${(e as Error).message}`]; }
        }
      } catch (e) { outcome = ['ambiguous', `delete failed: ${(e as Error).message}`]; }
      if (!(await settle(cand.key, ...outcome))) { stopped = true; break; }
    }
    const done = stopped ? null : await finish(c, r.id as string, token, null);
    if (!done) throw new ApiError('conflict', 'this execution was interrupted and recovered by another administrator; see the review ledger');
    return c.json({ ...reviewDto(done.row, true, deps.now()), ledger: await ledger(r.id as string), note: done.note });
  });

  // Closes an execution: the ledger becomes the stored result. With `recoveredBy`, unfinished ledger rows are first
  // resolved by inspection only. Returns null when the execution token no longer owns the review.
  const finish = async (c: Context<Env>, id: string, token: string | null, recoveredBy: string | null) => {
    const rows = await ledger(id);
    const results = toOutcomes(rows);
    if (results.some((o) => o.outcome === ('pending' as string) || o.outcome === ('deleting' as string))) throw new ApiError('conflict', 'the ledger still has unfinished rows');
    const counts = countBy(results.map((o) => o.outcome));
    return deps.db.sys(async (q) => {
      const upd = await q.query<Row>(`UPDATE storage_orphan_reviews SET status='executed', executed_at=$2, result=$3, recovered_by=$4, recovered_at=CASE WHEN $4::text IS NULL THEN NULL ELSE $2::timestamptz END, lease_until=NULL
        WHERE id=$1 AND status='executing' AND ($5::text IS NULL OR execution_token=$5) RETURNING *`, [id, deps.now().toISOString(), JSON.stringify(results), recoveredBy, token]);
      const row = upd.rows[0];
      if (!row) return null;
      await audit(q, c, { tenantId: null, action: recoveredBy ? 'storage.orphans.recovered' : 'storage.orphans.deleted', category: 'config', targetType: 'object_storage', targetId: id,
        detail: { ...counts, deletedKeys: results.filter((o) => o.outcome === 'deleted').map((o) => o.key).slice(0, 200), ambiguousKeys: results.filter((o) => ['ambiguous', 'present_after_interruption', 'absent_after_interruption'].includes(o.outcome)).map((o) => o.key).slice(0, 50) } });
      const note = recoveredBy
        ? `Recovered: ${counts.absent_after_interruption ?? 0} absent after the interruption, ${counts.present_after_interruption ?? 0} still present, ${counts.not_attempted ?? 0} not attempted. Nothing was deleted by recovery; run a new dry run for anything that remains.`
        : `${counts.deleted ?? 0} deleted, ${counts.kept ?? 0} kept after re-validation, ${counts.excluded ?? 0} excluded, ${counts.already_absent ?? 0} already absent, ${counts.ambiguous ?? 0} ambiguous (not retried; check the store).`;
      return { row, note };
    });
  };

  // C961-06: recovery of an interrupted execution. Only after the executor's lease has lapsed; never deletes.
  const Recover = z.object({ confirm: z.literal('recover-interrupted') }).strict();
  app.post('/v1/admin/storage/orphan-reviews/:id/recover', async (c) => {
    const p = requireAuth(c);
    admin(p);
    const ok = Recover.safeParse(await c.req.json().catch(() => null));
    if (!ok.success) throw new ApiError('bad_request', 'send { "confirm": "recover-interrupted" } to record the state of an interrupted execution');
    const id = c.req.param('id');
    // Take ownership: only an executing review whose lease has lapsed. The new token fences the old executor out.
    const token = newId('sox');
    const r = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>('SELECT * FROM storage_orphan_reviews WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!r) throw notFound('orphan review');
      if (r.status !== 'executing') throw new ApiError('conflict', `this review is ${r.status}; only an interrupted execution is recovered`);
      if (r.lease_until && new Date(r.lease_until as string).getTime() + RECOVERY_MARGIN_MS > reconcileClock.now()) {
        throw new ApiError('conflict', `this execution may still be running (its lease has not been lapsed for ${RECOVERY_MARGIN_MS / 60_000} minutes); try again later`);
      }
      await q.query(`UPDATE storage_orphan_reviews SET execution_token=$2, lease_until=NULL WHERE id=$1`, [id, token]);
      return r;
    });
    for (const item of await ledger(id)) {
      if (item.state === 'pending') {
        await deps.db.sys((q) => q.query(`UPDATE storage_orphan_review_items SET state='not_attempted', reason='execution was interrupted before this object', updated_at=now() WHERE review_id=$1 AND object_key=$2`, [id, item.key]));
      } else if (item.state === 'deleting') {
        let state: Outcome['outcome']; let reason: string;
        try {
          const h = await deps.objects.head(item.key);
          const cand = (r.candidates as Candidate[]).find((x) => x.key === item.key);
          if (!h) { state = 'absent_after_interruption'; reason = 'absent when recovered; deletion was in progress (not confirmed by the executor)'; }
          else { state = 'present_after_interruption'; reason = h.etag === cand?.etag ? 'still present and unchanged at recovery; not retried — a new review is needed. A delete the interrupted executor had already sent cannot be ruled out by the store, so check again before relying on it' : 'present with a different identity; kept'; }
        } catch (e) { state = 'ambiguous'; reason = `store did not answer during recovery: ${(e as Error).message}`; }
        await deps.db.sys((q) => q.query(`UPDATE storage_orphan_review_items SET state=$3, reason=$4, updated_at=now() WHERE review_id=$1 AND object_key=$2`, [id, item.key, state, reason]));
      }
    }
    const done = await finish(c, id, token, p.userId);
    if (!done) throw new ApiError('conflict', 'this review changed during recovery');
    return c.json({ ...reviewDto(done.row, true, deps.now()), ledger: await ledger(id), note: done.note });
  });
}
