// C.11B: the first customer from the contract to the farewell, through the screens, each step as the person who does it: administrator, customer, manager
// and reviewer of REAP, service manager, technician (partly without a connection), supervisor. Everything and everybody is invented.
// It shows that the way can be walked without help from a developer. It is not an acceptance by a customer.
import { execFileSync } from 'node:child_process';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:4000', OPS = 'http://127.0.0.1:3000', ENERGY = 'http://127.0.0.1:5174', FIELD = 'http://127.0.0.1:5177';
const at = (who: string) => `${who}@example.invalid`;
const token = async (r: APIRequestContext, who: string) => (await (await r.post(`${API}/v1/auth/dev-login`, { data: { email: at(who) } })).json()).token as string;
const context = (b: Browser, phone = false) => b.newContext({ viewport: phone ? { width: 390, height: 800 } : { width: 1280, height: 900 }, timezoneId: 'America/Grenada' });
/** People who are not among the demonstration accounts: signed in as their identity provider would leave them. */
const energyAs = async (b: Browser, r: APIRequestContext, who: string, hash = '#/') => { const p = await (await context(b)).newPage(), t = await token(r, who); await p.addInitScript((x) => sessionStorage.setItem('tropos.energy.token', x), t); await p.goto(`${ENERGY}/${hash}`); return p; };
const go = async (p: Page, hash: string) => { await p.goto(`${ENERGY}/${hash}`); await p.reload(); };

test('the first customer: from the contract to the farewell', async ({ browser, request }) => {
  test.setTimeout(240_000);
  const n = String(Date.now()).slice(-7), name = `SYNTHETIC Spice Hotel ${n}`, org = `ten_synthetic_spice_hotel_${n}`, site = `esite_first_${n}`, job = `SYNTHETIC fan noise ${n}`, who = (x: string) => `first.${x}.${n}`;

  // 1, 2 · The administrator creates the organisation; every person gets a link and learns where their work is.
  const admin = await (await context(browser)).newPage(); await admin.goto(`${OPS}/?role=admin`); await admin.getByLabel('Name', { exact: true }).fill(name); await expect(admin.getByLabel('Organisation id')).toHaveValue(org);
  await admin.getByLabel('Type').first().selectOption('energy_client'); await admin.getByLabel('Plan').first().selectOption('energy_per_site'); await admin.getByLabel('First administrator email').fill(at(who('chief'))); await admin.getByRole('button', { name: 'Create organisation' }).click();
  const link = async () => (await admin.getByText(/^http.*\/\?invite=/).last().innerText()).trim();
  const accept = async (url: string, as: string, says: string) => { const p = await (await context(browser)).newPage(); await p.goto(url); await p.getByLabel('Your name, as colleagues should see it').fill(as); await p.getByRole('button', { name: 'Accept invitation' }).click(); await expect(p.getByRole('status')).toContainText(says); await p.context().close(); };
  await expect(admin.getByText('Organisation created.')).toBeVisible(); await accept(await link(), 'SYNTHETIC hotel administrator', 'Tropos Operations');
  await admin.reload(); const form = admin.locator('form').filter({ has: admin.getByRole('button', { name: 'Send invitation' }) }); await form.getByLabel(/^Organisation(?! id)/).selectOption({ label: name });
  for (const [person, role, as] of [['owner', 'energy_owner', 'SYNTHETIC hotel owner'], ['manager', 'energy_manager', 'SYNTHETIC REAP manager'], ['reviewer', 'energy_manager', 'SYNTHETIC REAP reviewer']] as const) {
    await form.getByLabel('Email').fill(at(who(person))); await form.getByLabel(/^Role/).selectOption(role); await form.getByRole('button', { name: 'Send invitation' }).click(); await expect(admin.getByText(`give this link to ${at(who(person))} yourself`)).toBeVisible(); await accept(await link(), as, 'Tropos Energy');
  }
  const owner = await energyAs(browser, request, who('owner')), manager = await energyAs(browser, request, who('manager')), reviewer = await energyAs(browser, request, who('reviewer'));
  await expect(owner.getByText('Your facilities will stand here')).toBeVisible();

  // 3, 4 · An existing facility: registered, in service since a date that a second person confirms, one inverter.
  await manager.getByRole('button', { name: 'Register a facility' }).click();
  for (const [label, value] of [['Site name', 'SYNTHETIC hotel roof'], ['Portfolio name', 'Hotel'], ['Latitude', '12.05'], ['Longitude', '-61.75'], ['DC capacity (kWp)', '60']] as const) await manager.getByLabel(label).fill(value);
  await expect(manager.getByLabel('Site id')).toHaveValue('esite_synthetic_hotel_roof'); await manager.getByLabel('Site id').fill(site); await manager.getByRole('button', { name: 'Save' }).click();
  await manager.getByRole('button', { name: 'Say since when' }).click(); await manager.getByLabel(/^In-service date/).fill('2025-03-01'); await manager.getByLabel(/^Statement/).fill('SYNTHETIC: protocol of the installer, in the folder at the hotel.'); await manager.getByRole('button', { name: 'Record attestation' }).click();
  await expect(manager.getByText('Legacy attestation awaiting confirmation')).toBeVisible();
  await go(reviewer, '#/'); await reviewer.getByRole('link', { name: /^Confirm or reject:.*hotel roof/ }).click(); await reviewer.getByRole('button', { name: 'Confirm attestation' }).click(); for (const place of [/ · commissioned 1 Mar 2025/, /^commissioned 1 Mar 2025$/]) await expect(reviewer.getByText(place)).toBeVisible(); // the whole page knows it at once: its head and the list of the setup
  await go(manager, `#/site/${site}/equipment`); await manager.getByRole('button', { name: 'Add equipment' }).click(); for (const [label, value] of [['Manufacturer', 'Generic'], ['Model', 'INV-60'], ['Serial number', `SN-${n}`], ['Rated kW', '50']] as const) await manager.getByLabel(label).fill(value);
  await manager.getByRole('button', { name: /^(Save|Add to)/ }).first().click(); await expect(manager.getByText('Equipment added to the asset register.')).toBeVisible();

  // 5 to 7 · Forty days from the file of a portal. The first file has a mistake; the figures are compared with the sum worked out here.
  const today = new Date(Date.now() - 4 * 3_600_000), day = (back: number) => new Date(today.getTime() - back * 86_400_000).toISOString().slice(0, 10), quarter = (i: number) => (i < 24 || i >= 72 ? 0 : Math.round(8.8 * Math.sin(((i - 23.5) / 48) * Math.PI) * 1000) / 1000);
  const lines = Array.from({ length: 40 }, (_, k) => 40 - k).flatMap((back) => Array.from({ length: 96 }, (_, i) => `${day(back)} ${String(i >> 2).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')},${quarter(i)}`));
  const check = async (rows: string[]) => { await manager.locator('input[type=file]').first().setInputFiles({ name: 'portal.csv', mimeType: 'text/csv', buffer: Buffer.from(['Timestamp,Generation (kWh)', ...rows].join('\n')) }); await manager.getByRole('button', { name: 'Check file' }).click(); };
  await go(manager, `#/site/${site}/data`); await check(lines.map((l, i) => (i === 40 ? l.replace(/,.*/, ',"1,5"') : l))); await expect(manager.getByText(/Line 42: .*can be read in two ways/)).toBeVisible();
  await check(lines); await expect(manager.getByText('40 of 40 days complete')).toBeVisible(); await manager.getByRole('button', { name: 'Import 3,840 intervals' }).click(); await expect(manager.getByText('Imported 3,840 new intervals.')).toBeVisible();
  const daily = Array.from({ length: 96 }, (_, i) => quarter(i)).reduce((a, x) => a + x, 0), shown = Math.round(29 * daily).toLocaleString('en-GB'); // thirty days up to today, and today has no readings
  await go(owner, `#/site/${site}/overview`); await expect(owner.getByText(`${shown} kWh`).first()).toBeVisible(); await expect(owner.getByText('REPORTED').first()).toBeVisible();

  // 8, 9 · A job; the service company asks, the customer finds the request on the first page and approves it.
  await go(manager, `#/site/${site}/maintenance`); await manager.getByRole('button', { name: 'New work order' }).click(); await manager.getByLabel(/^Title/).first().fill(job); await manager.getByRole('button', { name: 'Raise work order' }).last().click(); await expect(manager.getByText('Work order raised.')).toBeVisible();
  const service = await energyAs(browser, request, 'service.manager', '#/field'); await service.getByRole('tab', { name: 'Service delegations' }).click(); await service.getByLabel(/^Customer's organisation code/).fill(org); await service.getByLabel(/^Installation codes/).fill(site); await service.getByLabel('Corrective maintenance').check(); await service.getByRole('button', { name: 'Send request' }).click(); await expect(service.getByText(/Request sent/)).toBeVisible();
  await go(owner, '#/'); await owner.getByRole('link', { name: /^Approve or decline: REAP/ }).click(); await owner.getByRole('button', { name: 'Approve' }).click(); await expect(owner.getByText('Delegation approved.')).toBeVisible();

  // 10, 11 · A visit for a named technician, who loses the connection on site and measures in their own words.
  await go(service, '#/field'); const option = service.getByLabel(/^Job/).locator('option', { hasText: job }); await service.getByLabel(/^Job/).selectOption((await option.getAttribute('value'))!); const goes = service.getByLabel('Who goes').first(); await expect(goes).toBeEnabled();
  await goes.selectOption({ label: (await goes.locator('option').allTextContents()).find((x) => /field technician/i.test(x))! }); await service.getByRole('button', { name: 'Create visit' }).click(); await expect(service.getByText('Visit created. It is on the technician\'s list now.')).toBeVisible();
  const net = await context(browser, true), phone = await net.newPage(); await phone.goto(`${FIELD}/?as=${encodeURIComponent(at('field.technician'))}`); await phone.getByRole('link', { name: new RegExp(job) }).click(); await phone.getByRole('button', { name: 'Accept' }).click(); await phone.getByRole('button', { name: 'Download for offline use' }).click(); await expect(phone.getByText(/^Offline copy until/)).toBeVisible(); await phone.getByRole('button', { name: 'Start visit' }).click(); await expect(phone.getByLabel('What you observed')).toBeVisible();
  await net.setOffline(true); await phone.getByLabel('What you observed').fill('SYNTHETIC: left fan rattles'); await phone.getByRole('button', { name: 'Record observation' }).click(); await expect(phone.getByText('1 waiting to send')).toBeVisible();
  await phone.getByLabel(/^Parameter/).fill('DC string voltage'); await phone.getByLabel(/^Value/).fill('612'); await phone.getByLabel(/^Unit/).fill('V'); await phone.getByRole('button', { name: 'Record measurement' }).click(); await expect(phone.getByText('2 waiting to send')).toBeVisible();
  await net.setOffline(false); await expect(phone.getByText(/waiting to send/)).toHaveCount(0, { timeout: 20_000 }); await phone.getByRole('button', { name: 'Submit for review' }).click(); const sure = phone.getByRole('button', { name: /Submit (anyway|now)/ }); if (await sure.isVisible().catch(() => false)) await sure.click(); await expect(phone.getByText('submitted', { exact: true })).toBeVisible();

  // 12, 13 · A supervisor checks it; the job is closed with findings, and the customer confirms the work.
  const supervisor = await energyAs(browser, request, 'field.supervisor', '#/field'); await supervisor.getByRole('tab', { name: 'Review queue' }).click(); await supervisor.locator('div').filter({ hasText: job }).filter({ has: supervisor.getByRole('button', { name: 'Review' }) }).last().getByRole('button', { name: 'Review' }).click();
  await expect(supervisor.getByText('SYNTHETIC: left fan rattles')).toBeVisible(); await expect(supervisor.getByText(/dc string voltage.*612/i).first()).toBeVisible(); await supervisor.getByRole('button', { name: 'Verify recorded activity' }).click(); await expect(supervisor.getByText('The job itself is still open.')).toBeVisible();
  await go(manager, `#/site/${site}/maintenance`); await manager.getByRole('button', { name: 'Schedule' }).click(); await manager.getByRole('button', { name: /^Start/ }).first().click(); await manager.getByRole('button', { name: 'Close with findings' }).click(); await manager.getByLabel(/^Findings for/).fill('SYNTHETIC: fan cleaned and fastened.'); await manager.getByRole('button', { name: 'Close work order' }).click();
  await expect(manager.getByText(/^done$/i).first()).toBeVisible(); await go(owner, '#/'); await owner.getByRole('link', { name: new RegExp(`^Confirm or dispute: Finished work.*${job}`) }).click(); await owner.getByRole('button', { name: /^Confirm work done/ }).click(); await expect(owner.getByText(/confirmed/i).first()).toBeVisible();

  // 14, 15 · The report: prepared, approved by a second person, issued, accepted by the customer. Each finds it under "Waiting for you".
  await go(manager, `#/site/${site}/reports`); await manager.getByRole('button', { name: 'Prepare a report' }).click(); await manager.getByRole('button', { name: 'Prepare draft' }).click(); await manager.getByRole('button', { name: 'Submit for review' }).click(); await expect(manager.getByText('You prepared this revision, so a different person reviews and approves it.')).toBeVisible();
  await go(reviewer, '#/'); await reviewer.getByRole('link', { name: /^Review: Report TRP-/ }).click(); await reviewer.getByRole('button', { name: /^TRP-/ }).click(); await reviewer.getByRole('button', { name: 'Preview this revision' }).click(); await reviewer.getByRole('button', { name: 'Approve' }).click(); await reviewer.getByRole('dialog').getByRole('button', { name: 'Approve' }).click(); await expect(reviewer.getByText('Approved, not yet issued.')).toBeVisible();
  await go(manager, `#/site/${site}/reports`); await manager.getByRole('button', { name: /^TRP-/ }).click(); await manager.getByRole('button', { name: 'Issue', exact: true }).click(); await manager.getByRole('dialog').getByRole('button', { name: /^Issue/ }).click(); await expect(manager.getByText(/^Issued\./)).toBeVisible();
  await go(owner, '#/'); await owner.getByRole('link', { name: /^Accept or dispute: Report TRP-/ }).click(); await owner.getByRole('button', { name: /^TRP-/ }).click(); await owner.getByRole('button', { name: 'View issued document' }).click(); await owner.getByRole('button', { name: /^Accept revision/ }).click(); await expect(owner.getByText(/Accepted: your explicit decision/)).toBeVisible();
  // C.11E: answered once, the question is gone, also after opening the document again. Core refuses a second answer; the page no longer offers one.
  await expect(owner.getByText(/^You accepted revision 1 on /)).toBeVisible(); await owner.getByRole('button', { name: 'View issued document' }).click(); await expect(owner.getByRole('button', { name: /^(Accept revision|Dispute)/ })).toHaveCount(0);
  await go(owner, '#/'); await expect(owner.getByRole('heading', { name: 'Portfolio' })).toBeVisible(); await expect(owner.getByRole('row').filter({ hasText: 'SYNTHETIC hotel roof' })).toBeVisible(); await expect(owner.getByText('Waiting for you')).toHaveCount(0);

  // 16 · The customer takes everything along, and the file is whole.
  await go(owner, '#/privacy'); const saved = owner.waitForEvent('download'); await owner.getByRole('button', { name: 'Download the copy' }).click(); const file = await (await saved).path();
  expect(execFileSync('node', ['scripts/check-organisation-copy.mjs', file], { encoding: 'utf8' })).toMatch(new RegExp(`^${name}.* 0 documents, 2 report files\\nComplete`));

  // 17 · The farewell, without deleting anything (docs/112 §4; the whole way: c11b-leaving.test.ts).
  await go(owner, '#/field'); await owner.getByLabel(/^Reason/).fill('SYNTHETIC: the contract ends'); await owner.getByRole('button', { name: 'Revoke' }).click(); await expect(owner.getByText('revoked', { exact: true })).toBeVisible();
  const left = await (await request.get(`${API}/v1/platform/organisations/${org}/offboarding`, { headers: { authorization: `Bearer ${await token(request, 'admin')}` } })).json();
  expect(Object.fromEntries(left.toEnd.map((x: { key: string; open: number }) => [x.key, x.open]))).toMatchObject({ invitations: 0, delegations: 0, visits: 1, work: 0, reports: 0, members: 4 }); expect(left.copy.lastFinishedAt).not.toBeNull(); expect(left.deletion.available).toBe(false);
});
