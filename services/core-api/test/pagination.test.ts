import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i?: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const get = async (as: string, path: string) => {
  const t = await h.token(as);
  const r = await fetchApp(path, { headers: { authorization: `Bearer ${t}` } });
  return { status: r.status, json: (await r.json()) as any };
};

describe('keyset pagination', () => {
  it('walks every device exactly once in stable order', async () => {
    const all = (await get(U.energyMgr, '/v1/energy/devices')).json.data.map((d: any) => d.id);
    expect(all.length).toBeGreaterThan(3);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const r = await get(U.energyMgr, `/v1/energy/devices?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      expect(r.status).toBe(200);
      seen.push(...r.json.data.map((d: any) => d.id));
      cursor = r.json.nextCursor;
    } while (cursor);
    expect(seen).toEqual(all);
  });

  it('documents page by creation time without skipping rows created in the same millisecond', async () => {
    const ts = '2026-11-20 10:00:00.123';
    await h.deps.db.sys(async (q) => {
      for (const [id, us] of [['doc_pg_a', '100'], ['doc_pg_b', '400'], ['doc_pg_c', '900'], ['doc_pg_d', '900']])
        await q.query(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, created_at) VALUES ($1,'ten_harbour','energy_site','esite_harbour_cold','datasheet',$2,$3,$4::timestamptz)`,
          [id, `t/${id}`, 'a'.repeat(64), `${ts}${us}+00`]);
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const r = await get(U.harbour, `/v1/documents?ownerType=energy_site&ownerId=esite_harbour_cold&limit=1${cursor ? `&cursor=${cursor}` : ''}`);
      expect(r.status).toBe(200);
      seen.push(...r.json.data.map((d: any) => d.id));
      cursor = r.json.nextCursor;
    } while (cursor);
    for (const id of ['doc_pg_a', 'doc_pg_b', 'doc_pg_c', 'doc_pg_d']) expect(seen.filter((x) => x === id)).toHaveLength(1);
  });

  it('rejects malformed cursors and limits; cross-tenant owners stay invisible', async () => {
    expect((await get(U.energyMgr, '/v1/energy/devices?cursor=not-a-cursor')).status).toBe(400);
    expect((await get(U.energyMgr, '/v1/energy/devices?limit=0')).status).toBe(400);
    expect((await get(U.energyMgr, '/v1/energy/devices?limit=5000')).status).toBe(400);
    expect((await get(U.harbour, '/v1/documents?ownerType=energy_site&ownerId=esite_coral_resort&limit=1')).status).toBe(404);
  });
});
