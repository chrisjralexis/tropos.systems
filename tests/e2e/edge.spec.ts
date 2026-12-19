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
