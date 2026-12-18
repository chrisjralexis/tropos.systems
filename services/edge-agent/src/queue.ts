// Local store-and-forward queue (ADR-0010 §2, §8) on SQLite (node:sqlite, WAL). Bounded: when full, the OLDEST
// unsent observations are evicted and the loss is recorded (period and count) for the next health report — nothing is
// dropped silently. A batch keeps its id until Tropos Core acknowledges it, so a retry after a lost acknowledgement is
// the same batch (the server returns its original acknowledgement). Rows are deleted only after that acknowledgement.
import { DatabaseSync } from 'node:sqlite';
import type { Observation } from '@tropos/edge-protocol';
import { randomBytes } from 'node:crypto';

export type Loss = { id: number; from: string; to: string; observations: number; reason: 'queue_full' | 'disk_full' | 'corrupt' };
export class Queue {
  private db: DatabaseSync;
  constructor(file: string, private cap = 100_000) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS obs (id INTEGER PRIMARY KEY AUTOINCREMENT, observed_at TEXT NOT NULL, json TEXT NOT NULL, batch_id TEXT);
      CREATE INDEX IF NOT EXISTS obs_batch ON obs (batch_id, id);
      CREATE TABLE IF NOT EXISTS batches (batch_id TEXT PRIMARY KEY, sequence INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS loss (id INTEGER PRIMARY KEY AUTOINCREMENT, from_at TEXT NOT NULL, to_at TEXT NOT NULL, n INTEGER NOT NULL, reason TEXT NOT NULL, reported INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
  }
  close() { this.db.close(); }
  depth(): number { return Number((this.db.prepare('SELECT count(*) AS n FROM obs').get() as { n: number }).n); }
  oldest(): string | null { return ((this.db.prepare('SELECT min(observed_at) AS t FROM obs').get() as { t: string | null }).t) ?? null; }

  push(items: Observation[]) {
    if (!items.length) return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const ins = this.db.prepare('INSERT INTO obs (observed_at, json) VALUES (?, ?)');
      for (const o of items) ins.run(o.observedAt, JSON.stringify(o));
      const over = this.depth() - this.cap;
      if (over > 0) {
        // Evict the oldest observations not already in a batch awaiting acknowledgement; record exactly what was lost.
        const victims = this.db.prepare('SELECT id, observed_at FROM obs WHERE batch_id IS NULL ORDER BY id LIMIT ?').all(over) as { id: number; observed_at: string }[];
        if (victims.length) {
          const times = victims.map((v) => v.observed_at).sort();
          this.db.prepare(`DELETE FROM obs WHERE id <= ? AND batch_id IS NULL`).run(victims[victims.length - 1]!.id);
          this.db.prepare('INSERT INTO loss (from_at, to_at, n, reason) VALUES (?, ?, ?, ?)').run(times[0]!, times[times.length - 1]!, victims.length, 'queue_full');
        }
      }
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  /** The batch to send: an unacknowledged one first (same id and sequence), otherwise a new one of the oldest rows. */
  nextBatch(max: number): { id: string; sequence: number; observations: Observation[] } | null {
    const open = this.db.prepare('SELECT batch_id, sequence FROM batches ORDER BY sequence LIMIT 1').get() as { batch_id: string; sequence: number } | undefined;
    if (open) return { id: open.batch_id, sequence: open.sequence, observations: this.rowsOf(open.batch_id) };
    const rows = this.db.prepare('SELECT id FROM obs WHERE batch_id IS NULL ORDER BY id LIMIT ?').all(max) as { id: number }[];
    if (!rows.length) return null;
    const seq = Number(this.meta('sequence') ?? '0') + 1;
    const id = `b_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}`;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE obs SET batch_id=? WHERE batch_id IS NULL AND id <= ?').run(id, rows[rows.length - 1]!.id);
      this.db.prepare('INSERT INTO batches (batch_id, sequence, created_at) VALUES (?, ?, ?)').run(id, seq, new Date().toISOString());
      this.setMeta('sequence', String(seq));
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
    return { id, sequence: seq, observations: this.rowsOf(id) };
  }
  private rowsOf(batchId: string): Observation[] {
    return (this.db.prepare('SELECT json FROM obs WHERE batch_id=? ORDER BY id').all(batchId) as { json: string }[]).map((r) => JSON.parse(r.json) as Observation);
  }
  /** Delete a batch only once Tropos Core has durably acknowledged it. */
  acknowledge(batchId: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.prepare('DELETE FROM obs WHERE batch_id=?').run(batchId); this.db.prepare('DELETE FROM batches WHERE batch_id=?').run(batchId); this.db.exec('COMMIT'); }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  unreportedLoss(): Loss[] { return (this.db.prepare('SELECT id, from_at AS "from", to_at AS "to", n AS observations, reason FROM loss WHERE reported=0 ORDER BY id LIMIT 100').all() as Loss[]); }
  lossReported(ids: number[]) { for (const id of ids) this.db.prepare('UPDATE loss SET reported=1 WHERE id=?').run(id); }
  meta(k: string): string | null { return ((this.db.prepare('SELECT v FROM meta WHERE k=?').get(k) as { v: string } | undefined)?.v) ?? null; }
  setMeta(k: string, v: string) { this.db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v); }
}
