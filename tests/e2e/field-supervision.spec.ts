// C.10.1: the office side of Field work as an employee does it, by name and without identifiers: ask the customer for
// approval, plan a visit for a job, give it to somebody else, look at the evidence, send it back, check it, and find it
// again at the facility. The technician's phone work is prepared through the API (its own journeys are in field*.spec.ts).
// Every person, organisation, reading and photo is synthetic.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ENERGY = 'http://127.0.0.1:5174', FIELD = 'http://127.0.0.1:5177', API = 'http://127.0.0.1:4000';
const SITE = 'esite_harbour_cold';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const tokens = new Map<string, string>();
async function call(request: APIRequestContext, email: string, method: 'GET' | 'POST', path: string, data?: unknown, status?: number) {
  if (!tokens.has(email)) tokens.set(email, (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token);
  const headers = { authorization: `Bearer ${tokens.get(email)}` };
  const r = method === 'GET' ? await request.get(`${API}${path}`, { headers }) : await request.post(`${API}${path}`, { headers, data });
  const body = await r.json().catch(() => null);
  expect(status ? r.status() === status : r.ok(), `${method} ${path}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}
const TECH = 'field.technician@example.invalid', SUP = 'field.supervisor@example.invalid', SVC = 'service.manager@example.invalid', CUSTOMER = 'facilities@example.invalid', MANAGER = 'energy.manager@example.invalid';
/** No internal identifier may be something the person has to read, except the two codes that are meant to be handed over. */
const ids = /\b(?:usr|wo|svv|sdl|sop)_[a-z0-9_]+/;
const axe = async (page: Page) => { const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze(); expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]); };
/** Nothing may widen the page on a phone; a table scrolls inside its card. */
const fitsPhone = async (page: Page) => { const was = page.viewportSize()!; await page.setViewportSize({ width: 375, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await page.setViewportSize(was); };

test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('approval, planning, review with evidence and the facility\'s record, without identifiers', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const stamp = Date.now(), title = `SYNTHETIC inverter fan noise ${stamp}`, reference = `SYNTHETIC C11 ${stamp}`;
  const open = async (as: string, hash: string, viewport = { width: 1280, height: 900 }) => { const p = await (await browser.newContext({ viewport, timezoneId: 'America/Grenada' })).newPage(); await p.goto(`${ENERGY}/?as=${as}${hash}`); return p; };

  // ── The customer reads its codes; the service manager asks for approval with them; the customer sees what for, and approves.
  const cust = await open(CUSTOMER, '#/field');
  await expect(cust.getByText('Codes for your service provider')).toBeVisible();
  await expect(cust.locator('code', { hasText: SITE })).toBeVisible();
  const svc = await open(SVC, '#/field');
  await svc.getByRole('tab', { name: 'Service delegations' }).click();
  await svc.getByLabel(/^Customer's organisation code/).fill('ten_harbour');
  await svc.getByLabel(/^Installation codes/).fill(SITE);
  await svc.getByLabel('Contract or reference (optional)').fill(reference);
  await svc.getByLabel('Corrective maintenance').check();
  await svc.getByRole('button', { name: 'Send request' }).click();
  await expect(svc.getByText(/Request sent/)).toBeVisible();
  await cust.reload();
  const asked = cust.locator('div').filter({ hasText: reference }).filter({ has: cust.getByRole('button', { name: 'Approve' }) }).last();
  await expect(asked).toContainText('Harbour Foods — cold store PV'); // which installation, by name
  await expect(asked).toContainText('REAP');
  await asked.getByRole('button', { name: 'Approve' }).click();
  await expect(cust.getByText('Delegation approved.')).toBeVisible();

  // ── A job is raised at the facility; "Plan a visit" opens planning with the job chosen. The technician is chosen by name.
  const wo = await call(request, MANAGER, 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title });
  await svc.goto(`${ENERGY}/#/field?job=${wo.id}`); await svc.reload();
  await expect(svc.getByLabel(/^Job/).locator('option:checked')).toContainText(title);
  await expect(svc.getByLabel('What will be done')).toHaveValue('corrective_maintenance');
  await expect(svc.getByLabel('Who goes').locator('option')).not.toHaveCount(1);
  await svc.getByLabel(/^Instructions/).fill('Listen at the left fan. Take a photo of the label.');
  await svc.getByRole('button', { name: 'Create visit' }).click();
  await expect(svc.getByText('Visit created. Choose who goes when you know.')).toBeVisible();
  const row = svc.getByRole('row').filter({ hasText: title });
  await expect(row).toContainText('Choose who goes');
  await row.getByRole('button', { name: 'Choose person…' }).click();
  const who = row.getByLabel('Who goes');
  await expect(who).toBeEnabled();
  const name = (await who.locator('option').allTextContents()).find((t) => /field technician/i.test(t))!;
  await who.selectOption({ label: name });
  await row.getByRole('button', { name: 'Assign' }).click();
  await expect(row).toContainText(`Waiting for ${name} to accept`);
  expect(await svc.locator('.tp-root').first().innerText()).not.toMatch(ids);
  await axe(svc);
  await fitsPhone(svc);

  // ── The technician sees the instructions, then records (through the API) an observation with a photo, and time.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  await phone.goto(`${FIELD}/?as=${TECH}`);
  await phone.getByRole('link', { name: new RegExp(title) }).click();
  await expect(phone.getByText('Listen at the left fan. Take a photo of the label.')).toBeVisible();
  const v = (await call(request, TECH, 'GET', '/v1/field/visits')).data.find((x: { title: string }) => x.title === title);
  const act = (as: string, action: string, extra = {}) => call(request, as, 'POST', `/v1/field/visits/${v.id}/transition`, { action, ...extra });
  await act(TECH, 'accept'); await act(TECH, 'start');
  const up = await request.post(`${API}/v1/documents/upload?ownerType=service_visit&ownerId=${v.id}&kind=photo`, { headers: { authorization: `Bearer ${tokens.get(TECH)}`, 'content-type': 'image/png', 'x-filename': 'fan-label.png' }, data: PNG });
  expect(up.status(), await up.text()).toBe(201);
  const now = new Date().toISOString(), op = (kind: string, payload: unknown, n: number) => ({ opId: `op_c11_${stamp}_${n}`, kind, visitId: v.id, payload, createdAt: now });
  const sent = await call(request, TECH, 'POST', '/v1/field/sync', { protocol: 1, operations: [op('observation.create', { kind: 'defect', severity: 'low', text: 'SYNTHETIC left fan rattles', documentId: (await up.json()).id, recordedAt: now }, 1),
    op('time.record', { kind: 'work', startedAt: new Date(stamp - 5_400_000).toISOString(), endedAt: now }, 2)] });
  expect(sent.results.map((r: { result: string }) => r.result), JSON.stringify(sent)).toEqual(['applied', 'applied']);
  await act(TECH, 'submit');

  // ── Review: the supervisor opens the photo, confirms the time, sends the visit back, then checks it.
  const sup = await open(SUP, '#/field');
  await sup.getByRole('tab', { name: 'Review queue' }).click();
  const item = sup.locator('div').filter({ hasText: title }).filter({ has: sup.getByRole('button', { name: 'Review' }) }).last();
  await expect(item).toContainText(`corrective maintenance by ${name}`);
  await item.getByRole('button', { name: 'Review' }).click();
  await expect(sup.getByText('SYNTHETIC left fan rattles')).toBeVisible();
  await expect(sup.getByText('Listen at the left fan. Take a photo of the label.')).toBeVisible();
  await sup.getByRole('button', { name: 'Show photo: fan-label.png' }).click();
  await expect(sup.getByRole('img', { name: 'Evidence photo fan-label.png' })).toBeVisible();
  expect(await sup.getByRole('img', { name: 'Evidence photo fan-label.png' }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  await expect(sup.getByText(/^Work: 1 h 30 min/)).toBeVisible();
  await sup.getByRole('button', { name: 'Confirm time' }).click();
  await expect(sup.getByText('confirmed', { exact: true })).toBeVisible();
  await expect(sup.getByRole('button', { name: 'Send back for changes' })).toBeDisabled();
  await sup.getByLabel(/^Note/).fill('Please add which inverter.');
  await axe(sup);
  await fitsPhone(sup);
  await sup.getByRole('button', { name: 'Send back for changes' }).click();
  await expect(sup.getByText('Sent back to the technician with your note.')).toBeVisible();
  await phone.reload();
  await expect(phone.getByText('Please add which inverter.')).toBeVisible();
  await act(TECH, 'start'); await act(TECH, 'submit');
  await sup.reload(); await sup.getByRole('tab', { name: 'Review queue' }).click();
  await item.getByRole('button', { name: 'Review' }).click();
  await sup.getByRole('button', { name: 'Verify recorded activity' }).click();
  await expect(sup.getByText('The job itself is still open.')).toBeVisible();

  // ── At the facility the customer sees the visit and the provider, not the name of the provider's employee.
  await cust.goto(`${ENERGY}/#/site/${SITE}/maintenance`);
  const visit = cust.getByRole('row').filter({ hasText: title });
  await expect(visit).toContainText('checked');
  await expect(visit).toContainText(/REAP.* staff/);
  await expect(visit).not.toContainText(name);
  await fitsPhone(cust);
});

test('work a phone could not save is explained in words, and only a decision is recorded', async ({ browser, request }) => {
  const stamp = Date.now(), title = `SYNTHETIC reassigned visit ${stamp}`;
  const wo = await call(request, MANAGER, 'POST', '/v1/work-orders', { energySiteId: 'esite_coral_resort', kind: 'corrective', title });
  const d = await call(request, SVC, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_coral', energySiteIds: ['esite_coral_resort'], activities: ['corrective_maintenance'], effectiveFrom: new Date(stamp - 3_600_000).toISOString(), expiresAt: new Date(stamp + 86_400_000).toISOString() });
  await call(request, 'host@example.invalid', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const people = (await call(request, SVC, 'GET', `/v1/field/dispatch/people?workOrderId=${wo.id}&providerTenantId=ten_reap`)).data as { userId: string; name: string }[];
  const v = await call(request, SVC, 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
  await call(request, TECH, 'POST', `/v1/field/visits/${v.id}/transition`, { action: 'accept' });
  const other = people.find((p) => p.userId !== 'usr_field_tech')!;
  await call(request, SVC, 'POST', `/v1/field/visits/${v.id}/transition`, { action: 'assign', assigneeUserId: other.userId });
  const now = new Date().toISOString();
  const r = await call(request, TECH, 'POST', '/v1/field/sync', { protocol: 1, operations: [{ opId: `op_c11q_${stamp}`, kind: 'observation.create', visitId: v.id, createdAt: now, payload: { kind: 'defect', severity: 'low', text: `SYNTHETIC late note ${stamp}`, recordedAt: now } }] });
  expect(r.results[0].result).toBe('quarantined');

  const page = await (await browser.newContext()).newPage();
  await page.goto(`${ENERGY}/?as=${SVC}#/field`);
  await page.getByRole('tab', { name: 'Work not saved' }).click();
  const item = page.locator('div').filter({ hasText: `SYNTHETIC late note ${stamp}` }).filter({ has: page.getByRole('button', { name: 'It is not needed' }) }).last();
  await expect(item).toContainText('An observation from ');
  await expect(item).toContainText(title);
  await expect(item).toContainText('was no longer allowed to work on this visit');
  expect(await item.innerText()).not.toMatch(ids);
  await expect(item.getByRole('button', { name: 'It is not needed' })).toBeDisabled();
  await item.getByLabel('What you decided, and why').fill('Already noted by the new technician');
  await item.getByRole('button', { name: 'It is not needed' }).click();
  await expect(page.getByText('Your decision is recorded. Tropos did not change the visit.')).toBeVisible();
  await expect(item).toHaveCount(0);
  expect((await call(request, SUP, 'GET', `/v1/field/visits/${v.id}`)).observations).toEqual([]);
});

// C.11A: the form took the date of UTC for "today", so that a request made after 20:00 in Grenada started tomorrow; the customer approved it, and
// the dispatcher was told that the job was finished or not permitted. The clock of the browser is set here; the API is not part of these two.
for (const [zone, now] of [['America/Grenada', '2026-12-24T01:00:00Z'], ['America/Grenada', '2026-12-24T03:59:00Z'], ['America/Grenada', '2026-12-24T04:01:00Z'], ['UTC', '2026-12-24T01:00:00Z'], ['Asia/Tokyo', '2026-12-24T01:00:00Z'], ['America/Los_Angeles', '2026-12-24T05:00:00Z']] as const) {
  test(`a request for approval suggests today in Grenada: ${now} on a computer in ${zone}`, async ({ browser }) => {
    const page = await (await browser.newContext({ timezoneId: zone })).newPage(), today = now >= '2026-12-24T04' ? '2026-12-24' : '2026-12-23';
    await page.clock.setFixedTime(new Date(now));
    let sent: Record<string, unknown> = {};
    await page.route('**/v1/service-delegations', (r) => { if (r.request().method() !== 'POST') return r.continue(); sent = r.request().postDataJSON(); return r.fulfill({ status: 201, json: { id: 'sdl_test', status: 'proposed' } }); });
    await page.goto(`${ENERGY}/?as=${SVC}#/field/delegations`);
    await expect(page.getByLabel(/^From/)).toHaveValue(today);
    await page.getByLabel(/^Customer's organisation code/).fill('ten_harbour'); await page.getByLabel(/^Installation codes/).fill(SITE);
    await page.getByLabel(/^Until/).fill('2027-01-31');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Request sent. Work can start once the customer has approved it in Tropos.')).toBeVisible();
    expect(sent).toMatchObject({ effectiveFrom: `${today}T04:00:00.000Z`, expiresAt: '2027-02-01T03:59:59.000Z' });
    // A later first day is still possible, and is said.
    await page.getByLabel(/^Customer's organisation code/).fill('ten_harbour'); await page.getByLabel(/^Installation codes/).fill(SITE); await page.getByLabel(/^From/).fill('2027-01-04');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Request sent. Once the customer has approved it, work can start on 4 Jan 2027.')).toBeVisible();
    expect(sent.effectiveFrom).toBe('2027-01-04T04:00:00.000Z');
  });
}

test('an approval that starts later is shown as such in planning, not as a refusal', async ({ browser, request }) => {
  const stamp = Date.now(), from = new Date(stamp + 3 * 86_400_000), title = `SYNTHETIC later job ${stamp}`;
  const d = await call(request, SVC, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_coral', energySiteIds: ['esite_coral_resort'], activities: ['uav_inspection'], effectiveFrom: from.toISOString(), expiresAt: new Date(stamp + 9 * 86_400_000).toISOString() });
  await call(request, 'host@example.invalid', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const wo = await call(request, MANAGER, 'POST', '/v1/work-orders', { energySiteId: 'esite_coral_resort', kind: 'thermal_drone', title });
  const page = await (await browser.newContext({ timezoneId: 'America/Grenada' })).newPage(), day = from.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Grenada' });
  let asked = 0; page.on('request', (r) => { if (r.url().includes('/v1/field/dispatch/work-orders')) asked++; });
  await page.goto(`${ENERGY}/?as=${SVC}#/field?job=${wo.id}`);
  await expect(page.getByText(/customer's approval has not started yet/)).toBeVisible();
  await page.waitForTimeout(1500); expect(asked).toBeLessThanOrEqual(4); // development mode draws twice; the message about the job made the page load again and again, without end
  await expect(page.getByText(new RegExp(`has approved REAP.* from ${day}\\. Visits can be planned from that day`))).toBeVisible();
  await expect(page.getByLabel(/^Job/).locator('option', { hasText: title })).toHaveCount(0); // and nothing is opened early
  await axe(page); await fitsPhone(page);
  await call(request, 'host@example.invalid', 'POST', `/v1/service-delegations/${d.id}/revoke`, { reason: 'SYNTHETIC end of test' });
});

// Stage 5.1: a second press and a lost answer made a second visit, and the technician had two of them on the list.
test('a visit is planned once for each form: a double click, a lost answer, and a further visit on purpose', async ({ page, request }) => {
  const title = `SYNTHETIC planned once ${Date.now()}`;
  const wo = await call(request, MANAGER, 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title });
  const planned = async () => (await call(request, MANAGER, 'GET', `/v1/field/visits?scope=team&energySiteId=${SITE}`)).data.filter((v: { workOrderId: string }) => v.workOrderId === wo.id).length;
  const keys: string[] = []; let lose = false;
  await page.route('**/v1/field/visits', async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    keys.push(r.request().postDataJSON().idempotencyKey);
    if (!lose) return r.continue();
    lose = false; await r.fetch(); await r.abort(); // Tropos Core has recorded it; its answer does not arrive
  });
  await page.goto(`${ENERGY}/?as=${MANAGER}#/field?job=${wo.id}`);
  const create = page.getByRole('button', { name: 'Create visit' }), job = page.getByLabel(/^Job/), made = page.getByText('Visit created. Choose who goes when you know.');
  await expect(job.locator('option:checked')).toContainText(title);
  await create.dblclick();
  await expect(made).toBeVisible(); await expect(job).toHaveValue('');
  expect(await planned()).toBe(1); expect(new Set(keys).size).toBe(1);

  // The same job once more, on purpose; this time the answer is lost, and the person sends the form again.
  await job.selectOption(`${wo.id}|`); lose = true; const before = keys.length;
  await create.click();
  await expect(page.getByText(/^Tropos Core did not answer\. It may have been recorded\. Send it again/)).toBeVisible();
  await expect(job).toHaveValue(`${wo.id}|`);
  await create.click();
  await expect(job).toHaveValue('');
  expect(await planned()).toBe(2);
  expect(keys.length).toBe(before + 2); expect(keys[before + 1]).toBe(keys[before]); expect(keys[before]).not.toBe(keys[0]);
});
