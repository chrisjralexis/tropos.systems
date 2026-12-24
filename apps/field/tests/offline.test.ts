// Field offline store: order, idempotent retry, conflicts kept (never retried), expiry, sign-out, per-person scope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FieldStore, Offline, SignInNeeded, forgetPerson, memoryKV, rememberPerson, rememberedPerson, type Transport, type WorkPackage } from '../src/offline.ts';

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

// ── C.9I closure: nothing recorded on the device is lost ──
const note = (text = 'a') => ({ kind: 'note', text, recordedAt: T0.toISOString() });
const ok = (ops: any[]) => ops.map((o) => ({ opId: o.opId, result: 'applied' as const }));
const gate = () => { let open!: () => void; const wait = new Promise<void>((r) => { open = r; }); return { wait, open }; };

test('work recorded while a sync or an upload is running is not lost', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueueEvidence('svv_1', new Blob(['x']), 'e.png', 'image/png', note('photo'));
  const up = gate(), sy = gate();
  const sent: string[] = [];
  const flushing = s.flush({ async upload() { await up.wait; return { id: 'doc_1' }; }, async sync(ops) { await sy.wait; sent.push(...ops.map((o) => String(o.payload.text))); return ok(ops); } });
  await new Promise((r) => setTimeout(r, 5));
  await s.enqueue('observation.create', 'svv_1', note('during upload'));
  up.open();
  await new Promise((r) => setTimeout(r, 5));
  await s.enqueue('observation.create', 'svv_1', note('during sync'));
  sy.open();
  assert.deepEqual(await flushing, { sent: 3, remaining: 0, offline: false });
  assert.deepEqual(sent, ['photo', 'during upload', 'during sync']);
});

test('many records saved at the same moment are all kept, each with its own base version', async () => {
  const kv = memoryKV();
  const tabs = [new FieldStore(kv, 'usr_a', () => T0, ids), new FieldStore(kv, 'usr_a', () => T0, ids)];
  await tabs[0]!.savePackage(pkg());
  await Promise.all(Array.from({ length: 40 }, (_, i) => tabs[i % 2]!.enqueue('form.save', 'svv_1', { formKey: 'f', answers: { x: i } })));
  assert.deepEqual((await tabs[0]!.queue()).map((o) => (o as any).baseVersion), Array.from({ length: 40 }, (_, i) => i));
});

test('two tabs syncing together: every record settles once and its result is recorded once', async () => {
  const kv = memoryKV();
  const a = new FieldStore(kv, 'usr_a', () => T0, ids), b = new FieldStore(kv, 'usr_a', () => T0, ids);
  await a.savePackage(pkg());
  for (let i = 0; i < 3; i++) await a.enqueue('observation.create', 'svv_1', note(String(i)));
  const seen = new Set<string>();
  const server = { async upload() { return { id: 'd' }; }, async sync(ops: any[]) { await new Promise((r) => setTimeout(r, 2)); return ops.map((o) => { const dup = seen.has(o.opId); seen.add(o.opId); return dup ? { opId: o.opId, result: 'duplicate' as const, original: { result: 'applied' as const } } : { opId: o.opId, result: 'applied' as const }; }); } };
  await Promise.all([a.flush(server), b.flush(server)]);
  assert.equal((await a.queue()).length, 0);
  assert.equal((await a.outcomes()).length, 3);
  // In one tab, a second request joins the running one.
  await a.enqueue('observation.create', 'svv_1', note('x'));
  const [r1, r2] = await Promise.all([a.flush(server), a.flush(server)]);
  assert.equal(r1, r2);
});

test('only a complete, matching answer removes work from the device', async () => {
  const bad: ((ops: any[]) => any)[] = [() => undefined, () => [], (o) => ok(o).slice(1), (o) => [...ok(o), { opId: 'op_foreign_1', result: 'applied' }], (o) => o.map(() => ({ opId: o[0].opId, result: 'applied' })),
    (o) => o.map((x) => ({ opId: x.opId, result: 'done' })), (o) => o.map((x) => ({ opId: x.opId, result: 'duplicate' })), () => ({ results: [] })];
  for (const answer of bad) {
    const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
    await s.savePackage(pkg());
    await s.enqueue('observation.create', 'svv_1', note('1')); await s.enqueue('observation.create', 'svv_1', note('2'));
    let calls = 0;
    await assert.rejects(s.flush({ async upload() { return { id: 'd' }; }, async sync(ops) { calls += 1; return answer(ops); } }), /Nothing was removed/);
    assert.equal(calls, 1); // no endless resending
    assert.equal((await s.queue()).length, 2);
    assert.equal((await s.outcomes()).length, 0);
  }
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueueEvidence('svv_1', new Blob(['x']), 'e.png', 'image/png', note());
  await assert.rejects(s.flush({ async upload() { return { id: undefined as unknown as string }; }, async sync(o) { return ok(o); } }), /stays on this device/);
  assert.equal((await s.queue()).length, 1);
});

test('an expired sign-in keeps evidence and records queued', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueueEvidence('svv_1', new Blob(['x']), 'e.png', 'image/png', note());
  const expired: Transport = { async upload() { throw new SignInNeeded('401'); }, async sync() { throw new SignInNeeded('401'); } };
  assert.deepEqual(await s.flush(expired), { sent: 0, remaining: 1, offline: true, signIn: true });
  assert.equal((await s.attention()).length, 0);
});

test('a refused file and a rejected record stay on the device until the person decides', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  const file = await s.enqueueEvidence('svv_1', new Blob(['PHOTO']), 'e.png', 'image/png', note());
  const rec = await s.enqueue('observation.create', 'svv_1', note('typed text'));
  let refuse = true;
  const t: Transport = { async upload() { if (refuse) throw new Error('file type not allowed'); return { id: 'doc_1' }; }, async sync(ops) { return ops.map((o) => (o.opId === rec ? { opId: o.opId, result: 'rejected' as const, reason: 'invalid' } : { opId: o.opId, result: 'applied' as const })); } };
  await s.flush(t);
  assert.deepEqual((await s.kept()).map((o) => o.opId), [file, rec]);
  assert.equal(await ((await s.kept())[0] as any).file.text(), 'PHOTO');
  assert.equal(((await s.kept())[1] as any).payload.text, 'typed text');
  assert.equal(await s.unsent(), 2);
  assert.deepEqual(await s.signOut(), { keptUnsynced: 2 }); // signing out does not discard it either
  assert.equal((await s.attention()).length, 2);
  refuse = false;
  assert.equal(await s.retryUpload(rec), false); // records are never sent again by the app
  assert.equal(await s.retryUpload(file), true);
  await s.flush(t);
  assert.deepEqual((await s.attention()).map((o) => o.opId), [rec]);
  await s.dismiss(rec);
  assert.equal(await s.unsent(), 0);
  assert.equal((await s.attention()).length, 0);
});

test('items that need attention are never trimmed by later successes', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  const first = await s.enqueue('observation.create', 'svv_1', note('conflict'));
  await s.flush({ async upload() { return { id: 'd' }; }, async sync(ops) { return ops.map((o) => ({ opId: o.opId, result: 'conflict' as const })); } });
  for (let i = 0; i < 620; i++) await s.enqueue('observation.create', 'svv_1', note(String(i)));
  await s.flush({ async upload() { return { id: 'd' }; }, async sync(ops) { assert.ok(ops.length <= 200); return ok(ops); } });
  assert.deepEqual((await s.attention()).map((o) => o.opId), [first]);
  assert.equal((await s.outcomes()).length, 501);
});

test('requests respect the size limit; a record that can never be sent is refused when it is saved', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  for (let i = 0; i < 60; i++) await s.enqueue('observation.create', 'svv_1', note('é'.repeat(3000)));
  const sizes: number[] = [];
  await s.flush({ async upload() { return { id: 'd' }; }, async sync(ops) { sizes.push(Buffer.byteLength(JSON.stringify({ protocol: 1, operations: ops }))); return ok(ops); } });
  assert.ok(sizes.length > 1 && sizes.every((n) => n <= 64 * 1024), String(sizes));
  await assert.rejects(s.enqueue('observation.create', 'svv_1', note('x'.repeat(61 * 1024))), /too long/);
});

test('the offline copy is not replaced while changes based on it are waiting', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg());
  await s.enqueue('visit.transition', 'svv_1', { action: 'pause' });
  const fresh = pkg({ visit: { id: 'svv_1', version: 9, state: 'in_progress', form: null } });
  assert.equal(await s.refreshPackage(fresh), false);
  assert.equal((await s.getPackage('svv_1'))!.visit.version, 4);
  await s.flush(transport((ops) => ok(ops)).t);
  assert.equal(await s.refreshPackage(fresh), true);
  assert.equal((await s.getPackage('svv_1'))!.visit.version, 9);
});

test('a failed save changes neither the queue nor the local copy', async () => {
  const kv = memoryKV();
  const s = new FieldStore(kv, 'usr_a', () => T0, () => { throw new Error('SYNTHETIC failure'); });
  await s.savePackage(pkg());
  await assert.rejects(s.enqueue('visit.transition', 'svv_1', { action: 'pause' }), /SYNTHETIC/);
  assert.equal((await s.getPackage('svv_1'))!.visit.version, 3);
  assert.equal((await s.queue()).length, 0);
});

test('opening offline after a restart: only the last person signed in, for a limited time, never after sign-out', async () => {
  const kv = memoryKV();
  assert.equal(await rememberedPerson(kv, T0), null);
  await rememberPerson(kv, { userId: 'usr_a', displayName: 'SYNTHETIC A' }, T0);
  assert.deepEqual(await rememberedPerson(kv, new Date(T0.getTime() + 71 * 3_600_000)), { userId: 'usr_a', displayName: 'SYNTHETIC A', until: '2026-11-23T15:00:00.000Z' });
  assert.equal(await rememberedPerson(kv, new Date(T0.getTime() + 72 * 3_600_000)), null);
  assert.equal(await rememberedPerson(kv, T0), null); // expired means removed, even if the clock is set back
  await rememberPerson(kv, { userId: 'usr_a', displayName: 'SYNTHETIC A' }, T0);
  await forgetPerson(kv);
  assert.equal(await rememberedPerson(kv, T0), null);
});

test('a double tap on a step of the visit is one step, also while the first is on its way; a real second change is kept', async () => {
  const s = new FieldStore(memoryKV(), 'usr_a', () => T0, ids);
  await s.savePackage(pkg({ visit: { id: 'svv_1', version: 3, state: 'accepted', form: null } } as never));
  const first = await s.enqueue('visit.transition', 'svv_1', { action: 'start' });
  assert.equal(await s.enqueue('visit.transition', 'svv_1', { action: 'start' }), first);
  assert.equal((await s.getPackage('svv_1'))!.visit.version, 4); // the next change is based on one step, not two
  let during = '';
  await s.flush({ async upload() { return { id: 'x' }; }, async sync(ops) { during = await s.enqueue('visit.transition', 'svv_1', { action: 'start' }); return ops.map((o) => ({ opId: o.opId, result: 'applied' as const })); } });
  assert.equal(during, first);
  assert.deepEqual([(await s.queue()).length, (await s.attention()).length], [0, 0]);
  for (const action of ['pause', 'resume', 'pause']) await s.enqueue('visit.transition', 'svv_1', { action });
  assert.equal((await s.queue()).length, 3);
  // Refused by the server and corrected by the person: the same step can be asked for again.
  await s.flush(transport((ops) => ops.map((o) => ({ opId: o.opId, result: 'rejected', reason: 'r' }))).t);
  await s.enqueue('visit.transition', 'svv_1', { action: 'pause' });
  assert.equal((await s.queue()).length, 1);
});
