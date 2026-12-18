#!/usr/bin/env node
// C.9.2.6: capture the website's product screenshots from the LOCAL DEMONSTRATION (synthetic data only).
//   npm run demo   (in another terminal), then: node apps/website/scripts/capture-screens.mjs
// Writes apps/website/assets/screens/*.jpg and records provenance in apps/website/assets/PROVENANCE.md. Uses the demo's
// synthetic personas; never point it at a real deployment.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'assets', 'screens');
mkdirSync(dir, { recursive: true });
const ENERGY = 'http://127.0.0.1:5174', OPS = 'http://127.0.0.1:3000', TRN = 'http://127.0.0.1:5176', DRV = 'http://127.0.0.1:8081';

const shots = [
  { file: 'energy-portfolio.jpg', clip: { x: 0, y: 0, width: 1440, height: 540 }, url: `${ENERGY}/?as=host%40example.invalid`, ready: async (p) => { await p.getByRole('heading', { level: 1, name: 'Portfolio' }).waitFor({ timeout: 30_000 }); await p.locator('table tbody tr').first().waitFor({ timeout: 30_000 }); await p.getByText('Loading from Tropos Core').waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {}); await p.waitForTimeout(1200); } },
  { file: 'energy-site.jpg', url: `${ENERGY}/?as=facilities%40example.invalid#/site/esite_harbour_cold`, ready: (p) => p.locator('h1').first().waitFor({ timeout: 30_000 }).then(() => p.waitForTimeout(1500)) },
  { file: 'energy-copilot.jpg', url: `${ENERGY}/?as=host%40example.invalid`, ready: async (p) => {
    await p.getByRole('heading', { level: 1, name: 'Portfolio' }).waitFor({ timeout: 30_000 });
    await p.goto(`${ENERGY}/#/site/esite_coral_resort/performance`);
    const card = p.locator('section, article, div').filter({ has: p.getByRole('heading', { name: /Energy Copilot/ }) }).last();
    await card.waitFor({ timeout: 30_000 });
    await card.getByRole('button', { name: 'How did this site perform over the last 30 days?' }).click();
    await p.waitForTimeout(2500);
    await card.evaluate((e) => e.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -24)); await p.waitForTimeout(400);
  } },
  { file: 'operations-overview.jpg', url: `${OPS}/?role=operator`, ready: (p) => p.getByTestId('data-notice').waitFor({ timeout: 30_000 }).then(() => p.waitForTimeout(1500)) },
  { file: 'transition-register.jpg', url: `${TRN}/?as=transition.viewer%40example.invalid#/register/GD`, ready: (p) => p.locator('.table-scroll').first().waitFor({ timeout: 30_000 }).then(() => p.waitForTimeout(800)) },
  { file: 'driver-map.jpg', url: `${DRV}/`, phone: true, ready: async (p) => {
    await p.getByText('Sign in', { exact: true }).click();
    await p.getByText(/^Continue/).click();
    await p.getByText('SANDBOX', { exact: true }).waitFor({ timeout: 30_000 });
    await p.waitForTimeout(5000);
  } },
];

const browser = await chromium.launch();
const rows = [];
for (const s of shots) {
  const ctx = await browser.newContext(s.phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(s.url);
  await s.ready(page);
  const out = path.join(dir, s.file);
  await page.screenshot({ path: out, type: 'jpeg', quality: 82, ...(s.clip ? { clip: s.clip } : {}) });
  rows.push(`| \`${s.file}\` | ${s.url.replace(/\?.*$/, '')} | ${s.phone ? '390×844 (mobile)' : `1440×${s.clip?.height ?? 900}`} | \`${createHash('sha256').update(readFileSync(out)).digest('hex').slice(0, 16)}\` |`);
  console.log(`captured ${s.file}`);
  await ctx.close();
}
await browser.close();
writeFileSync(path.join(here, '..', 'assets', 'PROVENANCE.md'), `# Website image provenance

Every image on the website is original to Tropos:

* **Screenshots** of the Tropos applications running the local demonstration (\`npm run demo\`) with **synthetic data
  only**: synthetic personas, synthetic sites and simulated chargers and payments. They show no customer, no real
  installation and no REAP facility, and the website captions each one accordingly. Energy screenshots use the fictional
  Coral Cove and Harbour Foods personas so that no REAP-named facility appears with figures. The demonstration's sample
  charging network carries REAP Charge names (REAP is the developer); its chargers, sessions and revenue are simulated.
  Captured on ${new Date().toISOString().slice(0, 10)} by \`apps/website/scripts/capture-screens.mjs\`.
* **Diagrams and the logo mark** are inline SVG drawn for this site (\`apps/website/src/art.mjs\`).
* **Typeface:** Archivo (SIL Open Font License 1.1), served from the site with its licence (\`fonts/ARCHIVO-OFL-LICENSE.txt\`).
* No stock photography or third-party imagery is used. Any future photograph needs a recorded licence and, if it shows
  a facility, a statement of whose facility it is and its status.

| File | Source (demonstration) | Size | SHA-256 (prefix) |
|---|---|---|---|
${rows.join('\n')}
`);
console.log('provenance written');
