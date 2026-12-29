// Durable background jobs (Postgres table `jobs`): enqueue with optional de-duplication key,
// exponential backoff on failure, dead-lettering after max attempts (alerted), and recovery of
// jobs whose worker died (lock expiry). Safe with several workers (FOR UPDATE SKIP LOCKED).
// C.8.2B (C8-03): the attempt number is the fencing token. A worker whose lease expired and whose job was claimed again
// (attempts incremented) can no longer mark it done or re-queue it; handlers must still be idempotent, because a job
// can run twice after a lease expires (the message handler is fenced on the message row, see services/messages.ts).
import type { Db } from '../db/db';

export type JobHandler = (payload: Record<string, unknown>) => Promise<void>;
export interface JobRunResult { ran: number; failed: number; dead: number }

const LEASE_MS = 5 * 60_000;
export function createJobQueue(db: Db, now: () => Date, onDead?: (job: { id: number; kind: string; error: string }) => void) {
  return {
    async enqueue(kind: string, payload: Record<string, unknown> = {}, o: { dedupeKey?: string; runAt?: Date; maxAttempts?: number } = {}): Promise<number | null> {
      const r = await db.sys((q) => q.query<{ id: number }>(
        `INSERT INTO jobs (kind, payload, dedupe_key, run_at, max_attempts, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$6)
         ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
        [kind, JSON.stringify(payload), o.dedupeKey ?? null, (o.runAt ?? now()).toISOString(), o.maxAttempts ?? 5, now().toISOString()]));
      return r.rows[0] ? Number(r.rows[0].id) : null;
    },

    async runDue(handlers: Record<string, JobHandler>, limit = 20): Promise<JobRunResult> {
      const t = now();
      // Recover jobs whose worker died mid-run.
      await db.sys((q) => q.query(`UPDATE jobs SET state='queued', updated_at=$1 WHERE state='running' AND locked_until < $1`, [t.toISOString()]));
      const claimed = await db.sys((q) => q.query<{ id: number; kind: string; payload: unknown; attempts: number; max_attempts: number }>(
        `UPDATE jobs SET state='running', attempts=attempts+1, locked_until=$2, updated_at=$1
         WHERE id IN (SELECT id FROM jobs WHERE state='queued' AND run_at <= $1 ORDER BY run_at, id LIMIT $3 FOR UPDATE SKIP LOCKED)
         RETURNING id, kind, payload, attempts, max_attempts`, [t.toISOString(), new Date(t.getTime() + LEASE_MS).toISOString(), limit]));
      const out: JobRunResult = { ran: 0, failed: 0, dead: 0 };
      for (const j of claimed.rows) {
        const h = handlers[j.kind];
        // C.11H: jobs are claimed twenty at a time and run one after the other. When the ones before took longer than the lease, this one may already belong
        // to another worker: then it is not started a second time. Otherwise its five minutes begin now, and not when the batch was claimed.
        const mine = await db.sys((q) => q.query(`UPDATE jobs SET locked_until=$2 WHERE id=$1 AND state='running' AND attempts=$3 RETURNING id`, [j.id, new Date(now().getTime() + LEASE_MS).toISOString(), j.attempts]));
        if (!mine.rows.length) continue;
        try {
          if (!h) throw new Error(`no handler for job kind ${j.kind}`);
          await h((typeof j.payload === 'string' ? JSON.parse(j.payload) : j.payload) as Record<string, unknown>);
          await db.sys((q) => q.query(`UPDATE jobs SET state='done', locked_until=NULL, last_error=NULL, updated_at=$2 WHERE id=$1 AND state='running' AND attempts=$3`, [j.id, now().toISOString(), j.attempts]));
          out.ran++;
        } catch (e) {
          const msg = (e as Error).message.slice(0, 500);
          const dead = j.attempts >= j.max_attempts;
          const delayMs = Math.min(6 * 3600_000, 30_000 * 2 ** (j.attempts - 1));
          const owned = await db.sys((q) => q.query(`UPDATE jobs SET state=$2, last_error=$3, locked_until=NULL, run_at=$4, updated_at=$5 WHERE id=$1 AND state='running' AND attempts=$6 RETURNING id`,
            [j.id, dead ? 'dead' : 'queued', msg, new Date(now().getTime() + delayMs).toISOString(), now().toISOString(), j.attempts]));
          if (!owned.rows.length) { out.failed++; continue; } // the lease was lost: the current holder decides
          if (dead) { out.dead++; onDead?.({ id: Number(j.id), kind: j.kind, error: msg }); } else out.failed++;
        }
      }
      return out;
    },

    async stats() {
      const r = await db.sys((q) => q.query<{ state: string; n: number }>(`SELECT state, count(*)::int n FROM jobs GROUP BY state`));
      return Object.fromEntries(r.rows.map((x) => [x.state, Number(x.n)])) as Record<string, number>;
    },

    /** Re-queue a dead job after the cause is fixed (platform admin). */
    async retry(id: number) {
      const r = await db.sys((q) => q.query(`UPDATE jobs SET state='queued', attempts=0, run_at=$2, updated_at=$2 WHERE id=$1 AND state='dead' RETURNING id`, [id, now().toISOString()]));
      return r.rows.length > 0;
    },
  };
}
export type JobQueue = ReturnType<typeof createJobQueue>;
