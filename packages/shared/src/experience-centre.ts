// The Experience Centre (Operations /start.html) is the QA entry point in development (Phase 6.7). Apps show a
// "back to the Experience Centre" link only with development sign-in; this is where it points. On a Replit preview
// Operations is the default external port (80), locally it is port 3000 (.replit, start.js, docs/handbook/04).
export function experienceCentreUrl(loc: { protocol: string; hostname: string }): string {
  const replit = /replit\.(dev|app)|repl\.co/.test(loc.hostname);
  return replit ? `${loc.protocol}//${loc.hostname}/start.html` : `${loc.protocol}//${loc.hostname}:3000/start.html`;
}
