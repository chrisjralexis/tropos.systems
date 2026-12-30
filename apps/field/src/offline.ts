// Tropos Field offline store (ADR-0009 §5 and §7; docs/98 §5). Pure logic over a small key-value interface so it can be
// tested without a browser. In the app the key-value store is IndexedDB (idb.ts).
//
// Rules:
//  • Every change is an OPERATION with a stable id, queued in order and sent in order. A replay of the same id returns
//    the server's original result, so retrying after a lost response never duplicates anything.
//  • Every change to local data is one atomic read-modify-write (KV.update). Recording while a sync runs, or in a second
//    browser tab, can never overwrite work that is already queued.
//  • An operation leaves the queue only when Tropos Core has given a valid answer for exactly that operation.
//  • Results other than applied/duplicate (conflict, rejected, quarantined) are kept for the person to see and are
//    NEVER retried automatically: a supervisor decides conflicts and quarantine on the server. What was recorded and not
//    accepted (rejected records, refused files) stays on the device until the person discards it.
//  • An expired sign-in, a busy server or no network decides nothing: the work stays queued.
//  • The local copy of a visit tracks the version the next operation is based on; nothing is last-write-wins.
//  • A downloaded work package expires (at most 72 hours, never beyond the delegation); an expired package is removed.
//  • Sign-out removes synced data; unsynchronised work is kept for the same person, and the app warns first.
//  • What is typed and not yet saved is a DRAFT: kept on this device so that it survives the phone closing the app (taking
//    a photo is enough for that on a phone with little memory). It is never sent. Saving the record removes it in the same
//    write that queues the record, so a saved record can never come back as a draft and be recorded twice.
//  • Browser storage is protected by the device lock and browser profile only. It is not validated secure storage.
import { withoutPosition } from './photo-position';
import { FIELD_OFFLINE_SCHEMA, FIELD_SYNC_MAX_BYTES, FIELD_SYNC_RESULTS, WORK_PACKAGE_OFFLINE_HOURS, type FieldSyncKind, type FieldSyncResult } from '@tropos/shared';

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
  /**
   * One atomic read-modify-write over several keys, also across browser tabs. `f` is synchronous and returns the values
   * to store (undefined deletes the key; a key left out is unchanged). If `f` throws, nothing changes.
   */
  update<T>(keys: string[], f: (current: Record<string, unknown>) => { set?: Record<string, unknown>; result: T }): Promise<T>;
}

export function memoryKV(): KV & { dump(): Map<string, unknown> } {
  const m = new Map<string, unknown>();
  return {
    async get<T>(k: string) { return structuredClone(m.get(k)) as T | undefined; },
    async set(k, v) { m.set(k, structuredClone(v)); },
    async del(k) { m.delete(k); },
    async keys(prefix) { return [...m.keys()].filter((k) => k.startsWith(prefix)).sort(); },
    async update(keys, f) {
      const r = f(Object.fromEntries(keys.map((k) => [k, structuredClone(m.get(k))])));
      for (const [k, v] of Object.entries(r.set ?? {})) { if (v === undefined) m.delete(k); else m.set(k, structuredClone(v)); }
      return r.result;
    },
    dump: () => m,
  };
}

export type ServerOp = { opId: string; kind: FieldSyncKind; visitId: string; baseVersion?: number | null; payload: Record<string, unknown>; createdAt: string };
/** Evidence is captured offline as a file; it is uploaded (with Idempotency-Key = its id) before its observation is sent. */
export type EvidenceOp = { opId: string; kind: 'evidence'; visitId: string; file: Blob; filename: string; contentType: string; observation: { kind: string; text: string; severity?: string; recordedAt: string }; documentId?: string };
export type QueuedOp = (ServerOp | EvidenceOp) & { queuedAt: string };
export type OpOutcome = { opId: string; kind: string; visitId: string; result: FieldSyncResult | 'upload_failed'; reason?: string; entityId?: string; at: string };
/** Why a job was ordered and what to look at (ADR-0013), as it was at `asOf`. */
export type StoredBrief = { asOf: string; statements: { id: string; kind: 'observation' | 'hypothesis' | 'check'; text: string; source: string; uncertainty: string }[]; unknown: string[]; notice: string };
export type WorkPackage = { /** Absent in a copy made by an earlier version. */ brief?: StoredBrief | null; expiresAt: string; visit: { id: string; version: number; state: string; form: { key: string; version: number } | null } & Record<string, unknown>; formResponse: { answers: Record<string, unknown>; version: number } | null } & Record<string, unknown>;
/** Unsaved text of a visit. Numbers are kept as typed. `form.base` is the form version the answers were typed over. */
export type VisitDraft = { time?: { kind: string; day: string; from: string; to: string; note: string }; observation?: Record<string, string>; measurement?: Record<string, string>; evidenceNote?: string; form?: { base: number; answers: Record<string, unknown>; numbers: Record<string, string> } };
type SyncResult = { opId: string; result: FieldSyncResult; reason?: string; entityId?: string; version?: number; original?: { result: FieldSyncResult; reason?: string; entityId?: string; version?: number } };
export type Transport = {
  sync(ops: ServerOp[]): Promise<SyncResult[]>;
  upload(op: EvidenceOp): Promise<{ id: string }>;
};
/** Thrown by a transport when nothing was decided by the server (no network, or the server is busy). */
export class Offline extends Error {}
/** The server refused a file. `status` 404: the visit takes no evidence of this person any more (cancelled, given to somebody else, or the approval has ended). */
export class Refused extends Error { constructor(message: string, public status: number) { super(message); } }
/** The sign-in has expired. Nothing was decided: the work stays queued until the person signs in again. */
export class SignInNeeded extends Offline {}
/** The answer is not a valid result for what was sent (an intermediary's page, a truncated or foreign answer). */
export class InvalidAnswer extends Error {}
export type FlushResult = { sent: number; remaining: number; offline: boolean; signIn?: true };

const SETTLED: readonly string[] = ['applied', 'duplicate'];
/** Results whose content is kept on the device: the server did not keep it (conflicts and quarantine are kept there). */
const KEPT: readonly string[] = ['rejected', 'upload_failed'];
const MAX_SETTLED_OUTCOMES = 500;
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
const nonEmpty = (d: VisitDraft): VisitDraft | undefined => (Object.values(d).some((v) => v !== undefined && v !== '') ? d : undefined);
/** The draft without what is now a record. A measurement keeps its parameter and unit for the next reading. */
function withoutSaved(d: VisitDraft | undefined, kind: QueuedOp['kind']): VisitDraft | undefined {
  if (!d) return undefined;
  if (kind === 'observation.create') return nonEmpty({ ...d, observation: undefined });
  if (kind === 'measurement.create') return nonEmpty({ ...d, measurement: d.measurement && { ...d.measurement, value: '' } });
  if (kind === 'form.save') return nonEmpty({ ...d, form: undefined });
  if (kind === 'evidence') return nonEmpty({ ...d, evidenceNote: undefined });
  if (kind === 'time.record') return nonEmpty({ ...d, time: undefined });
  return d;
}
const randomId = () => `op_${Date.now().toString(36)}_${[...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
/** Runs `f` while no other tab does. In the app this is a Web Lock; without one, only this store is serialised. */
export type Exclusive = <T>(name: string, f: () => Promise<T>) => Promise<T>;

/** Exactly one known result for every operation sent, and nothing else; otherwise nothing is settled. */
function checkedResults(sent: ServerOp[], answer: unknown): SyncResult[] {
  const known = (r: unknown) => (FIELD_SYNC_RESULTS as readonly unknown[]).includes(r);
  const ids = new Set(sent.map((o) => o.opId));
  if (!Array.isArray(answer) || answer.length !== sent.length) throw new InvalidAnswer('Tropos Core did not answer for every change sent. Nothing was removed from this device.');
  for (const r of answer as SyncResult[]) {
    if (!r || !ids.delete(r.opId) || !known(r.result) || (r.result === 'duplicate' && !(r.original && known(r.original.result)))) throw new InvalidAnswer('The answer does not match the changes sent. Nothing was removed from this device.');
  }
  return answer as SyncResult[];
}

export class FieldStore {
  private p: string;
  private running: Promise<FlushResult> | null = null;
  constructor(private kv: KV, private userId: string, private now: () => Date = () => new Date(), private newId: () => string = randomId, private exclusive: Exclusive = (_n, f) => f()) {
    if (!/^usr_[a-z0-9_]+$/.test(userId)) throw new Error('a signed-in user is required');
    this.p = `u:${userId}:`; // every key is scoped to the person: another account on the same device never sees it
  }
  private get k() { return { queue: `${this.p}queue`, outcomes: `${this.p}outcomes`, kept: `${this.p}kept` }; }
  private pkg = (visitId: string) => `${this.p}pkg:${visitId}`;

  async schema(): Promise<{ ok: boolean; stored: number | null }> {
    const stored = (await this.kv.get<number>(`${this.p}schema`)) ?? null;
    if (stored == null) { await this.kv.set(`${this.p}schema`, FIELD_OFFLINE_SCHEMA); return { ok: true, stored: FIELD_OFFLINE_SCHEMA }; }
    // A newer local schema than this app understands is kept read-only (offered for export), never rewritten.
    return { ok: stored <= FIELD_OFFLINE_SCHEMA, stored };
  }

  // ── Work packages ──
  /** The finding behind a visit is no longer for this person: the copy of it goes, the visit and what was recorded stay. */
  async forgetBrief(visitId: string) { // in one step: what is recorded meanwhile must not be written over with an older copy
    const key = this.pkg(visitId);
    await this.kv.update([key], (c) => { const pkg = c[key] as WorkPackage | undefined; return pkg?.brief ? { set: { [key]: { ...pkg, brief: null } }, result: true } : { result: false }; });
  }
  async savePackage(pkg: WorkPackage) { await this.kv.set(this.pkg(pkg.visit.id), pkg); }
  /**
   * Replace the offline copy with a fresh download. Refused while changes for the visit are queued: they are based on
   * the versions of the current copy, and replacing it would turn the next one into a conflict with one's own work.
   */
  async refreshPackage(pkg: WorkPackage): Promise<boolean> {
    return this.kv.update([this.k.queue], (c) => ((c[this.k.queue] as QueuedOp[] | undefined) ?? []).some((o) => o.visitId === pkg.visit.id)
      ? { result: false } : { set: { [this.pkg(pkg.visit.id)]: pkg }, result: true });
  }
  async getPackage(visitId: string): Promise<WorkPackage | null> {
    const pkg = await this.kv.get<WorkPackage>(this.pkg(visitId));
    if (!pkg) return null;
    if (this.expired(pkg)) { await this.kv.del(this.pkg(visitId)); return null; }
    return pkg;
  }
  private expired(pkg: WorkPackage) { return !(Date.parse(pkg.expiresAt) > this.now().getTime()); }
  async packages(): Promise<WorkPackage[]> {
    const out: WorkPackage[] = [];
    for (const k of await this.kv.keys(`${this.p}pkg:`)) { const pkg = await this.getPackage(k.slice(`${this.p}pkg:`.length)); if (pkg) out.push(pkg); }
    return out;
  }

  // ── Drafts ──
  private draftKey = (visitId: string) => `${this.p}draft:${visitId}`;
  async draft(visitId: string): Promise<VisitDraft> { return (await this.kv.get<VisitDraft>(this.draftKey(visitId))) ?? {}; }
  async saveDraft(visitId: string, d: VisitDraft) { const v = nonEmpty(d); if (v) await this.kv.set(this.draftKey(visitId), v); else await this.kv.del(this.draftKey(visitId)); }

  // ── Queue ──
  async queue(): Promise<QueuedOp[]> { return (await this.kv.get<QueuedOp[]>(this.k.queue)) ?? []; }
  async outcomes(): Promise<OpOutcome[]> { return (await this.kv.get<OpOutcome[]>(this.k.outcomes)) ?? []; }
  /** Operations the server did not apply and that need a person's attention (never retried automatically). */
  async attention(): Promise<OpOutcome[]> { return (await this.outcomes()).filter((o) => !SETTLED.includes(o.result)); }
  /** What was recorded and not accepted, still on this device (rejected records and refused files). */
  async kept(): Promise<QueuedOp[]> { return (await this.kv.get<QueuedOp[]>(this.k.kept)) ?? []; }
  /** Work that exists only on this device: waiting to be sent, or not accepted and not yet discarded. */
  async unsent(): Promise<number> { return (await this.queue()).length + (await this.kept()).length; }

  /** Queue a record or a visit action against the local copy. Returns the operation id. */
  async enqueue(kind: FieldSyncKind, visitId: string, payload: Record<string, unknown>): Promise<string> {
    const { queue } = this.k, pk = this.pkg(visitId), dk = this.draftKey(visitId);
    // The operation and the version it creates locally are stored together, or not at all.
    return this.kv.update([queue, pk, dk], (c) => {
      const pkg = c[pk] as WorkPackage | undefined;
      if (!pkg || this.expired(pkg)) throw new Error('Download the visit before working offline (or the offline copy has expired).');
      let baseVersion: number | null | undefined;
      if (kind === 'visit.transition') {
        // A double tap is one step: the same step asked for again while the first still waits, or is on its way, is that one.
        // (Judged by the queue, not by the local state, which may be older than the server's.)
        const step = ((c[queue] as QueuedOp[] | undefined) ?? []).findLast((o) => o.visitId === visitId && o.kind === 'visit.transition');
        if (step?.kind === 'visit.transition' && step.payload.action === payload.action) return { set: {}, result: step.opId };
        baseVersion = pkg.visit.version;
        pkg.visit.version += 1; // the next action is based on the version this one will create
        pkg.visit.state = ({ start: 'in_progress', pause: 'paused', resume: 'in_progress', submit: 'submitted' } as Record<string, string>)[payload.action as string] ?? pkg.visit.state;
      } else if (kind === 'form.save') {
        baseVersion = pkg.formResponse?.version ?? 0;
        pkg.formResponse = { answers: payload.answers as Record<string, unknown>, version: baseVersion + 1 };
      }
      const at = this.now().toISOString();
      const op: QueuedOp = { opId: this.newId(), kind, visitId, baseVersion, payload, createdAt: at, queuedAt: at };
      if (bytes(op) > FIELD_SYNC_MAX_BYTES) throw new Error('This record is too long to send. Shorten the text and save it again.');
      return { set: { [queue]: [...((c[queue] as QueuedOp[] | undefined) ?? []), op], [pk]: pkg, [dk]: withoutSaved(c[dk] as VisitDraft | undefined, kind) }, result: op.opId };
    });
  }

  async enqueueEvidence(visitId: string, file: Blob, filename: string, contentType: string, observation: EvidenceOp['observation']): Promise<string> {
    if (file.size > 15 * 1024 * 1024) throw new Error('Files above 15 MB cannot be sent as evidence from Field (large survey data needs a separate route).');
    const { queue } = this.k, pk = this.pkg(visitId), dk = this.draftKey(visitId);
    // The place where a photograph was taken is not kept, neither here nor anywhere else (C.11B).
    if (contentType.startsWith('image/')) {
      try { file = new Blob([withoutPosition(new Uint8Array(await file.arrayBuffer())) as Uint8Array<ArrayBuffer>], { type: contentType }); }
      catch { throw new Error('This photograph cannot be read. Take it again, or choose another.'); }
    }
    return this.kv.update([queue, pk, dk], (c) => {
      const pkg = c[pk] as WorkPackage | undefined;
      if (!pkg || this.expired(pkg)) throw new Error('Download the visit before working offline (or the offline copy has expired).');
      const op: QueuedOp = { opId: this.newId(), kind: 'evidence', visitId, file, filename, contentType, observation, queuedAt: this.now().toISOString() };
      return { set: { [queue]: [...((c[queue] as QueuedOp[] | undefined) ?? []), op], [dk]: withoutSaved(c[dk] as VisitDraft | undefined, 'evidence') }, result: op.opId };
    });
  }

  /**
   * Send queued operations in order. Stops at the first failure that decided nothing (everything after stays queued, in
   * order). Every server decision is recorded; only applied/duplicate are settled silently. One flush runs at a time.
   */
  async flush(t: Transport): Promise<FlushResult> {
    this.running ??= this.exclusive(`tropos-field-sync:${this.userId}`, () => this.send(t)).finally(() => { this.running = null; });
    return this.running;
  }
  private async send(t: Transport): Promise<FlushResult> {
    let sent = 0;
    for (;;) {
      const q = await this.queue();
      if (!q.length) return { sent, remaining: 0, offline: false };
      const head = q[0]!;
      try {
        if (head.kind === 'evidence') {
          let documentId = head.documentId;
          if (!documentId) {
            let doc: { id: string };
            try { doc = await t.upload(head); } catch (e) {
              if (e instanceof Offline || e instanceof InvalidAnswer) throw e;
              if (e instanceof Refused && e.status === 404) await this.report(t, head);
              await this.settle([{ op: head, result: 'upload_failed', reason: e instanceof Error ? e.message : 'upload failed' }]);
              continue;
            }
            if (typeof doc?.id !== 'string' || !doc.id) throw new InvalidAnswer('The upload was not confirmed. The file stays on this device.');
            documentId = doc.id;
            await this.kv.update([this.k.queue], (c) => ({ set: { [this.k.queue]: ((c[this.k.queue] as QueuedOp[] | undefined) ?? []).map((o) => (o.opId === head.opId ? { ...o, documentId } : o)) }, result: undefined }));
          }
          const obsOp: ServerOp = { opId: `${head.opId}_o`.slice(0, 64), kind: 'observation.create', visitId: head.visitId, createdAt: head.queuedAt,
            payload: { ...head.observation, documentId } };
          const [r] = checkedResults([obsOp], await t.sync([obsOp]));
          await this.settle([{ op: head, ...this.resultOf(r!) }]);
          sent += 1;
        } else {
          // Contiguous server operations go in one request (protocol 1 allows 200, and a limited request size).
          const batch: ServerOp[] = [];
          let size = 0;
          for (const op of q) {
            if (op.kind === 'evidence' || batch.length >= 200) break;
            const { queuedAt: _q, ...rest } = op;
            size += bytes(rest) + 1;
            if (batch.length && size > FIELD_SYNC_MAX_BYTES) break;
            batch.push(rest as ServerOp);
          }
          const results = checkedResults(batch, await t.sync(batch));
          await this.settle(results.map((r) => ({ op: q.find((o) => o.opId === r.opId)!, ...this.resultOf(r) })));
          sent += results.length;
        }
      } catch (e) {
        if (e instanceof Offline) return { sent, remaining: (await this.queue()).length, offline: true, ...(e instanceof SignInNeeded ? { signIn: true as const } : {}) };
        throw e;
      }
    }
  }
  /** The visit takes no evidence any more. The file stays here, and what was written with it goes to Core like every other record that comes too late: Core keeps
   *  it for the supervisor, who would otherwise never hear that a photo was taken. Sent under an id of its own, so that a later upload of the file is not taken for a repetition. */
  private async report(t: Transport, op: EvidenceOp & { queuedAt: string }): Promise<void> {
    const note = `[A file belongs to this and was not accepted: ${op.filename}. It is still on the device of the person who recorded it.]`;
    const said: ServerOp = { opId: `${op.opId}_n`.slice(0, 64), kind: 'observation.create', visitId: op.visitId, createdAt: op.queuedAt, payload: { ...op.observation, text: `${String(op.observation.text ?? '').slice(0, 3999 - note.length)} ${note}`.trim() } };
    try { checkedResults([said], await t.sync([said])); } catch (e) { if (e instanceof Offline || e instanceof InvalidAnswer) throw e; /* refused as well: the person still sees it here */ }
  }
  private resultOf(r: SyncResult): { result: OpOutcome['result']; reason?: string; entityId?: string } {
    // A duplicate of something the server did not apply is shown as what it was.
    if (r.result === 'duplicate' && r.original) return { result: SETTLED.includes(r.original.result) ? 'duplicate' : r.original.result, reason: r.original.reason, entityId: r.original.entityId };
    return { result: r.result, reason: r.reason, entityId: r.entityId };
  }
  private async settle(done: { op: QueuedOp; result: OpOutcome['result']; reason?: string; entityId?: string }[]) {
    const { queue, outcomes, kept } = this.k, at = this.now().toISOString();
    await this.kv.update([queue, outcomes, kept], (c) => {
      const current = (c[queue] as QueuedOp[] | undefined) ?? [];
      const mine = done.filter((d) => current.some((o) => o.opId === d.op.opId)); // another tab may have settled it already
      const ids = new Set(mine.map((d) => d.op.opId));
      const outs = [...((c[outcomes] as OpOutcome[] | undefined) ?? []), ...mine.map((d): OpOutcome => ({ opId: d.op.opId, kind: d.op.kind, visitId: d.op.visitId, result: d.result, reason: d.reason, entityId: d.entityId, at }))];
      // Old successes are trimmed; anything that needs attention stays until the person has dealt with it.
      let extra = outs.filter((o) => SETTLED.includes(o.result)).length - MAX_SETTLED_OUTCOMES;
      const trimmed = extra > 0 ? outs.filter((o) => !(SETTLED.includes(o.result) && extra-- > 0)) : outs;
      const keep = current.filter((o) => mine.some((d) => d.op.opId === o.opId && KEPT.includes(d.result)));
      return { set: { [queue]: current.filter((o) => !ids.has(o.opId)), [outcomes]: trimmed, [kept]: [...((c[kept] as QueuedOp[] | undefined) ?? []), ...keep] }, result: undefined };
    });
  }

  /** Send a refused file again (the person asked for it, for example after the cause was corrected). */
  async retryUpload(opId: string): Promise<boolean> {
    const { queue, outcomes, kept } = this.k;
    return this.kv.update([queue, outcomes, kept], (c) => {
      const held = (c[kept] as QueuedOp[] | undefined) ?? [], op = held.find((o) => o.opId === opId);
      if (!op || op.kind !== 'evidence' || op.documentId) return { result: false };
      return { set: { [queue]: [...((c[queue] as QueuedOp[] | undefined) ?? []), op], [kept]: held.filter((o) => o.opId !== opId),
        [outcomes]: ((c[outcomes] as OpOutcome[] | undefined) ?? []).filter((o) => o.opId !== opId) }, result: true };
    });
  }
  /** The person has dealt with an item that needed attention; its content on this device is removed. */
  async dismiss(opId: string) {
    const { outcomes, kept } = this.k;
    await this.kv.update([outcomes, kept], (c) => ({ set: { [kept]: ((c[kept] as QueuedOp[] | undefined) ?? []).filter((o) => o.opId !== opId),
      [outcomes]: ((c[outcomes] as OpOutcome[] | undefined) ?? []).filter((o) => o.opId !== opId) }, result: undefined }));
  }

  /** On sign-out: remove synced data (packages, settled results); keep work that exists only on this device (also drafts). */
  async signOut(): Promise<{ keptUnsynced: number }> {
    for (const k of await this.kv.keys(this.p)) if (!k.endsWith(':queue') && !k.endsWith(':schema') && !k.endsWith(':kept') && !k.endsWith(':outcomes') && !k.startsWith(`${this.p}draft:`)) await this.kv.del(k);
    await this.kv.update([this.k.outcomes], (c) => ({ set: { [this.k.outcomes]: ((c[this.k.outcomes] as OpOutcome[] | undefined) ?? []).filter((o) => !SETTLED.includes(o.result)) }, result: undefined }));
    return { keptUnsynced: await this.unsent() };
  }
}

// ── Who may open the offline copies after a restart without a connection ──
// Field promises that a downloaded visit works offline. After a restart there is no session to check, so the app keeps
// WHO last signed in on this device (id and display name; no token) for as long as an offline copy may live. Signing out
// removes it. It opens only that person's offline copies; sending anything still needs a real sign-in.
export type OfflinePerson = { userId: string; displayName: string; until: string };
const PERSON = 'offline-person';
export async function rememberPerson(kv: KV, p: { userId: string; displayName: string }, now = new Date()) {
  await kv.set(PERSON, { ...p, until: new Date(now.getTime() + WORK_PACKAGE_OFFLINE_HOURS * 3_600_000).toISOString() } satisfies OfflinePerson);
}
export async function rememberedPerson(kv: KV, now = new Date()): Promise<OfflinePerson | null> {
  const p = await kv.get<OfflinePerson>(PERSON);
  if (!p) return null;
  if (!(Date.parse(p.until) > now.getTime())) { await kv.del(PERSON); return null; }
  return p;
}
export const forgetPerson = (kv: KV) => kv.del(PERSON);
