// C.11B: what the first offering reads stands in docs/api/openapi.yaml as Core reads it. For each request of every test the harness holds the schema of the
// code against the document (test/openapi.ts); here is what no request shows: the payloads inside a synchronisation, and that nothing was left out.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { FIELD_SYNC_KINDS } from '@tropos/shared';
import { SYNC_PAYLOADS } from '../src/modules/field';
import { same, spec, wanted } from './openapi';

const NAMES: Record<string, string> = { 'visit.transition': 'FieldSyncTransition', 'observation.create': 'FieldSyncObservation', 'measurement.create': 'FieldSyncMeasurement', 'form.save': 'FieldSyncForm', 'time.record': 'FieldSyncTime' };

it('each kind of operation from the telephone has its payload in the document', () => {
  expect(Object.keys(SYNC_PAYLOADS).sort()).toEqual([...FIELD_SYNC_KINDS].sort());
  for (const [kind, s] of Object.entries(SYNC_PAYLOADS)) expect(same(spec.components.schemas[NAMES[kind]!]), kind).toBe(same(wanted(s)));
});

/** Routes whose handler asks for a body, read from the source: a handler ends where the next route begins. */
function readers(): string[] {
  const dir = path.resolve(import.meta.dirname, '../src/modules'), out: string[] = [];
  for (const f of readdirSync(dir)) for (const part of readFileSync(path.join(dir, f), 'utf8').split(/(?=\n {2,4}app\.(?:get|post|put|patch|delete)\()/)) {
    const m = part.match(/^\n {2,4}app\.(post|put|patch)\('([^']+)'/); if (m && /\bbody\(c, /.test(part)) out.push(`${m[1]} ${m[2]!.replace(/:(\w+)/g, '{$1}')}`);
  }
  return out;
}
it('every route of Energy, Field and what belongs to them that reads a body has it in the document', () => {
  const area = /^\w+ \/v1\/(energy|field|service-delegations|inspections|findings|warranty-claims|work-orders|maintenance|documents|organisation|invitations|memberships|users|tenants|auth|me\/(privacy|profile|export|erasure))\b/, all = readers().filter((r) => area.test(r));
  expect(all.length).toBeGreaterThan(40);
  const named = Object.fromEntries(Object.entries(spec.paths as Record<string, Record<string, any>>).map(([p, i]) => [p.replace(/\{\w+\}/g, '{}'), i]));
  expect(all.filter((r) => { const [m, p] = r.split(' ') as [string, string]; return !named[p.replace(/\{\w+\}/g, '{}')]?.[m]?.requestBody?.content?.['application/json']?.schema; })).toEqual([]);
});
