// The response headers of the public demonstration (docs/115 §5): those of the corporate website, with a policy of its own, because the Energy
// demonstration is an application. It may load scripts only from its own folder, and it may ask only its own address.
import { SECURITY } from '../../apps/website/deploy/headers.mjs';

/** `hosts`: the published addresses. With them, scripts are allowed from /energy/assets/ only: a script that the host adds elsewhere (Netlify's badge,
 *  docs/106 §10) does not run. A preview on this computer has no fixed address and says 'self'. */
export const demoSecurity = (hosts = []) => ({ ...SECURITY,
  'Content-Security-Policy': `default-src 'none'; script-src ${hosts.length ? hosts.map((h) => `${h}/energy/assets/`).join(' ') : "'self'"}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests` });
