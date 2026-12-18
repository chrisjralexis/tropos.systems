// Tropos Field offline store (ADR-0009 §5 and §7; docs/98 §5). Pure logic over a small key-value interface so it can be
// tested without a browser. In the app the key-value store is IndexedDB (idb.ts).
//
// Rules:
//  • Every change is an OPERATION with a stable id, queued in order and sent in order. A replay of the same id returns
//    the server's original result, so retrying after a lost response never duplicates anything.
//  • Results other than applied/duplicate (conflict, rejected, quarantined) are kept for the person to see and are
//    NEVER retried automatically: a supervisor decides conflicts and quarantine on the server.
//  • The local copy of a visit tracks the version the next operation is based on; nothing is last-write-wins.
//  • A downloaded work package expires (at most 72 hours, never beyond the delegation); an expired package is removed.
//  • Sign-out removes synced data; unsynchronised operations are kept for the same person, and the app warns first.
//  • Browser storage is protected by the device lock and browser profile only. It is not validated secure storage.
import { FIELD_OFFLINE_SCHEMA, FIELD_SYNC_PROTOCOL, type FieldSyncKind, type FieldSyncResult } from '@tropos/shared';

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
}

export function memoryKV(): KV & { dump(): Map<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    async get<T>(k: string) { return structuredClone(m.get(k)) as T | undefined; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async del(k) { m.delete(k); },
    async keys(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); },
    dump: () => m,
  };
}

export type ServerOp = { opId: string; kind: FieldSyncKind; visitId: string; baseVersion?: number | null; payload: Record<string, unknown>; createdAt: string };
/** Evidence is captured offline as a file; it is uploaded (with Idempotency-Key = its id) before its observation is sent. */
export type EvidenceOp = { opId: string; kind: 'evidence'; visitId: string; file: Blob; filename: string; contentType: string; observation: { kind: string; text: string; severity?: string; recordedAt: string }; documentId?: string };
export type QueuedOp = (ServerOp | EvidenceOp) & { queuedAt: string };
export type OpOutcome = { opId: string; kind: string; visitId: string; result: FieldSyncResult | 'upload_failed'; reason?: string; entityId?: string; at: string };
export type WorkPackage = { expiresAt: string; visit: { id: string; version: number; state: string; form: { key: string; version: number } | null } & Record<string, unknown>; formResponse: { answers: Record<string, unknown>; version: number } | null } & Record<string, unknown>;
export type Transport = {
  sync(ops: ServerOp[]): Promise<{ opId: string; result: FieldSyncResult; reason?: string; entityId?: string; version?: number; original?: { result: FieldSyncResult; reason?: string; entityId?: string; version?: number } }[]>;
  upload(op: EvidenceOp): Promise<{ id: string }>;
};
/** Thrown by a transport when the network is unavailable (nothing was decided by the server). */
export class Offline extends Error {}

const SETTLED: readonly FieldSyncResult[] = ['applied', 'duplicate'];
const randomId = () => `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 64);

export class FieldStore {
  private p: string;
  constructor(private kv: KV, userId: string, private now: () => Date = () => new Date(), private newId: () => string = randomId) {
    if (!/^usr_[a-z0-9_]+$/.test(userId)) throw new Error('a signed-in user is required');
    this.p = `u:${userId}:`; // every key is scoped to the person: another account on the same device never sees it
  }

  async schema(): Promise<{ ok: boolean; stored: number | null }> {
    const stored = (await this.kv.get<number>(`${this.p}schema`)) ?? null;
    if (stored == null) { await this.kv.set(`${this.p}schema`, FIELD_OFFLINE_SCHEMA); return { ok: true, stored: FIELD_OFFLINE_SCHEMA }; }
    // A newer local schema than this app understands is kept read-only (offered for export), never rewritten.
    return { ok: stored <= FIELD_OFFLINE_SCHEMA, stored };
  }

  // ── Work packages ──
  async savePackage(pkg: WorkPackage) { await this.kv.set(`${this.p}pkg:${pkg.visit.id}`, pkg); }
  async getPackage(visitId: string): Promise<WorkPackage | null> {
    const pkg = await this.kv.get<WorkPackage>(`${this.p}pkg:${visitId}`);
    if (!pkg) return null;
    if (Date.parse(pkg.expiresAt) <= this.now().getTime()) { await this.kv.del(`${this.p}pkg:${visitId}`); return null; }
    return pkg;
  }
  async packages(): Promise<WorkPackage[]> {
    const out: WorkPackage[] = [];
    for (const k of await this.kv.keys(`${this.p}pkg:`)) { const pkg = await this.getPackage(k.slice(`${this.p}pkg:`.length)); if (pkg) out.push(pkg); }
    return out;
  }

  // ── Queue ──
  async queue(): Promise<QueuedOp[]> { return (await this.kv.get<QueuedOp[]>(`${this.p}queue`)) ?? []; }
  async outcomes(): Promise<OpOutcome[]> { return (await this.kv.get<OpOutcome[]>(`${this.p}outcomes`)) ?? []; }
  /** Operations the server did not apply and that need a person's attention (never retried automatically). */
  async attention(): Promise<OpOutcome[]> { return (await this.outcomes()).filter((o) => !SETTLED.includes(o.result as FieldSyncResult)); }

  private async push(op: QueuedOp) { const q = await this.queue(); q.push(op); await this.kv.set(`${this.p}queue`, q); }

  /** Queue a record or a visit action against the local copy. Returns the operation id. */
  async enqueue(kind: FieldSyncKind, visitId: string, payload: Record<string, unknown>): Promise<string> {
    const pkg = await this.getPackage(visitId);
    if (!pkg) throw new Error('Download the visit before working offline (or the offline copy has expired).');
    let baseVersion: number | null | undefined;
    if (kind === 'visit.transition') {
      baseVersion = pkg.visit.version;
      pkg.visit.version += 1; // the next action is based on the version this one will create
      pkg.visit.state = ({ start: 'in_progress', pause: 'paused', resume: 'in_progress', submit: 'submitted' } as Record<string, string>)[payload.action as string] ?? pkg.visit.state;
    } else if (kind === 'form.save') {
      baseVersion = pkg.formResponse?.version ?? 0;
      pkg.formResponse = { answers: payload.answers as Record<string, unknown>, version: baseVersion + 1 };
    }
    const opId = this.newId();
    await this.push({ opId, kind, visitId, baseVersion, payload, createdAt: this.now().toISOString(), queuedAt: this.now().toISOString() });
    await this.savePackage(pkg);
    return opId;
  }

  async enqueueEvidence(visitId: string, file: Blob, filename: string, contentType: string, observation: EvidenceOp['observation']): Promise<string> {
    if (!(await this.getPackage(visitId))) throw new Error('Download the visit before working offline (or the offline copy has expired).');
    if (file.size > 15 * 1024 * 1024) throw new Error('Files above 15 MB cannot be sent as evidence from Field (large survey data needs a separate route).');
    const opId = this.newId();
    await this.push({ opId, kind: 'evidence', visitId, file, filename, contentType, observation, queuedAt: this.now().toISOString() });
    return opId;
  }

  /**
   * Send queued operations in order. Stops at the first network failure (everything after stays queued, in order).
   * Every server decision is recorded; only applied/duplicate are settled silently.
   */
  async flush(t: Transport): Promise<{ sent: number; remaining: number; offline: boolean }> {
    let sent = 0;
    for (;;) {
      const q = await this.queue();
      if (!q.length) return { sent, remaining: 0, offline: false };
      const head = q[0]!;
      try {
        if (head.kind === 'evidence') {
          if (!head.documentId) {
            let doc: { id: string };
            try { doc = await t.upload(head); } catch (e) {
              if (e instanceof Offline) throw e;
              await this.settle(head, { result: 'upload_failed', reason: e instanceof Error ? e.message : 'upload failed' });
              continue;
            }
            head.documentId = doc.id;
            await this.kv.set(`${this.p}queue`, [head, ...q.slice(1)]);
          }
          const obsOp: ServerOp = { opId: `${head.opId}_o`.slice(0, 64), kind: 'observation.create', visitId: head.visitId, createdAt: head.queuedAt,
            payload: { ...head.observation, documentId: head.documentId } };
          const [r] = await t.sync([obsOp]);
          await this.settle(head, this.resultOf(r!));
          sent += 1;
        } else {
          // Contiguous server operations go in one request (protocol 1 allows 200).
          const batch: ServerOp[] = [];
          for (const op of q) { if (op.kind === 'evidence' || batch.length >= 200) break; const { queuedAt: _q, ...rest } = op; batch.push(rest as ServerOp); }
          const results = await t.sync(batch);
          for (const r of results) {
            const op = (await this.queue()).find((o) => o.opId === r.opId);
            if (op) await this.settle(op, this.resultOf(r));
          }
          sent += results.length;
        }
      } catch (e) {
        if (e instanceof Offline) return { sent, remaining: (await this.queue()).length, offline: true };
        throw e;
      }
    }
  }
  private resultOf(r: Awaited<ReturnType<Transport['sync']>>[number]) {
    const eff = r.result === 'duplicate' && r.original ? { ...r.original, result: r.original.result } : r;
    return { result: (r.result === 'duplicate' ? 'duplicate' : r.result) as FieldSyncResult, reason: eff.reason, entityId: eff.entityId, originalResult: r.original?.result };
  }
  private async settle(op: QueuedOp, r: { result: OpOutcome['result']; reason?: string; entityId?: string; originalResult?: FieldSyncResult }) {
    const q = (await this.queue()).filter((o) => o.opId !== op.opId);
    await this.kv.set(`${this.p}queue`, q);
    // A duplicate of something the server did not apply is shown as what it was.
    const result = r.result === 'duplicate' && r.originalResult && !SETTLED.includes(r.originalResult) ? r.originalResult : r.result;
    const outs = await this.outcomes();
    outs.push({ opId: op.opId, kind: op.kind, visitId: op.visitId, result, reason: r.reason, entityId: r.entityId, at: this.now().toISOString() });
    await this.kv.set(`${this.p}outcomes`, outs.slice(-500));
  }

  /** On sign-out: remove synced data (packages, results); keep unsynchronised operations for this person. */
  async signOut(): Promise<{ keptUnsynced: number }> {
    for (const k of await this.kv.keys(this.p)) if (!k.endsWith(':queue') && !k.endsWith(':schema')) await this.kv.del(k);
    return { keptUnsynced: (await this.queue()).length };
  }
  /** Explicit discard of unsynchronised work (the person confirmed it). */
  async discardUnsynced() { await this.kv.del(`${this.p}queue`); }
}

export const SYNC_PROTOCOL = FIELD_SYNC_PROTOCOL;
