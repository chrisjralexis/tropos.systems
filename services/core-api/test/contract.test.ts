import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDocument } from 'yaml';
import { createApp } from '../src/http/app';
import { buildDeps } from '../src/server';

// API contract test: docs/api/openapi.yaml and the implemented routes must match exactly.
describe('OpenAPI contract', () => {
  it('is valid YAML that standard OpenAPI tools can load (Phase 6.3: 129 unquoted summaries broke parsing)', () => {
    const doc = parseDocument(readFileSync(new URL('../../../docs/api/openapi.yaml', import.meta.url), 'utf8'));
    expect(doc.errors.map((e) => e.message.split('\n')[0])).toEqual([]);
    const spec = doc.toJS() as { openapi: string; paths: Record<string, Record<string, { summary?: string; responses?: object }>> };
    expect(spec.openapi).toMatch(/^3\.1/);
    for (const [path, item] of Object.entries(spec.paths)) for (const [m, op] of Object.entries(item)) {
      expect(op.summary, `${m} ${path} summary`).toBeTruthy();
      expect(op.responses, `${m} ${path} responses`).toBeTruthy();
      // B56: an unquoted comma ends a description, and the rest becomes a field without a value.
      for (const [code, r] of Object.entries(op.responses as Record<string, Record<string, unknown>>)) expect(Object.entries(r).filter(([, v]) => v === null).map(([k]) => k), `${m} ${path} ${code}: put quotes around the description`).toEqual([]);
    }
  });

  it('every documented operation is implemented and every route is documented', async () => {
    const spec = readFileSync(new URL('../../../docs/api/openapi.yaml', import.meta.url), 'utf8');
    const documented = new Set<string>();
    let path = '';
    for (const line of spec.split('\n')) {
      const p = line.match(/^ {2}(\/[^:]*):\s*$/);
      if (p) { path = p[1]!.replace(/\{(\w+)\}/g, ':$1'); continue; }
      const m = line.match(/^ {4}(get|post|put|patch|delete):/);
      if (m && path) documented.add(`${m[1]!.toUpperCase()} ${path}`);
    }
    const deps = await buildDeps({ TROPOS_ENV: 'test' } as NodeJS.ProcessEnv);
    const app = createApp(deps);
    const implemented = new Set(app.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`));
    await deps.db.close();
    expect([...documented].filter((d) => !implemented.has(d))).toEqual([]);
    expect([...implemented].filter((i) => !documented.has(i))).toEqual([]);
  });
});
