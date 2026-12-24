// Guard: every privileged database path (db.sys, which bypasses row-level security) is reviewed.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const inventory = JSON.parse(readFileSync(path.resolve(root, '../../docs/security/privileged-paths.json'), 'utf8')).files as Record<string, { count: number; pattern: string }>;
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : []; });

describe('privileged database paths are inventoried and reviewed', () => {
  it('no file has more db.sys calls than reviewed, and none is missing from the inventory', () => {
    const found: Record<string, number> = {};
    for (const f of walk(path.join(root, 'src'))) {
      const n = (readFileSync(f, 'utf8').match(/db\.(?:sys|snapshot)\((?!\{)/g) ?? []).length;
      if (n) found[path.relative(root, f).replace(/\\/g, '/')] = n;
    }
    const unreviewed = Object.entries(found).filter(([f, n]) => !inventory[f] || n > inventory[f].count).map(([f, n]) => `${f}: ${n} (reviewed ${inventory[f]?.count ?? 0})`);
    expect(unreviewed, 'update docs/security/privileged-paths.json after reviewing the new calls').toEqual([]);
    for (const [f, v] of Object.entries(inventory)) expect(v.pattern.length, f).toBeGreaterThan(10);
  });
});
