// Paths that carry secrets (CSMS ingestion tokens) and long opaque ids are redacted before logging.
export function redactPath(path: string): string {
  return path
    .replace(/^(\/v1\/csms\/[^/]+\/(?:frames|callback))\/[^/?]+/, '$1/:token')
    // A reference of evidence (docs/120) says of which session or which gateway somebody reads.
    .replace(/(\/evidence\/[^/?:%]+)(?::|%3a)[^/?]*/i, '$1:id')
    .replace(/\/[A-Za-z0-9_-]{16,}/g, '/:id');
}

/** Keys whose values must never reach logs or error reports. */
const SECRET_KEYS = /token|secret|password|authorization|cookie|signature|api[-_]?key|credential|systemcode/i;
export function redactObject<T>(v: T, depth = 0): T {
  if (depth > 4 || v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => redactObject(x, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = SECRET_KEYS.test(k) ? '[redacted]' : typeof x === 'string' && k === 'path' ? redactPath(x) : redactObject(x, depth + 1);
  return out as T;
}
