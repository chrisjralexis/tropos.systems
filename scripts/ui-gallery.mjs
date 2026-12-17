// Deterministic screenshot capture of the real Tropos interfaces against the
// synthetic demo (`npm run demo`). Used for the C.9.5 before/after gallery and
// as a repeatable visual-regression baseline. Starts no services; the only
// writes are the demo's own synthetic sign-ins.
//
//   node scripts/ui-gallery.mjs <outDir> [--only=energy,driver] [--widths=1440,390]
//
// Every capture uses the same persona, viewport and reporting period, with
// animations and transitions disabled and the caret hidden. A manifest.json
// records revision, persona, viewport, URL and capture time for each image.
//
// C.9.6.1 (C961-09): each persona signs in ONCE (one persistent tab per product and persona, resized for each width),
// so the capture never trips the API's sign-in rate limit, which stays as it is. Every capture is classified
// (scripts/gallery-validate.mjs): a sign-in, rate-limit, error, no-access or empty page is saved under invalid/ with
// its reasons, never as gallery evidence, and the run exits 1. Pass --allow-invalid to finish with exit 0 anyway.
import { chromium } from 'playwright';
import { classifyCapture } from './gallery-validate.mjs';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.argv[2] ?? 'docs/screenshots/c95/before');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const only = arg('only')?.split(',');
const ids = arg('ids')?.split(',');
const widths = (arg('widths') ?? '1440,768,390').split(',').map(Number);
const host = process.env.GALLERY_HOST ?? 'http://localhost';
const port = { ops: 3000, energy: 5174, driver: 8081, transition: 5176, website: 4600 };
// C961-09: the revision is the one the RUNNING demo reports (/v1/meta "build"), not this checkout's, so a "before" set
// captured from an older worktree is labelled with the revision it actually shows.
const served = await fetch('http://127.0.0.1:4000/v1/meta').then((r) => r.json()).then((m) => m.build?.revision ?? m.build ?? null).catch(() => null);
const revision = (typeof served === 'string' && served) || execSync('git rev-parse --short HEAD').toString().trim();
mkdirSync(outDir, { recursive: true });

const FREEZE = `*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}`;
const settle = async (page, ms = 900) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
const ops = (role, view) => `${host}:${port.ops}/?role=${role}${view ? `&view=${view}` : ''}`;
const as = (app, who, hash = '') => `${host}:${port[app]}/?as=${encodeURIComponent(who)}${hash}`;

const driverTo = async (page, steps) => {
  // C.9R: a tab reused from another width keeps its React state (an open panel would be toggled shut); start clean.
  if (steps.some((s) => typeof s === 'object' && s.button)) await page.reload({ waitUntil: 'domcontentloaded' });
  await settle(page, 1500);
  const signIn = page.getByText('Sign in', { exact: true });
  if (await signIn.isVisible().catch(() => false)) { await signIn.click({ timeout: 15000 }); await page.getByText('Continue', { exact: true }).click({ timeout: 15000 }); await settle(page, 1500); }
  // A step is the visible text to click, or { text, last, wait } for repeated labels and timed states (C.9.6 journeys).
  for (const s of steps) {
    const st = typeof s === 'string' ? { text: s } : s;
    // C.9R: { button: '<regex>' } clicks the first button whose accessible name matches (e.g. a report reference).
    const loc = st.button ? page.getByRole('button', { name: new RegExp(st.button) }) : page.getByText(st.text, { exact: true });
    // C.9.6.1: bounded — a missing label fails this capture instead of hanging the whole run.
    await (st.last ? loc.last() : loc.first()).click({ timeout: 15000 });
    await settle(page, st.wait ?? 1200);
  }
};

// id, product, persona, url, optional post-navigation steps
const screens = [
  ['experience-centre', 'experience', 'none', `${host}:${port.ops}/start.html`],
  ['design-system', 'experience', 'none', `${host}:${port.ops}/design-system.html`],
  ['ops-operator-overview', 'operations', 'Charge operator (REAP)', ops('operator', 'op-overview')],
  ['ops-operator-chargers', 'operations', 'Charge operator (REAP)', ops('operator', 'chargers')],
  ['ops-operator-sessions', 'operations', 'Charge operator (REAP)', ops('operator', 'sessions')],
  ['ops-operator-reconciliation', 'operations', 'Charge operator (REAP)', ops('operator', 'reconciliation')],
  ['ops-operator-revenue', 'operations', 'Charge operator (REAP)', ops('operator', 'revenue')],
  ['ops-fleet-overview', 'operations', 'Fleet manager (GoG)', ops('fleet', 'fleet-overview')],
  ['ops-fleet-vehicles', 'operations', 'Fleet manager (GoG)', ops('fleet', 'vehicles')],
  ['ops-fleet-readiness', 'operations', 'Fleet manager (GoG)', ops('fleet', 'readiness')],
  ['ops-fleet-schedule', 'operations', 'Fleet manager (GoG)', ops('fleet', 'schedule')],
  ['ops-admin-organisations', 'operations', 'Platform admin', ops('admin', 'admin')],
  ['ops-admin-subscriptions', 'operations', 'Platform admin', ops('admin', 'subscriptions')],
  ['ops-admin-health', 'operations', 'Platform admin', ops('admin', 'health')],
  ['ops-orgadmin-access', 'operations', 'Organisation admin', ops('orgrole', 'access')],
  ['ops-host-site', 'operations', 'Site owner', ops('host', 'host-site')],
  ['ops-ministry-national', 'operations', 'Ministry analyst', ops('ministry', 'national')],
  ['energy-portfolio', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/')],
  ['energy-site-overview', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/overview')],
  ['energy-site-performance', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/performance')],
  ['energy-site-maintenance', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/maintenance')],
  ['energy-site-documents', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/documents')],
  ['energy-site-reports', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/reports')],
  ['energy-commissioning', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_reap_200kwac/commissioning')],
  ['transition-dashboard', 'transition', 'transition.viewer', as('transition', 'transition.viewer@example.invalid', '#/dashboard')],
  ['transition-public-gd', 'transition', 'transition.viewer', as('transition', 'transition.viewer@example.invalid', '#/public/GD')],
  ['transition-methodology', 'transition', 'transition.publisher', as('transition', 'transition.publisher@example.invalid', '#/methodology/GD')],
  ['transition-submissions', 'transition', 'transition.contributor', as('transition', 'transition.contributor@example.invalid', '#/submissions/GD')],
  ['transition-review', 'transition', 'transition.reviewer', as('transition', 'transition.reviewer@example.invalid', '#/review/GD')],
  ['driver-home', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), []],
  ['driver-map', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map']],
  ['driver-history', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['History']],
  ['driver-account', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Account']],
  ['driver-home-charging', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Account', 'Home charging']],
  // C.9.6 additions: complete journeys and the screens §25 lists.
  ['driver-station', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map', 'REAP Charge · True Blue']],
  ['driver-connector', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map', 'REAP Charge · True Blue', 'Start charging']],
  ['driver-active', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map', 'REAP Charge · True Blue', 'Start charging', { text: 'Start charging', last: true, wait: 9000 }]],
  ['driver-complete', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map', 'REAP Charge · True Blue', 'Start charging', { text: 'Start charging', last: true, wait: 9000 }, { text: 'Stop charging', wait: 4000 }]],
  ['driver-receipt', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Map', 'REAP Charge · True Blue', 'Start charging', { text: 'Start charging', last: true, wait: 9000 }, { text: 'Stop charging', wait: 4000 }, 'View receipt']],
  ['driver-analytics', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Account', 'Garage', 'Open my EV', 'Driving and charging analytics']],
  ['driver-garage', 'driver', 'driver.demo', as('driver', 'driver.demo@example.invalid'), ['Account', 'Garage']],
  ['energy-site-equipment', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/equipment')],
  ['energy-site-inspections', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/inspections')],
  ['energy-report-preview', 'energy', 'energy.manager', `${host}:${port.energy}/reports/samples/index.html`],
  ['ops-operator-charger', 'operations', 'Charge operator (REAP)', ops('operator', 'chargers')],
  ['ops-fleet-plan', 'operations', 'Fleet manager (GoG)', ops('fleet', 'schedule')],
  ['transition-analytics', 'transition', 'transition.viewer', as('transition', 'transition.viewer@example.invalid', '#/analytics/GD')],
  ['transition-regional', 'transition', 'transition.viewer', as('transition', 'transition.viewer@example.invalid', '#/regional')],
  ['transition-reports', 'transition', 'transition.publisher', as('transition', 'transition.publisher@example.invalid', '#/reports/GD')],
  ['website-home', 'website', 'public', `${host}:${port.website}/`],
  ['website-energy', 'website', 'public', `${host}:${port.website}/energy.html`],
  // C.9.6.3: maintenance workspace, controlled reports for the customer and the reviewer, controlled samples.
  ['energy-maintenance', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/maintenance')],
  ['energy-maintenance-customer', 'energy', 'facilities', as('energy', 'facilities@example.invalid', '#/maintenance')],
  ['energy-reports-customer', 'energy', 'facilities', as('energy', 'facilities@example.invalid', '#/site/esite_harbour_cold/reports')],
  ['energy-reports-reviewer', 'energy', 'engineering.reviewer', as('energy', 'engineering.reviewer@example.invalid', '#/site/esite_harbour_cold/reports')],
  ['energy-reports-restricted', 'energy', 'technician', as('energy', 'technician@example.invalid', '#/site/esite_harbour_cold/reports')],
  ['energy-commissioning-report', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_sample_fictional/reports')],
  ['energy-report-controlled-samples', 'energy', 'public', `${host}:${port.energy}/reports/samples/controlled/index.html`],
  // C.9R: an earlier issued revision as a customer and as a restricted viewer (RC-03/RC-04), and integration diagnostics.
  ['energy-report-superseded-customer', 'energy', 'facilities', as('energy', 'facilities@example.invalid', '#/site/esite_harbour_cold/reports'), [{ button: '^TRP-PERF-' }]],
  ['energy-report-superseded-restricted', 'energy', 'technician', as('energy', 'technician@example.invalid', '#/site/esite_harbour_cold/reports'), [{ button: '^TRP-PERF-' }]],
  ['energy-site-data', 'energy', 'energy.manager', as('energy', 'energy.manager@example.invalid', '#/site/esite_harbour_cold/data')],
];

// Expected visible content per screen (identity check), and screens that need no sign-in.
const EXPECT = {
  'energy-portfolio': 'Sites needing attention', 'energy-commissioning': '← Portfolio', 'energy-report-preview': /sample reports/i,
  'energy-maintenance': 'Needs attention', 'energy-maintenance-customer': 'Maintenance and due-date performance', 'energy-report-controlled-samples': /controlled report samples/i, 'energy-report-superseded-customer': /Superseded on/, 'energy-report-superseded-restricted': /Superseded on/,
  'driver-station': 'REAP Charge · True Blue', 'driver-receipt': /receipt/i, 'experience-centre': /Experience Centre/i,
};
for (const [id] of screens) if (/^energy-site-|^energy-reports-|^energy-commissioning-report/.test(id)) EXPECT[id] = '← Portfolio';
const PUBLIC = new Set(['experience-centre', 'design-system', 'energy-report-preview', 'energy-report-controlled-samples']);
const allowInvalid = process.argv.includes('--allow-invalid');
mkdirSync(path.join(outDir, 'invalid'), { recursive: true });
const stripPersona = (u) => { const x = new URL(u); x.searchParams.delete('as'); return x.toString(); };

const browser = await chromium.launch();
const DEFAULT_TIMEOUT = 20000;
const sessions = new Map(); // `${product}|${persona}` → { ctx, page, signedIn, statuses, errors }
const sessionFor = async (key, width, height) => {
  let s = sessions.get(key);
  if (!s) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: 'light', timezoneId: 'America/Grenada', locale: 'en-GB' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(DEFAULT_TIMEOUT);
    s = { ctx, page, signedIn: false, statuses: [], errors: [], disabled: [] };
    page.on('pageerror', (e) => s.errors.push(e.message));
    // A capability that is deliberately off (e.g. cross-product reporting: 503 capability_disabled) is expected
    // behaviour the screen explains, not a failure of the capture.
    page.on('response', async (r) => {
      const u = r.url(); if (!/:4000\/|\/api\/v1\//.test(u)) return;
      if (r.status() === 503 && /"code":"capability_disabled"/.test(await r.text().catch(() => ''))) { s.disabled.push(u.replace(/^https?:\/\/[^/]+/, '')); return; }
      s.statuses.push(r.status());
    });
    sessions.set(key, s);
  } else await s.page.setViewportSize({ width, height });
  return s;
};
const manifest = { revision, capturedAt: new Date().toISOString(), data: 'synthetic demo data only', host, widths, shots: [] };
try {
  for (const [id, product, persona, url, steps] of screens) {
    if (only && !only.includes(product)) continue;
    if (ids && !ids.includes(id)) continue;
    // C.9.6: the charging journey changes state (a session), so it is captured once, at phone width, and always
    // finished (Stop → receipt) so the next capture starts from the same state.
    const journey = /^driver-(active|complete|receipt|connector)$/.test(id);
    for (const width of journey ? widths.filter((w) => w < 768).slice(0, 1) : widths) {
      const height = width >= 1024 ? 900 : width >= 768 ? 1024 : 844;
      const pub = PUBLIC.has(id) || ['experience', 'website'].includes(product);
      const sess = await sessionFor(pub ? `public|${id}` : `${product}|${persona}`, width, height);
      const { page } = sess;
      sess.statuses.length = 0; sess.errors.length = 0; sess.disabled.length = 0;
      const file = `${id}-${width}.png`;
      try {
        // Sign in once per persona: later captures reuse the tab's session instead of signing in again.
        const target = sess.signedIn ? stripPersona(url) : url;
        await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.addStyleTag({ content: FREEZE }).catch(() => {});
        if (steps) await driverTo(page, steps); else await settle(page, 1800);
        const signOut = page.getByRole('button', { name: 'Sign out' }).first();
        if (!pub && product !== 'driver') await page.locator('button:has-text("Sign out"), [data-testid="data-notice"]:has-text("signed in as")').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        await page.addStyleTag({ content: FREEZE }).catch(() => {});
        // Signed in: a visible "Sign out", or (Operations) the account-menu button / "signed in as" notice.
        const signOutVisible = await signOut.isVisible().catch(() => false)
          || await page.getByRole('button', { name: /account menu for/i }).first().isVisible().catch(() => false)
          || await page.getByTestId('data-notice').filter({ hasText: /signed in as/i }).first().isVisible().catch(() => false);
        if (signOutVisible || product === 'driver') sess.signedIn = true;
        const text = await page.evaluate(() => document.body?.innerText ?? '');
        const driverSignInVisible = product === 'driver' ? await page.getByText('Sign in', { exact: true }).first().isVisible().catch(() => false) : false;
        const verdict = classifyCapture({ id, product: pub ? 'public' : product, text, signOutVisible, driverSignInVisible, apiStatuses: [...sess.statuses], expect: EXPECT[id], pageErrors: [...sess.errors] });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        const rel = verdict.valid ? file : path.join('invalid', file);
        await page.screenshot({ path: path.join(outDir, rel), fullPage: product !== 'driver' });
        manifest.shots.push({ file: rel, id, product, persona, width, url: page.url(), overflow, errors: [...sess.errors], valid: verdict.valid, reasons: verdict.reasons, apiErrors: sess.statuses.filter((x) => x >= 400), disabledCapabilities: [...new Set(sess.disabled)], at: new Date().toISOString() });
        console.log(`${rel}${overflow ? '  OVERFLOW' : ''}${verdict.valid ? '' : `  INVALID: ${verdict.reasons.join('; ')}`}`);
      } catch (e) {
        manifest.shots.push({ id, product, persona, width, url, valid: false, failed: e.message.split('\n')[0] });
        console.log(`${id}-${width} FAILED ${e.message.split('\n')[0]}`);
      } finally {
        if (id === 'driver-active') { await page.getByText('Stop charging', { exact: true }).click().catch(() => {}); await page.waitForTimeout(4000); }
      }
    }
  }
} finally {
  for (const x of sessions.values()) await x.ctx.close().catch(() => {});
  await browser.close();
  // --ids re-captures a subset: merge into an existing manifest instead of replacing it.
  const mf = path.join(outDir, 'manifest.json');
  if (ids && existsSync(mf)) { const old = JSON.parse(readFileSync(mf, 'utf8')); old.shots = old.shots.filter((x) => !ids.includes(x.id)).concat(manifest.shots); old.recapturedAt = manifest.capturedAt; writeFileSync(mf, JSON.stringify(old, null, 2)); }
  else writeFileSync(mf, JSON.stringify(manifest, null, 2));
}
const invalid = manifest.shots.filter((x) => x.valid === false);
console.log(`\n${manifest.shots.length - invalid.length} valid, ${invalid.length} invalid or failed${invalid.length ? ` (see ${path.join(outDir, 'invalid')} and manifest.json)` : ''}`);
if (invalid.length && !allowInvalid) process.exit(1);
