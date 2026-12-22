// C.10.3A: five improvements for five people, on the real screens. Synthetic data only; no equipment is involved.
import { test, expect, devices, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ENERGY = 'http://127.0.0.1:5174', FIELD = 'http://127.0.0.1:5177', API = 'http://127.0.0.1:4000', SITE = 'esite_harbour_cold';
const at = (who: string, hash: string) => `${ENERGY}/?as=${encodeURIComponent(`${who}@example.invalid`)}${hash}`;
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`);
async function call(request: APIRequestContext, email: string, method: 'GET' | 'POST', path: string, data?: unknown) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: `${email}@example.invalid` } })).json();
  const r = await request.fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  const body = await r.json().catch(() => null);
  expect(r.ok(), `${method} ${path}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}
/** The site as Tropos Core returns it, with the work orders and alarms of this test (other journeys add their own). */
const siteWith = (page: Page, workOrders: object[]) => page.route((u) => u.pathname === `/api/v1/energy/sites/${SITE}`, async (route) => {
  const r = await route.fetch(), body = await r.json();
  await route.fulfill({ response: r, json: { ...body, openAlarms: 0, alarms: [], workOrders } });
});
const job = (id: string, state: string, dueOn: string | null = null) => ({ id, kind: 'corrective', title: `SYNTHETIC ${id}`, state, dueOn, alarmId: null, deviceId: null, findings: null, completedAt: null, customerAck: null });
const answer = (page: Page, q: string) => page.locator('dl > div').filter({ hasText: q });

test('customer: a finished job that waits for confirmation is the answer to "What should I do?"', async ({ page }) => {
  await siteWith(page, [job('wo_done', 'done'), job('wo_open', 'open')]);
  await page.goto(at('facilities', `#/site/${SITE}/overview`));
  const what = answer(page, 'What should I do?');
  await expect(what).toContainText('Confirm finished work');
  await expect(what).toContainText('1 finished job waits for you to confirm or dispute');
  await what.getByRole('link', { name: 'Open' }).click();
  await expect(page.getByRole('button', { name: 'Confirm work done' })).toBeVisible(); // the answer leads to where it is done
});

test('asset manager: overdue and open work are named; with none, no action is needed', async ({ page }) => {
  await siteWith(page, [job('wo_late', 'open', '2020-01-01'), job('wo_open', 'scheduled')]);
  await page.goto(at('energy.manager', `#/site/${SITE}/overview`));
  await expect(answer(page, 'What should I do?')).toContainText('See to overdue work');
  await page.unrouteAll({ behavior: 'wait' });
  await siteWith(page, []);
  await page.reload();
  await expect(answer(page, 'What should I do?')).toContainText('No alarms, data gaps, low output or open work');
});

test('asset manager: a site shows the same period and the same generation in the portfolio and on its own page', async ({ page }) => {
  const listed = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/energy/sites' && r.ok());
  await page.goto(at('energy.manager', '#/'));
  const inPortfolio = (await (await listed).json()).data.find((s: { id: string }) => s.id === SITE);
  const days = /\((\d+ \w+(?: \d{4})? to \d+ \w+ \d{4})\)/.exec((await page.getByText(/^Last 30 days \(/).textContent())!)![1]!;
  const opened = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/energy/sites/${SITE}` && r.ok());
  await page.getByRole('link', { name: 'Harbour Foods — cold store PV' }).first().click();
  const own = await (await opened).json();
  expect(own.period).toEqual(inPortfolio.period);
  expect(own.generationKwh).toBe(inPortfolio.generationKwh);
  expect(Math.round((Date.parse(own.period.to) - Date.parse(own.period.from)) / 86_400_000)).toBe(30);
  await expect(page.getByText(`Answers from the data of ${days};`)).toBeVisible();
});

test('energy engineer: a gateway out of contact is not shown as if its equipment answered now', async ({ page, request }) => {
  const g = await call(request, 'energy.manager', 'POST', '/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: SITE, name: `SYNTHETIC facts ${Date.now()}` });
  const id = g.gateway.id as string, ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  let state: 'online' | 'offline' = 'online', reading = 2;
  const facts = () => ({ status: 'active', connectivity: state, lastSeenAt: ago(state === 'online' ? 0 : 200), lastHealth: { queueDepth: 3, oldestUnacknowledgedAt: null },
    healthReport: { acceptedAt: ago(state === 'online' ? 0 : 200), refusedAt: null, refusedReason: null } });
  await page.route((u) => u.pathname === '/api/v1/edge/gateways', async (route) => { const r = await route.fetch(), b = await r.json(); await route.fulfill({ response: r, json: { ...b, data: b.data.map((x: { id: string }) => (x.id === id ? { ...x, ...facts() } : x)) } }); });
  await page.route((u) => u.pathname === `/api/v1/edge/gateways/${id}`, async (route) => { const r = await route.fetch(), b = await r.json(); await route.fulfill({ response: r, json: { ...b, gateway: { ...b.gateway, ...facts() },
    mappings: [{ id: 'm1', deviceId: 'edev_harbour_inv1', device: 'inverter SYNTHETIC', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 502, unitId: 1, communication: { ok: true, at: ago(reading), error: null }, lastObservedAt: ago(reading), lastGoodAt: ago(reading) }] } }); });
  await page.route((u) => u.pathname === '/api/v1/edge/observations', (route) => route.fulfill({ json: { data: [{ deviceId: 'edev_harbour_inv1', parameter: 'ac_active_power', value: 41.2, unit: 'kW', quality: 'good', observedAt: ago(reading), stale: false }], counters: [], basis: 'SYNTHETIC' } }));
  await page.goto(at('energy.manager', '#/edge'));
  await page.getByRole('row').filter({ hasText: g.gateway.name }).getByRole('button', { name: 'Details' }).click();
  const eq = page.getByRole('row').filter({ hasText: 'synthetic.inverter@1' });
  await expect(eq).toContainText('Answered last poll'); await expect(eq).toContainText('Current'); await expect(eq).toContainText('A simulator, not real equipment');
  await expect(eq).not.toContainText('not the present output');

  // In contact, but the last reading is an hour old: contact is fine, the value is not present.
  reading = 60; await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(eq).toContainText('Out of date'); await expect(eq).toContainText('not the present output'); await expect(eq).toContainText('Answered last poll');

  // Out of contact: the open panel follows the list, and nothing about the equipment is stated as present.
  state = 'offline'; reading = 5; await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByText(/^No contact with the gateway since /)).toBeVisible();
  await expect(page.getByText(/That storage is limited: in a long outage the oldest readings are lost/)).toBeVisible();
  await expect(eq).toContainText('Not known now'); await expect(eq).toContainText('Answered at the last contact');
  await expect(eq).not.toContainText('Answered last poll');
  await expect(eq).toContainText('Last known'); await expect(eq).not.toContainText('Current'); await expect(eq).toContainText('not the present output');
  await expect(page.getByText('nothing waiting · at the last contact')).toBeVisible();
  expect(await serious(page)).toEqual([]);
});

test.describe('field technician', () => {
  const { defaultBrowserType: _browser, ...phone } = devices['Pixel 7'];
  test.use(phone);
  test('what is typed and not recorded is named before the visit is submitted; a clean visit is submitted at once', async ({ page, request }) => {
    const now = Date.now(), title = `SYNTHETIC check before submitting ${now}`;
    const d = await call(request, 'service.manager', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities: ['corrective_maintenance'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(), reference: 'SYNTHETIC C.10.3A' });
    await call(request, 'facilities', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
    const wo = await call(request, 'energy.manager', 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title });
    const v = await call(request, 'service.manager', 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
    const state = async () => (await call(request, 'facilities', 'GET', `/v1/field/visits/${v.id}`)).visit.state;
    await page.goto(`${FIELD}/?as=field.technician%40example.invalid#/visit/${v.id}`);
    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page.getByText(/^Offline copy until/)).toBeVisible();
    await page.getByRole('button', { name: 'Start visit' }).click();
    await expect.poll(state).toBe('in_progress');
    const submit = page.getByRole('button', { name: 'Submit for review' }), ask = page.getByRole('alert').filter({ hasText: 'Before you submit' });

    await submit.click();
    await expect(ask).toContainText('Nothing has been recorded on this visit.');
    await expect(ask.getByRole('button', { name: 'Go back to the visit' })).toBeInViewport(); // it comes to the person, not the other way round
    await ask.getByRole('button', { name: 'Go back to the visit' }).click();
    await expect(ask).toHaveCount(0);

    await page.getByLabel('What you observed').fill('SYNTHETIC burnt connector on string 4');
    await submit.click();
    await expect(ask).toContainText('An observation is typed but not recorded: “SYNTHETIC burnt connector on string 4”');
    expect(await serious(page)).toEqual([]);
    expect(await state()).toBe('in_progress');
    await ask.getByRole('button', { name: 'Go back to the visit' }).click();
    // A slow connection: the record has been sent, and the visit has not been read again yet. It must not be called empty.
    await page.route((u) => u.pathname === `/api/v1/field/visits/${v.id}`, async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => { /* the page moved on */ }); });
    await page.getByRole('button', { name: 'Record observation' }).click(); // the text is still there
    await expect(page.getByLabel('What you observed')).toHaveValue('');
    await expect(page.getByText('All changes sent.')).toBeVisible();
    await submit.click();
    await expect(ask).toHaveCount(0);
    await expect.poll(state).toBe('submitted'); // nothing left to ask
    expect((await call(request, 'facilities', 'GET', `/v1/field/visits/${v.id}`)).observations.map((o: { text: string }) => o.text)).toEqual(['SYNTHETIC burnt connector on string 4']);
  });
  test('opening the app says nothing when there is nothing to say', async ({ page }) => {
    const first = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/field/visits' && r.ok());
    await page.goto(`${FIELD}/?as=field.technician%40example.invalid`);
    await first;
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible();
    await expect(page.getByText('Nothing to send.')).toHaveCount(0);
    await page.getByRole('link', { name: 'Sync' }).click();
    await expect(page.getByRole('button', { name: 'Send now' })).toBeDisabled(); // the same fact, where it is looked for
  });
});
