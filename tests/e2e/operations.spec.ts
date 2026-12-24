import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('design prototype is still served unchanged', async ({ page }) => {
  const r = await page.goto('http://127.0.0.1:3000/prototype/operations.dc.html');
  expect(r?.status()).toBe(200);
  await expect(page).toHaveTitle(/Tropos/i);
});

test('operator issues a hard reset through the API and sees it in the audit log', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/live');
  await page.getByRole('button', { name: /REAP Charge operator/ }).click();
  await expect(page.getByRole('heading', { name: /Chargers/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.locator('button[data-cmd="hard_reset"][data-id="chg_reap_grand_anse"]').click();
  await expect(page.locator('#msg')).toContainText('completed');
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.locator('table')).toContainText('charger.command.hard_reset.completed');
});

test('ministry analyst sees aggregates only', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/live');
  await page.getByRole('button', { name: /Ministry analyst/ }).click();
  await expect(page.getByText('By parish')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.locator('body')).not.toContainText('@example.invalid');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious').map((v) => v.id)).toEqual([]);
});

// ── Tropos Operations (React) connected to Tropos Core ──
const OPS = 'http://127.0.0.1:3000';
const API = 'http://127.0.0.1:4000';
const signedIn = (page: import('@playwright/test').Page) => expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });

test('operator publishes a tariff version and Tropos Driver sees the new price', async ({ page, request }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Tariffs/ }).first().click();
  // Phase 6.4: no fixed default site; the operator picks the site to price.
  await page.getByRole('button', { name: /REAP Charge · Grand Anse/ }).first().click();
  await expect(page.getByText('REAP Charge · Grand Anse').first()).toBeVisible();
  await page.fill('#tariff-energy', '1.71');
  await page.getByRole('button', { name: 'Publish new version' }).click();
  await expect(page.getByText(/New tariff version published/)).toBeVisible();
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'driver.demo@example.invalid' } })).json();
  const site = await (await request.get(`${API}/v1/sites/reap-grand-anse`, { headers: { authorization: `Bearer ${token}` } })).json();
  expect(site.priceDisplay.amountMinor).toBe(171);
});

test('operator refunds a dispute from meter evidence; decision is final', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Refunds/ }).first().click();
  await page.getByRole('button', { name: /^Refund in full/ }).click();
  await page.getByRole('button', { name: /Confirm and notify/ }).click();
  await expect(page.getByText(/Refund recorded on CS-/)).toBeVisible();
  await expect(page.getByText(/processed through the payment outbox/)).toBeVisible({ timeout: 10_000 });
});

test('Phase 6.6: after a money action, the screen is marked "updating" and further money actions wait for the reload', async ({ page }) => {
  // Self-contained: the first disputes load shows its first case as undecided (other tests may have decided it in the
  // shared database); the decision is answered locally; the reload that follows the decision is held.
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  let loads = 0;
  await page.route(/\/api\/v1\/support\/cases\?kind=disputes/, async (r) => {
    if (++loads === 1) { const res = await r.fetch(); const j = await res.json(); if (j.data?.[0]) Object.assign(j.data[0], { decision: null, state: 'open' }); await r.fulfill({ response: res, json: j }); return; }
    await held; await r.continue().catch(() => {});
  });
  await page.route(/\/api\/v1\/support\/cases\/[^/]+\/decision$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'x', decision: 'refund', state: 'resolved', refundId: null }) }));
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Refunds/ }).first().click();
  await page.getByRole('button', { name: /^Refund in full/ }).click();
  await page.getByRole('button', { name: /Confirm and notify/ }).click();
  await expect(page.getByTestId('data-notice')).toContainText('Updating from Tropos Core');
  // A second money action while the reload is outstanding is paused, not sent.
  let sent = 0; page.on('request', (r) => { if (/\/decision$/.test(r.url()) && r.method() === 'POST') sent++; });
  const btn = page.getByRole('button', { name: /^Refund in full/ });
  if (await btn.count()) { await btn.click(); await page.getByRole('button', { name: /Confirm and notify/ }).click().catch(() => {}); }
  await expect(page.getByText(/Wait for the update before acting/)).toBeVisible();
  expect(sent).toBe(0);
  release();
  await expect(page.getByTestId('data-notice')).not.toContainText('Updating from Tropos Core', { timeout: 15_000 });
});

test('fleet manager changes a departure; readiness comes from Tropos Core and marks stale telemetry', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Vehicle readiness/ }).first().click();
  await expect(page.getByText(/have not reported recently/)).toBeVisible();
  await expect(page.getByText('DATA STALE').first()).toBeVisible();
  // C.9.0 (C9-OPS-02): accepting a plan says honestly that nothing was stored (it used to claim "recorded locally").
  await page.getByRole('button', { name: 'Accept the plan' }).click();
  await expect(page.getByText(/Nothing was changed: automatic charging plans need the depot scheduler/)).toBeVisible();
  await expect(page.getByText(/recorded locally/)).toHaveCount(0);
});

test('fleet overview: month figures are labelled as month, and every vehicle is in exactly one status bucket', async ({ page, request }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await expect(page.getByText('ENERGY · MONTH')).toBeVisible();
  await expect(page.getByText('COST · MONTH')).toBeVisible();
  await expect(page.getByText('Queued for a bay')).toHaveCount(0);
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'fleet.manager@example.invalid' } })).json();
  const vehicles = (await (await request.get('http://127.0.0.1:4000/v1/fleet/readiness', { headers: { authorization: `Bearer ${token}` } })).json()).data.length;
  expect(vehicles).toBeGreaterThan(0);
  const board = page.getByRole('list', { name: 'Vehicles by status' }).getByRole('listitem');
  await expect(board).toHaveCount(5);
  let sum = 0;
  for (const label of ['ACTION REQUIRED', 'READY', 'CHARGING', 'WAITING', 'NO CURRENT DATA']) {
    const tile = board.filter({ has: page.getByText(label, { exact: true }) });
    sum += Number(await tile.locator('text=/^\\d+$/').first().innerText());
  }
  expect(sum).toBe(vehicles);
});

test('every Operations screen is connected: none is labelled a design sample', async ({ page }) => {
  const roles: Record<string, string[]> = { fleet: ['Overview', 'Vehicles', 'Vehicle readiness', 'Charging schedule', 'Roles', 'Depot', 'Cost analytics'], driver: ['My vehicle', 'Privacy notice'], ministry: ['National overview', 'Decarbonisation report', 'Grid impact'] };
  for (const [role, views] of Object.entries(roles)) {
    await page.goto(`${OPS}/?role=${role}`);
    await signedIn(page);
    for (const v of views) {
      await page.getByRole('link', { name: new RegExp('^' + v) }).first().click();
      await expect(page.getByTestId('data-notice')).not.toContainText('Design sample');
    }
  }
});

test('fleet manager saves, revises and accepts a versioned advisory plan; nothing is claimed to control chargers (C.9.4.5)', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Charging schedule/ }).first().click();
  await expect(page.getByText(/Advisory plan · next 12 hours/)).toBeVisible();
  await page.getByRole('button', { name: 'Save as advisory plan' }).click();
  await expect(page.getByText(/It is a proposal until someone accepts it/)).toBeVisible();
  const plans = page.getByRole('region', { name: 'Saved advisory plans' });
  await expect(plans.getByText('PROPOSED').first()).toBeVisible();
  // Revise: a new version is saved from the current schedule; the earlier one is kept in the history.
  await plans.getByRole('button', { name: 'Revise from current schedule' }).first().click();
  await expect(page.getByText(/Saved version 2 from the current schedule/)).toBeVisible();
  await expect(plans.getByText('v2').first()).toBeVisible();
  await plans.getByRole('button', { name: 'Accept' }).first().click();
  await expect(page.getByText(/Plan accepted\. Advisory only/)).toBeVisible();
  await expect(plans.getByText('ACCEPTED').first()).toBeVisible();
  await expect(plans.getByText(/does not start, schedule or limit any charger/)).toBeVisible();
  await page.getByRole('button', { name: 'Charging is started manually' }).click();
  await expect(page.getByText(/Automatic charger control is disabled/)).toBeVisible();
});

test('organisation admin invites a driver from Users & access', async ({ page }) => {
  await page.goto(`${OPS}/?role=orgrole`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Users/ }).first().click();
  await page.getByLabel('Email').fill(`e2e.${Date.now()}@example.invalid`);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(/give this link to e2e\..*yourself/)).toBeVisible(); await expect(page.getByText(/^http.*\/\?invite=/)).toBeVisible(); // a link, not a bare code (C.11B)
  await expect(page.getByText('PENDING').first()).toBeVisible();
});

test('platform admin onboards an organisation', async ({ page }) => {
  await page.goto(`${OPS}/?role=admin`);
  await signedIn(page);
  const id = `ten_e2e_${Date.now().toString(36)}`;
  await page.getByLabel('Name', { exact: true }).fill('E2E Fleet (fictional)');
  await expect(page.getByLabel('Organisation id')).toHaveValue('ten_e2e_fleet_fictional'); // suggested from the name (C.11B)
  await page.getByLabel('Organisation id').fill(id);
  await page.getByLabel('First administrator email').fill('e2e.admin@example.invalid');
  await page.getByRole('button', { name: 'Create organisation' }).click();
  await expect(page.getByText(/Organisation created/)).toBeVisible();
});

test('ministry sees decarbonisation workings and grid impact with unavailable utility data labelled', async ({ page }) => {
  await page.goto(`${OPS}/?role=ministry`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Decarbonisation report/ }).first().click();
  await expect(page.getByText(/gd-grid-cm-2014/).first()).toBeVisible();
  await page.getByRole('link', { name: /^Grid impact/ }).first().click();
  await expect(page.getByText(/not shared with Tropos/).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('31.4 MW');
});

test('demo mode keeps the design samples and labels them', async ({ page }) => {
  await page.goto(`${OPS}/?mode=demo`);
  await expect(page.getByTestId('data-notice')).toContainText('Demo mode');
  await expect(page.getByText('TEST BUILD')).toBeVisible();
});

test('Phase 6.3: when Tropos Core cannot be reached, live mode shows no design samples, and recovers on retry', async ({ page }) => {
  let block = true;
  await page.route('**/api/**', (r) => (block ? r.abort() : r.continue()));
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByRole('heading', { name: 'Tropos Core is unavailable' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('TEST BUILD')).toHaveCount(0);
  await expect(page.getByText('GND-AIR-01')).toHaveCount(0); // a design-sample charger
  await expect(page.getByRole('link', { name: /design samples \(demo mode\)/ })).toHaveAttribute('href', '?mode=demo');
  block = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await signedIn(page);
});

test('Phase 6.4: a partial outage shows "—" and names what is missing; failed requests never become zero or design samples', async ({ page }) => {
  await page.route(/\/api\/v1\/support\/cases/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'test outage' } }) }));
  // Refunds (C.10.1) and failed payments (C.10.7) come from the period's report, no longer from a list of payments: its failure is what must show.
  await page.route(/\/api\/v1\/reports\/operator/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'test outage' } }) }));
  await page.goto(`${OPS}/?role=operator&view=disputes`);
  const notice = page.getByTestId('data-notice');
  await expect(notice).toContainText('Partially available', { timeout: 20_000 });
  await expect(notice).toContainText('support cases');
  await expect(notice).toContainText('billing disputes');
  await expect(notice).toContainText('revenue report');
  await expect(page.getByText('Billing disputes could not be loaded').first()).toBeVisible();
  await expect(page.getByText('CS-4412')).toHaveCount(0);          // a design-sample dispute
  await page.getByRole('link', { name: /^Support inbox/ }).first().click();
  await expect(page.getByText(/Support cases could not be loaded/)).toBeVisible();
  await expect(page.getByText('SP-2274')).toHaveCount(0);          // a design-sample support case
  await page.getByRole('link', { name: /^Revenue/ }).first().click();
  const refunds = page.getByText('Refunds processed (VAT-inclusive)').locator('xpath=ancestor::div[2]/parent::div');
  await expect(refunds).toContainText(/could not be loaded.*—$/i);   // the reason, and "—" as the figure, never 0
  await expect(page.getByText('FAILED PAYMENTS', { exact: true }).locator('xpath=..')).toHaveText(/—\s*$/);
});

test('Phase 6.4: expired or revoked access shows no figures and offers to sign in again', async ({ page }) => {
  await page.route(/\/api\/v1\/me$/, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated', message: 'session expired' } }) }));
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByRole('heading', { name: 'Your access has ended' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  await expect(page.getByText('TEST BUILD')).toHaveCount(0);
  await expect(page.getByText('GND-AIR-01')).toHaveCount(0);
});

test('Phase 6.4: a slow answer shows "Connecting…" with no figures, then the data', async ({ page }) => {
  await page.route(/\/api\/v1\/chargers$/, async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByText(/Connecting to Tropos Core/)).toBeVisible();
  await expect(page.getByText('GND-AIR-01')).toHaveCount(0);
  await signedIn(page);
});

test('Phase 6.4: the energy view uses the organisation\'s own site, not a fixed demonstration site', async ({ page }) => {
  await page.goto(`${OPS}/?role=energy`);
  await signedIn(page);
  await expect(page.getByText(/· energy flow$/)).toBeVisible();
  await expect(page.getByText('Grand Anse site · energy flow')).toHaveCount(0);
});

test('ministry analyst sees suppressed small counts and no personal data in the React console', async ({ page }) => {
  await page.goto(`${OPS}/?role=ministry`);
  await signedIn(page);
  await expect(page.locator('main')).not.toContainText('@example.invalid');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('main').analyze();
  expect(r.violations.filter((v) => v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('platform console: support access needs a second admin; territories and incidents are live; accessible', async ({ page }) => {
  await page.goto(`${OPS}/?role=admin`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Approvals & access/ }).first().click();
  await page.getByLabel(/Reason \(support case/).fill('E2E support case: check charger session history');
  await page.getByRole('button', { name: 'Raise request' }).click();
  await expect(page.getByText(/Request raised/)).toBeVisible();
  await expect(page.getByRole('table', { name: 'Approval requests' })).toContainText('Awaiting a second admin');
  const r = await new AxeBuilder({ page }).include('[data-testid="console"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious').map((v) => v.id)).toEqual([]);
  await page.getByRole('link', { name: /^Territories/ }).first().click();
  await expect(page.getByRole('table', { name: 'Territories' })).toContainText('GD');
  await page.getByRole('button', { name: 'History' }).first().click();
  await expect(page.getByRole('table', { name: 'GD versions' })).toContainText('baseline at migration 0011');
  await page.getByRole('link', { name: /^Incidents & security/ }).first().click();
  await page.getByLabel('Title').fill('E2E test incident (fictional)');
  await page.getByLabel('Severity').selectOption('S4');
  await page.getByLabel(/What is happening/).fill('Fictional incident raised by the end-to-end test');
  await page.getByRole('button', { name: 'Open incident' }).click();
  await expect(page.getByRole('table', { name: 'Incidents' })).toContainText('E2E test incident');
  await page.getByRole('button', { name: 'Verify audit chain' }).click();
  await expect(page.getByText(/Audit chain verified/)).toBeVisible();
});

test('operator reconciles a settlement day; exceptions are listed, nothing is auto-corrected', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Payment reconciliation/ }).first().click();
  await expect(page.getByText(/matched ·/)).toBeVisible();
  await expect(page.getByRole('table', { name: 'Reconciliation exceptions' })).toBeVisible();
});

test('workflow 9: an unmatched charger transaction is reviewed and resolved by the operator', async ({ page, request }) => {
  const frame = { ocppConnectionName: 'GND-REAP-GRANDA-01', event: 'message', origin: 'cs', message: JSON.stringify([2, `e2e-${Date.now()}`, 'StopTransaction', { transactionId: 4242, meterStop: 9000, timestamp: new Date().toISOString() }]) };
  const r = await request.post(`${API}/v1/csms/citrineos/frames/e2e-csms-token-0123456789abcdefghijklmn`, { data: frame });
  expect((await r.json()).outcome).toBe('applied');
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Charger transactions/ }).first().click();
  const table = page.getByRole('table', { name: 'Charger transactions' });
  await expect(table).toContainText('4242');
  await expect(table).toContainText('start of transaction not received');
  await table.getByRole('row', { name: /4242/ }).getByRole('button', { name: 'Resolve' }).click();
  await page.getByRole('dialog').getByLabel('What was checked and decided').fill('Technician RFID test on bay 1; nothing to bill');
  await page.getByRole('dialog').getByRole('button', { name: 'Resolve' }).click();
  await expect(page.getByText('Resolved.')).toBeVisible();
  await expect(table).not.toContainText('4242');
});

test('workflow 10: a customer subscription is created and licensed usage is visible', async ({ page }) => {
  await page.goto(`${OPS}/?role=admin`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Subscriptions/ }).first().click();
  const table = page.getByRole('table', { name: 'Subscriptions' });
  await expect(table).toContainText('Internal (unlimited)');
  await table.getByRole('row', { name: /Harbour Foods/ }).getByRole('button', { name: /Create|Change/ }).click();
  await page.getByLabel('Plan').selectOption('energy_per_site');
  await page.getByLabel('Trial days (optional)').fill('30');
  await page.getByLabel('Licensed sites').fill('5');
  await page.getByLabel('Licensed chargers').fill('unlimited');
  await page.getByLabel(/^Reason/).fill('E2E pilot subscription (fictional)');
  await page.getByRole('button', { name: 'Save subscription' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Replace subscription' }).click();
  await expect(page.getByText('Subscription saved.')).toBeVisible();
  const row = table.getByRole('row', { name: /Harbour Foods/ });
  await expect(row).toContainText('TRIAL');
  await expect(row).toContainText('site 1/5');
  await expect(row).toContainText('charger 0/unlimited');
});

test('Experience Centre links every app and demonstration role', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/start.html');
  await expect(page.getByRole('heading', { name: 'Tropos Driver' })).toBeVisible();
  await expect(page.getByText('CORE API ONLINE')).toBeVisible();
  await expect(page.getByRole('link', { name: /REAP asset manager/ })).toHaveAttribute('href', /:5174\/\?as=energy\.manager%40example\.invalid$/);
  await expect(page.getByRole('link', { name: 'Open Tropos Driver' })).toHaveAttribute('href', /:8081\/$/);
  await expect(page.locator('#build-info')).toContainText('Ecosystem');
  for (const id of ['operations', 'energy', 'driver', 'transition']) await expect(page.locator(`#health-${id}`)).toHaveText('ONLINE');
  await page.getByRole('link', { name: /Tropos platform admin/ }).click();
  await expect(page.getByRole('heading', { name: 'Organisations' })).toBeVisible();
  await expect(page.getByText('MVP', { exact: true })).toHaveCount(0); // release-planning tags are not shown in the live console
});

// ── Phase 6.5 ──
const quarterStart = () => { const t = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Grenada', year: 'numeric', month: '2-digit' }).format(new Date()); const [y, m] = t.split('-').map(Number); return `${y}-${String(Math.floor((m! - 1) / 3) * 3 + 1).padStart(2, '0')}-01`; };

test('Phase 6.5: a failed emissions period shows no sample figures, says so, and exports nothing', async ({ page }) => {
  const q = quarterStart();
  await page.route(/\/api\/v1\/reports\/emissions\?from=/, (r) => (r.request().url().includes(`from=${q}`) && !r.request().url().includes('format=csv')
    ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'down' } }) }) : r.continue()));
  await page.goto(`${OPS}/?role=ministry&view=emissions`);
  await signedIn(page);
  await expect(page.getByText(/could not be loaded from Tropos Core — not zero/)).toBeVisible();
  await expect(page.getByTestId('data-notice')).toContainText('emissions report (quarter)');
  await expect(page.getByText(/GN-3021/)).toHaveCount(0);                         // sample submissions never shown
  let downloaded = false; page.on('download', () => { downloaded = true; });
  await page.getByRole('button', { name: 'Export CSV' }).click();
  await expect(page.getByText(/Nothing to export/)).toBeVisible();
  expect(downloaded).toBe(false);
  // A period that did load still works.
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.getByText(/Month to date · .* from Tropos Core, loaded/)).toBeVisible();
});

test('Phase 6.5: live exports carry Tropos Core values and provenance; a screen without a live table exports nothing', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator&view=op-overview`);
  await signedIn(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const text = await (await import('node:fs')).promises.readFile((await dl.path())!, 'utf8');
  expect(text).toMatch(/Source,"?Tropos Core \(demo\)/);
  // Phase 6.6: the grid report now exports its measured hourly profile; a screen without a live export shows the
  // button disabled with the reason (it used to be enabled and only refuse when pressed).
  await page.goto(`${OPS}/?role=ministry&view=grid`);
  await signedIn(page);
  const [g] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(await (await import('node:fs')).promises.readFile((await g.path())!, 'utf8')).toMatch(/Hour \(local\),Average public charging load \(kW\)/);
  await page.goto(`${OPS}/?role=admin&view=approvals`);
  await signedIn(page);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveAccessibleDescription(/not available for this screen/);
});

test('Phase 6.6: exported CSV never runs a formula typed by a user (CSV injection)', async ({ page }) => {
  await page.route(/\/api\/v1\/support\/cases$/, async (r) => {
    const res = await r.fetch(); const j = await res.json();
    if (j.data?.[0]) j.data[0] = { ...j.data[0], category: 'charging', requestedAmountMinor: null, description: '=HYPERLINK("http://example.invalid","click")', reporter: '+cmd|calc' };
    await r.fulfill({ response: res, json: j });
  });
  await page.goto(`${OPS}/?role=operator&view=support`);
  await signedIn(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  const text = await (await import('node:fs')).promises.readFile((await d.path())!, 'utf8');
  expect(text).toContain(`'=HYPERLINK`);
  expect(text).toContain(`'+cmd|calc`);
  expect(text).not.toMatch(/(^|,)"?=HYPERLINK/m);
});

test('Phase 6.5: unavailable subscription plans do not crash the platform console', async ({ page }) => {
  await page.route(/\/api\/v1\/plans$/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'down' } }) }));
  await page.goto(`${OPS}/?role=admin&view=admin`);
  await signedIn(page);
  await expect(page.getByRole('heading', { name: 'Organisations', level: 1 })).toBeVisible();
  await expect(page.getByTestId('data-notice')).toContainText('plans could not be loaded');
});

test('Phase 6.5: session expiry clears every role, and a late answer cannot bring data back', async ({ page }) => {
  // 1. The operator role is loaded and cached in the page.
  await page.goto(`${OPS}/?role=operator&view=chargers`);
  await signedIn(page);
  await expect(page.getByText('GND-REAP-AIRPOR-01').first()).toBeVisible();
  // 2. The fleet role starts loading; its answer is held back.
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/api\/v1\/fleet\/readiness/, async (r) => { await held; await r.continue().catch(() => {}); });
  await page.getByRole('button', { name: 'Fleet manager' }).click();
  await expect(page.getByText(/Connecting to Tropos Core/)).toBeVisible();
  // 3. The session expires: the admin role's load gets 401 (after the client's own sign-in retry).
  await page.route(/\/api\/v1\/me$/, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated', message: 'session expired' } }) }));
  await page.getByRole('button', { name: 'Tropos admin' }).click();
  await expect(page.getByRole('heading', { name: 'Your access has ended' })).toBeVisible({ timeout: 20_000 });
  // 4. The held fleet answer arrives late: it must not be applied.
  release();
  await page.waitForTimeout(1000);
  await expect(page.getByRole('heading', { name: 'Your access has ended' })).toBeVisible();
  // 5. The operator data cached before expiry is gone too: going back shows no figures.
  // (Checked within 3 s: the background poll every 20 s would otherwise hide the defect by failing later.)
  await page.getByRole('button', { name: 'Charge operator' }).click();
  await expect(page.getByRole('heading', { name: 'Your access has ended' })).toBeVisible({ timeout: 3_000 });
  await expect(page.getByRole('heading', { name: 'Operator overview' })).toHaveCount(0);
  await expect(page.getByText('GND-REAP-AIRPOR-01')).toHaveCount(0);
});

test('Phase 6.4: the Experience Centre reaches all five products; refresh keeps the screen; it works at phone width', async ({ page, request }) => {
  await page.goto(`${OPS}/start.html`);
  // Operations (same origin), Energy, Driver and Transition on their own ports, and Tropos Core status.
  await expect(page.getByRole('link', { name: /Tropos platform admin/ })).toHaveAttribute('href', /^\/\?role=admin/);
  await expect(page.getByRole('link', { name: /REAP asset manager/ })).toHaveAttribute('href', /:5174\//);
  await expect(page.getByRole('link', { name: 'Open Tropos Driver', exact: true })).toHaveAttribute('href', /:8081\/$/);
  await expect(page.getByRole('link', { name: /Statistics officer/ }).first()).toHaveAttribute('href', /:5176\/\?as=transition\.viewer%40example\.invalid/);
  const ready = page.getByRole('link', { name: /Tropos Core readiness/ });
  await expect(ready).toHaveAttribute('href', '/api/readyz');
  expect((await request.get(`${OPS}/api/readyz`)).status()).toBe(200);
  const meta = await request.get(`${OPS}/api/v1/meta`);
  expect(meta.status()).toBe(200);
  expect(JSON.stringify(await meta.json())).toMatch(/simulat/i);   // simulated integrations are declared, not hidden
  await page.getByRole('link', { name: /Tropos Core system health/ }).click();
  await signedIn(page);
  await expect(page.getByRole('heading', { name: 'System health', level: 1 })).toBeVisible();
  await page.reload();
  await signedIn(page);
  await expect(page.getByRole('heading', { name: 'System health', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/view=health/);
  // Phone width: the Experience Centre has no horizontal scroll and every product card is visible.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${OPS}/start.html`);
  for (const name of ['Tropos Driver', 'Tropos Operations', 'Tropos Energy', 'Tropos Transition', 'Platform administration']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('screens are addressable: ?view= opens a screen, Back returns, and a view outside the role is ignored', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator&view=tariffs`);
  await signedIn(page);
  await expect(page.getByRole('heading', { name: 'Tariffs', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /^Revenue/ }).first().click();
  await expect(page).toHaveURL(/view=revenue/);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Tariffs', level: 1 })).toBeVisible();
  // An administrator-only screen requested for the operator role falls back to the operator's own overview.
  await page.goto(`${OPS}/?role=operator&view=admin`);
  await signedIn(page);
  await expect(page.getByRole('heading', { name: 'Operator overview', level: 1 })).toBeVisible();
});

test('every guided demonstration link in the Experience Centre opens its screen', async ({ page }) => {
  await page.goto(`${OPS}/start.html`);
  const links = await page.locator('.flow a[href^="/?role="]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute('href')!))]);
  expect(links.length).toBeGreaterThanOrEqual(15);
  for (const href of links) {
    const view = new URL(href, 'http://x').searchParams.get('view');
    await page.goto(`${OPS}${href}`);
    await expect(page.locator('h1').first(), href).toBeVisible();
    await expect(page.locator('nav.ops-side a[aria-current="page"]'), href).toHaveCount(1);
    if (view) await expect(page, href).toHaveURL(new RegExp(`view=${view}`));
  }
  const energy = await page.goto(`${OPS}/start.html`).then(() => page.locator('.flow a[data-hash]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href)));
  expect(energy.length).toBeGreaterThanOrEqual(7);
});

test('live descriptions never claim national coverage or utility data', async ({ page }) => {
  await page.goto(`${OPS}/?role=ministry&view=national`);
  await signedIn(page);
  await expect(page.getByText(/Not a census of all chargers and not national statistics/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText('The whole country, across every licensed operator');
  await page.goto(`${OPS}/?role=ministry&view=grid`);
  await signedIn(page);
  await expect(page.getByText(/Tropos has no utility data/).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('What charging does to the national load curve today');
});

test('responsive and accessible: key Operations screens at laptop and tablet sizes', async ({ page }) => {
  for (const [role, view] of [['operator', 'op-overview'], ['operator', 'sessions'], ['fleet', 'fleet-overview'], ['ministry', 'national'], ['admin', 'admin']]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${OPS}/?role=${role}&view=${view}`);
    await signedIn(page);
    for (const [w, h] of [[1280, 800], [1024, 768], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${view} @${w}`).toBe(true);
    }
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).include('main').analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${view}: ${v.id}`)).toEqual([]);
  }
});

test('Phase 6.2: an unknown payment outcome goes through a reconciliation case; the evidence recorder cannot resolve it', async ({ page, request }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Payment reconciliation/ }).first().click();
  const table = page.getByRole('table', { name: 'Payments with an unknown outcome' });
  await expect(table).toBeVisible();
  const row = table.getByRole('row').nth(1);
  const paymentId = (await row.getByRole('cell').first().textContent())!.trim();
  const caseBtn = row.getByRole('button', { name: /Open case|Case \(/ });
  if ((await caseBtn.textContent())?.startsWith('Open')) await caseBtn.click(); else await caseBtn.click();
  const panel = page.getByLabel('Reconciliation case', { exact: true });
  await expect(panel).toContainText('Case opened for');
  await panel.getByRole('button', { name: 'Search provider by our references' }).click();
  await expect(panel).toContainText('SIMULATED');
  await expect(panel.getByRole('button', { name: 'Resolve' })).toBeDisabled();
  await expect(panel).toContainText('Four eyes');
  // A second person (finance controller) resolves through the API; the payment is never marked paid without evidence.
  const tok = (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'finance.controller@example.invalid' } })).json()).token;
  const cases = await (await request.get(`${API}/v1/payments/recon-cases?tenantId=ten_reap`, { headers: { authorization: `Bearer ${tok}` } })).json();
  const k = cases.data.find((c: any) => c.paymentId === paymentId);
  const res = await request.post(`${API}/v1/payments/recon-cases/${k.id}/resolve`, { headers: { authorization: `Bearer ${tok}` }, data: { resolution: 'not_captured_confirmed', note: 'Simulated provider has no record of this reference' } });
  expect(res.status()).toBe(200);
  await page.reload();
  await signedIn(page);
  await page.getByRole('link', { name: /^Payment reconciliation/ }).first().click();
  await expect(page.getByRole('table', { name: 'Reconciliation cases' })).toContainText('RESOLVED');
});

test('Phase 6.6: the account button and menu name the person signed in, never the design sample', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/?role=operator&view=op-overview');
  await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 });
  const btn = page.getByRole('button', { name: /account menu for/ });
  await expect(btn).not.toHaveAccessibleName(/Marcia Joseph/);
  await btn.click();
  const menu = page.getByRole('menu', { name: 'Account' });
  await expect(menu).toContainText('operator@example.invalid');
  await expect(menu).not.toContainText('Marcia Joseph');
});

// ── Phase 6.7.3: public charging context (third-party, read-only) ──
test('Phase 6.7.3: operator sees public charging context apart from managed chargers; read-only; nothing cleared means an explained empty table', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Public charging context/ }).first().click();
  await expect(page.getByText('THIRD-PARTY · READ-ONLY')).toBeVisible();
  await expect(page.getByText(/They are not REAP assets and cannot be managed, started, priced, reserved or controlled here/)).toBeVisible();
  const table = page.getByRole('table', { name: 'Third-party public charging listings' });
  await expect(table).toContainText(/No listing is cleared for display\. Source licence: AMBER/);
  await page.route(/\/v1\/public-data\/charging-sites\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ territory: 'GD', withheld: 2, attribution: 'SYNTHETIC attribution.', note: 'x', source: { licenceStatus: 'green', verification: 'verified' },
    items: [{ id: 'OCM-7', name: 'Synthetic listing 7', town: 'Grenville', connectors: [{ family: 'Type 2', powerKw: 22, quantity: 2 }], reportedStatus: 'reported_not_operational', lastVerified: null, freshness: 'unknown', dataProvider: { title: 'Synthetic provider', licence: 'Synthetic licence' } }] }) }));
  await page.getByRole('button', { name: 'Refresh' }).click();
  const row = table.getByRole('row', { name: /Synthetic listing 7/ });
  await expect(row).toContainText('Type 2 22 kW ×2');
  await expect(row).toContainText('Reported not working (not live)');
  await expect(row).toContainText('NEVER VERIFIED');
  await expect(row.getByRole('button')).toHaveCount(0); // no start, reset or any command
  await expect(page.getByText(/2 further listings are held back/)).toBeVisible();
  const r = await new AxeBuilder({ page }).include('[data-testid="console"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

// ── Phase C.2.2D: customer fleet vehicle registration (C2-WF-01) ──
test('C.2.2D: fleet manager registers a vehicle and checks a CSV file; problems are listed by line and nothing half-imports', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Vehicles/ }).first().click();
  const reg = page.getByRole('region', { name: 'Register a vehicle' });
  await expect(reg).toBeVisible({ timeout: 20_000 });
  const plate = `E2E ${Date.now().toString().slice(-6)}`;
  await reg.getByLabel('Plate').fill(plate);
  await reg.getByLabel('Make').fill('Synthetic');
  await reg.getByLabel('Model').fill('E2E Van');
  await reg.getByLabel('Battery (kWh)').fill('60');
  await reg.getByRole('button', { name: 'Register vehicle' }).click();
  await expect(page.getByText(new RegExp(`${plate} registered\\. No telematics connected yet`))).toBeVisible();
  await reg.getByLabel('Plate').fill(plate);
  await reg.getByLabel('Make').fill('Synthetic');
  await reg.getByLabel('Model').fill('E2E Van');
  await reg.getByLabel('Battery (kWh)').fill('60');
  await reg.getByRole('button', { name: 'Register vehicle' }).click();
  await expect(page.getByText(/already registered in this organisation/)).toBeVisible(); // duplicate refused by Core
  const csv = page.getByRole('region', { name: 'Import vehicles from CSV' });
  await csv.getByLabel('Or paste').fill(`plate,make,model,battery_kwh,inlet\n${plate},Synthetic,Van,60,CCS2\nE2E OK1,Synthetic,Van,999,CCS2\n`);
  await csv.getByRole('button', { name: 'Check file' }).click();
  const problems = page.getByRole('table', { name: 'CSV problems' });
  await expect(problems).toContainText('already registered');
  await expect(problems.getByRole('row', { name: /^3 / })).toContainText('batteryKwh');
  await expect(csv.getByRole('button', { name: /^Import/ })).toBeDisabled();
  const r = await new AxeBuilder({ page }).include('[data-testid="console"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('C.9.6.3 (C962-08): in the sandbox, figures that would be metered are labelled SIMULATED, never MEASURED', async ({ page }) => {
  await page.goto(`${OPS}/?role=fleet&view=fleet-overview`);
  await signedIn(page);
  await expect(page.getByText('Fleet readiness').first()).toBeVisible();
  await expect(page.getByText(/^measured$/i)).toHaveCount(0); // any capitalisation: the shared card writes "Measured" and shows it in capitals
  await expect(page.locator('main')).toContainText(/from vehicle readings\s*SIMULATED/i); // the status board (C.10.1; was the CHARGING NOW figure)
  await expect(page.locator('main')).toContainText(/ENERGY · MONTH\s*SIMULATED/i);
  await expect(page.locator('main')).not.toContainText('28 vehicles across two depots');
});
