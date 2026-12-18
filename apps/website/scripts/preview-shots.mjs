// Captures desktop and mobile screenshots of the built, unpublished website for review.
// Usage: node build.mjs && node scripts/preview-shots.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.resolve(process.argv[2] ?? path.join(root, '../../docs/screenshots/c92-website'));
const PORT = 4611;
const SHOTS = [
  ['index', 1440], ['energy', 1440], ['solutions', 1440], ['about', 1440],
  ['operations', 1440], ['transition', 1440], ['index', 390], ['driver', 390], ['solutions', 390],
];

await mkdir(out, { recursive: true });
const server = spawn(process.execPath, [path.join(root, '../../tests/e2e/static-server.mjs'), path.join(root, 'dist'), String(PORT)], { stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 500));
  const browser = await chromium.launch();
  for (const [page, width] of SHOTS) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto(`http://127.0.0.1:${PORT}/${page === 'index' ? '' : `${page}.html`}`);
    // Scroll through so lazily loaded screenshots are fetched before the full-page capture.
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await p.waitForLoadState('networkidle');
    await p.screenshot({ path: path.join(out, `${page}-${width}.png`), fullPage: true });
    await ctx.close();
    console.log(`captured ${page}-${width}.png`);
  }
  await browser.close();
} finally { server.kill(); }
