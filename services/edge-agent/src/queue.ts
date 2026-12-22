// Local store-and-forward queue (ADR-0010 §2, §8) on SQLite (node:sqlite, WAL). Bounded: when full, the OLDEST
// unsent observations are evicted and the loss is recorded (period and count) for the next health report — nothing is
// dropped silently. A batch keeps its id until Tropos Core acknowledges it, so a retry after a lost acknowledgement is
// the same batch (the server returns its original acknowledgement). Rows are deleted only after that acknowledgement.
// A batch respects both protocol limits (observations and bytes). When the disk is full, what could not be stored is
// counted in memory and recorded as soon as writing works again.
// A damaged file is set aside, never deleted; what can still be read is moved to a new queue, and the damage is reported.
// Damages waiting for Tropos Core's receipt are listed in a small file of their own (`<queue>.damage.json`), because a
// record kept inside the queue would be lost with the next damage (B50).
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { BATCH_ENVELOPE_BYTES, GatewayConfig, MAX_BATCH_BYTES, MAX_BATCH_OBSERVATIONS, Observation } from '@tropos/edge-protocol';
import { randomBytes, randomUUID } from 'node:crypto';
import { replaceJsonFile } from './identity';

export type Loss = { ref: string; from: string; to: string; observations: number; reason: 'queue_full' | 'disk_full' | 'corrupt' };
/** SQLITE_FULL (13): the disk or the database's size limit is exhausted. */
/** SQLITE_CORRUPT (11) or SQLITE_NOTADB (26), including their extended codes. */
export const isDamaged = (e: unknown) => [11, 26].includes(((e as { errcode?: number })?.errcode ?? 0) & 0xff);
export type QueueDamage = { at: string; recovered: number; file: string };
/** `recovered: null` = begun: the file is being set aside, or its readings are still being saved. */
type Incident = Omit<QueueDamage, 'recovered'> & { recovered: number | null };
const isDiskFull = (e: unknown) => (e as { errcode?: number })?.errcode === 13;
export class Queue {
  private db!: DatabaseSync;
  /** Losses that could not be written (disk full): kept here until a write succeeds, then recorded and
   *  reported. (A restart while the disk is still full forgets this count: it has nowhere to be stored.) */
  private unwritten: Loss[] = [];
  /** Damages Tropos Core has not acknowledged, oldest first, as written in the list beside the queue. */
  private incidents: Incident[];
  constructor(private file: string, private cap = 100_000) {
    this.incidents = this.readIncidents();
    try { this.open(file); } catch (e) {
      if (!isDamaged(e)) throw e;
      try { this.db.close(); } catch { /* it was never open */ }
      this.setDamagedFileAside();
    }
    for (const i of this.incidents) if (i.recovered === null) this.salvage(i);
  }
  private get list() { return `${this.file}.damage.json`; }
  private readIncidents(): Incident[] {
    if (!existsSync(this.list)) return [];
    try {
      const l = JSON.parse(readFileSync(this.list, 'utf8')) as Incident[];
      if (Array.isArray(l) && l.every((i) => !Number.isNaN(Date.parse(i.at)) && typeof i.file === 'string' && (i.recovered === null || Number.isInteger(i.recovered)))) return l;
    } catch { /* not readable: handled below */ }
    // Which damages were waiting cannot be read any more. That is a loss of unknown size too, and is reported as one.
    const i = { ...this.newIncident(), recovered: 0 };
    copyFileSync(this.list, i.file); replaceJsonFile(this.list, [i]);
    return [i];
  }
  private saveIncidents(l: Incident[]) {
    if (l.length) replaceJsonFile(this.list, l); else rmSync(this.list, { force: true });
    this.incidents = l;
  }
  /** Named after its moment, to the millisecond. No two incidents share a moment, and no file replaces an earlier one. */
  private newIncident(): Incident {
    for (let t = Date.now(); ; t += 1) {
      const at = new Date(t).toISOString(), file = `${this.file}.damaged-${at.replace(/[^0-9]/g, '')}`;
      if (!existsSync(file) && !this.incidents?.some((i) => i.at === at)) return { at, recovered: null, file };
    }
  }
  /** The incident is written down before the file is moved, so a power cut in between cannot hide it. */
  private setDamagedFileAside() {
    let i = this.incidents.find((x) => x.recovered === null && !existsSync(x.file)); // begun before a power cut
    if (!i) { i = this.newIncident(); this.saveIncidents([...this.incidents, i]); }
    for (const ext of ['', '-wal', '-shm']) if (existsSync(this.file + ext)) renameSync(this.file + ext, i.file + ext);
    this.open(this.file);
  }
  /** Move every reading that can still be read into the queue, once, and then complete the incident. */
  private salvage(i: Incident) {
    // Written down, but the file was not moved and opens again: nothing was damaged.
    if (!existsSync(i.file)) { this.saveIncidents(this.incidents.filter((x) => x !== i)); return; }
    const done = JSON.parse(this.meta('salvaged') ?? 'null') as { at: string; recovered: number } | null; // the same transaction as the readings
    let recovered = done?.at === i.at ? done.recovered : null;
    if (recovered === null) {
      const { kept, losses, sequence, damage, config } = this.readable(i.file);
      if (damage) this.noteDamage(damage);
      try {
        // Batches keep no identity: the same readings in a new batch are recognised by Tropos Core and never counted twice.
        this.store(kept, () => {
          for (const l of losses) this.db.prepare('INSERT INTO loss (ref, from_at, to_at, n, reason) VALUES (?, ?, ?, ?, ?)').run(l.ref ?? randomUUID(), l.from, l.to, l.n, l.reason);
          if (sequence > Number(this.meta('sequence') ?? '0')) this.setMeta('sequence', String(sequence));
          if (config && !this.meta('config')) this.setMeta('config', config); // polling goes on when this happens during an outage
          this.setMeta('salvaged', JSON.stringify({ at: i.at, recovered: kept.length }));
        });
        recovered = kept.length;
      } catch (e) { if (!isDiskFull(e)) throw e; recovered = 0; } // no room to save them: new readings matter more, and the file stays
    }
    this.saveIncidents(this.incidents.map((x) => (x.at === i.at ? { ...x, recovered } : x)));
  }
  /** What a damaged file still gives: readings, losses that were not reported, the last batch number and configuration. */
  private readable(file: string) {
    const kept: Observation[] = [], losses: { from: string; to: string; n: number; reason: Loss['reason']; ref: string | null }[] = [];
    let sequence = 0, damage: QueueDamage | null = null, config: string | null = null;
    try {
      const old = new DatabaseSync(file);
      const read = <T>(f: () => T, none: T): T => { try { return f(); } catch { return none; } };
      const meta = (k: string) => read(() => (old.prepare('SELECT v FROM meta WHERE k=?').get(k) as { v: string } | undefined)?.v ?? null, null);
      // Page by page from both ends of a damaged area: one unreadable page does not hide the rows after it.
      const last = read(() => Number((old.prepare('SELECT max(id) AS n FROM obs').get() as { n: number | null }).n ?? 0), 0) || read(() => Number((old.prepare(`SELECT seq AS n FROM sqlite_sequence WHERE name='obs'`).get() as { n: number } | undefined)?.n ?? 0), 0);
      const range = (lo: number, hi: number) => {
        if (lo > hi) return;
        try { for (const r of old.prepare('SELECT json FROM obs WHERE id BETWEEN ? AND ? ORDER BY id').all(lo, hi) as { json: string }[]) { const o = read(() => Observation.safeParse(JSON.parse(r.json)), null); if (o?.success) kept.push(o.data); } }
        catch { if (lo === hi) return; const mid = Math.floor((lo + hi) / 2); range(lo, mid); range(mid + 1, hi); }
      };
      const first = read(() => Number((old.prepare('SELECT min(id) AS n FROM obs').get() as { n: number | null }).n ?? 1), 1);
      if (last - first <= 2_000_000) for (let lo = first; lo <= last; lo += 1000) range(lo, Math.min(last, lo + 999));
      losses.push(...read(() => old.prepare('SELECT from_at AS "from", to_at AS "to", n, reason, ref FROM loss WHERE reported=0').all() as typeof losses, []));
      sequence = Number(meta('sequence') ?? 0);
      damage = read(() => JSON.parse(meta('damage') ?? 'null') as QueueDamage | null, null);
      config = read(() => { const c = meta('config'); return c && GatewayConfig.safeParse(JSON.parse(c)).success ? c : null; }, null);
      old.close();
    } catch { /* nothing in the file can be read */ }
    return { kept, losses, sequence, damage, config };
  }
  /** Keep a damage until Tropos Core has acknowledged it. */
  noteDamage({ at, recovered, file }: QueueDamage) {
    if (!this.incidents.some((i) => i.at === at)) this.saveIncidents([...this.incidents, { at, recovered, file }].sort((a, b) => (a.at < b.at ? -1 : 1)));
  }
  /** Damages that have not been acknowledged, oldest first. How many readings were lost with each is not known, and is
   *  never guessed. */
  damages(): QueueDamage[] { return this.incidents.filter((i): i is QueueDamage => i.recovered !== null); }
  /** The one the next health report names. A report holds one; the others follow, each in its own report. */
  damage(): QueueDamage | null { return this.damages()[0] ?? null; }
  private open(file: string) {
    this.db = new DatabaseSync(file);
    const check = this.db.prepare('PRAGMA quick_check(1)').get() as { quick_check: string } | undefined;
    if (check && check.quick_check !== 'ok') throw Object.assign(new Error(`queue file damaged: ${check.quick_check}`), { errcode: 11 });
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
    const earlier = this.meta('damage'); // where an agent before C.10.5 kept its one damage
    if (earlier) { this.noteDamage(JSON.parse(earlier) as QueueDamage); this.db.exec(`DELETE FROM meta WHERE k='damage'`); }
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
  private store(items: Observation[], also: () => void = () => {}) {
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
      also();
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
  /** Forget exactly the incidents Tropos Core has receipted: the losses together or, when interrupted, none; then the
   *  damage. Interrupted in between, the damage is sent once more under the same moment, which Tropos Core knows already. */
  incidentsReported(refs: string[], damageAt: string | null) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const done = this.db.prepare('UPDATE loss SET reported=1 WHERE ref=?');
      for (const r of refs) done.run(r);
      this.db.exec('COMMIT');
    } catch (e) { this.rollback(); throw e; }
    if (damageAt != null && this.incidents.some((i) => i.at === damageAt)) this.saveIncidents(this.incidents.filter((i) => i.at !== damageAt));
  }
  meta(k: string): string | null { return ((this.db.prepare('SELECT v FROM meta WHERE k=?').get(k) as { v: string } | undefined)?.v) ?? null; }
  setMeta(k: string, v: string) { this.db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, v); }
}
