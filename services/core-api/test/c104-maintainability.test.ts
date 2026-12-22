// C.10.4: rules that used to exist several times exist once, and the schema explains itself.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { harness } from './helpers';
import { escapeHtml } from '../src/services/html';

const SRC = path.resolve(__dirname, '../src');
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });

describe('one HTML escaper', () => {
  it('neutralises markup and quotes, and writes a missing value as asked', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    expect(escapeHtml(null)).toBe('—');
    expect(escapeHtml(undefined, '')).toBe('');
    expect(escapeHtml(0)).toBe('0');
  });
  it('no other file of Tropos Core has its own', () => {
    const own = walk(SRC).filter((f) => !f.endsWith(path.join('services', 'html.ts')) && /&lt;/.test(readFileSync(f, 'utf8'))).map((f) => path.relative(SRC, f));
    expect(own).toEqual([]);
  });
});

describe('schema', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });
  it('every table says what it is for', async () => {
    const silent = await h.deps.db.sys(async (q) => (await q.query<{ relname: string }>(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind='r' AND coalesce(obj_description(c.oid), '')='' ORDER BY 1`)).rows);
    expect(silent.map((r) => r.relname), 'add COMMENT ON TABLE to the migration that creates it').toEqual([]);
  });
  it('the newest sessions are found through an index in their order', async () => {
    const r = await h.deps.db.sys(async (q) => (await q.query<{ indexdef: string }>(`SELECT indexdef FROM pg_indexes WHERE indexname='charging_sessions_requested'`)).rows[0]);
    expect(r?.indexdef).toMatch(/\(requested_at DESC\)/);
  });
});
