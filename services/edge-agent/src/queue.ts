// Local store-and-forward queue (ADR-0010 §2, §8) on SQLite (node:sqlite, WAL). Bounded: when full, the OLDEST
// unsent observations are evicted and the loss is recorded (period and count) for the next health report — nothing is
// dropped silently. A batch keeps its id until Tropos Core acknowledges it, so a retry after a lost acknowledgement is
// the same batch (the server returns its original acknowledgement). Rows are deleted only after that acknowledgement.
// A batch respects both protocol limits (observations and bytes). When the disk is full, what could not be stored is
// counted in memory and recorded as soon as writing works again.
import { DatabaseSync } from 'node:sqlite';
import { BATCH_ENVELOPE_BYTES, MAX_BATCH_BYTES, MAX_BATCH_OBSERVATIONS, type Observation } from '@tropos/edge-protocol';
import { randomBytes, randomUUID } from 'node:crypto';

export type Loss = { ref: string; from: string; to: string; observations: number; reason: 'queue_full' | 'disk_full' | 'corrupt' };
/** SQLITE_FULL (13): the disk or the database's size limit is exhausted. */
const isDiskFull = (e: unknown) => (e as { errcode?: number })?.errcode === 13;
export class Queue {
  private db: DatabaseSync;
  /** Losses that could not be written (disk full): kept here until a write succeeds, then recorded and
   *  reported. (A restart while the disk is still full forgets this count: it has nowhere to be stored.) */
  private unwritten: Loss[] = [];
  constructor(file: string, private cap = 100_000) {
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS obs (id INTEGER PRIMARY KEY AUTOINCREMENT, observed_at TEXT NOT NULL, json TEXT NOT NULL, batch_id TEXT);
      CREATE INDEX IF NOT EXISTS obs_batch ON obs (batch_id, id);
      CREATE TABLE IF NOT EXISTS batches (batch_id TEXT PRIMARY KEY, sequence INTEGER NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS loss (id INTEGER PRIMARY KEY AUTOINCREMENT, from_at TEXT NOT NULL, to_at TEXT NOT NULL, n INTEGER NOT NULL, reason TEXT NOT NULL, reported INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
    this.addColumn('loss', 'ref', 'TEXT');
    this.addColumn('obs', 'refused', 'INTEGER NOT NULL DEFAULT 0');
    for (const r of this.db.prepare('SELECT id FROM loss WHERE ref IS NULL').all() as { id: number }[]) this.db.prepare('UPDATE loss SET ref=? WHERE id=?').run(randomUUID(), r.id);
    this.db.exec('UPDATE obs SET refused=0 WHERE refused=1'); // a restart (for example after an update) tries them again
  }
  private addColumn(table: string, name: string, def: string) {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === name)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
  }
  close() { this.db.close(); }
  depth(): number { return Number((this.db.prepare('SELECT count(*) AS n FROM obs').get() as { n: number }).n); }
  oldest(): string | null { return ((this.db.prepare('SELECT min(observed_at) AS t FROM obs').get() as { t: string | null }).t) ?? null; }

  /** Store observations. Returns false when the disk is full: the loss is counted and reported, never silent. */
  push(items: Observation[]): boolean {
    if (!items.length) return true;
    try { this.store(items); return true; } catch (e) {
      if (!isDiskFull(e)) throw e;
      const times = items.map((o) => o.observedAt).sort();
      const last = this.unwritten.at(-1);
      if (last) { last.to = times.at(-1)!; last.observations += items.length; } // one continuing outage of the disk
      else this.unwritten.push({ ref: randomUUID(), from: times[0]!, to: times.at(-1)!, observations: items.length, reason: 'disk_full' });
      return false;
    }
  }
  private store(items: Observation[]) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const ins = this.db.prepare('INSERT INTO obs (observed_at, json) VALUES (?, ?)');
      for (const o of items) ins.run(o.observedAt, JSON.stringify(o));
      const addLoss = this.db.prepare('INSERT INTO loss (ref, from_at, to_at, n, reason) VALUES (?, ?, ?, ?, ?)');
      for (const l of this.unwritten) addLoss.run(l.ref, l.from, l.to, l.observations, l.reason);
      const over = this.depth() - this.cap;
      if (over > 0) {
        // Evict the oldest observations not already in a batch awaiting acknowledgement; record exactly what was lost.
        const victims = this.db.prepare('SELECT id, observed_at FROM obs WHERE batch_id IS NULL ORDER BY id LIMIT ?').all(over) as { id: number; observed_at: string }[];
        if (victims.length) {
          const times = victims.map((v) => v.observed_at).sort();
          this.db.prepare(`DELETE FROM obs WHERE id <= ? AND batch_id IS NULL`).run(victims[victims.length - 1]!.id);
          addLoss.run(randomUUID(), times[0]!, times[times.length - 1]!, victims.length, 'queue_full');
        }
      }
      this.db.exec('COMMIT');
      this.unwritten = [];
    } catch (e) { this.rollback(); throw e; }
  }
  /** SQLite may already have rolled back (for example when the disk is full); that must not hide the first error. */
  private rollback() { try { this.db.exec('ROLLBACK'); } catch { /* no transaction is open */ } }

  /** The batch to send: an unacknowledged one first (same id and sequence), otherwise a new one of the oldest rows that
   *  fit both limits. An open batch above the byte limit (written by an earlier agent) is released and cut again. */
  nextBatch(max: number, maxBytes = MAX_BATCH_BYTES - BATCH_ENVELOPE_BYTES): { id: string; sequence: number; observations: Observation[] } | null {
    const open = this.db.prepare('SELECT batch_id, sequence FROM batches ORDER BY sequence LIMIT 1').get() as { batch_id: string; sequence: number } | undefined;
    if (open) {
      const n = this.db.prepare('SELECT count(*) AS n, coalesce(sum(length(CAST(json AS BLOB)) + 1), 0) AS bytes FROM obs WHERE batch_id=?').get(open.batch_id) as { n: number; bytes: number };
      if (n.n <= 1 || (n.n <= MAX_BATCH_OBSERVATIONS && n.bytes <= maxBytes)) return { id: open.batch_id, sequence: open.sequence, observations: this.rowsOf(open.batch_id) };
      this.release(open.batch_id);
    }
    const rows: { id: number }[] = [];
    let bytes = 0;
    for (const r of this.db.prepare('SELECT id, length(CAST(json AS BLOB)) + 1 AS bytes FROM obs WHERE batch_id IS NULL AND refused=0 ORDER BY id LIMIT ?').all(max) as { id: number; bytes: number }[]) {
      if (rows.length && bytes + r.bytes > maxBytes) break;
      rows.push(r); bytes += r.bytes;
    }
    if (!rows.length) return null;
    const seq = Number(this.meta('sequence') ?? '0') + 1;
    const id = `b_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}`;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE obs SET batch_id=? WHERE batch_id IS NULL AND refused=0 AND id <= ?').run(id, rows[rows.length - 1]!.id);
      this.db.prepare('INSERT INTO batches (batch_id, sequence, created_at) VALUES (?, ?, ?)').run(id, seq, new Date().toISOString());
      this.setMeta('sequence', String(seq));
      this.db.exec('COMMIT');
    } catch (e) { this.rollback(); throw e; }
    return { id, sequence: seq, observations: this.rowsOf(id) };
  }
  private rowsOf(batchId: string): Observation[] {
    return (this.db.prepare('SELECT json FROM obs WHERE batch_id=? ORDER BY id').all(batchId) as { json: string }[]).map((r) => JSON.parse(r.json) as Observation);
  }
  /** Delete a batch only once Tropos Core has durably acknowledged it. */
  acknowledge(batchId: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.prepare('DELETE FROM obs WHERE batch_id=?').run(batchId); this.db.prepare('DELETE FROM batches WHERE batch_id=?').run(batchId); this.db.exec('COMMIT'); }
    catch (e) { this.rollback(); throw e; }
  }
  /** Give up a batch identity and keep its observations. Tropos Core records an observation once per equipment,
   *  parameter and instant, so sending them again in another batch cannot count anything twice. */
  release(batchId: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.prepare('UPDATE obs SET batch_id=NULL WHERE batch_id=?').run(batchId); this.db.prepare('DELETE FROM batches WHERE batch_id=?').run(batchId); this.db.exec('COMMIT'); }
    catch (e) { this.rollback(); throw e; }
  }
  /** Keep a refused observation on the gateway without letting it block everything behind it. */
  setAside(batchId: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try { this.db.prepare('UPDATE obs SET batch_id=NULL, refused=1 WHERE batch_id=?').run(batchId); this.db.prepare('DELETE FROM batches WHERE batch_id=?').run(batchId); this.db.exec('COMMIT'); }
    catch (e) { this.rollback(); throw e; }
  }
  refused(): number { return Number((this.db.prepare('SELECT count(*) AS n FROM obs WHERE refused=1').get() as { n: number }).n); }
  unreportedLoss(): Loss[] { return this.db.prepare('SELECT ref, from_at AS "from", to_at AS "to", n AS observations, reason FROM loss WHERE reported=0 ORDER BY id LIMIT 100').all() as Loss[]; }
  lossReported(refs: string[]) { for (const r of refs) this.db.prepare('UPDATE loss SET reported=1 WHERE ref=?').run(r); }
  meta(k: string): string | null { return ((this.db.prepare('SELECT v FROM meta WHERE k=?').get(k) as { v: string } | undefined)?.v) ?? null; }
  setMeta(k: string, v: string) { this.db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v); }
}
