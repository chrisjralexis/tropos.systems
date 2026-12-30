// C.11F: what a visitor does on the corporate website: cards, the picture view, the walk through an example and the ways to write to REAP. All of it
// works without a script, with a mouse, a finger or the keyboard. No mail is sent: the links are read, not opened.
import { test, expect, type Locator, type Page } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PRODUCTS = ['energy', 'field', 'edge', 'operations', 'driver', 'transition', 'intelligence'];
let server: ChildProcess, base = '', out = '';
test.beforeAll(async () => {
  out = mkdtempSync(path.join(tmpdir(), 'tropos-site-')); const env = { ...process.env, SITE_OUT: out }; // not the folder that c9-website.spec.ts builds into
  execFileSync('node', ['apps/website/build.mjs'], { stdio: 'pipe', env });
  server = spawn('node', ['apps/website/scripts/serve.mjs', '0'], { stdio: ['ignore', 'pipe', 'inherit'], env });
  base = await new Promise<string>((ok, no) => { server.stdout!.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(String(d)); if (m) ok(m[0]); }); server.on('exit', () => no(new Error('the preview server stopped'))); });
});
test.afterAll(() => { server.kill(); rmSync(out, { recursive: true, force: true }); });
test.use({ contextOptions: { reducedMotion: 'no-preference' } });
const still = (l: Locator) => l.evaluate((e) => Promise.all(e.getAnimations().filter((a) => a instanceof CSSTransition).map((a) => a.finished)).then(() => undefined, () => undefined));
const box = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const center = (l: Locator) => l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('a card rises a little under the pointer, touches no other card, moves nothing else, and does not flicker at its edge', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger does not hover');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.mouse.move(2, 2); await page.goto(`${base}/`);
  const cards = page.locator('.tiles > li'); expect(await cards.count()).toBe(7);
  for (let i = 0; i < 7; i++) {
    const card = cards.nth(i); await center(card); await page.mouse.move(2, 2); for (let k = 0; k < 7; k++) await still(cards.nth(k));
    const all = () => cards.evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); }));
    const rest = await box(card), before = await all();
    await page.mouse.move(rest.x + rest.w / 2, rest.y + rest.h - 2); // the lower edge, where a rising card loses the pointer
    await expect.poll(() => card.evaluate((e) => getComputedStyle(e).scale)).toBe('1.02'); await still(card);
    const up = await box(card), after = await all();
    expect(up.w / rest.w).toBeGreaterThan(1.01); expect(up.w / rest.w).toBeLessThan(1.04); expect(up.y).toBeLessThan(rest.y);
    for (const [k, a] of after.entries()) if (k !== i) { expect(a, `card ${k} moved`).toEqual(before[k]); const [l, t, r, b] = a as [number, number, number, number]; expect(up.x + up.w <= l + 1 || up.x >= r - 1 || up.y + up.h <= t + 1 || up.y >= b - 1, `card ${i} covers card ${k}`).toBe(true); }
    for (let n = 0; n < 6; n++) { await page.waitForTimeout(50); expect(await card.evaluate((e) => e.matches(':hover'))).toBe(true); }
    expect(await fits(page)).toBe(true);
  }
});

test('the whole card opens its page: from a corner, with the keyboard, and in a new tab', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'the next test');
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [from, list] of [['', '.tiles > li'], ['products/', '.cards > li'], ['energy/', '.related > li']] as const) {
    await page.goto(`${base}/${from}`); const n = await page.locator(list).count(); expect(n).toBeGreaterThan(2);
    for (let i = 0; i < n; i++) {
      await page.goto(`${base}/${from}`); const card = page.locator(list).nth(i), to = await card.locator('a').evaluate((a) => (a as HTMLAnchorElement).href);
      await center(card); const b = await box(card); await page.mouse.click(b.x + (i % 2 ? 9 : b.w - 9), b.y + (i % 3 ? 9 : b.h - 9));
      await expect(page, `${from} card ${i}`).toHaveURL(to); await expect(page.locator('h1')).toHaveText(/^Tropos /);
    }
  }
  await page.goto(`${base}/`); const first = page.locator('.tiles > li').first(), link = first.getByRole('link', { name: 'Tropos Energy' });
  await page.locator('.scenes details[open] a').last().focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await expect(link).toBeFocused();
  expect(await link.evaluate((a) => { const s = getComputedStyle(a, '::after'); return `${s.outlineStyle} ${s.outlineWidth}`; })).toBe('solid 3px');
  await center(first); const b = await box(first);
  const [tab] = await Promise.all([context.waitForEvent('page'), page.mouse.click(b.x + 20, b.y + b.h - 40, { button: 'middle' })]); await expect(tab).toHaveURL(`${base}/energy/`); await tab.close();
  await link.focus(); await page.keyboard.press('Enter'); await expect(page).toHaveURL(`${base}/energy/`);
  await page.goBack(); await expect(page).toHaveURL(`${base}/`);
});

test('a finger needs one tap, and sees no hover', async ({ browser, browserName }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(browserName === 'firefox' ? {} : { isMobile: true }) }), page = await ctx.newPage();
  for (const slug of PRODUCTS) {
    await page.goto(`${base}/`); const card = page.locator('.tiles > li').filter({ has: page.locator(`a[href="./${slug}/"]`) });
    await center(card); const b = await box(card); await page.touchscreen.tap(b.x + b.w - 20, b.y + b.h / 2); await expect(page).toHaveURL(`${base}/${slug}/`);
  }
  await ctx.close();
});

test('a page can be used from its first moment: nothing lies over it after a change of page', async ({ page }) => {
  // A fade between pages lay over the new one for 300 ms and took every press. Sampled in the page itself, because a test outside it comes too late.
  await page.addInitScript(() => { const seen: string[] = []; Object.assign(window, { seen }); addEventListener('pageshow', () => { const t = performance.now(), f = () => { seen.push(document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName ?? 'none'); if (performance.now() - t < 350) setTimeout(f, 25); else seen.push('end'); }; f(); }); });
  await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(`${base}/`);
  await page.locator('nav.desktop').getByRole('link', { name: 'Contact' }).click(); await expect(page).toHaveURL(`${base}/contact/`);
  const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen); await expect.poll(async () => (await seen()).at(-1)).toBe('end');
  expect((await seen()).length).toBeGreaterThan(5); expect(await seen()).not.toContain('HTML');
});

test('what one presses holds still: a card does not slide after a jump down the page', async ({ page }) => {
  // It moved by 22 px one frame after the jump, and a press near its edge missed it.
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const at of ['', 'products/', 'energy/', 'contact/']) {
    await page.goto(`${base}/${at}`); const cards = page.locator('.lift'); const n = await cards.count(); expect(n).toBeGreaterThan(2);
    for (let i = 0; i < n; i++) {
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      const [first, then] = await cards.nth(i).evaluate(async (e) => { const frame = () => new Promise(requestAnimationFrame); await frame(); await frame(); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const y = () => e.getBoundingClientRect().y, a = y(); for (let k = 0; k < 4; k++) await frame(); return [a, y()] as const; });
      expect(Math.abs(first - then), `${at} card ${i} moved`).toBeLessThan(1);
    }
  }
});

test('nobody who prefers less movement gets any from a card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(`${base}/`);
  const card = page.locator('.tiles > li').nth(1); await center(card);
  await page.evaluate(async () => { await document.fonts.ready; for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame); }); // the place after a scroll is settled only in a later frame
  const b = await box(card); await page.mouse.move(b.x + 40, b.y + 40);
  await page.waitForTimeout(100); expect(await box(card)).toEqual(b); expect(await card.evaluate((e) => getComputedStyle(e).scale)).toBe('none');
});

test('a picture opens large: the keyboard stays with it, Escape and Close lead back to where one was', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 }); await page.goto(`${base}/energy/`);
    const open = page.getByRole('button', { name: /Enlarge image/ }).nth(1), view = page.locator('#view-energyOverview'), close = view.getByRole('button', { name: 'Close' });
    await center(open); const at = await page.evaluate(() => Math.round(scrollY));
    await open.focus(); await page.keyboard.press('Enter'); await expect(view).toBeVisible(); await expect(close).toBeFocused();
    await expect(page.getByRole('link', { name: 'Products' }).first()).toBeHidden(); // nothing behind it can be reached
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest('#view-energyOverview')), 'the focus left the picture').toBe(true); }
    const img = view.locator('img'); await expect.poll(() => img.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(1600);
    expect((await box(img)).w, 'larger than on the page').toBeGreaterThan(width === 390 ? 800 : 1100); expect(await fits(page)).toBe(true);
    await page.keyboard.press('Escape'); await expect(view).toBeHidden(); await expect(open).toBeFocused(); expect(await page.evaluate(() => Math.round(scrollY))).toBe(at);
    await open.click(); await expect(view).toBeVisible(); await close.click(); await expect(view).toBeHidden(); await expect(page.locator('main')).toBeVisible();
  }
});

test('the example: one stage is open at a time, by pointer or keyboard, and says who is responsible', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${base}/energy/`);
    const stages = page.locator('.walk details'); expect(await stages.count()).toBe(6);
    for (const [i, who] of ['Asset manager', 'Asset manager or engineer', 'Engineer', 'Technician', 'Supervisor', 'Engineer and approver'].entries()) {
      if (i) { await stages.nth(i).locator('summary').focus(); await page.keyboard.press(i % 2 ? 'Enter' : 'Space'); }
      await expect(stages.nth(i)).toHaveAttribute('open', ''); expect(await page.locator('.walk details[open]').count(), 'one is open').toBe(1);
      await expect(stages.nth(i).locator('dd').first()).toHaveText(who); await expect(stages.nth(i).locator('dd').first()).toBeVisible();
      expect(await fits(page)).toBe(true);
    }
    // What belongs to the stage stays inside its section. Both are read in one go: the page still scrolls smoothly, and two readings differ by the way between.
    const over = await page.evaluate(() => document.querySelector('.walk details[open] .panel')!.getBoundingClientRect().bottom - document.querySelector('.s-walk')!.getBoundingClientRect().bottom);
    expect(over).toBeLessThanOrEqual(0);
  }
});

test('contact: the card is the link, the address on it can be selected, and nothing is asked of a server', async ({ page }) => {
  const sent: string[] = []; page.on('request', (r) => { if (r.method() !== 'GET' || !r.url().startsWith(base)) sent.push(r.url()); });
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${base}/contact/`); expect(await fits(page)).toBe(true);
    for (const name of ['enquiries', 'info', 'pilots', 'partnerships']) {
      const card = page.locator('.contacts').first().locator('li').filter({ hasText: `${name}@tropos.systems` }); await center(card); const b = await box(card);
      const under = (x: number, y: number) => page.evaluate(([a, c]) => { const e = document.elementFromPoint(a!, c!)!; return `${e.className} ${e.closest('a')?.getAttribute('href') ?? ''}`; }, [x, y]);
      expect(await under(b.x + b.w - 12, b.y + 12)).toContain(`mailto:${name}@tropos.systems?subject=Tropos%20Systems%20%7C%20`);
      const address = card.locator('.addr'), a = await box(address); expect(await under(a.x + a.w / 2, a.y + a.h / 2)).toContain('addr'); expect(a.x + a.w).toBeLessThanOrEqual(b.x + b.w);
      await page.mouse.click(a.x + a.w / 2, a.y + a.h / 2); expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe(`${name}@tropos.systems`);
    }
  }
  expect(sent).toEqual([]);
});

test('the picture of the platform leads to the seven products', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const slug of PRODUCTS) { await page.goto(`${base}/`); await page.locator(`.eco-node[href="./${slug}/"] .eco-box > rect`).click(); await expect(page).toHaveURL(`${base}/${slug}/`); }
});

// C.11G
test('the picture of the platform shows what works together, to a pointer and to the keyboard, and moves nothing', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a finger does not hover');
  await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(`${base}/`); const lime = 'rgb(227, 229, 44)';
  const lit = () => page.evaluate((c) => [...document.querySelectorAll('.eco-node')].filter((n) => getComputedStyle(n.querySelector('.eco-box > rect')!).stroke === c).map((n) => /n-(\w+)/.exec(n.getAttribute('class')!)![1]).sort(), lime);
  const says = () => page.evaluate(() => [...document.querySelectorAll('.eco-say')].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => [...e.children].map((t) => t.textContent).join(' ')));
  await page.evaluate(() => document.fonts.ready.then(() => undefined)); // the page is shorter in its own fonts than in the ones it begins with
  const height = () => page.evaluate(() => document.documentElement.scrollHeight), at = await height();
  await page.mouse.move(2, 2); expect(await lit()).toEqual([]); expect(await says()).toEqual(['Select a product to see what it does.']);
  for (const [k, near] of [['energy', ['edge', 'energy', 'field', 'intelligence', 'operations']], ['driver', ['driver', 'operations']], ['transition', ['transition']]] as const) {
    await page.locator(`.n-${k} .eco-box > rect`).hover(); await expect.poll(lit).toEqual([...near]); expect(await says()).toHaveLength(1); expect((await says())[0]).toMatch(new RegExp(k, 'i')); expect(await height()).toBe(at);
  }
  await page.mouse.move(2, 2); await expect.poll(says).toEqual(['Select a product to see what it does.']); await page.keyboard.press('Tab'); await page.locator('.n-edge').focus(); await expect.poll(async () => (await says())[0]).toMatch(/^Edge/);
});

test('See Tropos at work: one situation at a time, with the keyboard too, and the way on is a real page', async ({ page }) => {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${base}/`); const scenes = page.locator('.scenes details'); await expect(scenes).toHaveCount(3);
    for (const [i, slug] of ['energy', 'operations', 'transition'].entries()) {
      if (i) { await scenes.nth(i).locator('summary').focus(); await page.keyboard.press('Enter'); }
      await expect(page.locator('.scenes details[open]')).toHaveCount(1); await expect(scenes.nth(i).locator('ol > li')).toHaveCount(3); await expect(scenes.nth(i).locator('.onward a').last()).toHaveAttribute('href', `./${slug}/`); expect(await fits(page)).toBe(true);
      const over = await page.evaluate(() => document.querySelector('.scenes details[open] .panel')!.getBoundingClientRect().bottom - document.querySelector('.s-work')!.getBoundingClientRect().bottom); expect(over).toBeLessThanOrEqual(0);
    }
  }
});

test('partners and investors: found from the menu at any width, the offers stay readable as a table and as blocks', async ({ page }) => {
  for (const width of [320, 430, 768, 941, 1280]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${base}/`);
    if (width <= 940) await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('link', { name: 'Partners & investors' }).filter({ visible: true }).first().click(); await expect(page).toHaveURL(`${base}/partners/`);
    await expect(page.getByRole('table')).toHaveCount(1); await expect(page.getByRole('row')).toHaveCount(7); await expect(page.getByRole('cell', { name: 'Licence under a formal agreement' })).toBeVisible(); expect(await fits(page)).toBe(true);
    await page.locator('main .hero').getByRole('link', { name: 'Further information' }).click(); await expect(page.locator('#information')).toBeInViewport();
  }
});

test('with larger text nothing runs into the next section, on the pages with an example', async ({ page }) => {
  for (const [at, box_] of [['', '.s-work'], ['energy/', '.s-walk']] as const) for (const width of [1000, 1280, 1440]) for (const size of ['100%', '150%', '200%']) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(`${base}/${at}`); await page.evaluate((x) => { document.documentElement.style.fontSize = x; }, size);
    const n = await page.locator(`${box_} details`).count();
    for (let i = 0; i < n; i++) {
      if (i) await page.locator(`${box_} summary`).nth(i).evaluate((e) => (e as HTMLElement).click());
      const room = await page.evaluate((x) => { const s = document.querySelector(x)!; return s.getBoundingClientRect().bottom - s.querySelector('details[open] .panel')!.getBoundingClientRect().bottom; }, box_);
      expect(room, `${at} ${width} ${size} part ${i + 1}`).toBeGreaterThanOrEqual(40);
    }
    expect(await fits(page), `${at} ${width} ${size}`).toBe(true);
  }
});

test('an address that names a place on the page goes there when it is opened directly, clear of the header', async ({ browser }) => {
  for (const [at, id] of [['partners/', 'information'], ['products/', 'mobility'], ['solutions/', 'fleets']] as const) for (const [width, height] of [[390, 844], [941, 800], [1440, 900]] as const) {
    const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'no-preference' }), page = await ctx.newPage(); // nothing in the cache, as for a first visit
    await page.goto(`${base}/${at}#${id}`); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400);
    const [top, bar] = await page.evaluate((x) => [document.getElementById(x)!.getBoundingClientRect().top, document.querySelector('header.site')!.getBoundingClientRect().bottom] as const, id);
    expect(top - bar, `${at}#${id} at ${width}`).toBeGreaterThanOrEqual(0); expect(top - bar, `${at}#${id} at ${width}`).toBeLessThan(60); await ctx.close();
  }
});

test('the menu of a phone: the keyboard does not reach what lies under it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${base}/`); await page.getByRole('button', { name: 'Menu' }).focus(); await page.keyboard.press('Enter'); await expect(page.locator('#menu-site')).toBeVisible();
  for (let i = 0; i < 20; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('main, footer'))).toBe(false); }
  await page.keyboard.press('Escape'); await expect(page.locator('main')).toBeVisible();
});
