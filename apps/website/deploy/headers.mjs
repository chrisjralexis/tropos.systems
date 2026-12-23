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

export function headersFor(pathname, { publish }) {
  const asset = pathname.startsWith('/assets/');
  return { ...SECURITY, ...(publish ? {} : NOINDEX), 'Cache-Control': asset ? CACHE.assets : CACHE.pages };
}
/** Cache-Control only for /assets: hosts that read this file already ask again for pages, and join equal headers of two rules. */
export function headersFile({ publish }) {
  const block = (p, h) => `${p}\n${Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`;
  return [block('/*', { ...SECURITY, ...(publish ? {} : NOINDEX) }), block('/assets/*', { 'Cache-Control': CACHE.assets })].join('\n');
}
