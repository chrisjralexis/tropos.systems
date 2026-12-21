// Numbers typed on a phone, requests that never finish, and drafts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flipSign, readNumber } from '../src/number.ts';
import { createTransport, uploadTimeoutMs } from '../src/transport.ts';
import { FieldStore, InvalidAnswer, memoryKV, Offline, type EvidenceOp, type WorkPackage } from '../src/offline.ts';

test('a typed number is read exactly or not at all', () => {
  for (const [text, n] of [['12.5', 12.5], ['12,5', 12.5], [' 7 ', 7], ['12.', 12], ['.5', 0.5], ['-3,25', -3.25], ['−4', -4], ['+2', 2], ['0', 0], ['0,125', 0.125], ['1.234', 1.234], ['1,2345', 1.2345]] as const) assert.equal(readNumber(text), n, text);
  for (const text of ['', ' ', '-', '.', ',', '12.5.1', '1,234', '-12,500', '1,234.5', '1.234,5', '1 234', '1e3', '0x10', 'NaN', 'Infinity', '12 V', '--1', '9'.repeat(400)]) assert.equal(readNumber(text), null, text);
});
test('the sign button turns a number round and back', () => {
  assert.equal(flipSign('3,25'), '-3,25'); assert.equal(flipSign('-3,25'), '3,25'); assert.equal(flipSign('−4'), '4'); assert.equal(flipSign('+2'), '-2'); assert.equal(flipSign(''), '-');
});

const ops = [{ opId: 'op_1', kind: 'observation.create' as const, visitId: 'svv_1', payload: {}, createdAt: '2026-11-20T15:00:00Z' }];
const file: EvidenceOp = { opId: 'op_2', kind: 'evidence', visitId: 'svv_1', file: new Blob(['x']), filename: 'a.png', contentType: 'image/png', observation: { kind: 'note', text: 't', recordedAt: '2026-11-20T15:00:00Z' } };
const at = (f: typeof fetch, timeoutSignal?: (ms: number) => AbortSignal) => createTransport({ api: '', bearer: async () => 't', fetch: f, timeoutSignal });

test('a request that never finishes ends as "offline", so the one sync of this device is not blocked', async () => {
  const limits: number[] = [];
  const hang = ((_u: string, i: RequestInit) => new Promise((_ok, fail) => i.signal!.addEventListener('abort', () => fail(i.signal!.reason)))) as unknown as typeof fetch;
  // An ordinary timer: AbortSignal.timeout does not keep Node running, so the test could end before it fired.
  const t = at(hang, (ms) => { limits.push(ms); const c = new AbortController(); setTimeout(() => c.abort(), 5); return c.signal; });
  await assert.rejects(t.sync(ops), Offline);
  await assert.rejects(t.upload(file), Offline);
  assert.deepEqual(limits, [45_000, uploadTimeoutMs(1)]);
  assert.ok(uploadTimeoutMs(15 * 1024 * 1024) > 10 * 60_000); // a large file on a slow connection has time to finish
});
test('an answer cut off half way decides nothing; a page that is not JSON is not a confirmation', async () => {
  const cut = (async () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"protocol":1,')); c.error(new Error('reset')); } }))) as unknown as typeof fetch;
  await assert.rejects(at(cut).sync(ops), Offline);
  await assert.rejects(at((async () => new Response('<html>portal</html>')) as unknown as typeof fetch).sync(ops), InvalidAnswer);
});

test('drafts belong to one person and visit, are never sent, survive sign-out and disappear when empty', async () => {
  const kv = memoryKV(), a = new FieldStore(kv, 'usr_a'), b = new FieldStore(kv, 'usr_b');
  await a.savePackage({ expiresAt: '2999-01-01T00:00:00Z', visit: { id: 'svv_1', version: 1, state: 'in_progress', form: null }, formResponse: null } as WorkPackage);
  await a.saveDraft('svv_1', { evidenceNote: 'SYNTHETIC' });
  assert.deepEqual(await b.draft('svv_1'), {}); assert.deepEqual(await a.draft('svv_2'), {});
  assert.equal(await a.unsent(), 0);
  await a.signOut();
  assert.equal(await a.getPackage('svv_1'), null);
  assert.deepEqual(await a.draft('svv_1'), { evidenceNote: 'SYNTHETIC' });
  await a.saveDraft('svv_1', { evidenceNote: undefined });
  assert.equal(kv.dump().has('u:usr_a:draft:svv_1'), false);
});
test('saving a record removes its draft in the same write; the rest of the draft stays; a failed save keeps all of it', async () => {
  const kv = memoryKV(), s = new FieldStore(kv, 'usr_a');
  const d = { observation: { text: 'SYNTHETIC' }, measurement: { parameter: 'p', value: '1' }, evidenceNote: 'n', form: { base: 0, answers: {}, numbers: { x: '7,5' } } };
  await s.saveDraft('svv_1', d);
  await assert.rejects(s.enqueue('observation.create', 'svv_1', { text: 'SYNTHETIC' })); // the visit is not downloaded
  assert.deepEqual(await s.draft('svv_1'), d);
  await s.savePackage({ expiresAt: '2999-01-01T00:00:00Z', visit: { id: 'svv_1', version: 1, state: 'in_progress', form: { key: 'f', version: 1 } }, formResponse: null } as WorkPackage);
  await s.enqueue('observation.create', 'svv_1', { text: 'SYNTHETIC' });
  assert.deepEqual(await s.draft('svv_1'), { ...d, observation: undefined });
  await s.enqueue('measurement.create', 'svv_1', { value: 1 });
  assert.deepEqual((await s.draft('svv_1')).measurement, { parameter: 'p', value: '' });
  await s.enqueue('form.save', 'svv_1', { formKey: 'f', answers: { x: 7.5 } });
  await s.enqueueEvidence('svv_1', new Blob(['x']), 'a.png', 'image/png', file.observation);
  const left = await s.draft('svv_1');
  assert.equal(left.form, undefined); assert.equal(left.evidenceNote, undefined);
  await s.enqueue('visit.transition', 'svv_1', { action: 'pause' });
  assert.deepEqual((await s.draft('svv_1')).measurement, { parameter: 'p', value: '' });
});
