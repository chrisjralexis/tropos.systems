// The response headers of the corporate website, in one place. build.mjs writes them to dist/_headers (Cloudflare Pages,
// Netlify), scripts/serve.mjs sends them in the preview, deploy/Caddyfile repeats them for Caddy (a test compares the two),
// and scripts/check-site.mjs looks for them on a running site.
const YEAR = 31536000;
export const CSP = "default-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; upgrade-insecure-requests";
export const SECURITY = {
  'Content-Security-Policy': CSP,
  // One year, this host only. "includeSubDomains" would also bind every other host under tropos.systems, among them ones that do
  // not exist yet: that is a decision of its own (docs/106 §7).
  'Strict-Transport-Security': `max-age=${YEAR}`,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
/** A copy that is not published says so in a header too: it also covers pictures and files, which have no meta tag. */
export const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow' };
/** Files in /assets carry their content in their name; pages are asked for again after five minutes. */
export const CACHE = { assets: `public, max-age=${YEAR}, immutable`, pages: 'public, max-age=300, must-revalidate', /** An unknown address may exist a minute later. */ lost: 'no-cache' };

/** `security`: the public demonstration (tools/public-demo) is a site of its own with its own policy. */
export function headersFor(pathname, { publish, security = SECURITY }) {
  const asset = /^\/(?:energy\/)?assets\//.test(pathname);
  return { ...security, ...(publish ? {} : NOINDEX), 'Cache-Control': asset ? CACHE.assets : CACHE.pages };
}
/** What a Cache-Control header says, whatever its spaces, order and capitals: "public,max-age=60" and "max-age=60, public" are the same. */
export const cacheRules = (value) => Object.fromEntries(String(value ?? '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean).sort().map((x) => { const [k, v] = x.split('='); return [k.trim(), v === undefined ? true : v.trim().replace(/^"|"$/g, '')]; }));
export const sameCache = (a, b) => JSON.stringify(cacheRules(a)) === JSON.stringify(cacheRules(b));

/** The rules for a host that reads `_headers`. Cache-Control is written for each file that exists, never for "/assets/*": Netlify also uses
 *  such a rule for the answer 404, so a file that was missing for a moment stayed missing for a year in a browser that had asked for it
 *  (found on the live site by an independent audit, C.11D). Everything else is asked for again, which is what these hosts do without a rule. */
export function headersFile({ publish, assets, security = SECURITY }) {
  const block = (p, h) => `${p}\n${Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`;
  return [block('/*', { ...security, ...(publish ? {} : NOINDEX) }), ...assets.map((f) => block(`/${f}`, { 'Cache-Control': CACHE.assets }))].join('\n');
}
