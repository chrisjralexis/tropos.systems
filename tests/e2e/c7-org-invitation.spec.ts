// Phase C.7.5: organisation invitations can be accepted in the browser (Operations), not only through the API.
// Development sign-in here; the identity-provider path is in tests/e2e-oidc. Synthetic people only.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const OPS = 'http://127.0.0.1:3000';
const API = 'http://127.0.0.1:4000';

test('C.7.5: an invited person opens the link in Operations, gives their name and accepts once', async ({ page, request }) => {
  const admin = (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'admin@example.invalid' } })).json()).token;
  const email = `ops.invitee.${Date.now()}@example.invalid`;
  const inv = await (await request.post(`${API}/v1/invitations`, { headers: { authorization: `Bearer ${admin}` }, data: { tenantId: 'ten_gog', email, role: 'fleet_manager' } })).json();
  expect(inv.delivery).toBe('queued'); // e-mailed through the outbox (development log provider: nothing is sent)
  await page.goto(`${OPS}/?invite=${inv.token}`);
  await expect(page).toHaveURL(`${OPS}/?invitation=1`); // the token leaves the address bar at once
  await expect(page.getByRole('heading', { name: 'Accept your invitation' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => v.id)).toEqual([]);
  await page.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC fleet manager');
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(page.getByRole('status')).toContainText('Invitation accepted');
  // Single use.
  await page.goto(`${OPS}/?invite=${inv.token}`);
  await page.getByLabel('Your name, as colleagues should see it').fill('Second try');
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(page.getByRole('alert')).toContainText(/invalid, used, revoked or expired/);
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3000\/(\?role=\w+&view=[\w-]+)?$/); // the invitation is gone from the address
});
