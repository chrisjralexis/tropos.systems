// Tropos Field service worker: caches the application shell so the app opens offline. It never caches API answers,
// sessions or customer data (those live in IndexedDB under the signed-in person's key and expire).
//
// The start page is stored only together with the files it needs. Before, the first visit cached the page without its
// scripts, and an error page could replace a working shell: either way the app did not open without a connection.
const SHELL = 'tropos-field-shell-v2';
const assetsOf = (html) => [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
async function storeShell(response) {
  const html = await response.clone().text();
  const c = await caches.open(SHELL);
  for (const a of assetsOf(html)) if (!(await c.match(a))) await c.add(a); // throws unless the file arrived complete
  await c.put('/', response);
}
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const page = await fetch('/', { cache: 'no-store' });
    if (!page.ok) throw new Error('shell not available');
    await storeShell(page);
    await (await caches.open(SHELL)).addAll(['/manifest.webmanifest', '/icon.svg']);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/bff/')) return; // network only
  if (u.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(SHELL).then((s) => s.put(e.request, c))); } return r; })));
    return;
  }
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok && !r.redirected) e.waitUntil(storeShell(r.clone()).catch(() => { /* keep the shell that works */ }));
      return r;
    }).catch(async () => (await caches.match('/')) ?? Response.error()));
  }
});
