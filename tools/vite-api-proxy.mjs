// The path /api of the development servers, with the same rules as the servers of a deployment.
import { guarded, proxyApi, securityHeaders } from './bff.mjs';

// Use the same destination validation and redirect policy in Vite as in the
// built-app servers. A fixed upstream is configuration, never request input.
export function apiProxyPlugin(apiBase) {
  const install = (server) => { server.middlewares.use((req, res, next) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname); }
    catch { res.writeHead(400, securityHeaders); return res.end('Bad request'); }
    if (pathname.startsWith('/api/')) return guarded(proxyApi)(req, res, pathname, apiBase);
    next();
  }); };
  return { name: 'tropos-safe-api-proxy', configureServer: install, configurePreviewServer: install };
}
