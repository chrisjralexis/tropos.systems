// The check of real answers against docs/api/openapi.yaml, for any API test.
//
// A small validator (type, nullable types, enum, required, properties, items, $ref, allOf, oneOf) avoids a new dependency.
// `problemsOf` is asked by the harness for every answer of every test: where the document says what an operation answers, the answer
// must have that shape and no field that the document does not name (C.10.7).
// `describedAnswers` puts a whole test file under the document: every answer of an area that the file receives must also have a
// described status and a schema.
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

/** An area of the document: a prefix, or an expression over the paths as they stand in the document. */
type Area = string | RegExp;
const within = (area: Area) => (p: string) => (typeof area === 'string' ? p.startsWith(area) : area.test(p));
/** The paths of the document as expressions, a fixed path before one with a variable. */
const PATHS = Object.keys(spec.paths as S).sort((a, b) => a.split('{').length - b.split('{').length).map((p) => ({ p, re: new RegExp(`^${p.replace(/\{\w+\}/g, '[^/]+')}$`) }));
const pathOf = (url: string) => PATHS.find((x) => x.re.test(url.split('?')[0]!))?.p;
const schemaOf = (path: string, method: string, status: number): S | undefined => spec.paths[path][method]?.responses?.[String(status)]?.content?.['application/json']?.schema;

/** What is wrong with a successful answer, where the document describes it; empty when it does not or when nothing is. */
export function problemsOf(method: string, url: string, status: number, json: unknown): string[] {
  const path = status < 300 ? pathOf(url) : undefined, s = path ? schemaOf(path, method.toLowerCase(), status) : undefined;
  return s ? [...check(json, s), ...undescribed(json, s)] : [];
}

/** Every operation of an area of the document, as "get /v1/field/visits". */
export const operationsOf = (area: Area) => Object.entries(spec.paths as S).filter(([p]) => within(area)(p)).flatMap(([p, item]) => Object.keys(item as S).map((m) => `${m} ${p}`)).sort();

/** From here on every answer of `h.req` in this area is held against the document. Returns the operations that answered with success. */
export function describedAnswers(h: Awaited<ReturnType<typeof harness>>, area: Area): Set<string> {
  const seen = new Set<string>(), ask = h.req;
  h.req = (async (method: string, url: string, opts: never) => {
    const r = await ask(method, url, opts), path = pathOf(url), m = method.toLowerCase();
    if (!path || !within(area)(path) || r.status >= 500) return r; // a fault of Core is no answer of the operation
    expect(Boolean(spec.paths[path][m]?.responses?.[String(r.status)]), `${m} ${path} answered ${r.status}, which is not in the document: ${JSON.stringify(r.json)}`).toBe(true);
    if (r.status >= 300) return r;
    expect(Boolean(schemaOf(path, m, r.status)), `${m} ${path} ${r.status}: the answer has no schema`).toBe(true);
    seen.add(`${m} ${path}`); // its shape was checked by the harness
    return r;
  }) as typeof h.req;
  return seen;
}
