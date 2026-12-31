// Minimal static server for exported Expo web builds (SPA fallback to index.html).
import http from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
const [dir, port] = [path.resolve(process.argv[2]), Number(process.argv[3])];
// Without the export Playwright waits a minute and says only "Timed out waiting from config.webServer".
if (!existsSync(path.join(dir, 'index.html'))) { console.error(`${process.argv[2]} has not been built. Run \`npm run e2e:prepare\` first.`); process.exit(1); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.json': 'application/json' };
http.createServer(async (req, res) => {
  const p = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(dir)) { res.writeHead(403); return res.end(); }
  for (const f of [p, path.join(dir, 'index.html')]) {
    try { const b = await readFile(f); res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); return res.end(b); } catch { /* try next */ }
  }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1');
