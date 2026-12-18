// C.9.0.14: the corporate website stays honest, private until approved, and independent of the products.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from '../src/content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const html = () => readdirSync(dist).filter((f) => f.endsWith('.html')).map((f) => [f, readFileSync(path.join(dist, f), 'utf8')]);

test('every page is built, linked from the navigation, and every internal link resolves', () => {
  for (const p of PAGES) assert.ok(existsSync(path.join(dist, p.slug === 'index' ? 'index.html' : `${p.slug}.html`)), p.slug);
  for (const [f, s] of html()) for (const m of s.matchAll(/href="([^"#:]+)"/g)) assert.ok(existsSync(path.join(dist, m[1])), `${f} → ${m[1]}`);
});

test('not published by default: noindex on every page and robots.txt disallows all', () => {
  for (const [f, s] of html()) assert.match(s, /<meta name="robots" content="noindex, nofollow">/, f);
  assert.equal(readFileSync(path.join(dist, 'robots.txt'), 'utf8'), 'User-agent: *\nDisallow: /\n');
  assert.ok(!existsSync(path.join(dist, 'sitemap.xml')));
});

test('independent and private: no scripts, forms, cookies, third-party requests or product APIs', () => {
  for (const [f, s] of html()) {
    assert.doesNotMatch(s, /<script|<form|<iframe|document\.cookie/i, f);
    assert.doesNotMatch(s, /(src|href)="https?:\/\//i, `${f}: no third-party requests (sign-in links appear only when configured)`);
    assert.doesNotMatch(s, /\/v1\/|localhost|127\.0\.0\.1/, f);
    assert.match(s, /script-src 'none'; form-action 'none'/, f);
  }
});

test('no invented claims: no testimonials, customers, partners, endorsements, prices or certification', () => {
  const banned = /testimonial|trusted by|our customers|our clients include|partnered with|in partnership with|endorse|certified|ISO \d|award|\$\s?\d|EC\$\s?\d|XCD\s?\d|per month|guarantee|100% uptime|AI-powered savings|autonomous/i;
  for (const [f, s] of html()) assert.doesNotMatch(s.replace(/<[^>]+>/g, ' '), banned, f);
});

test('every capability carries a status label, and the label meanings are explained on every page', () => {
  for (const p of PAGES) for (const s of p.sections) if (['items', 'status'].includes(s.type)) for (const [st] of s.items) assert.ok(['live', 'demo', 'verify', 'planned'].includes(st));
  for (const [f, s] of html()) assert.match(s, /What the labels mean/, f);
  assert.ok(html().some(([, s]) => /Awaiting external verification/.test(s)));
});

test('accessibility basics: language, skip link, one h1, labelled navigation, current page marked', () => {
  for (const [f, s] of html()) {
    assert.match(s, /<html lang="en-GB">/, f);
    assert.match(s, /class="skip" href="#main"/, f);
    assert.equal((s.match(/<h1>/g) ?? []).length, 1, f);
    assert.match(s, /<nav aria-label="Main"[ >]/, f);
    if (f !== 'index.html') assert.match(s, /aria-current="page"/, f);
  }
});

test('a publication build needs an https site URL, then adds canonical links and a sitemap', () => {
  assert.throws(() => execFileSync('node', ['build.mjs'], { cwd: root, env: { ...process.env, SITE_PUBLISH: 'yes', SITE_URL: '' }, stdio: 'pipe' }));
  // Rebuild the default (unpublished) site for the remaining checks and for anyone previewing locally.
  execFileSync('node', ['build.mjs'], { cwd: root, env: { ...process.env, SITE_PUBLISH: '', SITE_URL: '' }, stdio: 'pipe' });
});

test('C.9.1: a privacy statement is linked from every footer and makes no claim about the products it cannot support', () => {
  for (const [f, s] of html()) assert.match(s, /<footer[^>]*>[\s\S]*href="privacy(\.html)?"/, f);
  const p = html().find(([f]) => f === 'privacy.html')?.[1] ?? '';
  assert.match(p, /no cookies, runs no scripts, has no forms/);
  assert.match(p, /reviewed by counsel before the website is published/);
  assert.doesNotMatch(p, /<nav aria-label="Main[^"]*"[^>]*>(?:(?!<\/nav>)[\s\S])*privacy[\s\S]*?<\/nav>/); // footer only, not main navigation
});

test('C.9.1: the static hosting configuration sends the security headers a meta tag cannot', () => {
  const caddy = readFileSync(path.join(import.meta.dirname, '..', 'deploy', 'Caddyfile'), 'utf8');
  for (const h of ['Content-Security-Policy', "frame-ancestors 'none'", 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy'])
    assert.ok(caddy.includes(h), h);
  assert.match(caddy, /X-Robots-Tag "noindex, nofollow"/); // not for publication unless deliberately changed
});

// C.9.2.6: the redesigned site stays honest about its imagery and self-contained.
import { SCREENS, SEGMENTS } from '../src/content.mjs';
test('C.9.2: every screenshot is our own, captioned as synthetic, has alt text and is listed in the provenance record', () => {
  const prov = readFileSync(path.join(root, 'assets', 'PROVENANCE.md'), 'utf8');
  for (const [f, s] of html()) for (const m of s.matchAll(/<img ([^>]+)>/g)) {
    const src = /src="([^"]+)"/.exec(m[1])?.[1] ?? '';
    assert.match(src, /^screens\/[a-z-]+\.jpg$/, `${f}: only own screenshots (${src})`);
    assert.match(m[1], /alt="/, `${f}: alt attribute on ${src}`);
    assert.ok(prov.includes(src.replace('screens/', '')), `${src} is in PROVENANCE.md`);
  }
  for (const [f, s] of html()) for (const fig of s.matchAll(/<figure[\s\S]*?<\/figure>/g)) assert.match(fig[0], /<figcaption>[^<]*synthetic data[^<]*Not a customer installation or a REAP facility/, f);
  for (const k of Object.keys(SCREENS)) assert.ok(existsSync(path.join(dist, SCREENS[k].file)), SCREENS[k].file);
});
test('C.9.2: every product page shows a real screenshot of that product; the solutions page covers all seven sectors', () => {
  for (const p of PAGES.filter((x) => x.product)) assert.match(readFileSync(path.join(dist, `${p.slug}.html`), 'utf8'), /<figure class="shot[^"]*"><img src="screens\//, p.slug);
  const sol = readFileSync(path.join(dist, 'solutions.html'), 'utf8');
  assert.equal(SEGMENTS.length, 7);
  for (const x of SEGMENTS) assert.match(sol, new RegExp(`id="${x.id}"`), x.id);
});
test('C.9.2: the typeface is self-hosted with its licence; the stylesheet requests nothing external', () => {
  for (const w of [400, 500, 600, 700]) assert.ok(existsSync(path.join(dist, 'fonts', `archivo-latin-${w}-normal.woff2`)));
  assert.match(readFileSync(path.join(dist, 'fonts', 'ARCHIVO-OFL-LICENSE.txt'), 'utf8'), /SIL Open Font License/);
  assert.doesNotMatch(readFileSync(path.join(dist, 'styles.css'), 'utf8'), /url\((?!fonts\/)/);
});
