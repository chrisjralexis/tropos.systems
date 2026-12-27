// Tropos Systems website stylesheet (C.9.2.6; refined C.10.6 and C.11F). Also used by the Experience Centre (tools/public-demo). Brand: deep teal, off-white and lime (the products' palette).
// Self-hosted Archivo; no external requests, no scripts. Responsive from 320 px; focus always visible.
// Movement is progressive: everything is readable without it, in browsers that do not know it, in print, and for people who
// prefer reduced motion. Durations follow the design system (120, 180, 260 ms); an entrance takes up to 600 ms, once.
// {{font-400}} … {{font-700}}: build.mjs puts the published names of the font files here.
import { ECO_CSS } from './art.mjs';

export const CSS = `@font-face{font-family:Archivo;font-style:normal;font-weight:400;font-display:swap;src:url({{font-400}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:500;font-display:swap;src:url({{font-500}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:600;font-display:swap;src:url({{font-600}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:700;font-display:swap;src:url({{font-700}}) format("woff2")}
:root{--surface:#F6F5F2;--card:#FFFFFF;--line:#E4E2DD;--line2:#D8D5CF;--text:#14151A;--text2:#4A4D5E;--muted:#5F6270;--brand:#174C4F;--deep:#0B2627;--deep2:#0E2E30;
--accent:#1F5C5F;--edge:#8FB8B6;--teal50:#EAF2F1;--lime:#E3E52C;--onDark:#F6F5F2;--onDarkMuted:#B4CFCE;--ok:#0A6E55;--okBg:#E6F4F0;--warn:#7A5510;--warnBg:#FCF3E2;--info:#2B4171;--infoBg:#EAEEF7;--plan:#54576A;--planBg:#F0EEE8;
--r:16px;--shadow:0 1px 2px rgba(11,38,39,.05),0 14px 34px -18px rgba(11,38,39,.22);--fast:120ms;--base:180ms;--slow:260ms;--ease:cubic-bezier(.2,.7,.3,1);--bar:68px}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:calc(var(--bar) + 16px)}
body{margin:0;background:var(--surface);color:var(--text);font:400 1.0625rem/1.62 Archivo,"Helvetica Neue",Arial,sans-serif}
img{max-width:100%;height:auto;display:block}
a{color:var(--accent);text-underline-offset:3px}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
header.site a:focus-visible,header.site button:focus-visible,.hero a:focus-visible,.cta a:focus-visible,section.dark a:focus-visible,footer a:focus-visible,.menu a:focus-visible,.menu button:focus-visible{outline-color:var(--lime)}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:absolute;left:-9999px}.skip:focus{left:16px;top:10px;background:#fff;color:var(--deep);padding:10px 14px;z-index:50;border-radius:8px;font-weight:600}
.wrap{max-width:1200px;margin:0 auto;padding:0 20px}
h1,h2,h3{letter-spacing:-.02em;line-height:1.14;text-wrap:balance}
.nb{white-space:nowrap}
h2{font-size:clamp(1.6875rem,3.1vw,2.5rem);font-weight:600;margin:0 0 16px}
h3{font-size:1.1875rem;font-weight:600;margin:0 0 8px;letter-spacing:-.012em}
p{text-wrap:pretty}
/* Header and menus. Both menus are popovers: they open and close without a script, close on Escape and on a press outside. */
header.site{background:var(--deep);color:var(--onDark);position:sticky;top:0;z-index:10;border-bottom:1px solid rgba(255,255,255,.09)}
.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 16px;min-height:var(--bar)}
.brand{color:var(--onDark);text-decoration:none;display:inline-flex;align-items:center;gap:10px;font-weight:600;letter-spacing:.13em;font-size:.875rem;white-space:nowrap}
.brand b{font-weight:400;color:var(--onDarkMuted)}.brand svg{width:30px;height:30px;flex:none}
nav.desktop ul{list-style:none;margin:0;padding:0;display:flex;align-items:center;gap:2px}
nav.desktop li{display:flex;align-items:center}
nav.desktop a{color:var(--onDarkMuted);text-decoration:none;font-size:.9375rem;font-weight:500;padding:9px 13px;border-radius:9px;position:relative;transition:color var(--fast) var(--ease),background var(--fast) var(--ease)}
nav.desktop a:hover{color:var(--onDark);background:rgba(255,255,255,.07)}
nav.desktop a[aria-current]{color:var(--onDark)}
nav.desktop a::after{content:"";position:absolute;left:13px;right:13px;bottom:3px;height:2px;border-radius:2px;background:var(--lime);scale:0 1;transition:scale var(--base) var(--ease)}nav.desktop a:hover::after,nav.desktop a[aria-current]::after{scale:1 1}
nav.desktop a.pill{border:1px solid rgba(255,255,255,.3);color:var(--onDark);padding-inline:17px;margin-left:10px}nav.desktop a.pill::after{display:none}nav.desktop a.pill:hover{border-color:var(--lime)}nav.desktop a.pill[aria-current]{border-color:var(--lime);color:var(--lime)}
.menu-btn{font:inherit;font-size:.9375rem;font-weight:500;color:var(--onDark);background:transparent;border:1px solid rgba(255,255,255,.28);border-radius:9px;min-height:44px;padding:0 16px;cursor:pointer;display:none;align-items:center;gap:9px}
.menu-btn:hover,.more-btn:hover{background:rgba(255,255,255,.08)}
.more-btn{font:inherit;color:var(--onDarkMuted);background:transparent;border:0;border-radius:8px;width:32px;height:38px;cursor:pointer;display:grid;place-items:center}
.more-btn svg{width:12px;height:12px;transition:rotate var(--base) var(--ease)}nav.desktop li:has(.more-btn){position:relative}body:has(#menu-products:popover-open) .more-btn{color:var(--lime)}body:has(#menu-products:popover-open) .more-btn svg{rotate:180deg}
.menu{position:fixed;inset:var(--bar) 0 auto 0;width:100%;max-width:none;margin:0;border:0;padding:0;background:var(--deep2);color:var(--onDark);border-bottom:1px solid rgba(255,255,255,.12);box-shadow:0 30px 50px -20px rgba(0,0,0,.5);max-height:calc(100vh - var(--bar));max-height:calc(100dvh - var(--bar));overflow:auto}
.menu::backdrop{background:rgba(6,20,21,.45)}
/* A press outside closes the menu and does nothing else: it does not open what happens to lie under it. */
body:has(.menu:popover-open)>:is(main,footer){pointer-events:none}
/* The menu of a phone covers the page: what lies under it cannot be reached with the keyboard either. */
body:has(.menu.phone:popover-open)>:is(main,footer){visibility:hidden}.menu.phone{min-height:calc(100dvh - var(--bar))}
.menu .groups{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:12px 40px;padding:30px 20px 34px}
.menu h2{font-size:.75rem;letter-spacing:.12em;text-transform:uppercase;color:var(--onDarkMuted);margin:0 0 8px;font-weight:500}
.menu ul{list-style:none;margin:0;padding:0}
.menu .p{display:grid;grid-template-columns:34px 1fr;gap:2px 12px;align-items:start;padding:10px;margin:0 -10px;border-radius:10px;text-decoration:none;color:var(--onDark);transition:background var(--fast) var(--ease)}
.menu .p:hover,.menu .p[aria-current]{background:rgba(255,255,255,.07)}
.menu .p .picon{grid-row:span 2;width:24px;height:24px;margin-top:2px;color:var(--lime)}
.menu .p b{font-weight:600;font-size:1rem}.menu .p span{color:var(--onDarkMuted);font-size:.875rem;line-height:1.4}
.menu .all{grid-column:1/-1;margin-bottom:0;border-top:1px solid rgba(255,255,255,.1);padding-top:16px;margin-top:4px}
.menu .all a,.menu.phone .plain a{color:var(--onDark);font-weight:600;text-decoration:none;display:inline-flex;align-items:center;min-height:44px}
.menu.phone .groups{grid-template-columns:1fr;gap:20px;padding:20px}
.menu.phone .plain{display:grid;grid-template-columns:1fr 1fr;gap:0 16px;padding-bottom:4px}.menu.phone .plain{grid-template-columns:repeat(3,auto)!important;justify-content:space-between}.menu.phone .plain .long{grid-column:1/-1}.menu.phone .plain .btn{grid-column:1/-1;margin-top:10px;color:var(--deep);justify-content:center}.menu.phone .all{margin:0;padding-top:8px}
.menu.phone .plain a{display:flex;font-size:1.125rem}
.menu.phone .plain a[aria-current]{color:var(--lime)}
@media (max-width:359px){.brand b{display:none}}
@media (max-width:940px){nav.desktop{display:none}.menu-btn{display:inline-flex}}
@media (min-width:941px){.menu.phone{display:none}}
@supports not selector(:popover-open){[popover]{display:none}.more-btn,.menu-btn{display:none!important}@media (max-width:940px){nav.desktop{display:block}nav.desktop ul{flex-wrap:wrap}.bar{flex-wrap:wrap;padding-block:10px}}}
/* Hero */
.hero{background:radial-gradient(1100px 520px at 88% -8%,rgba(227,229,44,.11),transparent 62%),radial-gradient(900px 620px at -8% 118%,rgba(42,100,103,.6),transparent 60%),var(--deep);color:var(--onDark);padding:52px 0 60px;overflow:hidden}
.hero.home{padding:clamp(40px,5vw,68px) 0 clamp(44px,5vw,68px)}
.hero-grid{display:grid;gap:44px;align-items:center}
.hero.with-art .hero-grid{grid-template-columns:minmax(0,1fr) minmax(0,1.06fr)}
.hero.with-phone .hero-grid{grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr)}
@media (max-width:920px){.hero.with-art .hero-grid,.hero.with-phone .hero-grid{grid-template-columns:1fr}}
.crumbs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 22px;padding:0;list-style:none;font-size:.875rem;color:var(--onDarkMuted)}
.crumbs a{color:var(--onDarkMuted);display:inline-block;padding:5px 0;margin:-5px 0}.crumbs a:hover{color:var(--onDark)}.crumbs li+li::before{content:"/";margin-right:8px;opacity:.6}
.eyebrow{display:flex;align-items:center;gap:10px;margin:0 0 16px;font-weight:500;font-size:.875rem;line-height:1.3;color:var(--lime)}
.eyebrow .picon{width:26px;height:26px}
.hero h1{font-size:clamp(2.1875rem,5vw,3.875rem);font-weight:600;margin:0 0 20px;max-width:17ch;letter-spacing:-.03em;line-height:1.05}
.hero:not(.home) h1{font-size:clamp(2.0625rem,4.3vw,3.25rem);max-width:20ch}
.home h1{max-width:none}.home h1 .hl{display:block;color:var(--lime)}.by{margin:16px 0 0;font-size:.9375rem;line-height:1.5;color:var(--onDarkMuted);max-width:56ch}
.strap{font-size:clamp(1.25rem,2.1vw,1.625rem);line-height:1.32;letter-spacing:-.012em;font-weight:500;color:var(--onDark);max-width:30ch;margin:0 0 16px;text-wrap:balance}
.hero-stage{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;align-items:start;margin:24px 0 0;font-size:.9375rem;line-height:1.5;color:var(--onDarkMuted);max-width:60ch}@media (max-width:480px){.hero-stage{grid-template-columns:1fr;justify-items:start}}
.hero-more{margin:22px 0 0}.hero-more{display:flex;flex-wrap:wrap;gap:4px 28px}@media (max-width:480px){.hero-more{gap:4px 20px;font-size:.9688rem}}.hero-more a{color:var(--onDark);font-weight:500;display:inline-block;padding:4px 0;text-decoration-color:rgba(246,245,242,.4)}.hero-more a:hover{text-decoration-color:var(--lime)}
.hero .lede{color:var(--onDarkMuted);font-size:clamp(1.0625rem,1.55vw,1.25rem);line-height:1.55;max-width:58ch;margin:0}
.ctas{display:flex;flex-wrap:wrap;gap:12px;margin:32px 0 0}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:48px;padding:10px 22px;border-radius:10px;background:var(--lime);color:var(--deep);font-weight:600;line-height:1.3;text-align:center;text-decoration:none;border:1px solid var(--lime);transition:background var(--fast) var(--ease),border-color var(--fast) var(--ease),scale var(--fast) var(--ease)}
.btn:hover{background:#EFF063;border-color:#EFF063}.btn:active{background:#CFD126;scale:.985}
.btn.ghost{background:transparent;color:var(--onDark);border-color:rgba(246,245,242,.38)}.btn.ghost:hover{background:rgba(255,255,255,.08);border-color:rgba(246,245,242,.7)}
.arrow{display:inline-block;transition:translate var(--base) var(--ease)}a:hover>.arrow,a:hover .arrow{translate:4px 0}
.hero-art>.eco{width:100%;height:auto;display:block}@media (max-width:920px){.hero-art>.eco{max-width:480px;margin-inline:auto}}
.eco-box{transform-box:fill-box;transform-origin:center;transition:transform var(--slow) var(--ease)}.eco-box>rect,.eco-link{transition:stroke var(--base) var(--ease),fill var(--base) var(--ease)}
.eco-node:focus{outline:none}.eco-node:focus-visible .eco-box>rect{stroke:var(--lime);stroke-width:3}
.eco-node:focus-visible .eco-link{stroke:var(--lime)}.eco-m{display:none}
@media (hover:hover){.eco-node:hover .eco-link{stroke:var(--lime)}.eco-node:hover .eco-box>rect{stroke:var(--lime);fill:#154447}.eco-node:hover .eco-box{transform:scale(1.05)}}
.eco-rel{transition:stroke var(--base) var(--ease)}.eco-say{pointer-events:none}.eco-node .eco-say{visibility:hidden}.eco-node:is(:hover,:focus-visible) .eco-say{visibility:visible}.eco-node:is(:hover,:focus-visible)~.eco-ask{visibility:hidden}.eco:hover .eco-node:not(:hover) .eco-say{visibility:hidden}
${ECO_CSS}
@media (hover:none){.eco-say{display:none}}
/* On a phone the picture is a third of its size: only the names, large enough to read (C.11C). */
@media (max-width:1100px){.eco-w,.eco-i{display:none}.eco-m{display:block}}
@media (max-width:480px){.eco-box>rect{transform:scale(1.08,1.12);transform-box:fill-box;transform-origin:center}}
/* One behaviour for everything that can be opened: a card is one link, its whole surface. The link of its heading (or its action) is stretched over it, so
   a new tab, the context menu, the keyboard and a screen reader work as with any link. The stretched part reaches a little below the card: a card that
   rises under the pointer would otherwise lose it at its lower edge, and flicker. */
.lift{position:relative;border:1px solid var(--line2);background:var(--card);transition:border-color var(--base) var(--ease),box-shadow 220ms var(--ease),scale 220ms var(--ease),translate 220ms var(--ease)}
.lift h3 a{color:inherit;text-decoration:none}.lift a.go{text-decoration:none}.lift a::after{content:"";position:absolute;inset:0 0 -9px;border-radius:inherit}
.lift .picon,.lift .cicon{transition:color var(--base) var(--ease),background var(--base) var(--ease),scale 220ms var(--ease)}
.lift .go{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:.9688rem;color:var(--accent)}
@media (hover:hover) and (pointer:fine){.lift:hover{border-color:var(--edge);box-shadow:0 2px 4px rgba(11,38,39,.05),0 24px 44px -22px rgba(11,38,39,.36);scale:1.02;translate:0 -4px;z-index:2}.lift:hover .picon{scale:1.1}.lift:hover .arrow{translate:5px 0}}
.lift:has(a:active){scale:.992;translate:0 0;transition-duration:var(--fast)}
.lift a:focus-visible::after{outline:3px solid var(--accent);outline-offset:3px;inset:0}.lift a:focus-visible{outline:none}
/* Pictures, and their large view */
.shot{margin:0}.zoom{display:block;width:100%;position:relative;padding:0;border:0;background:none;font:inherit;cursor:zoom-in;border-radius:12px}
.shot img{width:100%;border-radius:12px;border:1px solid var(--line2);box-shadow:var(--shadow);background:#fff;transition:border-color var(--base) var(--ease),scale var(--slow) var(--ease)}
.zoom-hint{position:absolute;right:14px;bottom:-14px;box-shadow:0 0 0 3px var(--surface);width:40px;height:40px;border-radius:50%;background:rgba(11,38,39,.86);color:var(--lime);display:grid;place-items:center;transition:scale var(--base) var(--ease)}.zoom-hint svg{width:20px;height:20px}
.zoom:focus-visible{outline:3px solid var(--accent);outline-offset:4px;border-radius:12px}.hero .zoom:focus-visible{outline-color:var(--lime)}
@media (hover:hover) and (pointer:fine){.zoom:hover img{scale:1.012;border-color:var(--edge)}.zoom:hover .zoom-hint{scale:1.12}}
.shot figcaption{font-size:.875rem;line-height:1.5;color:var(--text2);margin-top:12px;padding-right:58px}.shot.phone figcaption{padding-right:0}.sample{display:inline-block;font-size:.75rem;font-weight:500;line-height:1.4;border:1px solid var(--line2);border-radius:999px;padding:1px 9px;margin-right:8px;color:var(--muted);background:var(--card)}
.hero .shot figcaption{color:var(--onDarkMuted)}.hero .sample{background:transparent;color:var(--onDarkMuted);border-color:rgba(255,255,255,.3)}
.shot.framed img{border-color:rgba(255,255,255,.16);box-shadow:0 34px 70px -28px rgba(0,0,0,.65)}
.shot.phone{max-width:290px;margin-inline:auto}.shot.phone img{border-radius:30px;border:7px solid #1b1d22}.shot.phone .zoom,.shot.phone .zoom:focus-visible{border-radius:30px}.shot.phone .zoom-hint{right:20px;bottom:20px;box-shadow:none}.hero .zoom-hint{box-shadow:0 0 0 3px var(--deep);background:var(--lime);color:var(--deep)}
.view{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:0;background:#071B1C;color:var(--onDark);overflow:hidden}.view:popover-open{display:flex;flex-direction:column}
.view-bar{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 20px;border-bottom:1px solid rgba(255,255,255,.12)}.view-bar p{margin:0;font-size:.9375rem;line-height:1.45}.view-bar b{font-weight:500}.view-bar span{color:var(--onDarkMuted)}
.view-bar button{font:inherit;font-weight:600;font-size:.9375rem;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:10px;background:var(--lime);color:var(--deep);border:0;cursor:pointer;flex:none}.view-bar button svg{width:18px;height:18px}
.view-img{flex:1;min-height:0;overflow:auto;padding:20px;display:grid}.view-img img{margin:auto;width:min(1600px,max(100%,820px));max-width:none;border-radius:8px}.view-img.phone img{width:min(100%,480px)}
.view :focus-visible{outline:3px solid var(--lime);outline-offset:3px}.view-img:focus-visible{outline-offset:-4px}
/* While a picture is enlarged nothing behind it can be reached, by the keyboard either. */
html:has(.view:popover-open){overflow:hidden}body:has(.view:popover-open)>:is(.skip,header,main,footer){visibility:hidden}
/* Sections */
main section{padding:clamp(48px,6vw,80px) 0}main section.slim{padding:clamp(32px,4vw,48px) 0}
main section.tinted{background:#EFEDE7}section.dark{background:var(--deep2);color:var(--onDark)}section.dark p{color:var(--onDarkMuted)}
.intro{max-width:66ch;color:var(--text2);margin:0 0 32px;font-size:1.125rem}
.split{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.4fr);gap:28px 64px}
@media (max-width:900px){.split{grid-template-columns:1fr;gap:4px}}
@media (min-width:901px){.split>.head{position:sticky;top:calc(var(--bar) + 32px);align-self:start}}
.caps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:30px 44px;margin-top:8px}@media (min-width:1060px){.caps:has(>:nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr));gap:30px 32px}}
.capability{border-top:1px solid var(--line2);padding-top:18px}.capability p{margin:0;color:var(--text2)}.capability .cap-mail{margin-top:10px}
/* What REAP offers first */
.service{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:36px 72px;align-items:start}@media (max-width:900px){.service{grid-template-columns:1fr}}
.service .intro{margin-bottom:24px}.service .textlink{color:var(--lime)}.service-note{border-left:2px solid var(--lime);padding-left:18px;margin:0 0 22px}.service-note p{margin:10px 0 0;font-size:.9688rem}
.offer{list-style:none;margin:0;padding:0;counter-reset:o}.offer li{counter-increment:o;display:grid;grid-template-columns:44px minmax(0,1fr);border-top:1px solid rgba(255,255,255,.16);padding:18px 0}.offer li:last-child{border-bottom:1px solid rgba(255,255,255,.16)}
.offer li::before{content:"0" counter(o);grid-row:span 2;color:var(--lime);font-weight:500;font-size:.9375rem;padding-top:2px}.offer h3{margin:0 0 4px}.offer p{margin:0}
/* The seven products on the home page */
.tiles{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px}
.tile{border-radius:18px;padding:24px;display:flex;flex-direction:column;min-width:0}.tile-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px}
.tile .picon{width:32px;height:32px;color:var(--accent);flex:none}.tile h3{font-size:1.25rem;margin:0 0 6px}.tile p{margin:0 0 16px;color:var(--text2);font-size:1rem;line-height:1.55}.tile .go{margin-top:auto;line-height:1.3}
.tile:nth-child(n+6){grid-column:span 2}.tile.lead{grid-column:span 2;grid-row:span 2;background:var(--deep2);border-color:var(--deep2);color:var(--onDark);overflow:hidden;padding:30px 30px 0}
.tile.lead .picon,.tile.lead .go{color:var(--lime)}.tile.lead h3{font-size:1.75rem}.tile.lead p{color:var(--onDarkMuted);font-size:1.0625rem;max-width:46ch}.tile.lead .go{margin:0 0 26px}
.tile-pic{display:block;margin:auto -30px 0 0;flex:1 0 230px;height:0;overflow:hidden;border-radius:12px 0 0;border:1px solid rgba(255,255,255,.18);border-width:1px 0 0 1px}.tile-pic img{width:118%;max-width:none}
@media (max-width:1040px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.tile:nth-child(n+6){grid-column:auto}.tile:last-child{grid-column:auto}}
.hero.home+section{padding-top:clamp(48px,6vw,88px)}
/* On a phone the other six are rows: icon, name with its state, arrow. */
@media (max-width:620px){.tiles{grid-template-columns:1fr;gap:12px}.tile.lead{grid-column:auto;padding:24px 24px 0}.tile-pic{flex:none;height:170px;margin-right:-24px}
.tile:not(.lead){display:grid;grid-template-columns:30px minmax(0,1fr) 20px;gap:4px 14px;padding:18px;align-items:start}.tile:not(.lead) .tile-top{display:contents}.tile:not(.lead) .picon{grid-area:1/1/span 3/auto;width:28px;height:28px}.tile:not(.lead) h3{grid-area:1/2;margin:0}.tile:not(.lead) p{grid-area:2/2;margin:0;font-size:.9688rem;line-height:1.5}.tile:not(.lead) .tag{grid-area:3/2;justify-self:start;margin-top:6px}.tile:not(.lead) .go{grid-area:1/3;margin:0}.tile:not(.lead) .go .w{display:none}}
/* The walk through one example. In every browser it is a list of six parts of which one is open; where there is room, the open part stands beside the list. */
.walk details{border-top:1px solid var(--line2)}.walk details:last-of-type{border-bottom:1px solid var(--line2)}
.walk summary{display:flex;align-items:center;gap:16px;padding:16px 8px 16px 0;cursor:pointer;list-style:none;font-weight:600;font-size:1.125rem;letter-spacing:-.01em;min-height:60px;transition:color var(--fast) var(--ease),background var(--fast) var(--ease)}.walk summary::-webkit-details-marker{display:none}
.walk .n{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:.9375rem;font-weight:600;background:var(--teal50);color:var(--accent);transition:background var(--base) var(--ease),color var(--base) var(--ease)}
.walk summary:hover{color:var(--accent)}.walk details[open] .n{background:var(--deep2);color:var(--lime)}.walk details[open] summary{color:var(--accent)}
.panel{padding:4px 0 28px}.panel-text p{color:var(--text2);margin:20px 0 14px;max-width:64ch}.panel dl{margin:0;display:flex;flex-wrap:wrap;gap:12px 40px}.panel dt{font-size:.875rem;color:var(--muted)}.panel dd{margin:0;font-weight:600}.walk-none{display:none}
.panel .shot.phone{max-width:none;background:var(--teal50);border-radius:12px;padding:24px 24px 0}.panel .shot.phone .zoom{max-width:240px;margin:auto;height:min(400px,60vh);overflow:hidden;border-radius:30px 30px 0 0}.panel .shot.phone figcaption{padding:12px 0 16px;margin:0;border-top:1px solid var(--line2)}
@supports selector(::details-content){@media (min-width:1000px){
/* The open part is a cell of the grid, so that it makes room for itself at any size of text (C.11G: placed freely, it ran into the next section). */
.walk{display:grid;grid-template-columns:minmax(0,36fr) minmax(0,61fr);column-gap:3%;grid-template-rows:repeat(6,max-content) 1fr;align-items:start}.walk details{display:contents}.walk details::details-content{grid-column:2;grid-row:1/-1}.walk details:not([open])::details-content{display:none}.walk summary{grid-column:1;padding:12px 16px 12px 12px;border-radius:12px;margin-bottom:6px;border:1px solid transparent}.walk summary:hover{background:rgba(255,255,255,.7)}
.walk details[open] summary{background:var(--card);border-color:var(--line2);box-shadow:inset 3px 0 0 var(--accent)}
.panel{padding:0}.walk-none{grid-column:2;grid-row:1/-1;height:440px;margin:0;border:1px dashed var(--line2);border-radius:14px;place-items:center;color:var(--muted);padding:20px;text-align:center}.walk:not(:has(details[open])) .walk-none{display:grid}
}}
/* Situations: the same parts as the walk, without numbers. */
.scenes summary{align-items:flex-start}.scenes .t small{display:block;font-size:.875rem;font-weight:500;color:var(--muted);letter-spacing:0;margin-top:3px}.scenes .panel-text .case{color:var(--text);font-size:1.0625rem}.scenes .panel-text ol{list-style:none;margin:0;padding:0;counter-reset:c;display:grid;gap:10px;max-width:66ch;color:var(--text2)}.scenes .panel-text ol li{counter-increment:c;display:grid;grid-template-columns:26px minmax(0,1fr)}.scenes .panel-text ol li::before{content:counter(c);font-weight:600;color:var(--accent)}
.scenes summary::after{content:"";flex:none;width:9px;height:9px;margin:7px 4px 0 auto;border:solid var(--accent);border-width:0 2px 2px 0;rotate:45deg;transition:rotate var(--base) var(--ease)}.scenes details[open] summary::after{rotate:225deg}
@supports selector(::details-content){@media (min-width:1000px){/* three in a row, and the open one below: words on the left, its picture on the right */
.scenes{grid-template-columns:repeat(3,minmax(0,1fr));column-gap:14px;grid-template-rows:auto auto}.walk.scenes summary{grid-column:auto;grid-row:1;height:100%;margin:0;padding:16px 18px;background:rgba(255,255,255,.55);border-color:var(--line2)}.walk.scenes details[open] summary{background:var(--card);box-shadow:inset 0 3px 0 var(--accent)}.scenes summary::after{display:none}
.walk.scenes details::details-content,.scenes .walk-none{grid-column:1/-1;grid-row:2;margin-top:28px}.scenes .panel{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:44px;align-items:center}.scenes .panel-text{order:-1}.scenes .panel-text .case{margin-top:0}
}}
.onward{display:flex;flex-wrap:wrap;align-items:center;gap:10px 28px;margin:22px 0 0!important}
/* What has to be managed */
.challenge{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:32px 72px}@media (max-width:900px){.challenge{grid-template-columns:1fr}}@media (min-width:901px){.challenge>.head{position:sticky;top:calc(var(--bar) + 32px);align-self:start}}.challenge .intro{margin:0}
.rows{list-style:none;margin:0;padding:0}.rows li{border-top:1px solid var(--line2);padding:24px 0}.rows li:last-child{border-bottom:1px solid var(--line2)}.rows h3{font-size:1.375rem}.rows p{margin:0 0 10px;color:var(--text2);max-width:58ch}
/* Partners and investors */
.sequence{list-style:none;margin:0;padding:0;counter-reset:q}.sequence li{counter-increment:q;display:grid;grid-template-columns:40px minmax(0,1.6fr) minmax(0,1fr) max-content;gap:8px 28px;align-items:center;border-top:1px solid var(--line2);padding:24px 0}.sequence li:last-child{border-bottom:1px solid var(--line2)}.sequence li::before{content:counter(q);width:36px;height:36px;border-radius:50%;background:var(--deep2);color:var(--lime);display:grid;place-items:center;font-weight:600}.sequence h3{margin:0 0 4px}.sequence li p{margin:0;color:var(--text2)}
.uses{display:flex;flex-wrap:wrap;gap:8px}.sequence .uses a{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px 0 10px;border:1px solid var(--line2);border-radius:999px;background:var(--card);font-weight:500;font-size:.9375rem;text-decoration:none}.sequence .uses a:hover{border-color:var(--accent)}.uses .picon{width:20px;height:20px}
@media (max-width:900px){.sequence li{grid-template-columns:40px minmax(0,1fr);align-items:start}.sequence li>*{grid-column:2}.sequence li::before{grid-area:1/1}.sequence .tag{justify-self:start}}
.offers{width:100%;border-collapse:collapse;font-size:1rem;line-height:1.5}.offers th,.offers td{text-align:left;vertical-align:top;padding:18px 24px 18px 0;border-bottom:1px solid var(--line2)}.offers thead th{font-size:.875rem;font-weight:500;color:var(--muted);padding-block:0 12px}.offers tbody th{font-weight:600;width:27%}.offers td{color:var(--text2)}.offers .lab{display:none}
@media (max-width:820px){.offers,.offers tbody{display:block}.offers thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.offers tr{display:grid;gap:10px;padding:20px 0;border-bottom:1px solid var(--line2)}.offers tbody th,.offers td{display:block;width:auto;padding:0;border:0}.offers tbody th{font-size:1.125rem}.offers td{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px}.offers .lab{display:block;font-size:.8125rem;line-height:1.85;color:var(--muted)}}
.columns{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:32px 40px}@media (max-width:900px){.columns{grid-template-columns:1fr}}.columns>div{border-top:2px solid var(--lime);padding-top:18px}.columns h3{color:var(--onDark);font-size:1.25rem}.columns ul,.info ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}.columns li{color:var(--onDarkMuted)}section.dark .intro{color:var(--onDarkMuted)}
.info{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}@media (max-width:760px){.info{grid-template-columns:1fr}}.info>div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px 28px}.info>div:last-child{border-color:var(--edge)}.info li{padding-left:22px;position:relative;color:var(--text2)}.info li::before{content:"";position:absolute;left:2px;top:.62em;width:8px;height:8px;border-radius:50%;background:var(--edge)}.info-note{max-width:72ch;color:var(--text2);margin:24px 0 0}
.btn.solid{background:var(--deep2);border-color:var(--deep2);color:var(--onDark)}.btn.solid:hover{background:var(--brand);border-color:var(--brand)}.s-notice{padding:0 0 clamp(40px,5vw,64px)!important}.s-notice .wrap{font-size:.9375rem;color:var(--text2)}.s-notice h2{font-size:1rem;margin:0 0 6px;border-top:1px solid var(--line2);padding-top:24px}.s-notice p{max-width:86ch;margin:0}
.who-row{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:16px 36px;align-items:center}.who-row h2{font-size:1.25rem;margin:0}@media (max-width:820px){.who-row{grid-template-columns:1fr}}
/* Catalogue: the Products page */
.cgroup+.cgroup{margin-top:64px}.cgroup>p{color:var(--text2);margin:0 0 24px;max-width:64ch}
.cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:22px}
.cards.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}.cards.two .pic{aspect-ratio:16/8.4}.cards.two .pic.phone img{width:34%}
.card{display:flex;flex-direction:column;border-radius:18px;min-width:0}
.card .pic{background:var(--teal50);border-bottom:1px solid var(--line);aspect-ratio:16/10;overflow:hidden;border-radius:17px 17px 0 0}
.card .pic img{width:100%;height:100%;object-fit:cover;object-position:top left}
.card .pic.phone{padding:22px 0 0}.card .pic.phone img{width:46%;height:auto;margin:0 auto;border-radius:16px 16px 0 0;border:5px solid #1b1d22;border-bottom:0;object-fit:initial}
.card .txt{padding:20px 22px 22px;display:flex;flex-direction:column;flex:1}
.card h3{font-size:1.3125rem;margin:0 0 6px;display:flex;align-items:center;gap:10px}.card h3 .picon{width:24px;height:24px;color:var(--accent);flex:none}
.card p{margin:0 0 12px;color:var(--text2)}.card .who{font-size:.9375rem;color:var(--muted);margin:0 0 16px}.card .go{margin-top:auto}.card .tags{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
/* Steps */
.steps{list-style:none;margin:28px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:28px;counter-reset:s}
.steps li{counter-increment:s;position:relative;padding-top:50px}.steps li::before{content:counter(s);position:absolute;top:0;left:0;width:34px;height:34px;border-radius:50%;background:var(--deep2);color:var(--lime);display:grid;place-items:center;font-weight:600;font-size:.9375rem;z-index:1}
.steps li::after{content:"";position:absolute;top:17px;left:42px;right:-20px;height:1px;background:var(--line2)}.steps li:last-child::after{display:none}
.steps p{margin:0;color:var(--text2);font-size:1rem}@media (max-width:760px){.steps{grid-template-columns:1fr;gap:0}.steps li{padding:4px 0 26px 52px}.steps li::after{top:42px;left:17px;right:auto;bottom:4px;width:1px;height:auto}}
.feature{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:32px 60px;align-items:center}
.feature.narrow{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr)}@media (min-width:901px){.feature.flip>div:first-child{order:2}.feature.flip{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}}
@media (max-width:900px){.feature,.feature.narrow{grid-template-columns:1fr}}
.feature p{color:var(--text2);max-width:58ch}.textlink{display:inline-block;padding:4px 0;font-weight:600;text-decoration-thickness:1px}.textlink .arrow,.hero-more .arrow{margin-left:7px}
.values{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:28px 36px;margin-top:28px}
.value{border-top:2px solid var(--lime);padding-top:16px}.value h3{color:var(--onDark)}.value p{margin:0}
.chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px}
.chips a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid var(--line2);background:var(--card);text-decoration:none;color:var(--text);font-weight:500;transition:border-color var(--fast) var(--ease),color var(--fast) var(--ease),background var(--fast) var(--ease)}
.chips a:hover{border-color:var(--accent);color:var(--accent);background:var(--teal50)}
.segments{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px}
.segment{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px}
@media (min-width:1121px){.segment:last-child:nth-child(3n+1){grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:56px;grid-template-rows:auto 1fr auto}.segment:last-child:nth-child(3n+1)>h2,.segment:last-child:nth-child(3n+1)>.need{grid-column:1}.segment:last-child:nth-child(3n+1)>ul{grid-column:2;grid-row:1/3}.segment:last-child:nth-child(3n+1)>.next{align-self:center}}.segment .next{margin:14px 0 0;border-top:1px solid var(--line);padding-top:14px}
.segment:target{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}
.segment h2{font-size:1.375rem;margin-bottom:8px}.segment .need{color:var(--text2);margin:0 0 12px}.segment ul{margin:0 0 14px;padding-left:20px}.segment li{margin:5px 0}.segment{display:flex;flex-direction:column}.segment .uses{margin:auto 0 0;display:flex;flex-wrap:wrap;gap:8px}.segment .uses a{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px 0 10px;border:1px solid var(--line2);border-radius:999px;font-weight:500;font-size:.9375rem;text-decoration:none;transition:border-color var(--fast) var(--ease),background var(--fast) var(--ease)}.segment .uses a:hover{border-color:var(--accent);background:var(--teal50)}.segment .uses .picon{width:20px;height:20px}
/* What it does, under the state each thing is in */
.states{display:grid;gap:0}
.state{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.7fr);gap:10px 36px;border-top:1px solid var(--line2);padding:26px 0}
.state:last-child{border-bottom:1px solid var(--line2)}
@media (max-width:760px){.state{grid-template-columns:1fr}}
.state .note{font-size:.875rem;line-height:1.5;color:var(--muted);margin:10px 0 0;max-width:34ch}
.state ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.state li{padding-left:24px;position:relative}
.state li::before{content:"";position:absolute;left:2px;top:.62em;width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.32}
.tag{display:inline-block;font-weight:500;font-size:.8125rem;line-height:1.4;border-radius:999px;padding:4px 12px;white-space:nowrap}
.t-live{background:var(--okBg);color:var(--ok)}.t-lab,.g-lab{background:var(--infoBg);color:var(--info)}.t-verify{background:var(--warnBg);color:var(--warn)}.t-planned,.g-dev{background:var(--planBg);color:var(--plan)}.g-pilot{background:var(--okBg);color:var(--ok)}.g-demo{background:#fff;color:var(--accent);box-shadow:inset 0 0 0 1px var(--line2)}
section.tinted :is(.t-planned,.sequence .g-dev,.sequence .g-pilot,.sequence .g-lab){background:#fff}
.related{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:16px}@media (min-width:760px){.related:has(li:only-child){grid-template-columns:minmax(0,560px)}}
.related li{display:grid;grid-template-columns:30px 1fr 18px;grid-template-rows:auto 1fr;gap:2px 14px;border-radius:14px;padding:20px}.related .picon{width:26px;height:26px;color:var(--accent);grid-row:span 2}
.related h3{font-size:1.0625rem;margin:0}.related p{grid-column:2;margin:0;color:var(--text2);font-size:.9688rem;line-height:1.5}.related .arrow{grid-column:3;grid-row:1;color:var(--accent);font-weight:600}
/* Contact */
.contacts{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}.contacts.three{grid-template-columns:repeat(3,minmax(0,1fr))}@media (max-width:860px){.contacts,.contacts.three{grid-template-columns:1fr}}
.contact{border-radius:18px;padding:28px;display:flex;flex-direction:column;align-items:flex-start}.contact h3{font-size:1.3125rem}.contact>p{margin:0 0 18px;color:var(--text2);max-width:46ch}.contact .go{margin-top:auto}
.cicon{width:52px;height:52px;border-radius:14px;background:var(--teal50);color:var(--accent);display:grid;place-items:center;margin-bottom:18px}.cicon svg{width:26px;height:26px}
@media (hover:hover) and (pointer:fine){.lift:hover .cicon{background:var(--deep2);color:var(--lime);scale:1.05}}
/* An address stands above the link that covers its card, so that it can be selected: one press selects it whole. */
.addr{position:relative;z-index:1;user-select:all;-webkit-user-select:all;cursor:text;font-weight:600;overflow-wrap:anywhere}.contact .addr{margin:0 0 16px;padding:2px 0;font-size:1.0625rem}.addr-line{margin-top:12px!important;font-size:.9375rem}.addr-line .addr{color:var(--onDark)}
address{font-style:normal;color:var(--text2);margin-top:26px;padding-top:22px;border-top:1px solid var(--line2)}address b{color:var(--text)}
.relation{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:20px}
.relation>div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:28px}.relation h3{font-size:1.5rem;margin:0 0 2px}.relation .sub{color:var(--accent);font-weight:500;margin:0 0 12px}.relation p{margin:0;color:var(--text2)}
.picnote{margin:28px 0 0;font-size:.8125rem;color:var(--muted)}.after{margin:28px 0 0}
.diagram{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px;overflow-x:auto}.diagram svg{width:100%;min-width:640px;height:auto;display:block}
/* On a phone the layers of the platform are words, not a small drawing that scrolls. */
.layers{display:none}@media (max-width:760px){.diagram{display:none}.layers{display:grid;gap:20px;margin:0}.layers dt{font-size:.875rem;font-weight:600;color:var(--accent)}.layers dd{margin:4px 0 0;color:var(--text2)}}
.prose p{max-width:66ch;color:var(--text2)}.prose p:first-child{margin-top:.35em}.prose p:last-child{margin-bottom:0}
.cta{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px 40px;background:radial-gradient(700px 300px at 100% 0,rgba(227,229,44,.12),transparent 60%),var(--deep);color:var(--onDark);border-radius:22px;padding:clamp(28px,4vw,48px)}
.s-cta{padding-top:clamp(32px,4vw,56px)!important}.cta .ctas{margin:0}.signin{margin:20px 0 0;padding-left:20px}.cta p{color:var(--onDarkMuted);margin:0;max-width:56ch}.cta h2{margin-bottom:10px;font-size:clamp(1.5rem,2.6vw,2rem)}
/* Footer */
footer.site{background:var(--deep);color:var(--onDarkMuted);padding:60px 0 40px;font-size:.9375rem}
footer .cols{display:grid;grid-template-columns:1.5fr repeat(3,1fr);gap:32px}footer ul+h2{margin-top:24px}footer .mail{color:var(--onDark);text-decoration:underline;text-decoration-color:rgba(246,245,242,.4)}
@media (max-width:820px){footer .cols{grid-template-columns:1fr 1fr}}@media (max-width:480px){footer .cols{gap:28px 20px}footer .cols>:first-child{grid-column:1/-1}}
footer h2{font-size:.875rem;color:var(--onDark);margin:0 0 12px;font-weight:600;letter-spacing:0}
footer ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}footer li a{display:inline-flex;align-items:center;min-height:28px}
footer a{color:var(--onDarkMuted);text-decoration:none}footer a:hover{color:var(--onDark);text-decoration:underline}footer a[aria-current=page]{color:var(--onDark)}
footer .fine{border-top:1px solid rgba(255,255,255,.1);margin-top:40px;padding-top:20px;font-size:.8438rem;max-width:none}footer .fine{text-wrap:pretty}
/* ── Movement ── Text moves and never fades (C.11A): while it came in, it was below the contrast that people need to read it, and a reader who
   stopped scrolling half-way stayed with half-visible text. One page does not fade into the next (C.11F): while it did, about 300 ms, every press was lost. */
@media (prefers-reduced-motion:no-preference){
/* Smooth only after somebody has used the page: an address with # that is opened directly goes to its place at once (C.11G). */
html:focus-within{scroll-behavior:smooth}
.menu{opacity:0;translate:0 -10px;transition:opacity var(--base) var(--ease),translate var(--base) var(--ease),display var(--base) allow-discrete,overlay var(--base) allow-discrete}
.menu:popover-open{opacity:1;translate:0 0}
@starting-style{.menu:popover-open{opacity:0;translate:0 -10px}}
.menu::backdrop{opacity:0;transition:opacity var(--base) var(--ease),display var(--base) allow-discrete,overlay var(--base) allow-discrete}.menu:popover-open::backdrop{opacity:1}
@starting-style{.menu:popover-open::backdrop{opacity:0}}
.hero.home .rise{animation:rise 560ms var(--ease) backwards}.hero.home .rise:nth-child(2){animation-delay:60ms}.hero.home .rise:nth-child(3){animation-delay:120ms}.hero.home .rise:nth-child(4){animation-delay:180ms}
.hero.home .eco-pulse{animation:pulse 900ms cubic-bezier(.4,0,.3,1) 2}.hero.home .eco-box>rect{animation:lit 900ms var(--ease) 2}
.hero.home .eco-node:nth-of-type(1) :is(.eco-pulse,.eco-box>rect){animation-delay:400ms}.hero.home .eco-node:nth-of-type(2) :is(.eco-pulse,.eco-box>rect){animation-delay:580ms}.hero.home .eco-node:nth-of-type(3) :is(.eco-pulse,.eco-box>rect){animation-delay:760ms}.hero.home .eco-node:nth-of-type(4) :is(.eco-pulse,.eco-box>rect){animation-delay:940ms}.hero.home .eco-node:nth-of-type(5) :is(.eco-pulse,.eco-box>rect){animation-delay:1120ms}.hero.home .eco-node:nth-of-type(6) :is(.eco-pulse,.eco-box>rect){animation-delay:1300ms}.hero.home .eco-node:nth-of-type(7) :is(.eco-pulse,.eco-box>rect){animation-delay:1480ms}
.walk details[open] .panel{animation:rise 260ms var(--ease)}
.view{opacity:0;transition:opacity var(--base) var(--ease),display var(--base) allow-discrete,overlay var(--base) allow-discrete}.view:popover-open{opacity:1}@starting-style{.view:popover-open{opacity:0}}
@keyframes rise{from{translate:0 14px}}
/* The picture of the platform comes to life once, from the centre outwards, for under four seconds, and then stands still. */
@keyframes pulse{from{stroke-dashoffset:8}to{stroke-dashoffset:-102}}
@keyframes lit{70%{stroke:#3B7C7F}85%{stroke:#E3E52C}}
}
/* Sections come in as they are scrolled to, where the browser can tie an animation to scrolling. Nothing is hidden, there or elsewhere.
   Never on a card that opens a page: what one presses holds still (C.11F). */
@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference) and (min-width:700px){
.reveal{animation:reveal linear both;animation-timeline:view();animation-range:entry 0% entry 45%}
@keyframes reveal{from{translate:0 22px}}
}}
@media (forced-colors:active){.walk details[open] summary{border:2px solid Highlight}.eco-node:is(:hover,:focus-visible) .eco-box>rect{stroke:Highlight}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important}.lift,.lift:hover,.lift:hover *,.btn,.zoom:hover *,.eco-box{scale:none!important;translate:none!important;transform:none!important}}
@media print{*{animation:none!important;transition:none!important}header.site{position:static}.hero,.cta,section.dark,footer.site{background:#fff!important;color:#000!important}.hero *,.cta *,section.dark *,footer.site *{color:#000!important}.menu,.menu-btn,.more-btn,.view,.zoom-hint{display:none!important}}`;
