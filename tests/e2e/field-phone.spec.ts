// Tropos Field on a phone (emulated, not a real device): what a phone keyboard, camera, weak signal and app switching do
// to the work being recorded. Runs at the fictional Coral Cove Resort, like field-offline.spec.ts.
import { test, expect, devices, type APIRequestContext, type Page } from '@playwright/test';

const BASE = 'http://127.0.0.1:5177', API = 'http://127.0.0.1:4000';
test.use({ ...devices['Pixel 7'], permissions: ['camera'], launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

async function call(request: APIRequestContext, email: string, method: 'GET' | 'POST', p: string, data?: unknown) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json();
  const r = await request.fetch(`${API}${p}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  const body = await r.json().catch(() => null);
  expect(r.ok(), `${method} ${p}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}
async function openStartedVisit(page: Page, request: APIRequestContext, name: string, formKey?: string) {
  const now = Date.now(), title = `SYNTHETIC phone ${name} ${now}`, activity = formKey ? 'preventive_maintenance' : 'corrective_maintenance';
  const d = await call(request, 'service.manager@example.invalid', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_coral', energySiteIds: ['esite_coral_resort'],
    activities: [activity], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 10 * 86_400_000).toISOString(), reference: 'SYNTHETIC phone e2e' });
  await call(request, 'host@example.invalid', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const wo = await call(request, 'energy.manager@example.invalid', 'POST', '/v1/work-orders', { energySiteId: 'esite_coral_resort', kind: formKey ? 'preventive' : 'corrective', title });
  const v = await call(request, 'service.manager@example.invalid', 'POST', '/v1/field/visits', { workOrderId: wo.id, activity, providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech', ...(formKey ? { formKey } : {}) });
  for (const action of ['accept', 'start']) await call(request, 'field.technician@example.invalid', 'POST', `/v1/field/visits/${v.id}/transition`, { action });
  await page.goto(`${BASE}/?as=field.technician@example.invalid#/visit/${v.id}`);
  await page.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible();
  return v.id as string;
}
const detail = (request: APIRequestContext, id: string) => call(request, 'host@example.invalid', 'GET', `/v1/field/visits/${id}`);

test('a decimal reading typed key by key in the visit form is stored as typed', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'decimal', 'inverter_inspection');
  const reading = page.getByLabel(/AC active power shown on the display/);
  await reading.pressSequentially('12.5');
  await expect(reading).toHaveValue('12.5');
  await page.getByRole('button', { name: 'Save form' }).click();
  await expect.poll(async () => (await detail(request, id)).forms[0]?.answers.ac_power_reading).toBe(12.5);

  // Something that is not a number is never stored or changed into one: the form says so and is not saved.
  await reading.fill('');
  await reading.pressSequentially('12.5.1');
  await page.getByRole('button', { name: 'Save form' }).click();
  await expect(page.getByText(/^Enter a number, for example 1234\.5/)).toBeVisible();
  await expect(page.getByText('The form was not saved. Correct the number marked above.')).toBeVisible();
  expect((await detail(request, id)).forms[0].answers.ac_power_reading).toBe(12.5);
  // Many phone keyboards offer a comma as the decimal key, and an iPhone's has no minus key.
  await reading.fill('');
  await reading.pressSequentially('3,25');
  await page.getByRole('button', { name: 'Change sign' }).first().click();
  await expect(reading).toHaveValue('-3,25');
  await page.getByRole('button', { name: 'Save form' }).click();
  await expect.poll(async () => (await detail(request, id)).forms[0]?.answers.ac_power_reading).toBe(-3.25);
});

test('a measurement typed with a decimal comma is recorded; a grouped number is not guessed', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'comma');
  await page.getByLabel(/^Parameter/).fill('dc_string_voltage');
  await page.getByLabel(/^Unit/).fill('V');
  const value = page.getByLabel(/^Value/), record = page.getByRole('button', { name: 'Record measurement' });
  await value.pressSequentially('1,234.5');
  await expect(record).toBeDisabled();
  await expect(page.getByText(/^Enter a number, for example 1234\.5/)).toBeVisible();
  await value.fill('');
  await value.pressSequentially('612,4');
  await record.click();
  await expect.poll(async () => (await detail(request, id)).measurements.map((m: { value: unknown }) => Number(m.value))).toEqual([612.4]);
});

test('what was typed survives the phone closing the app, and is gone once it is saved', async ({ page, context, request }) => {
  const id = await openStartedVisit(page, request, 'draft', 'inverter_inspection');
  await page.getByLabel('What you observed').fill('SYNTHETIC half-written');
  await page.getByLabel(/AC active power shown on the display/).fill('7,5');
  await page.getByLabel(/^Parameter/).fill('dc_string_voltage');
  await expect.poll(() => page.evaluate((v) => new Promise((ok) => { const r = indexedDB.open('tropos-field'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get(`u:usr_field_tech:draft:${v}`); q.onsuccess = () => { r.result.close(); ok(q.result?.measurement?.parameter); }; }; }), id)).toBe('dc_string_voltage');
  await page.close(); // as when the camera needs the memory
  const again = await context.newPage();
  await again.goto(`${BASE}/?as=field.technician@example.invalid#/visit/${id}`);
  await expect(again.getByLabel('What you observed')).toHaveValue('SYNTHETIC half-written');
  await expect(again.getByLabel(/AC active power shown on the display/)).toHaveValue('7,5');
  await expect(again.getByLabel(/^Parameter/)).toHaveValue('dc_string_voltage');
  await again.getByRole('button', { name: 'Record observation' }).click();
  await again.getByRole('button', { name: 'Save form' }).click();
  await expect.poll(async () => { const d = await detail(request, id); return [d.observations.length, d.forms[0]?.answers.ac_power_reading]; }).toEqual([1, 7.5]);
  await again.reload();
  await expect(again.getByLabel('What you observed')).toHaveValue('');
  await expect(again.getByLabel(/^Parameter/)).toHaveValue('dc_string_voltage');
});

test('evidence can be a new photo or a file already on the phone', async ({ page, request }) => {
  await openStartedVisit(page, request, 'evidence');
  await expect(page.getByLabel('Take a photo')).toHaveAttribute('capture', 'environment');
  await expect(page.getByLabel('Take a photo')).toHaveAttribute('accept', /^image\//);
  const file = page.getByLabel('Choose a photo or PDF');
  await expect(file).not.toHaveAttribute('capture');
  await expect(file).toHaveAttribute('accept', /application\/pdf/);
  const pdf = { name: 'synthetic-report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') };
  await file.setInputFiles(pdf);
  await page.getByRole('button', { name: 'Remove the selected file' }).click();
  await expect(page.getByRole('button', { name: 'Attach evidence' })).toBeDisabled();
  await file.setInputFiles(pdf); // the same file again
  await expect(page.getByText(/^Selected: synthetic-report\.pdf/)).toBeVisible();
  await page.getByRole('button', { name: 'Attach evidence' }).click();
  await expect(page.getByText(/^Selected:/)).toHaveCount(0);
  await expect(page.getByText(/evidence attached/)).toBeVisible();
});

test('work waiting on the phone is sent when the app is opened again, without a connection event', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'resume');
  let down = true;
  await page.route('**/api/v1/field/sync', (r) => (down ? r.abort() : r.fallback()));
  await page.getByLabel('What you observed').fill('SYNTHETIC weak signal');
  await page.getByRole('button', { name: 'Record observation' }).click();
  await expect(page.getByText('Offline: 1 change waiting to send.')).toBeVisible(); // the phone itself still says it is online
  down = false;
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(async () => (await detail(request, id)).observations.map((o: { text: string }) => o.text)).toEqual(['SYNTHETIC weak signal']);
});

test('a record saved while the previous one is being sent is sent too', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'overlap');
  for (let i = 0; i < 6; i++) {
    await page.getByLabel('What you observed').fill(`SYNTHETIC quick ${i}`);
    await page.getByRole('button', { name: 'Record observation' }).click();
    await expect(page.getByLabel('What you observed')).toHaveValue('');
  }
  await expect.poll(async () => (await detail(request, id)).observations.map((o: { text: string }) => o.text)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `SYNTHETIC quick ${i}`));
  await expect(page.getByText(/waiting to send/)).toHaveCount(0);
});

test('content keeps clear of the notch and the home indicator', async ({ page, context, request }) => {
  await openStartedVisit(page, request, 'notch');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: 47, bottom: 34, left: 47, right: 47 } } as never);
  const pad = await page.evaluate(() => { const h = getComputedStyle(document.querySelector('.tp-shell__header')!), m = getComputedStyle(document.querySelector('.tp-shell__main')!); return { top: parseFloat(h.paddingTop), left: parseFloat(h.paddingLeft), main: parseFloat(m.paddingLeft), bottom: parseFloat(m.paddingBottom) }; });
  expect(pad.top).toBe(47); expect(pad.left).toBe(47); expect(pad.main).toBe(47); expect(pad.bottom).toBeGreaterThan(34);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('leaving the visit turns the camera off', async ({ page, request }) => {
  await page.addInitScript(() => {
    (globalThis as any).BarcodeDetector = class { async detect() { return []; } };
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await real(c); (globalThis as any).tracks = s.getTracks(); return s; };
  });
  await openStartedVisit(page, request, 'camera');
  await page.getByRole('button', { name: 'Scan label' }).click();
  const state = () => page.evaluate(() => (globalThis as any).tracks?.[0]?.readyState as string | undefined);
  await expect.poll(state).toBe('live');
  await page.getByRole('link', { name: '← My visits' }).click();
  await expect.poll(state, { timeout: 3_000 }).toBe('ended');
});

test('the application can be installed, and typing does not zoom the page on iPhone', async ({ page, request }) => {
  await page.goto(BASE);
  const icons = (await (await request.get(`${BASE}/manifest.webmanifest`)).json()).icons as { src: string; sizes: string; type: string; purpose: string }[];
  for (const [sizes, purpose] of [['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']]) expect(icons.some((i) => i.sizes === sizes && i.purpose === purpose && i.type === 'image/png'), `${sizes} ${purpose}`).toBe(true);
  const files = [...icons.filter((i) => i.type === 'image/png').map((i) => i.src), await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')];
  for (const src of files) {
    const r = await request.get(`${BASE}${src}`), b = await r.body();
    expect(r.headers()['content-type'], src!).toBe('image/png');
    expect(b.subarray(1, 4).toString('latin1'), src!).toBe('PNG');
    const icon = icons.find((i) => i.src === src);
    expect(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, src!).toBe(icon?.sizes ?? '180x180');
  }
  await openStartedVisit(page, request, 'zoom');
  const small = await page.locator('input:not([type=checkbox]):not([type=file]), select, textarea').evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).length);
  expect(small).toBe(0);
});

test('a double tap on a step of the visit leaves nothing that "needs attention"', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'double tap');
  await page.getByRole('button', { name: 'Pause' }).dblclick();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeEnabled();
  await page.getByRole('button', { name: 'Resume' }).dblclick();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeEnabled();
  expect((await detail(request, id)).visit.state).toBe('in_progress');
  await page.getByRole('link', { name: /^Sync/ }).click();
  await expect(page.getByText('Nothing needs attention.')).toBeVisible();
});

test('work that is sent back says why, and can be taken up again at once from the copy on the phone', async ({ page, request }) => {
  const id = await openStartedVisit(page, request, 'sent back');
  await page.getByLabel('What you observed').fill('SYNTHETIC: cover removed');
  await page.getByRole('button', { name: 'Record observation' }).click();
  await expect.poll(async () => (await detail(request, id)).observations.length).toBe(1);
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect.poll(async () => (await detail(request, id)).visit.state).toBe('submitted');
  await call(request, 'field.supervisor@example.invalid', 'POST', `/v1/field/visits/${id}/transition`, { action: 'request_changes', note: 'SYNTHETIC: the label is not readable' });
  await page.reload();
  await expect(page.getByText('SYNTHETIC: the label is not readable')).toBeVisible();
  await page.getByRole('button', { name: 'Start visit' }).click();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeEnabled();
  expect((await detail(request, id)).visit.state).toBe('in_progress');
  await page.getByRole('link', { name: /^Sync/ }).click();
  await expect(page.getByText('Nothing needs attention.')).toBeVisible();
});
