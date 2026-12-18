// Structural detector for restricted public-data values in any response (C.4.0). It replaces a substring regex
// over serialised JSON, which matched unrelated digits such as an ingestion timestamp "…T20:28.599Z" (CI #292).
// Rules:
//  - JSON numbers are compared exactly;
//  - strings that are ISO-8601 dates or date-times are not values and are skipped;
//  - every other string (messages, CSV text, labels) is split into whole numeric tokens (a token is not part of a
//    longer number, so "18.5" or "8.55" is not "8.5"); each token is compared numerically.
const ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const TOKEN = /(?<![\d.])-?\d+(?:\.\d+)?(?![\d.]*\d)/g;

export function numericTokens(s: string): number[] {
  if (ISO.test(s.trim())) return [];
  // Within free text, embedded timestamps are removed first so their fractional seconds are not read as values.
  const text = s.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g, ' ');
  return [...text.matchAll(TOKEN)].map((m) => Number(m[0]));
}

/** Every place a restricted value appears in `x` (path → value); empty when none. */
export function findDisclosures(x: unknown, restricted: number[], path = '$'): string[] {
  const hit = (n: number) => restricted.some((r) => Math.abs(r - n) < 1e-9);
  if (typeof x === 'number') return hit(x) ? [`${path} = ${x}`] : [];
  if (typeof x === 'string') return numericTokens(x).filter(hit).map((n) => `${path} contains ${n}`);
  if (Array.isArray(x)) return x.flatMap((v, i) => findDisclosures(v, restricted, `${path}[${i}]`));
  if (x && typeof x === 'object') return Object.entries(x).flatMap(([k, v]) => findDisclosures(v, restricted, `${path}.${k}`));
  return [];
}
