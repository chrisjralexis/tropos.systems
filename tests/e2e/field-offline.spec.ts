// Tropos Field Mobile: work recorded on the device survives a restart without a connection, two open tabs, an expired
// sign-in and a refused file. The Field server used here belongs to this suite, so "no connection" is a server that is
// really stopped. Runs at the fictional Coral Cove Resort (other suites count the Harbour Foods records).
import { test, expect, devices, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

const PORT = 5187, BASE = `http://127.0.0.1:${PORT}`, API = 'http://127.0.0.1:4000';
const TECH = 'REAP field technician (synthetic)';
test.use({ ...devices['Pixel 7'] });

let server: ChildProcess | null = null;
async function startServer() {
  server = spawn('node', ['server.mjs'], { cwd: path.resolve(__dirname, '../../apps/field'), env: { ...process.env, PORT: String(PORT), TROPOS_ENV: 'test' }, stdio: 'ignore' });
  await expect.poll(async () => fetch(`${BASE}/healthz`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
}
async function stopServer() {
  const s = server; server = null;
  if (s && s.exitCode == null) await new Promise<void>((r) => { s.once('exit', () => r()); s.kill('SIGKILL'); });
}
test.beforeEach(startServer);
test.afterEach(stopServer);

async function call(request: APIRequestContext, email: string, method: 'GET' | 'POST', p: string, data?: unknown) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json();
  const r = await request.fetch(`${API}${p}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  const body = await r.json().catch(() => null);
  expect(r.ok(), `${method} ${p}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}
async function startedVisit(request: APIRequestContext, name: string) {
  const now = Date.now(), title = `SYNTHETIC offline ${name} ${now}`;
  const d = await call(request, 'service.manager@example.invalid', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_coral', energySiteIds: ['esite_coral_resort'],
    activities: ['corrective_maintenance'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 10 * 86_400_000).toISOString(), reference: 'SYNTHETIC offline e2e' });
  await call(request, 'host@example.invalid', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const wo = await call(request, 'energy.manager@example.invalid', 'POST', '/v1/work-orders', { energySiteId: 'esite_coral_resort', kind: 'corrective', title });
  const v = await call(request, 'service.manager@example.invalid', 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
  await call(request, 'field.technician@example.invalid', 'POST', `/v1/field/visits/${v.id}/transition`, { action: 'accept' });
  await call(request, 'field.technician@example.invalid', 'POST', `/v1/field/visits/${v.id}/transition`, { action: 'start' });
  return { id: v.id as string, title };
}
const onServer = async (request: APIRequestContext, id: string) => (await call(request, 'host@example.invalid', 'GET', `/v1/field/visits/${id}`)).observations.map((o: { text: string }) => o.text) as string[];
async function openVisit(context: BrowserContext, title: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(BASE);
  await page.getByRole('button', { name: TECH }).click();
  await page.getByRole('link', { name: new RegExp(title) }).click();
  return page;
}
async function record(page: Page, text: string) {
  await page.getByLabel('What you observed').fill(text);
  await page.getByRole('button', { name: 'Record observation' }).click();
  await expect(page.getByLabel('What you observed')).toHaveValue(''); // cleared only once it is stored
}

test('after a restart without a connection the visit opens, work is recorded, and it is sent once after sign-in', async ({ context, request }) => {
  const { id, title } = await startedVisit(request, 'restart');
  const first = await openVisit(context, title);
  await first.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(first.getByText(/^Offline copy until/)).toBeVisible();
  await first.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  await stopServer();
  await record(first, 'SYNTHETIC before the restart');
  await expect(first.getByText('1 waiting to send')).toBeVisible();
  await first.close(); // the session ends with the tab

  const page = await context.newPage();
  await page.goto(`${BASE}/#/visit/${id}`); // served from the device
  await expect(page.getByText(/^Opened offline as/)).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await record(page, 'SYNTHETIC after the restart');
  await expect(page.getByText('2 waiting to send')).toBeVisible();
  expect(await onServer(request, id)).toEqual([]);

  await startServer();
  await page.reload();
  await page.getByRole('button', { name: TECH }).click();
  await expect.poll(() => onServer(request, id), { timeout: 15_000 }).toEqual(['SYNTHETIC before the restart', 'SYNTHETIC after the restart']);
  await expect(page.getByText(/^Opened offline as/)).toHaveCount(0);

  // Signing out ends offline access on this device.
  await expect(page.getByText(/waiting to send/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Tropos Field' })).toBeVisible();
  await stopServer();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in to Tropos Field' })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
});

test('two tabs recording at the same time lose nothing and send each record once', async ({ context, request }) => {
  const { id, title } = await startedVisit(request, 'tabs');
  const a = await openVisit(context, title);
  await a.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(a.getByText(/^Offline copy until/)).toBeVisible();
  const b = await openVisit(context, title);
  await expect(b.getByText(/^Offline copy until/)).toBeVisible();
  await stopServer();
  await Promise.all([a, b].map(async (page, t) => { for (let i = 0; i < 5; i++) await record(page, `SYNTHETIC tab ${t} record ${i}`); }));
  await startServer();
  await Promise.all([a, b].map(async (page) => { await page.getByRole('link', { name: 'Sync' }).click(); }));
  await expect(a.getByRole('heading', { name: '10 changes waiting to send' })).toBeVisible();
  await Promise.all([a, b].map((page) => page.getByRole('button', { name: 'Send now' }).click()));
  const expected = [0, 1].flatMap((t) => [0, 1, 2, 3, 4].map((i) => `SYNTHETIC tab ${t} record ${i}`));
  await expect.poll(async () => (await onServer(request, id)).sort(), { timeout: 15_000 }).toEqual(expected);
});

test('an expired sign-in and a refused file never remove evidence from the device', async ({ context, request }) => {
  const { id, title } = await startedVisit(request, 'evidence');
  const page = await openVisit(context, title);
  await page.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  let answer: { status: number; message: string } | null = { status: 401, message: 'session expired' };
  await context.route('**/api/v1/documents/upload**', (r) => (answer ? r.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify({ error: { message: answer.message } }) }) : r.fallback()));
  await page.getByLabel('Choose a photo or PDF').setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('What it shows').fill('SYNTHETIC evidence');
  await page.getByRole('button', { name: 'Attach evidence' }).click();
  await expect(page.getByText(/Your sign-in has expired/)).toBeVisible();
  await page.getByRole('link', { name: 'Sync' }).click();
  await expect(page.getByRole('heading', { name: '1 change waiting to send' })).toBeVisible();

  answer = { status: 422, message: 'SYNTHETIC refusal' };
  await page.getByRole('button', { name: 'Send now' }).click();
  await expect(page.getByText(/It is still on this device/)).toBeVisible();
  await expect(page.getByText(/Evidence: synthetic\.png/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Evidence: synthetic\.png/)).toBeVisible();

  answer = null;
  await page.getByRole('button', { name: 'Try the file again' }).click();
  await expect.poll(() => onServer(request, id), { timeout: 15_000 }).toEqual(['SYNTHETIC evidence']);
  await expect(page.getByText('Nothing needs attention.')).toBeVisible();
});

test('work saved by a newer version of the app is left untouched until the app is updated', async ({ context, request }) => {
  const { id, title } = await startedVisit(request, 'newer');
  const page = await openVisit(context, title);
  await page.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible();
  await stopServer();
  await record(page, 'SYNTHETIC kept');
  const setSchema = (v: number) => page.evaluate((n) => new Promise<number>((ok, fail) => { const r = indexedDB.open('tropos-field', 1); r.onerror = () => fail(r.error); r.onsuccess = () => {
    const tx = r.result.transaction('kv', 'readwrite'), s = tx.objectStore('kv'); s.put(n, 'u:usr_field_tech:schema'); const q = s.get('u:usr_field_tech:queue'); tx.oncomplete = () => { r.result.close(); ok((q.result as unknown[]).length); }; }; }), v);
  expect(await setSchema(99)).toBe(1);
  await startServer();
  await page.reload();
  await expect(page.getByText('This device holds work from a newer version of Tropos Field')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record observation' })).toHaveCount(0);
  expect(await onServer(request, id)).toEqual([]);
  expect(await setSchema(1)).toBe(1); // the queue was not touched
  await page.reload(); // stands in for the updated app
  await expect.poll(() => onServer(request, id), { timeout: 15_000 }).toEqual(['SYNTHETIC kept']);
});
