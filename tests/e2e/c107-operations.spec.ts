// C.10.7, Operations: one change for one press, figures of the period on screen, and lists that say when they are not complete.
import { test, expect, type Page, type Route } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000';
const open = async (page: Page, role: string, view: string) => { await page.goto(`${OPS}/?role=${role}&view=${view}`); await expect(page.getByTestId('data-notice')).toContainText('Tropos', { timeout: 20_000 }); };
const change = async (r: Route, f: (j: any) => unknown) => { const a = await r.fetch(); const j = await a.json(); await r.fulfill({ response: a, json: f(j) }); };
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('a double click saves one plan', async ({ page }) => {
  const sent: string[] = [];
  // Nothing is stored: the answer is the test's own, and slow enough for the second click.
  await page.route('**/v1/fleet/plans', async (r) => { if (r.request().method() === 'GET') return r.continue(); sent.push(r.request().url()); await new Promise((ok) => setTimeout(ok, 600)); await r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'fpl_c107', title: 'SYNTHETIC plan', version: 1, items: [] }) }); });
  await open(page, 'fleet', 'schedule');
  await page.getByRole('button', { name: 'Save as advisory plan' }).dblclick();
  await expect(page.getByText(/Saved "SYNTHETIC plan"/).first()).toBeVisible();
  expect(sent).toHaveLength(1);
});

test('failed payments are those of the month on screen, counted by Tropos Core', async ({ page }) => {
  let asked = 0;
  page.on('request', (r) => { if (/\/v1\/payments(\?|$)/.test(r.url())) asked += 1; });
  await page.route(/\/v1\/reports\/operator/, (r) => change(r, (j) => ({ ...j, failedPayments: 37 })));
  await open(page, 'operator', 'revenue');
  await expect(page.getByText('FAILED PAYMENTS', { exact: true }).locator('xpath=..')).toContainText('37');
  expect(asked).toBe(0); // no longer counted from the latest 200 payments
});

test('support: more cases than are listed is said, with "or more" when all of them are open', async ({ page }) => {
  await page.route(/\/v1\/support\/cases(\?|$)/, (r) => change(r, (j) => ({ data: j.data.map((x: any) => ({ ...x, state: 'open', decision: null })), truncated: true })));
  await open(page, 'operator', 'support');
  await expect(page.getByText(/^\d+ or more open · from Tropos Core$/)).toBeVisible();
  await expect(page.getByText(/More than \d+ are open\. The newest \d+ are listed\./)).toBeVisible();
});

test('invitations that could not be loaded are not "none"', async ({ page }) => {
  await page.route('**/v1/invitations', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'SYNTHETIC' } }) }) : r.continue()));
  await open(page, 'orgrole', 'access');
  await expect(page.getByText('The invitations could not be loaded.', { exact: false })).toBeVisible();
  await expect(page.getByText('No invitations yet.')).toHaveCount(0);
});
