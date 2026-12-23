// Tropos Edge C.9E.1 in Energy (Edge & connectivity): create a gateway (code shown once), approve its key by typing the
// fingerprint, then signed synthetic telemetry appears as separate facts. The "gateway" here is this test holding an
// Ed25519 key; no equipment or network is involved.
import { test, expect, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const ENERGY = 'http://127.0.0.1:5174';
const API = 'http://127.0.0.1:4000';
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
async function signedPost(request: APIRequestContext, gw: string, key: ReturnType<typeof generateKeyPairSync>['privateKey'], path: string, payload: unknown) {
  const raw = JSON.stringify(payload), ts = new Date().toISOString(), nonce = randomBytes(12).toString('hex');
  const sig = sign(null, Buffer.from(['TROPOS-EDGE-1', 'POST', path, ts, nonce, sha(raw)].join('\n')), key).toString('base64');
  return request.post(`${API}${path}`, { headers: { 'content-type': 'application/json', 'x-tropos-gateway': gw, 'x-tropos-timestamp': ts, 'x-tropos-nonce': nonce, 'x-tropos-signature': sig }, data: raw });
}

test('Edge & connectivity: create, approve by fingerprint, see readings as separate facts; no serious accessibility violations', async ({ page, request }) => {
  const name = `SYNTHETIC lab gateway ${Date.now()}`;
  await page.goto(`${ENERGY}/?as=${encodeURIComponent('energy.manager@example.invalid')}#/edge`);
  await expect(page.getByText('Read-only acquisition')).toBeVisible();
  await page.getByLabel('Installation', { exact: true }).selectOption({ label: 'Harbour Foods — cold store PV' });
  await page.getByLabel('Gateway name', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Create gateway and enrolment code' }).click();
  const codeText = await page.getByText(/^TEC-([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/).textContent();
  expect(codeText).toBeTruthy();

  // The gateway enrols with its own key; the UI then waits for a human comparison of the fingerprint.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const e = await request.post(`${API}/v1/edge/enrol`, { data: { code: codeText, publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), agentVersion: '0.1.0-alpha.1' } });
  expect(e.status()).toBe(201);
  const { gatewayId, fingerprint } = await e.json();
  await page.getByRole('button', { name: 'I have recorded it' }).click();
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('awaiting approval');
  await row.getByRole('button', { name: 'Details' }).click();
  await page.getByLabel('Fingerprint shown on the gateway').fill(fingerprint);
  await page.getByRole('button', { name: 'Approve gateway' }).click();
  await expect(page.getByText('Gateway approved.')).toBeVisible();

  // Map the inverter through the API (the UI form is the same call), then the gateway reports.
  const token = (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'energy.manager@example.invalid' } })).json()).token;
  expect((await request.post(`${API}/v1/edge/gateways/${gatewayId}/mappings`, { headers: { authorization: `Bearer ${token}` }, data: { deviceId: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 15020, unitId: 1 } })).status()).toBe(201);
  const now = Date.now(), at = (m: number) => new Date(now - m * 60_000).toISOString();
  const o = (p: string, v: number, u: string, m: number) => ({ equipment: 'edev_harbour_inv1', parameter: p, value: v, unit: u, observedAt: at(m), collectedAt: at(m), profile: 'synthetic.inverter@1', quality: 'good' });
  const t = await signedPost(request, gatewayId, privateKey, '/v1/edge/telemetry', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 2, batch: { id: `e2e_${randomBytes(6).toString('hex')}`, sequence: 1, createdAt: at(0) },
    observations: [o('ac_energy_total_kwh', 5000, 'kWh', 10), o('ac_energy_total_kwh', 5004.5, 'kWh', 5), o('ac_active_power', 38.6, 'kW', 1)] });
  expect(t.status()).toBe(200);
  expect((await signedPost(request, gatewayId, privateKey, '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 2, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [],
    polls: [{ equipment: 'edev_harbour_inv1', ok: true, at: at(1) }] })).status()).toBe(200);

  await page.reload();
  await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Details' }).click();
  const eq = page.getByRole('row').filter({ hasText: 'synthetic.inverter@1' });
  await expect(eq).toContainText('Answered last poll');
  await expect(eq).toContainText('38.6 kW');
  await expect(eq).toContainText('4.5 kWh');
  await expect(page.getByText('Online', { exact: true }).first()).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('a refused health report, one that did not arrive and an unknown loss are told apart, and never look like "all fine" (B49, B50)', async ({ page, request }) => {
  const name = `SYNTHETIC reports ${Date.now()}`;
  const auth = { authorization: `Bearer ${(await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'energy.manager@example.invalid' } })).json()).token}` };
  const made = await (await request.post(`${API}/v1/edge/gateways`, { headers: auth, data: { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name } })).json();
  const id = made.gateway.id as string, { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const { fingerprint } = await (await request.post(`${API}/v1/edge/enrol`, { data: { code: made.enrolmentCode, publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), agentVersion: '0.1.0-alpha.1' } })).json();
  expect((await request.post(`${API}/v1/edge/gateways/${id}/approve`, { headers: auth, data: { fingerprint } })).status()).toBe(200);
  const report = async (over: object = {}) => (await signedPost(request, id, privateKey, '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 4, oldestUnacknowledgedAt: new Date(Date.now() - 120_000).toISOString(), diskFreeBytes: null, dataLoss: [], polls: [], ...over })).status();
  expect(await report({ queueDamage: { at: new Date(Date.now() - 3_600_000).toISOString(), recovered: 2 } })).toBe(200);
  expect(await report({ protocol: 9 })).toBe(409);

  await page.goto(`${ENERGY}/?as=${encodeURIComponent('energy.manager@example.invalid')}#/edge`);
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Health report refused');
  await row.getByRole('button', { name: 'Details' }).click();
  const card = page.locator('.tp-card').filter({ hasText: `${name} · ` }).last();
  const refused = card.getByText('Tropos Core refuses this gateway’s health report');
  await expect(refused).toBeVisible();
  await expect(card).toContainText('uses a version of the protocol that Tropos Core does not support');
  await expect(card).toContainText('in the last accepted report'); // the queue of 4 is not called present
  await expect(card).toContainText('An unknown number of observations');
  await expect(card).toContainText('a storage failure lost an unknown number');
  await expect(card).not.toContainText('none reported');
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => x.id)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(refused).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 860 });

  // Accepted again: the refusal is over; the unknown loss is not.
  expect(await report()).toBe(200);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(refused).toHaveCount(0);
  await expect(card).toContainText('last accepted just now');
  await expect(card).toContainText('An unknown number of observations');

  // In contact, but the reports stop arriving: Tropos Core says so, and does not pretend to know why.
  const late = { acceptedAt: new Date(Date.now() - 40 * 60_000).toISOString(), refusedAt: null, refusedReason: null };
  await page.route((u) => u.pathname === `/api/v1/edge/gateways/${id}`, async (route) => { const r = await route.fetch(), b = await r.json(); await route.fulfill({ response: r, json: { ...b, gateway: { ...b.gateway, connectivity: 'online', healthReport: late },
    signals: [{ signal: 'health_missing', detail: { lastAcceptedAt: late.acceptedAt }, openedAt: new Date(Date.now() - 20 * 60_000).toISOString(), lastObservedAt: new Date().toISOString(), resolvedAt: null },
      { signal: 'health_refused', detail: { reason: 'unsupported_protocol' }, openedAt: '2026-12-01T10:00:00.000Z', lastObservedAt: '2026-12-01T11:00:00.000Z', resolvedAt: '2026-12-01T11:05:00.000Z' }] } }); });
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(card).toContainText('In contact, but no health report accepted since');
  await expect(card).toContainText('Tropos Core cannot see why');
  // What was noticed, from when until when (B59). A present problem of the reports is explained once, above, not twice.
  const noticed = card.getByRole('table').filter({ hasText: 'Problem' });
  await expect(noticed.getByRole('row').filter({ hasText: 'No health report arrives' })).toContainText('Not over');
  await expect(noticed.getByRole('row').filter({ hasText: 'Its health reports are refused' })).toContainText('a version of the protocol that Tropos Core does not support');
  await expect(noticed.getByRole('row').filter({ hasText: 'Its health reports are refused' })).not.toContainText('Not over');
  await expect(card.getByText(/No health report arrives · since/)).toHaveCount(0);
});
