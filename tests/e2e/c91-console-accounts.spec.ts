// Phase C.9.1 (C91-CON-01): a REAP platform administrator suspends and re-activates an account from the console, with a
// reason each time, instead of editing the database. Uses a disposable synthetic account created for this test.
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const OPS = 'http://127.0.0.1:3000';
const API = 'http://127.0.0.1:4000';
const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const email = `c91.console.${suffix}@example.invalid`;

async function post(route: string, body: unknown, token?: string) {
  const r = await fetch(`${API}${route}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  expect(r.ok, `setup ${route}: HTTP ${r.status}`).toBeTruthy();
  return r.json();
}

test('C.9.1 console: suspend and re-activate an account with a reason; a cancelled or too-short reason changes nothing', async ({ page }) => {
  const admin = await post('/v1/auth/dev-login', { email: 'admin@example.invalid' });
  const org = await post('/v1/tenants', { id: `ten_c91_console_${suffix}`, name: 'C91 SYNTHETIC console test organisation', kind: 'energy_client', planId: 'energy_per_site', products: ['energy'], adminEmail: email }, admin.token);
  await post('/v1/invitations/accept', { token: org.adminInvitation.token, displayName: 'C91 Synthetic Console Person' });

  await page.goto(`${OPS}/?role=admin&view=incidents`);
  await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 });
  const accounts = page.getByRole('table', { name: 'Accounts' });
  await page.getByLabel('Find by e-mail, name or organisation').fill(email);
  const row = accounts.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('ACTIVE');

  // Cancelled prompt: nothing changes.
  const ask = page.getByRole('dialog'), reason = ask.getByLabel('Reason');
  await row.getByRole('button', { name: `Suspend ${email}` }).click();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toBeHidden();
  await expect(row).toContainText('ACTIVE');
  // Too short a reason: refused in the browser.
  await row.getByRole('button', { name: `Suspend ${email}` }).click();
  await reason.fill('short');
  await ask.getByRole('button', { name: 'Suspend account' }).click();
  await expect(ask.getByText('Write at least 10 characters.')).toBeVisible();
  await expect(row).toContainText('ACTIVE');
  // Suspend, then re-activate.
  await reason.fill('C.9.1 test: suspected compromise');
  await ask.getByRole('button', { name: 'Suspend account' }).click();
  await expect(row).toContainText('SUSPENDED');
  const signIn = await fetch(`${API}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
  expect(signIn.ok).toBe(false); // a suspended account cannot sign in
  await row.getByRole('button', { name: `Re-activate ${email}` }).click();
  await reason.fill('C.9.1 test: verified with the person');
  await ask.getByRole('button', { name: 'Re-activate account' }).click();
  await expect(row).toContainText('ACTIVE');
});
