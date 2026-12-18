// Phase C.7.4: reporting consent for an Energy-only customer, in Tropos Energy (no Operations access needed). The
// e2e API runs with CROSS_PRODUCT_REPORTING=on (test profile). Synthetic organisations and people only.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ENERGY = 'http://127.0.0.1:5174';
const API = 'http://127.0.0.1:4000';
const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const serious = async (p: Page) => (await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
async function token(request: APIRequestContext, email: string) {
  return (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
}
/** The administrator of Harbour Foods (an Energy-only client), invited by the platform administrator. */
async function harbourAdmin(request: APIRequestContext) {
  const email = `harbour.admin.${Date.now()}@example.invalid`;
  const admin = await token(request, 'admin@example.invalid');
  const inv = await (await request.post(`${API}/v1/invitations`, { headers: auth(admin), data: { tenantId: 'ten_harbour', email, role: 'org_admin' } })).json();
  const acc = await request.post(`${API}/v1/invitations/accept`, { data: { token: inv.token, displayName: 'SYNTHETIC Harbour Foods administrator' } });
  expect(acc.status()).toBe(201);
  return (await acc.json()).token as string;
}
const signInAs = async (page: Page, t: string) => {
  await page.addInitScript((v) => { try { sessionStorage.setItem('tropos.energy.token', v); } catch { /* */ } }, t);
  await page.goto(`${ENERGY}/`);
};

for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
  test(`C.7.4 (${label}): an Energy-only administrator shares, sees own figures, then stops sharing`, async ({ page, request }) => {
    await page.setViewportSize(viewport);
    await signInAs(page, await harbourAdmin(request));
    const card = page.locator('section[aria-labelledby="en-rep-h"]');
    await expect(card.getByRole('heading', { name: 'Reporting to institutions' })).toBeVisible({ timeout: 20_000 });
    await expect(card).toContainText('not official statistics');
    const item = card.getByRole('list', { name: 'Energy indicators you can share' }).getByRole('listitem').filter({ hasText: 'Generation of Tropos-monitored installations' });
    await expect(item).toHaveCount(1);
    await expect(card).not.toContainText('charging sessions'); // Operations indicators are not offered here
    if (await item.getByRole('button', { name: 'Share' }).count()) {
      await card.getByLabel('Share until (optional)').fill(new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10));
      await item.getByRole('button', { name: 'Share' }).click();
    }
    await expect(item).toContainText(/SHARING/);
    await item.getByRole('button', { name: 'Your figures' }).click();
    await expect(card.getByRole('region', { name: /Your own monthly figures/ })).toBeVisible();
    await expect(card).toContainText('shown only to you');
    expect(await serious(page)).toEqual([]);
    // No horizontal page overflow on a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await item.getByRole('button', { name: 'Stop sharing…' }).click();
    await item.getByRole('button', { name: 'Confirm: stop sharing' }).click();
    await expect(item).toContainText('NOT SHARED');
    await expect(item).toContainText('Earlier consent');
  });
}

test('C.7.4: people who are not the organisation administrator see no reporting card; the API refuses them', async ({ page, request }) => {
  const mgr = await token(request, 'energy.manager@example.invalid');
  await signInAs(page, mgr);
  await expect(page.getByRole('heading', { name: /Portfolio|portfolio/ }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('section[aria-labelledby="en-rep-h"]')).toHaveCount(0);
  expect((await request.get(`${API}/v1/ecosystem/consents?tenantId=ten_harbour`, { headers: auth(mgr) })).status()).toBe(403);
  expect((await request.post(`${API}/v1/ecosystem/consents`, { headers: auth(await token(request, 'facilities@example.invalid')), data: { tenantId: 'ten_harbour', jurisdiction: 'GD', indicator: 'energy.monitored_generation_mwh' } })).status()).toBe(403);
});
