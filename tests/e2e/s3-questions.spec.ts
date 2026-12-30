// Stage 3 (docs/120): one question for each product, in the real applications. A useful answer, an honest "not known", and who does not get to ask. All
// data is synthetic. Pictures go to generated-artifacts/s3/, which Git ignores.
import AxeBuilder from '@axe-core/playwright';
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const API = 'http://127.0.0.1:4000', ENERGY = 'http://127.0.0.1:5174', OPERATIONS = 'http://127.0.0.1:3000', TRANSITION = 'http://127.0.0.1:5176', DRIVER = 'http://127.0.0.1:8081';
const CSMS = `${API}/v1/csms/citrineos/frames/e2e-csms-token-0123456789abcdefghijklmn`;
const SHOTS = path.join(process.cwd(), 'generated-artifacts', 's3'); mkdirSync(SHOTS, { recursive: true });
const token = async (request: APIRequestContext, who: string) => (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: `${who}@example.invalid` } })).json()).token as string;
const call = async (request: APIRequestContext, who: string, method: 'GET' | 'POST', p: string, data?: unknown) => { const headers = { authorization: `Bearer ${await token(request, who)}` }; return method === 'GET' ? request.get(`${API}${p}`, { headers }) : request.post(`${API}${p}`, { headers, data }); };
const clean = async (page: Page, what: string) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze(); expect(r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => `${v.id}: ${v.nodes[0]?.target}`), what).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what}: sideways scroll`).toBeLessThanOrEqual(0);
};
const shot = async (box: Locator, name: string) => { await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('Edge: a gateway that was never in contact is said to be that, and not a plant without output', async ({ page, request }) => {
  const name = `SYNTHETIC s3 gateway ${Date.now()}`, g = await (await call(request, 'energy.manager', 'POST', '/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name })).json();
  await page.goto(`${ENERGY}/?as=energy.manager@example.invalid#/edge`); await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Details' }).click();
  const box = page.getByRole('region', { name: 'Ask about this gateway' }); await box.getByRole('button', { name: 'When did this gateway last deliver data?' }).click();
  await expect(box).toContainText('This gateway has never been in contact. It has not been approved yet, so it cannot deliver anything.'); await expect(box).toContainText('Tropos has never accepted a reading from it.'); await expect(box).toContainText('What is not known'); await expect(box).toContainText('All that Tropos can say about this. No assistant was involved.');
  await shot(box, 'edge'); await clean(page, 'Edge'); const ref = `/v1/intelligence/evidence/edge.gateway:${g.gateway.id}`; expect((await call(request, 'operator', 'GET', ref)).status()).toBe(404);
});

test('Operations: an outage that a charger reports, by keyboard alone; another operator is refused', async ({ page, request }) => {
  // The charger reports the fault here: another test resets this charger, and the case must not depend on what that leaves behind.
  const says = (status: 'Faulted' | 'Available', errorCode: string) => ({ ocppConnectionName: 'GND-REAP-GRANDA-01', event: 'message', origin: 'cs', message: JSON.stringify([2, `s3-${status}-${Date.now()}`, 'StatusNotification', { connectorId: 2, errorCode, status, timestamp: new Date().toISOString(), vendorErrorCode: 'S3' }]) });
  expect((await (await request.post(CSMS, { data: says('Faulted', 'GroundFailure') })).json()).outcome).toBe('applied');
  await page.goto(`${OPERATIONS}/?role=operator&view=chargers`);
  const box = page.getByRole('region', { name: 'Which chargers need a look?' }), first = box.getByRole('button', { name: 'Which chargers need investigation?' }); await first.focus(); await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('aria-pressed', 'true'); await expect(box).toContainText(/\d+ chargers of this network are in operation/); await expect(box).toContainText('That is evidence of an outage: the charger says so itself.'); await expect(box).toContainText('GND-REAP-GRANDA-01');
  await shot(box, 'operations'); await clean(page, 'Operations'); await page.setViewportSize({ width: 390, height: 844 }); await expect(box).toBeVisible(); await clean(page, 'Operations on a telephone'); await shot(box, 'operations-390');
  expect((await call(request, 'operator.green', 'GET', '/v1/intelligence/evidence/operations.chargers:ten_reap')).status()).toBe(404); expect((await call(request, 'operator.green', 'GET', '/v1/intelligence/evidence/operations.chargers:ten_green')).status()).toBe(200);
  await request.post(CSMS, { data: says('Available', 'NoError') });
});

test('Core: what needs attention, for a platform administrator only', async ({ page, request }) => {
  await page.goto(`${OPERATIONS}/?role=admin&view=health`);
  const box = page.getByRole('region', { name: 'Is everything running?' }); await box.getByRole('button', { name: 'When did each of them last succeed?' }).click(); await expect(box).toContainText(/last succeeded on|no success is recorded/); await expect(box).toContainText('No organisation is named'); expect(await box.innerText()).not.toMatch(/ten_|esite_|Harbour|REAP/);
  await shot(box, 'core'); await clean(page, 'Core'); expect((await call(request, 'org.admin', 'GET', '/v1/intelligence/evidence/core.work:platform')).status()).toBe(404);
});

test('Transition: which years can be compared, and what a viewer is not told', async ({ page, request }) => {
  await page.goto(`${TRANSITION}/?as=transition.viewer@example.invalid#/quality/GD`); const box = page.getByRole('region', { name: 'What is incomplete, and what can be compared?' });
  await box.getByRole('button', { name: 'Which years can be compared?' }).click(); await expect(box).toContainText('For the renewable share of generation, 2024 and 2025 can be compared with each other'); await expect(box).toContainText(/cannot be compared: the renewable share of generation is not known on complete coverage/);
  await box.getByRole('button', { name: 'Which periods or submissions are incomplete?' }).click(); await expect(box).toContainText('Your role does not show whether another agency has submitted it.'); await expect(box).not.toContainText('not submitted'); await shot(box, 'transition'); await clean(page, 'Transition');
  expect((await call(request, 'transition.barbados', 'GET', '/v1/intelligence/evidence/transition.periods:GD')).status()).toBe(404);
});

test('Driver: what explains an own session, on a telephone; nobody else may ask', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(DRIVER); await page.getByText('Sign in', { exact: true }).click(); await page.getByText(/^Continue/).click(); await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
  await page.getByText('History', { exact: true }).last().click(); await page.getByRole('button', { name: /kWh/ }).first().click();
  // Until its fade of 0.3 s is over, the sheet has aria-modal and no role yet (react-native-web, Modal); what counts is the sheet that is open.
  await expect(page.getByRole('dialog')).toBeVisible();
  const q = page.getByRole('button', { name: 'What explains this session?' }); await q.scrollIntoViewIfNeeded(); await q.click(); const answer = page.getByText(/^You charged from |^The session /).first(); await expect(answer).toBeVisible();
  await expect(page.getByText(/The meter of the charger counted [\d.]+ kWh|How much energy went into the car is not known/)).toBeVisible(); await expect(page.getByText(/^Not known: /)).toBeVisible(); await page.screenshot({ path: path.join(SHOTS, 'driver-390.png') }); await clean(page, 'Driver');
  await page.getByRole('button', { name: 'What is still open?' }).click(); await expect(page.getByText(/^Nothing is open|^Still open/).first()).toBeVisible();
  const mine = (await (await call(request, 'driver.demo', 'GET', '/v1/sessions?limit=1')).json()).data[0].id; for (const who of ['operator', 'driver1', 'admin']) expect((await call(request, who, 'GET', `/v1/intelligence/evidence/driver.session:${mine}`)).status(), who).toBe(404);
});

test('when Tropos Core cannot be reached, that is said, and the question can be asked again', async ({ page }) => {
  await page.goto(`${TRANSITION}/?as=transition.viewer@example.invalid#/quality/GD`); const box = page.getByRole('region', { name: 'What is incomplete, and what can be compared?' }); await page.route('**/v1/intelligence/evidence/**', (r) => r.abort());
  const b = box.getByRole('button', { name: 'Which years can be compared?' }); await b.click(); await expect(box.getByRole('alert')).toBeVisible(); await expect(box.locator('.tp-ask__answer')).toHaveCount(0); await page.unroute('**/v1/intelligence/evidence/**'); await b.click(); await expect(box).toContainText('2024 and 2025 can be compared'); await expect(box.getByRole('alert')).toHaveCount(0);
});
