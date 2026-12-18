// Phase C.6.3: cross-product reporting in the browser (the e2e API runs with CROSS_PRODUCT_REPORTING=on, test profile).
// Organisation administrators share an indicator in Operations; the institution previews, submits, reviews and accepts
// in Transition; unauthorised people see no such screens and the API refuses them. Synthetic data only.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const serious = async (p: Page) => (await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id);

const OPS = 'http://127.0.0.1:3000';
const TR = 'http://127.0.0.1:5176';
const API = 'http://127.0.0.1:4000';
const YEAR = String(new Date(Date.now() - 45 * 86_400_000).getUTCFullYear()); // the seeded sessions span the last ~90 days
const INDICATOR = 'ops.charging_sessions';
const auth = (t: string) => ({ authorization: `Bearer ${t}` });
async function token(request: APIRequestContext, email: string) {
  return (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
}
/** An organisation administrator invited by the platform administrator (the pilot onboarding route), then signed in. */
async function orgAdmin(request: APIRequestContext, tenantId: string, email: string) {
  const admin = await token(request, 'admin@example.invalid');
  const inv = await (await request.post(`${API}/v1/invitations`, { headers: auth(admin), data: { tenantId, email, role: 'org_admin' } })).json();
  const acc = await request.post(`${API}/v1/invitations/accept`, { data: { token: inv.token, displayName: 'SYNTHETIC organisation administrator' } });
  return acc.status() === 201 ? (await acc.json()).token as string : token(request, email);
}

test('C.6.3 reporting: share in Operations, prepare, submit, review and accept in Transition; nothing published', async ({ page, browser, request }) => {
  // Two operators share through the API (their administrators were invited for this test).
  const stamp = Date.now();
  for (const [t, e] of [['ten_reap', `reap.admin.${stamp}@example.invalid`], ['ten_green', `green.admin.${stamp}@example.invalid`]] as const) {
    const tok = await orgAdmin(request, t, e);
    expect((await request.post(`${API}/v1/ecosystem/consents`, { headers: auth(tok), data: { tenantId: t, jurisdiction: 'GD', indicator: INDICATOR } })).status()).toBeLessThan(300);
  }

  // The third (Government of Grenada fleet operator) shares through the Operations screen.
  await page.goto(`${OPS}/?role=orgrole`);
  await expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });
  await page.getByRole('button', { name: /^Users & access/ }).first().click();
  const panel = page.locator('section[aria-labelledby="rep-h"]');
  await expect(panel).toContainText('never published by Tropos');
  const row = panel.getByRole('table', { name: 'Reporting consent by indicator' }).getByRole('row').filter({ has: page.getByRole('cell', { name: 'Completed charging sessions at Tropos-connected public chargers', exact: true }) });
  await expect(row).toContainText(/NOT SHARED|SHARING/);
  if (await row.getByRole('button', { name: 'Share' }).count()) await row.getByRole('button', { name: 'Share' }).click(); // a CI retry finds it shared
  await expect(row).toContainText('SHARING');
  await expect(row.getByRole('button', { name: 'Stop sharing…' })).toBeVisible();
  await panel.getByLabel('Year for “Your figures”').fill(YEAR);
  await row.getByRole('button', { name: 'Your figures' }).click();
  await expect(panel.getByRole('table', { name: 'Your own monthly figures' })).toBeVisible();
  await expect(panel).toContainText('shown only to you');
  expect(await serious(page)).toEqual([]);

  // The institution's contributor previews and submits.
  const ctx = await browser.newContext();
  const tr = await ctx.newPage();
  await tr.goto(`${TR}/?as=${encodeURIComponent('transition.contributor@example.invalid')}#/contributions/GD`);
  await expect(tr.getByRole('heading', { name: 'Commercial contributions' })).toBeVisible({ timeout: 20_000 });
  await expect(tr.getByText(/not official statistics/)).toBeVisible();
  await tr.getByLabel('Indicator').selectOption(INDICATOR);
  await tr.getByLabel('Calendar year').fill(YEAR);
  await tr.getByRole('button', { name: 'Preview' }).click();
  const prev = tr.getByRole('group', { name: 'Contribution preview' });
  await expect(prev).toContainText(/RELEASED/);
  await expect(prev).toContainText('3 consenting organisations');
  await expect(prev.getByRole('region', { name: /Monthly figures/ }).getByRole('table')).toBeVisible();
  await expect(prev).not.toContainText(/REAP|Green Power|Government of Grenada|ten_/);
  expect(await serious(tr)).toEqual([]);
  await tr.getByRole('button', { name: 'Submit for review' }).click();
  await expect(tr.getByText('Submitted to your reviewers.')).toBeVisible();
  const queue = tr.getByRole('region', { name: 'Contribution queue' });
  await expect(queue).toContainText('submitted');

  // Reviewer reviews; publisher accepts. Each in their own session.
  for (const [who, button, done, state] of [['transition.reviewer@example.invalid', 'Mark reviewed', 'Reviewed.', 'reviewed'], ['transition.publisher@example.invalid', 'Accept as an input', 'Accepted as an input. Nothing was published.', 'accepted']] as const) {
    const p = await (await browser.newContext()).newPage();
    await p.goto(`${TR}/?as=${encodeURIComponent(who)}#/contributions/GD`);
    const q = p.getByRole('region', { name: 'Contribution queue' });
    await q.getByRole('row').filter({ hasText: YEAR }).first().getByRole('button', { name: 'Open' }).click();
    await p.getByRole('button', { name: button }).click();
    await expect(p.getByText(done)).toBeVisible();
    await expect(p.getByRole('group', { name: 'Contribution detail' })).toContainText(` · ${state}`);
  }

  // The organisation sees where its data was used.
  await page.reload();
  await expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });
  await page.getByRole('button', { name: /^Users & access/ }).first().click();
  await expect(page.getByRole('table', { name: 'Contributions that used your data' })).toContainText('ACCEPTED');
});

test('C.6.3 reporting: unauthorised people have no screens, and the API refuses them', async ({ page, request }) => {
  await page.goto(`${TR}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/contributions/GD`);
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Commercial contributions' })).toHaveCount(0);
  const viewer = await token(request, 'transition.viewer@example.invalid');
  expect((await request.get(`${API}/v1/transition/jurisdictions/GD/contributions`, { headers: auth(viewer) })).status()).toBe(403);
  const operator = await token(request, 'operator@example.invalid');
  expect((await request.get(`${API}/v1/transition/jurisdictions/GD/contributions`, { headers: auth(operator) })).status()).toBe(404);
  expect((await request.post(`${API}/v1/ecosystem/consents`, { headers: auth(operator), data: { tenantId: 'ten_reap', jurisdiction: 'GD', indicator: INDICATOR } })).status()).toBe(403);
  expect((await request.post(`${API}/v1/transition/jurisdictions/GD/contributions/preview`, { headers: auth(operator), data: { indicator: INDICATOR, period: YEAR } })).status()).toBe(404);
  // An operator (not an organisation administrator) sees no reporting panel.
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });
  await expect(page.locator('section[aria-labelledby="rep-h"]')).toHaveCount(0);
});
