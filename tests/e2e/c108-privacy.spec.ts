// C.10.8 (N10), Operations: platform administrators see who asked for a copy or for erasure. The screen decides nothing.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:4000';

test('privacy requests: what waits, one request with its history, no button that decides, at every width', async ({ page, request }) => {
  const token = async (email: string) => (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
  const asked = await request.post(`${API}/v1/me/erasure`, { headers: { authorization: `Bearer ${await token('driver2@example.invalid')}` }, data: { confirm: 'ERASE MY ACCOUNT', reason: 'SYNTHETIC: I moved abroad' } });
  expect(asked.status(), await asked.text()).toBe(201);
  try {
    await page.goto(`${OPS}/?role=admin&view=privacy`);
    await expect(page.getByRole('heading', { name: 'Privacy requests', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/1 request waits for a decision, the oldest/)).toBeVisible();
    await expect(page.getByText(/Erasing data is switched off/)).toBeVisible();
    await expect(page.getByText(/Only platform administrators see this list: 2 people/)).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: 'Erasure of the account' });
    await expect(row).toContainText('Waiting for a decision'); await expect(row).not.toContainText('moved abroad'); // the reason is behind "Open", which is recorded
    for (const width of [320, 390, 430, 640, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways at ${width}px`).toBeLessThanOrEqual(0);
    }
    expect((await new AxeBuilder({ page }).include('main').analyze()).violations.map((v) => v.id)).toEqual([]);
    const opener = row.getByRole('button', { name: /^Open the request of/ }); await opener.click();
    const one = page.getByRole('dialog', { name: 'Erasure of the account' });
    await expect(one).toContainText('SYNTHETIC: I moved abroad'); await expect(one).toContainText('This request cannot be approved now.'); await expect(one).toContainText('Erasing is switched off until REAP has decided');
    await expect(one).toContainText('Nobody. Tropos has no assignment for these requests.'); await expect(one.getByRole('listitem').filter({ hasText: 'Erasure requested' })).toBeVisible();
    await expect(page.getByRole('button', { name: /approve|erase|delete|reject|decline|decide/i })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations.map((v) => v.id)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 700 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape'); await expect(one).toHaveCount(0); await expect(opener).toBeFocused();
  } finally {
    const id = (await asked.json()).id as string;
    await request.post(`${API}/v1/privacy/requests/${id}/decide`, { headers: { authorization: `Bearer ${await token('admin@example.invalid')}` }, data: { decision: 'reject', note: 'SYNTHETIC: end of the test' } });
  }
});

test('nobody else has the page', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator&view=privacy`);
  await expect(page.getByTestId('data-notice')).toContainText('Tropos', { timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Privacy requests' })).toHaveCount(0); await expect(page.getByRole('heading', { name: 'Privacy requests' })).toHaveCount(0);
});
