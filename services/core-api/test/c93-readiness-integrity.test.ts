// C.9.3.5: readiness requires EVERY migration this build ships, with the same content (checksum), not only the newest.
// Before: a database whose newest migration matched passed readiness even with an earlier migration missing or edited.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const ready = async () => { const r = await h.req('GET', '/readyz'); return { status: r.status, body: r.json as Record<string, unknown> }; };
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('readiness verifies migration completeness and integrity', () => {
  it('a fully migrated database is ready', async () => {
    expect((await ready()).status).toBe(200);
  });
  it('a gap (an earlier migration missing, newest present) is not ready, and names it', async () => {
    const [row] = (await h.deps.db.query<{ name: string; checksum: string; applied_at: string }>(`SELECT name, checksum, applied_at FROM schema_migrations WHERE name LIKE '0040_%'`)).rows;
    await (await h.owner()).query('DELETE FROM schema_migrations WHERE name=$1', [row!.name]);
    try {
      const r = await ready();
      expect(r.status).toBe(503);
      expect(r.body).toMatchObject({ reason: 'database is missing migrations this build requires', missing: [row!.name] });
    } finally { await (await h.owner()).query('INSERT INTO schema_migrations (name, checksum, applied_at) VALUES ($1,$2,$3)', [row!.name, row!.checksum, row!.applied_at]); }
    expect((await ready()).status).toBe(200);
  });
  it('an applied migration whose recorded checksum differs from the shipped file is not ready', async () => {
    const [row] = (await h.deps.db.query<{ name: string; checksum: string }>(`SELECT name, checksum FROM schema_migrations WHERE name LIKE '0010_%'`)).rows;
    await (await h.owner()).query('UPDATE schema_migrations SET checksum=$2 WHERE name=$1', [row!.name, 'f'.repeat(64)]);
    try {
      const r = await ready();
      expect(r.status).toBe(503);
      expect(r.body).toMatchObject({ altered: [row!.name] });
    } finally { await (await h.owner()).query('UPDATE schema_migrations SET checksum=$2 WHERE name=$1', [row!.name, row!.checksum]); }
    expect((await ready()).status).toBe(200);
  });
});
