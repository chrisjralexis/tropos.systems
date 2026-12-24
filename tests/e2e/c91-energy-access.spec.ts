// Phase C.9.1 (C91-ENG-02): an Energy-only customer's organisation administrator manages people and reporting consent but
// holds no energy-data role. The Energy app must say so in plain words, with no pointless Retry, and keep the
// administrator's own tasks (reporting consent) available. A real synthetic organisation; no request is mocked.
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const energy = 'http://127.0.0.1:5174';
const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const tenantId = `ten_c91_access_${suffix}`;
const adminEmail = `c91.access.admin.${suffix}@example.invalid`;

async function post(route: string, body: unknown, token?: string) {
  const r = await fetch(`http://127.0.0.1:4000${route}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  expect(r.ok, `Synthetic setup ${route}: HTTP ${r.status}`).toBeTruthy();
  return r.json();
}

test('C.9.1 an organisation administrator without an Energy role is told what access is missing and who can grant it', async ({ page }) => {
  const platform = await post('/v1/auth/dev-login', { email: 'admin@example.invalid' });
  const org = await post('/v1/tenants', { id: tenantId, name: 'C91 SYNTHETIC Energy-only customer', kind: 'energy_client', planId: 'energy_per_site', products: ['energy'], adminEmail }, platform.token);
  await post('/v1/invitations/accept', { token: org.adminInvitation.token, displayName: 'C91 Synthetic Administrator' });
  await page.goto(energy);
  await page.evaluate(async (email) => {
    const r = await fetch('/api/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    if (!r.ok) throw new Error(`dev-login ${r.status}`);
    sessionStorage.setItem('tropos.energy.token', (await r.json()).token);
  }, adminEmail);
  await page.reload();
  const alert = page.getByRole('alert').filter({ hasText: 'has no access to energy data' });
  await expect(alert).toBeVisible({ timeout: 20_000 });
  await expect(alert).toContainText('As administrator you invite people, in Tropos Operations under Users & access'); // says what this person can do (C.11B)
  await expect(alert).toContainText('you need the role Energy owner as well');
  await expect(alert).not.toContainText('energy.read required');         // no permission jargon
  await expect(alert.getByRole('button', { name: 'Retry' })).toHaveCount(0); // retrying cannot grant access
});
