#!/usr/bin/env node
// Draws the browser icons and the picture that social networks show (1200×630) from the logo and the site's own typeface.
//   node apps/website/scripts/make-brand-images.mjs     (needs Playwright's Chromium; the results are committed)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecosystemSvg, ICON, LOGO } from '../src/art.mjs';
import { PAGES } from '../src/content.mjs';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
for (const d of ['icons', 'social']) mkdirSync(path.join(here, d), { recursive: true });
const fonts = path.join(path.dirname(createRequire(import.meta.url).resolve('@fontsource/archivo/package.json')), 'files');
const face = (w) => `@font-face{font-family:Archivo;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(path.join(fonts, `archivo-latin-${w}-normal.woff2`)).toString('base64')})}`;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage();
const shot = async (w, h, html, transparent) => { await page.setViewportSize({ width: w, height: h }); await page.setContent(html); await page.evaluate(() => document.fonts.ready); return page.screenshot({ omitBackground: !!transparent }); };
const icon = (n) => shot(n, n, `<style>body{margin:0}svg{width:${n}px;height:${n}px;display:block}</style>${ICON}`, true);
writeFileSync(path.join(here, 'icons', 'apple-touch-icon.png'), await shot(180, 180, `<style>body{margin:0;background:#0B2627}svg{width:180px;height:180px;display:block}</style>${ICON}`));
// An .ico may hold a PNG: 6 bytes of header, 16 for the one entry, then the picture.
const png = await icon(32), ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico[6] = 32; ico[7] = 32; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync(path.join(here, 'icons', 'favicon.ico'), Buffer.concat([ico, png]));
writeFileSync(path.join(here, 'social', 'tropos-social.png'), await shot(1200, 630, `<style>${face(400)}${face(600)}body{margin:0;width:1200px;height:630px;overflow:hidden;font-family:Archivo;color:#F6F5F2;background:radial-gradient(900px 480px at 90% -10%,rgba(227,229,44,.14),transparent 62%),radial-gradient(800px 560px at -10% 120%,rgba(42,100,103,.6),transparent 60%),#0B2627;display:grid;grid-template-columns:600px 600px;align-items:center}
.eco-m,.eco-pulse,.eco-say{display:none}h1 em{font-style:normal;color:#E3E52C;display:block}.t{padding:0 0 0 72px}.b{display:flex;align-items:center;gap:14px;font-weight:600;letter-spacing:.13em;font-size:21px}.b svg{width:44px;height:44px}.b i{font-style:normal;font-weight:400;color:#B4CFCE}h1{font-size:53px;line-height:1.07;letter-spacing:-.03em;font-weight:600;margin:38px 0 22px}p{font-size:22px;line-height:1.45;color:#B4CFCE;margin:0;max-width:440px}.a svg{width:580px;height:auto}</style>
<div class="t"><div class="b">${LOGO}<span>TROPOS <i>SYSTEMS</i></span></div><h1>${PAGES[0].title.replace(/ (\w+)$/, ' <em>$1</em>')}</h1><p>${PAGES[0].eyebrow} by REAP.</p></div><div class="a">${ecosystemSvg(() => '#')}</div>`));
await browser.close();
console.log('icons and social picture written');
