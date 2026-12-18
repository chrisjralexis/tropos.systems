// C.9.4.8 (CORE-C93-01): idempotent document uploads. The same Idempotency-Key with the same file returns the original
// document (one row, one stored object); a different file under the same key is refused; concurrent duplicates store
// once; a database failure after the object is written leaves no orphan; another organisation's key never collides.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/http/app';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
let app: ReturnType<typeof createApp>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
let SITE = '', WHO = '';
beforeAll(async () => {
  h = await harness(); app = createApp(h.deps, h.svc);
  // An Energy manager and one of their sites (taken from the seed rather than hard-coded).
  WHO = U.energyMgr;
  const [s] = await sys(`SELECT e.id FROM energy_sites e JOIN memberships m ON m.tenant_id=e.tenant_id JOIN users u ON u.id=m.user_id WHERE u.email=$1 ORDER BY e.id LIMIT 1`, [WHO]);
  SITE = s.id;
});
afterAll(async () => { await h.close(); });

const pdf = (n: string) => `%PDF-1.4\n% SYNTHETIC ${n}\n%%EOF\n`;
const upload = async (body: string, key?: string, as = WHO, name = 'report.pdf', site = SITE) => {
  const r = await app.request(`/v1/documents/upload?ownerType=energy_site&ownerId=${site}&kind=commissioning_report`, { method: 'POST',
    headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'application/pdf', 'x-filename': name, ...(key ? { 'idempotency-key': key } : {}) }, body });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null, replayed: r.headers.get('idempotent-replayed') };
};
const count = async (key: string) => (await sys(`SELECT count(*)::int n FROM documents WHERE upload_idempotency_key=$1`, [key]))[0].n as number;

describe('document upload idempotency (C.9.4.8)', () => {
  it('a retry with the same key and file returns the original document; one row, one stored object', async () => {
    const putSpy = vi.spyOn(h.deps.objects, 'put');
    const a = await upload(pdf('a'), 'retry-key-0001');
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    const b = await upload(pdf('a'), 'retry-key-0001');
    expect(b.status).toBe(200);
    expect(b.replayed).toBe('true');
    expect(b.json.id).toBe(a.json.id);
    expect(await count('retry-key-0001')).toBe(1);
    expect(putSpy).toHaveBeenCalledTimes(1);
    putSpy.mockRestore();
    const [ev] = await sys(`SELECT count(*)::int n FROM audit_events WHERE action='document.upload.replayed'`);
    expect(ev.n).toBe(1);
  });

  it('the same key with a different file, name or kind is refused (409), never silently replaced', async () => {
    expect((await upload(pdf('different'), 'retry-key-0001')).status).toBe(409);
    expect((await upload(pdf('a'), 'retry-key-0001', WHO, 'other-name.pdf')).status).toBe(409);
    expect(await count('retry-key-0001')).toBe(1);
  });

  it('uploads without a key behave as before (each one is a new document)', async () => {
    const a = await upload(pdf('nokey')), b = await upload(pdf('nokey'));
    expect(a.status).toBe(201); expect(b.status).toBe(201);
    expect(a.json.id).not.toBe(b.json.id);
  });

  it('rejects a malformed key', async () => {
    expect((await upload(pdf('x'), 'short')).status).toBe(400);
    expect((await upload(pdf('x'), 'bad key with spaces')).status).toBe(400);
  });

  it('concurrent duplicates store exactly one document and both callers get it', async () => {
    const rs = await Promise.all(Array.from({ length: 5 }, () => upload(pdf('concurrent'), 'concurrent-key-01')));
    expect(rs.every((r) => r.status === 201 || r.status === 200), JSON.stringify(rs.map((r) => r.status))).toBe(true);
    expect(new Set(rs.map((r) => r.json.id)).size).toBe(1);
    expect(await count('concurrent-key-01')).toBe(1);
  });

  it('a database failure before anything is stored returns an error, stores nothing, and the retry succeeds', async () => {
    const put = vi.spyOn(h.deps.objects, 'put');
    const tx = vi.spyOn(h.deps.db, 'tx').mockImplementationOnce(async () => { throw new Error('simulated database failure'); });
    const r = await upload(pdf('dbfail'), 'dbfail-key-0001');
    tx.mockRestore();
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect(put).not.toHaveBeenCalled();
    expect(await count('dbfail-key-0001')).toBe(0);
    put.mockRestore();
    expect((await upload(pdf('dbfail'), 'dbfail-key-0001')).status).toBe(201);
  });

  it('the insert failing after the object was stored deletes that object', async () => {
    const realTx = h.deps.db.tx.bind(h.deps.db);
    let n = 0;
    // tx 1: idempotency lookup; tx 2: upload claim (C.9.6 §15.5); tx 3: the document insert, which fails here.
    const spy = vi.spyOn(h.deps.db, 'tx').mockImplementation(((ctx: any, fn: any) => { n++; return n === 3 ? Promise.reject(new Error('insert failed')) : realTx(ctx, fn); }) as any);
    const del = vi.spyOn(h.deps.objects, 'delete');
    const put = vi.spyOn(h.deps.objects, 'put');
    const r = await upload(pdf('orphan'), 'orphan-key-0001');
    spy.mockRestore();
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect(put).toHaveBeenCalledTimes(1);
    const storedKey = put.mock.calls[0]![0];
    expect(del).toHaveBeenCalledWith(storedKey);
    expect(await h.deps.objects.get(storedKey)).toBeNull();
    expect(await count('orphan-key-0001')).toBe(0);
    // The object is gone, so its upload claim is released too (no interrupted upload is reported).
    expect(await sys(`SELECT 1 FROM storage_upload_intents WHERE object_key=$1`, [storedKey])).toHaveLength(0);
    del.mockRestore(); put.mockRestore();
  });

  it('a deleted document is not resurrected by its key', async () => {
    const a = await upload(pdf('del'), 'deleted-key-001');
    expect((await h.req('POST', `/v1/documents/${a.json.id}/delete`, { as: WHO, body: {} })).status).toBe(200);
    expect((await upload(pdf('del'), 'deleted-key-001')).status).toBe(409);
  });

  it('keys are scoped per organisation and uploader: another user cannot see or replay someone else\'s upload (cross-tenant negative)', async () => {
    const a = await upload(pdf('scoped'), 'scoped-key-0001');
    expect(a.status).toBe(201);
    // A user of another organisation using the same key against this site: refused as not found, nothing leaks.
    const other = await upload(pdf('scoped'), 'scoped-key-0001', U.operator);
    expect(other.status).toBe(404);
    expect(JSON.stringify(other.json)).not.toContain(a.json.id);
    expect(await count('scoped-key-0001')).toBe(1);
  });
});
