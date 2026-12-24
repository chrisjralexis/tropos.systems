#!/usr/bin/env node
// Captures the website's product pictures from the LOCAL DEMONSTRATION (synthetic data only) (C.9.2.6; seven products C.10.6).
//   npm run demo   (in another terminal), then: node apps/website/scripts/capture-screens.mjs [file,…]
// Writes apps/website/assets/screens/*.jpg and records where each came from in apps/website/assets/PROVENANCE.md. Uses the
// demo's synthetic personas; never point it at a real deployment.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from '../src/content.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'assets', 'screens');
mkdirSync(dir, { recursive: true });
const ENERGY = 'http://127.0.0.1:5174', OPS = 'http://127.0.0.1:3000', TRN = 'http://127.0.0.1:5176', DRV = 'http://127.0.0.1:8081', FLD = 'http://127.0.0.1:5177';
const as = (who, hash = '') => `/?as=${encodeURIComponent(`${who}@example.invalid`)}${hash}`;
const settled = (p, ms = 900) => p.waitForLoadState('networkidle').catch(() => {}).then(() => p.waitForTimeout(ms));
/** Leave out the strips that exist only in the demonstration (persona switcher, link back). The picture says "synthetic" below. */
const plain = (p) => p.addStyleTag({ content: '.ops-persona,.ops-root>.ops-chrome:first-child,.ops-prov,[data-testid="data-notice"],a[href*="start.html"]{display:none!important}' });

// Customer sites are the fictional Coral Cove and Harbour Foods, so that no facility with REAP's name appears with figures. The
// Driver shows its home screen: its list and map name other charging brands and real places beside invented prices and states, and
// those names need permission before any public use (docs/03-data-model.md).
const shots = [
  { key: 'energyPortfolio', url: ENERGY + as('host'), ready: async (p) => { await p.getByText(/operating site/).first().waitFor(); } },
  { key: 'energySite', url: ENERGY + as('facilities', '#/site/esite_harbour_cold/performance'), ready: (p) => p.locator('h1').first().waitFor() },
  { key: 'intelligence', url: ENERGY + as('host', '#/site/esite_coral_resort/performance'), ready: async (p) => {
    const card = p.getByRole('region', { name: /Energy Copilot/ });
    await card.getByRole('button', { name: 'How did this site perform over the last 30 days?' }).click();
    await card.getByRole('heading', { name: /What the figures say/ }).waitFor();
    await card.evaluate((e) => { scrollTo(0, e.getBoundingClientRect().top + scrollY - 40); });
  } },
  { key: 'edge', url: ENERGY + as('facilities', '#/edge'), ready: async (p) => { await p.getByRole('button', { name: /Details/ }).first().click(); await p.waitForTimeout(1200); } },
  { key: 'fieldReview', url: ENERGY + as('service.manager', '#/field'), ready: async (p) => { await p.getByText('Change person…').first().waitFor(); await p.getByText('Visits', { exact: true }).first().waitFor(); } },
  { key: 'field', url: FLD + as('field.technician', '#/'), ready: async (p) => { await p.locator('.fd-visit').first().click(); await p.getByText('Recorded on this visit').waitFor(); } },
  // The visit is under way and the connection is cut (docs/115: the guided preview of Field). The observation stays in this browser.
  { key: 'fieldRecord', url: FLD + as('field.technician', '#/'), ready: async (p) => { await offlineObservation(p); await atTop(p.getByRole('heading', { name: 'Add an observation' })); } },
  { key: 'fieldWaiting', url: FLD + as('field.technician', '#/'), ready: async (p) => { await offlineObservation(p); await p.getByRole('button', { name: 'Record observation' }).click(); await p.waitForTimeout(800); await atTop(p.getByRole('heading', { name: /Recorded on this visit/ })); } },
  { key: 'operations', url: `${OPS}/?role=operator`, ready: (p) => p.getByTestId('data-notice').waitFor() },
  { key: 'transition', url: TRN + as('transition.viewer', '#/dashboard/GD'), ready: (p) => p.getByText('Renewable generation share').first().waitFor() },
  { key: 'transitionRegional', url: TRN + as('transition.fourcountries', '#/regional'), ready: (p) => p.getByRole('heading', { name: 'Renewable share of generation' }).waitFor() },
  { key: 'driver', url: `${DRV}/`, ready: async (p) => {
    await p.getByText('Sign in', { exact: true }).click();
    await p.getByText(/^Continue/).click();
    await p.getByText('SANDBOX', { exact: true }).waitFor();
    await p.waitForTimeout(2500);
  } },
];
const atTop = (l) => l.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 90));
async function offlineObservation(p) {
  await p.locator('.fd-visit').first().click(); await p.getByText('Recorded on this visit').waitFor();
  for (const name of ['Accept', 'Start']) { const b = p.getByRole('button', { name: new RegExp(`^${name}( visit)?$`) }); if (await b.count()) { await b.first().click(); await p.waitForTimeout(1200); } }
  await p.getByRole('button', { name: /^(Download for offline use|Refresh offline copy)$/ }).click(); await p.getByText(/^Offline copy until/).waitFor(); await p.waitForTimeout(800);
  await p.context().setOffline(true); await p.waitForTimeout(1500);
  await p.getByLabel(/^Type/).first().selectOption('defect'); await p.getByLabel(/^What you observed/).fill('Fan of inverter 2 blocked by dust. The air outlet is hot.');
}
const only = process.argv[2]?.split(',');
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
for (const s of shots) {
  const pic = SCREENS[s.key], phone = pic.w < pic.h;
  if (only && !only.includes(s.key)) continue;
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...(phone ? { viewport: { width: pic.w / 2, height: pic.h / 2 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: pic.w / 1280 }) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  await page.goto(s.url);
  await s.ready(page);
  await settled(page);
  await plain(page);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(dir, pic.file), type: 'jpeg', quality: 80 });
  console.log(`captured ${pic.file}`);
  await ctx.close();
}
await browser.close();

const git = (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const sum = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16);
const assets = path.join(here, '..', 'assets');
const rows = shots.filter((s) => existsSync(path.join(dir, SCREENS[s.key].file))).map((s) => { const p = SCREENS[s.key]; return `| \`${p.file}\` | ${s.url.replace(/\?as=([^#]+).*?(#.*)?$/, (_, w, h) => ` as ${decodeURIComponent(w).split('@')[0]}${h ? `, \`${h}\`` : ''}`)} | ${p.w}×${p.h} | \`${sum(path.join(dir, p.file))}\` |`; });
writeFileSync(path.join(assets, 'PROVENANCE.md'), `# Website image provenance

Every image on the website is original to Tropos:

* **Pictures of the products** (\`screens/\`) show the local demonstration (\`npm run demo\`) with **synthetic data only**:
  fictional people, organisations and sites, simulated chargers and payments, a simulated gateway. They show no customer, no
  real installation and no REAP facility, and the website says so under each one. Energy pictures use the fictional Coral
  Cove and Harbour Foods, so that no facility with REAP's name appears with figures. The sample charging network carries REAP
  Charge names (REAP is the developer); its chargers, sessions and revenue are simulated. Figures of Grenada, Barbados, Saint
  Lucia and Jamaica in Tropos Transition are invented. The strips that exist only in the demonstration (persona switcher,
  link back to the Experience Centre) are left out; nothing else is changed.
  Taken on ${new Date().toISOString().slice(0, 10)} from commit \`${git}\` by \`apps/website/scripts/capture-screens.mjs\`.
* **Diagrams, icons and the logo mark** are drawn for this site (\`apps/website/src/art.mjs\`). The browser icons and the
  picture for social networks are made from them by \`apps/website/scripts/make-brand-images.mjs\`.
* **Typeface:** Archivo (SIL Open Font License 1.1), served from the site with its licence.
* No stock photography or third-party imagery is used. A photograph added later needs a recorded licence and, if it shows
  a facility, a statement of whose facility it is and its status.

| Picture | Taken from | Size | SHA-256 (prefix) |
|---|---|---|---|
${rows.join('\n')}
| \`social/tropos-social.png\` | drawn | 1200×630 | \`${sum(path.join(assets, 'social', 'tropos-social.png'))}\` |
`);
console.log('provenance written');
