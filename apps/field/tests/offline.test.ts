// Field offline store: order, idempotent retry, conflicts kept (never retried), expiry, sign-out, per-person scope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FieldStore, Offline, memoryKV, type Transport, type WorkPackage } from '../src/offline.ts';

const T0 = new Date('2026-11-20T15:00:00Z');
let n = 0;
const ids = () => `op_test_${String(++n).padStart(6, '0')}`;
const pkg = (over: Partial<WorkPackage> = {}): WorkPackage => ({ expiresAt: '2026-11-22T15:00:00.000Z', visit: { id: 'svv_1', version: 3, state: 'in_progress', form: { key: 'f', version: 1 } }, formResponse: null, ...over });

function transport(script: (ops: any[]) => any[] | 'offline') {
  const sent: any[][] = [];
  const t: Transport = {
    async sync(ops) { sent.push(ops); const r = script(ops); if (r === 'offline') throw new Offline('offline'); return r; },
    async upload() { return { id: 'doc_1' }; },
  };
  return { t, sent };
}

test('operations are sent in order with the base version of the local copy; applied ones settle', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'a', recordedAt: T0.toISOString() });
  await s.enqueue('form.save', 'svv_1', { formKey: 'f', answers: { x: 1 } });
  await s.enqueue('visit.transition', 'svv_1', { action: 'pause' });
  await s.enqueue('visit.transition', 'svv_1', { action: 'resume' });
  const q = await s.queue();
  assert.deepEqual(q.map((o) => (o as any).baseVersion), [undefined, 0, 3, 4]);
  assert.equal((await s.getPackage('svv_1'))!.visit.state, 'in_progress');
  const { t, sent } = transport((ops) => ops.map((o) => ({ opId: o.opId, result: 'applied' })));
  const r = await s.flush(t);
  assert.deepEqual(r, { sent: 4, remaining: 0, offline: false });
  assert.deepEqual(sent[0]!.map((o) => o.opId), q.map((o) => o.opId));
  assert.equal((await s.attention()).length, 0);
});

test('a network failure keeps everything queued, in order; a retry after a lost response is a duplicate, not a second record', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  const a = await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'a', recordedAt: T0.toISOString() });
  const off = transport(() => 'offline');
  assert.deepEqual(await s.flush(off.t), { sent: 0, remaining: 1, offline: true });
  const dup = transport((ops) => ops.map((o) => ({ opId: o.opId, result: 'duplicate', original: { result: 'applied', entityId: 'fob_1' } })));
  await s.flush(dup.t);
  assert.equal(dup.sent[0]![0].opId, a); // same id on retry
  assert.equal((await s.attention()).length, 0);
});

test('conflicts, rejections and quarantine are kept for the person and never retried', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'a', recordedAt: T0.toISOString() });
  await s.enqueue('visit.transition', 'svv_1', { action: 'submit' });
  await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'b', recordedAt: T0.toISOString() });
  const { t, sent } = transport((ops) => ops.map((o, i) => ({ opId: o.opId, result: (['quarantined', 'conflict', 'rejected'] as const)[i], reason: 'r' })));
  await s.flush(t);
  assert.deepEqual((await s.attention()).map((o) => o.result), ['quarantined', 'conflict', 'rejected']);
  assert.equal((await s.queue()).length, 0);
  await s.flush(t);
  assert.equal(sent.length, 1); // nothing re-sent
  // A duplicate of an operation the server did not apply is shown as that outcome, not as success.
  await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'c', recordedAt: T0.toISOString() });
  await s.flush(transport((ops) => ops.map((o) => ({ opId: o.opId, result: 'duplicate', original: { result: 'quarantined', reason: 'delegation' } }))).t);
  assert.equal((await s.attention()).at(-1)!.result, 'quarantined');
});

test('evidence is uploaded first (idempotency key = operation id), then its observation references the document', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  const id = await s.enqueueEvidence('svv_1', new Blob(['%PDF-1.4']), 'e.pdf', 'application/pdf', { kind: 'defect', text: 'x', recordedAt: T0.toISOString() });
  const uploads: string[] = [];
  const sent: any[] = [];
  await s.flush({ async upload(op) { uploads.push(op.opId); return { id: 'doc_9' }; }, async sync(ops) { sent.push(...ops); return ops.map((o) => ({ opId: o.opId, result: 'applied' as const })); } });
  assert.deepEqual(uploads, [id]);
  assert.equal(sent[0].payload.documentId, 'doc_9');
  await assert.rejects(s.enqueueEvidence('svv_1', new Blob([new Uint8Array(16 * 1024 * 1024)]), 'big.tif', 'image/tiff', { kind: 'note', text: 'x', recordedAt: T0.toISOString() }), /15 MB/);
});

test('an expired package is removed and cannot be worked on; sign-out keeps only unsynchronised work, per person', async () => {
  const kv = memoryKV();
  let now = T0;
  const s = new FieldStore(kv, 'usr_a', () => now, ids);
  await s.savePackage(pkg());
  await s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'a', recordedAt: T0.toISOString() });
  const other = new FieldStore(kv, 'usr_b', () => now, ids);
  assert.equal(await other.getPackage('svv_1'), null); // another account on the same device sees nothing
  assert.equal((await other.queue()).length, 0);
  assert.deepEqual(await s.signOut(), { keptUnsynced: 1 });
  assert.equal(await s.getPackage('svv_1'), null);
  await s.savePackage(pkg());
  now = new Date('2026-11-23T00:00:00Z');
  assert.equal(await s.getPackage('svv_1'), null);
  await assert.rejects(s.enqueue('observation.create', 'svv_1', { kind: 'note', text: 'b', recordedAt: now.toISOString() }), /expired/);
  assert.throws(() => new FieldStore(kv, '', () => now), /signed-in/);
});
