// The check of real answers against docs/api/openapi.yaml, for any API test.
//
// A small validator (type, nullable types, enum, required, properties, items, $ref, allOf, oneOf) avoids a new dependency.
// `describedAnswers` puts a whole test file under the document: every answer of an area that the file receives must have a
// described status, the described shape, and no field that the document does not name.
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { parse } from 'yaml';
import type { harness } from './helpers';

export type S = Record<string, any>;
export const spec = parse(readFileSync(new URL('../../../docs/api/openapi.yaml', import.meta.url), 'utf8')) as S;
export const resolve = (ref: string): S => ref.replace(/^#\//, '').split('/').reduce((o: S, k) => o?.[k], spec);

/** Returns a list of problems (empty when the value conforms). */
export function check(v: unknown, s: S, at = '$'): string[] {
  if (s.$ref) { const r = resolve(s.$ref); return r ? check(v, r, at) : [`${at}: unresolved ${s.$ref}`]; }
  if (s.allOf) return s.allOf.flatMap((x: S) => check(v, x, at));
  if (s.oneOf) { const ok = s.oneOf.filter((x: S) => !check(v, x, at).length).length; return ok === 1 ? [] : [`${at}: matches ${ok} of oneOf`]; }
  const out: string[] = [];
  if (s.type) {
    const types: string[] = Array.isArray(s.type) ? s.type : [s.type];
    const actual = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
    const fits = types.some((t) => t === actual || (t === 'number' && actual === 'integer'));
    if (!fits) return [`${at}: expected ${types.join('|')}, got ${actual}`];
  }
  if (s.enum && !s.enum.includes(v)) out.push(`${at}: ${JSON.stringify(v)} not in enum`);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of s.required ?? []) if (!(k in (v as S))) out.push(`${at}.${k}: required`);
    for (const [k, ps] of Object.entries(s.properties ?? {})) if (k in (v as S)) out.push(...check((v as S)[k], ps as S, `${at}.${k}`));
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => out.push(...check(x, s.items, `${at}[${i}]`)));
  return out;
}
/** Every field of an answer that its schema does not describe, so that a field cannot be added without the document. */
export function undescribed(v: unknown, s: S, at = '$'): string[] {
  if (s.$ref) return undescribed(v, resolve(s.$ref), at);
  if (s.oneOf) return undescribed(v, s.oneOf.find((x: S) => !check(v, x, at).length) ?? {}, at);
  if (Array.isArray(v)) return v.flatMap((x, i) => undescribed(x, s.items ?? {}, `${at}[${i}]`));
  if (!v || typeof v !== 'object') return [];
  const flat = (x: S): S[] => (x.$ref ? flat(resolve(x.$ref)) : x.allOf ? x.allOf.flatMap(flat) : [x]);
  const known: S = Object.assign({}, ...flat(s).map((x) => x.properties ?? {})), other = flat(s).map((x) => x.additionalProperties).find(Boolean);
  return Object.entries(v).flatMap(([k, x]) => (known[k] ? undescribed(x, known[k], `${at}.${k}`) : other === true ? [] : other ? undescribed(x, other, `${at}.${k}`) : [`${at}.${k}: not in the document`]));
}
export const schema = (name: string) => ({ $ref: `#/components/schemas/${name}` });
export const responseSchema = (path: string, method: string, status: string) => spec.paths[path][method].responses[status].content['application/json'].schema as S;

/** Every operation of an area of the document, as "get /v1/field/visits". */
export const operationsOf = (prefix: string) => Object.entries(spec.paths as S).filter(([p]) => p.startsWith(prefix)).flatMap(([p, item]) => Object.keys(item as S).map((m) => `${m} ${p}`)).sort();

/** From here on every answer of `h.req` under `prefix` is held against the document. Returns the operations that answered with success. */
export function describedAnswers(h: Awaited<ReturnType<typeof harness>>, prefix: string): Set<string> {
  const seen = new Set<string>(), ask = h.req;
  const paths = Object.keys(spec.paths as S).filter((p) => p.startsWith(prefix)).sort((a, b) => a.split('{').length - b.split('{').length) // a fixed path before one with a variable
    .map((p) => ({ p, re: new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`) }));
  h.req = (async (method: string, url: string, opts: never) => {
    const r = await ask(method, url, opts), path = paths.find((x) => x.re.test(url.split('?')[0]!))?.p, m = method.toLowerCase();
    if (!path || r.status >= 500) return r; // a fault of Core is no answer of the operation
    const answer = spec.paths[path][m]?.responses?.[String(r.status)];
    expect(Boolean(answer), `${m} ${path} answered ${r.status}, which is not in the document: ${JSON.stringify(r.json)}`).toBe(true);
    if (r.status >= 300) return r;
    const s = answer.content?.['application/json']?.schema;
    expect(Boolean(s), `${m} ${path} ${r.status}: the answer has no schema`).toBe(true);
    expect([...check(r.json, s), ...undescribed(r.json, s)], `${m} ${path}`).toEqual([]);
    seen.add(`${m} ${path}`);
    return r;
  }) as typeof h.req;
  return seen;
}
