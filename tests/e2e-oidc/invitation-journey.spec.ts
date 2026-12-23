// Phase C.7.2: an entirely new person is invited to Tropos Transition and enters it through a managed identity
// provider, in a real browser. Mock OIDC provider (TEST ONLY), Core in OIDC mode, production-style Transition server.
// Synthetic people only (@example.invalid).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const TR = 'http://127.0.0.1:5276';
const IDP = 'http://127.0.0.1:4310';

/** Complete the mock provider's sign-in form. */
async function idpSignIn(page: Page, email: string, o: { mfa?: boolean; verified?: boolean } = {}) {
  await expect(page).toHaveURL(new RegExp(`^${IDP}/authorize`));
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  if (o.verified === false) await page.getByLabel('E-mail verified').uncheck();
  if (o.mfa) await page.getByLabel('Used multi-factor authentication').check();
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** The platform administrator signs in (with MFA) and invites a person; returns the sandbox acceptance link. */
async function invite(page: Page, email: string, role = 'contributor') {
  // C.7.5: a deep link survives the identity-provider round trip (an in-app hash only; never a URL).
  await page.goto(`${TR}/#/onboarding`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await idpSignIn(page, 'admin@example.invalid', { mfa: true });
  await expect(page).toHaveURL(`${TR}/#/onboarding`);
  await expect(page.getByRole('heading', { name: 'Jurisdiction onboarding' })).toBeVisible({ timeout: 20_000 });
  const table = page.getByRole('region', { name: 'Jurisdictions' });
  await table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'GD', exact: true }) }).getByRole('button', { name: 'Open' }).click();
  const inv = page.locator('section', { has: page.getByRole('heading', { name: 'GD: configuration' }) });
  await inv.getByLabel('E-mail', { exact: true }).fill(email);
  await inv.getByLabel('Agency').last().selectOption({ index: 1 });
  await inv.getByLabel('Role').last().selectOption(role);
  await page.getByRole('heading', { name: /Invite a person/ }).scrollIntoViewIfNeeded();
  await inv.getByRole('button', { name: 'Apply' }).last().click();
  const status = inv.getByRole('status').filter({ hasText: 'Sandbox acceptance link' });
  await expect(status).toBeVisible();
  const text = await status.textContent();
  return text!.match(/https?:\/\/\S+\?invite=[\w-]+/)![0];
}

test('C.7.2: a new person accepts an institutional invitation through the identity provider and enters Transition', async ({ page, browser }) => {
  const email = `vc.new.officer.${Date.now()}@example.invalid`;
  const link = await invite(page, email);

  // The invitee: a fresh browser, no Tropos account, no session.
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const idpRequests: string[] = [];
  p.on('request', (r) => { if (r.url().startsWith(IDP)) idpRequests.push(r.url() + ' ' + (r.headers().referer ?? '')); });
  await p.goto(link);
  // The token leaves the address bar immediately.
  await expect(p).toHaveURL(`${TR}/?invitation=1`);
  await expect(p.getByRole('heading', { name: 'Accept your Tropos Transition invitation' })).toBeVisible();
  expect(await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze().then((r) => r.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => v.id))).toEqual([]);
  await p.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC Saint Vincent officer');
  await p.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(p, email);
  // Back in Transition: accepted, signed in, with the invited role.
  await expect(p.getByText(/Invitation accepted: you are now a contributor for GD/)).toBeVisible({ timeout: 20_000 });
  await expect(p).toHaveURL(`${TR}/`);
  await expect(p.getByRole('banner')).toContainText('· contributor');
  await expect(p.getByRole('combobox', { name: 'Country' })).toHaveValue('GD');
  await expect(p.getByRole('combobox', { name: 'Country' }).getByRole('option')).toHaveCount(1); // one jurisdiction only
  // The invitation token was never sent to the identity provider (URL or referrer); the IdP token never reached the page.
  const token = link.split('invite=')[1]!;
  expect(idpRequests.join('\n')).not.toContain(token);
  expect(await p.evaluate(() => JSON.stringify({ ...sessionStorage }) + document.cookie)).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\.eyJ/);
  // A reload keeps the session (refresh cookie, HttpOnly) without signing in again.
  await p.reload();
  await expect(p.getByRole('banner')).toContainText('· contributor', { timeout: 20_000 });
  // The link is single use.
  const again = await ctx.newPage();
  await again.goto(link);
  await again.getByLabel('Your name, as colleagues should see it').fill('Second try');
  await again.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(again, email);
  await expect(again.getByRole('alert')).toContainText(/invalid, used, revoked, replaced or expired/);
  await ctx.close();
});

test('C.7.2: signing in as a different person, or with an unverified address, is refused and the invitation stays usable', async ({ page, browser }) => {
  const email = `vc.target.${Date.now()}@example.invalid`;
  const link = await invite(page, email, 'viewer');
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(link);
  await p.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC wrong person');
  await p.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(p, 'someone.else@example.invalid');
  await expect(p.getByRole('alert')).toContainText(/different e-mail address/);
  await expect(p.getByRole('button', { name: 'Sign in' })).toBeVisible(); // no session was created

  await p.goto(link);
  await p.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC unverified');
  await p.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(p, email, { verified: false });
  await expect(p.getByRole('alert')).toContainText(/verified e-mail/);

  // The right person can still accept.
  await p.goto(link);
  await p.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC right person');
  await p.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(p, email);
  await expect(p.getByText(/Invitation accepted: you are now a viewer for GD/)).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test('C.7.2: open redirects, forged callbacks and cross-site session calls are refused', async ({ request, page }) => {
  // The BFF builds the IdP redirect only for this app's own root.
  for (const bad of ['https://evil.example.invalid/', `${TR}/somewhere`, `${TR}/?next=https://evil.example.invalid`, '//evil.example.invalid/'])
    expect((await request.get(`${TR}/bff/oidc/login?redirect_uri=${encodeURIComponent(bad)}&state=abcdefghijklmnop&code_challenge=${'a'.repeat(43)}`, { maxRedirects: 0 })).status()).toBe(400);
  const ok = await request.get(`${TR}/bff/oidc/login?redirect_uri=${encodeURIComponent(`${TR}/`)}&state=abcdefghijklmnop&code_challenge=${'a'.repeat(43)}&fresh=1`, { maxRedirects: 0 });
  expect(ok.status()).toBe(302);
  expect(ok.headers().location).toMatch(new RegExp(`^${IDP}/authorize\\?.*prompt=login`));
  // The provider itself refuses an unregistered redirect URI (never redirects there).
  const idpBad = await request.get(`${IDP}/authorize?client_id=tropos-web&redirect_uri=${encodeURIComponent('https://evil.example.invalid/')}&response_type=code&state=x&code_challenge=${'a'.repeat(43)}&code_challenge_method=S256`, { maxRedirects: 0 });
  expect(idpBad.status()).toBe(400);
  // Callback without the CSRF header, from another origin, or with a made-up code: refused, no cookie.
  expect((await request.post(`${TR}/bff/oidc/callback`, { data: { code: 'x'.repeat(20), codeVerifier: 'v'.repeat(43), redirectUri: `${TR}/` } })).status()).toBe(403);
  expect((await request.post(`${TR}/bff/oidc/callback`, { headers: { 'x-tropos-csrf': '1', origin: 'https://evil.example.invalid' }, data: { code: 'x'.repeat(20), codeVerifier: 'v'.repeat(43), redirectUri: `${TR}/` } })).status()).toBe(403);
  const forged = await request.post(`${TR}/bff/oidc/callback`, { headers: { 'x-tropos-csrf': '1' }, data: { code: 'x'.repeat(20), codeVerifier: 'v'.repeat(43), redirectUri: `${TR}/` } });
  expect(forged.status()).toBe(401);
  expect(forged.headers()['set-cookie']).toBeUndefined();
  // A callback whose state does not match this browser's sign-in is refused in the page.
  await page.goto(`${TR}/?code=${'c'.repeat(30)}&state=not-the-one`);
  await expect(page.getByRole('alert')).toContainText(/state mismatch/);
});

test('C.7.5: an organisation invitation is accepted in Operations through the identity provider, and the person enters with their role', async ({ page, request }) => {
  const OPS = 'http://127.0.0.1:3300', API = 'http://127.0.0.1:4300';
  // The platform administrator's session (MFA) from the provider's test endpoint, then an invitation through the API.
  const idt = (await (await request.post(`${IDP}/test/token`, { data: { sub: 'mock|' + (await sha('admin@example.invalid')).slice(0, 20), amr: ['pwd', 'mfa'] } })).json()).id_token;
  const s = await (await request.post(`${API}/v1/auth/session`, { data: { idToken: idt } })).json();
  const email = `gog.new.manager.${Date.now()}@example.invalid`;
  const inv = await (await request.post(`${API}/v1/invitations`, { headers: { authorization: `Bearer ${s.accessToken}` }, data: { tenantId: 'ten_gog', email, role: 'fleet_manager' } })).json();
  expect(inv.token).toBeTruthy();
  await page.goto(`${OPS}/?invite=${inv.token}`);
  await expect(page).toHaveURL(`${OPS}/?invitation=1`);
  await page.getByLabel('Your name, as colleagues should see it').fill('SYNTHETIC new fleet manager');
  await page.getByRole('button', { name: 'Sign in and accept' }).click();
  await idpSignIn(page, email);
  await expect(page.getByText(/Invitation accepted: you are now fleet manager/)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(`${OPS}/?role=fleet&view=fleet-overview`);
});
const sha = async (t: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))).map((b) => b.toString(16).padStart(2, '0')).join('');
