// Tropos Systems website stylesheet (C.9.2.6; refined C.10.6). Brand: deep teal, off-white and lime (the products' palette).
// Self-hosted Archivo; no external requests, no scripts. Responsive from 320 px; focus always visible.
// Movement is progressive: everything is readable without it, in browsers that do not know it, in print, and for people who
// prefer reduced motion. Durations follow the design system (120, 180, 260 ms); an entrance takes up to 600 ms, once.
// {{font-400}} … {{font-700}}: build.mjs puts the published names of the font files here.
export const CSS = `@font-face{font-family:Archivo;font-style:normal;font-weight:400;font-display:swap;src:url({{font-400}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:500;font-display:swap;src:url({{font-500}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:600;font-display:swap;src:url({{font-600}}) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:700;font-display:swap;src:url({{font-700}}) format("woff2")}
:root{--surface:#F6F5F2;--card:#FFFFFF;--line:#E4E2DD;--line2:#D8D5CF;--text:#14151A;--text2:#4A4D5E;--muted:#5F6270;--brand:#174C4F;--deep:#0B2627;--deep2:#0E2E30;
--accent:#1F5C5F;--teal50:#EAF2F1;--lime:#E3E52C;--onDark:#F6F5F2;--onDarkMuted:#B4CFCE;--ok:#0A6E55;--okBg:#E6F4F0;--warn:#7A5510;--warnBg:#FCF3E2;--info:#2B4171;--infoBg:#EAEEF7;--plan:#54576A;--planBg:#F0EEE8;
--r:16px;--shadow:0 1px 2px rgba(11,38,39,.05),0 14px 34px -18px rgba(11,38,39,.22);--fast:120ms;--base:180ms;--slow:260ms;--ease:cubic-bezier(.2,.7,.3,1);--bar:68px}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:calc(var(--bar) + 16px)}
body{margin:0;background:var(--surface);color:var(--text);font:400 1.0625rem/1.62 Archivo,"Helvetica Neue",Arial,sans-serif}
img{max-width:100%;height:auto;display:block}
a{color:var(--accent);text-underline-offset:3px}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
header.site a:focus-visible,header.site button:focus-visible,.hero a:focus-visible,.cta a:focus-visible,section.dark a:focus-visible,footer a:focus-visible,.menu a:focus-visible,.menu button:focus-visible{outline-color:var(--lime)}
.skip{position:absolute;left:-9999px}.skip:focus{left:16px;top:10px;background:#fff;color:var(--deep);padding:10px 14px;z-index:50;border-radius:8px;font-weight:600}
.wrap{max-width:1200px;margin:0 auto;padding:0 20px}
h1,h2,h3{letter-spacing:-.02em;line-height:1.14;text-wrap:balance}
.nb{white-space:nowrap}
h2{font-size:clamp(1.6875rem,3.1vw,2.5rem);font-weight:600;margin:0 0 16px}
h3{font-size:1.1875rem;font-weight:600;margin:0 0 8px;letter-spacing:-.012em}
p{text-wrap:pretty}
/* Header and menus. Both menus are popovers: they open and close without a script, close on Escape and on a press outside. */
header.site{background:var(--deep);color:var(--onDark);position:sticky;top:0;z-index:10;border-bottom:1px solid rgba(255,255,255,.09);view-transition-name:site-header}
.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0 16px;min-height:var(--bar)}
.brand{color:var(--onDark);text-decoration:none;display:inline-flex;align-items:center;gap:10px;font-weight:600;letter-spacing:.13em;font-size:.875rem;white-space:nowrap}
.brand b{font-weight:400;color:var(--onDarkMuted)}.brand svg{width:30px;height:30px;flex:none}
nav.desktop ul{list-style:none;margin:0;padding:0;display:flex;align-items:center;gap:2px}
nav.desktop li{display:flex;align-items:center}
nav.desktop a{color:var(--onDarkMuted);text-decoration:none;font-size:.9375rem;font-weight:500;padding:9px 13px;border-radius:9px;position:relative;transition:color var(--fast) var(--ease),background var(--fast) var(--ease)}
nav.desktop a:hover{color:var(--onDark);background:rgba(255,255,255,.07)}
nav.desktop a[aria-current]{color:var(--onDark)}
nav.desktop a[aria-current]::after{content:"";position:absolute;left:13px;right:13px;bottom:3px;height:2px;border-radius:2px;background:var(--lime)}
.menu-btn{font:inherit;font-size:.9375rem;font-weight:500;color:var(--onDark);background:transparent;border:1px solid rgba(255,255,255,.28);border-radius:9px;min-height:44px;padding:0 16px;cursor:pointer;display:none;align-items:center;gap:9px}
.menu-btn:hover,.more-btn:hover{background:rgba(255,255,255,.08)}
.more-btn{font:inherit;color:var(--onDarkMuted);background:transparent;border:0;border-radius:8px;width:32px;height:38px;cursor:pointer;display:grid;place-items:center}
.more-btn svg{width:12px;height:12px}
.menu{position:fixed;inset:var(--bar) 0 auto 0;width:100%;max-width:none;margin:0;border:0;padding:0;background:var(--deep2);color:var(--onDark);border-bottom:1px solid rgba(255,255,255,.12);box-shadow:0 30px 50px -20px rgba(0,0,0,.5);max-height:calc(100vh - var(--bar));max-height:calc(100dvh - var(--bar));overflow:auto}
.menu::backdrop{background:rgba(6,20,21,.45)}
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
.menu.phone .plain{border-top:1px solid rgba(255,255,255,.12);padding-top:12px}
.menu.phone .plain a{display:flex;font-size:1.125rem}
.menu.phone .plain a[aria-current]{color:var(--lime)}
@media (max-width:359px){.brand b{display:none}}
@media (max-width:940px){nav.desktop{display:none}.menu-btn{display:inline-flex}}
@media (min-width:941px){.menu.phone{display:none}}
@supports not selector(:popover-open){[popover]{display:none}.more-btn,.menu-btn{display:none!important}@media (max-width:940px){nav.desktop{display:block}nav.desktop ul{flex-wrap:wrap}.bar{flex-wrap:wrap;padding-block:10px}}}
/* Hero */
.hero{background:radial-gradient(1100px 520px at 88% -8%,rgba(227,229,44,.11),transparent 62%),radial-gradient(900px 620px at -8% 118%,rgba(42,100,103,.6),transparent 60%),var(--deep);color:var(--onDark);padding:52px 0 60px;overflow:hidden}
.hero.home{padding:76px 0 84px}
.hero-grid{display:grid;gap:44px;align-items:center}
.hero.with-art .hero-grid{grid-template-columns:minmax(0,1fr) minmax(0,1.06fr)}
.hero.with-phone .hero-grid{grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr)}
@media (max-width:920px){.hero.with-art .hero-grid,.hero.with-phone .hero-grid{grid-template-columns:1fr}}
.crumbs{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 22px;padding:0;list-style:none;font-size:.875rem;color:var(--onDarkMuted)}
.crumbs a{color:var(--onDarkMuted)}.crumbs a:hover{color:var(--onDark)}.crumbs li+li::before{content:"/";margin-right:8px;opacity:.6}
.eyebrow{display:flex;align-items:center;gap:10px;margin:0 0 16px;font-weight:500;font-size:.875rem;line-height:1.3;color:var(--lime)}
.eyebrow .picon{width:26px;height:26px}
.hero h1{font-size:clamp(2.1875rem,5vw,3.875rem);font-weight:600;margin:0 0 20px;max-width:17ch;letter-spacing:-.03em;line-height:1.05}
.hero:not(.home) h1{font-size:clamp(2.0625rem,4.3vw,3.25rem);max-width:20ch}
.hero .lede{color:var(--onDarkMuted);font-size:clamp(1.0625rem,1.55vw,1.25rem);line-height:1.55;max-width:58ch;margin:0}
.ctas{display:flex;flex-wrap:wrap;gap:12px;margin:32px 0 0}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:48px;padding:0 22px;border-radius:10px;background:var(--lime);color:var(--deep);font-weight:600;text-decoration:none;border:1px solid var(--lime);transition:background var(--fast) var(--ease),border-color var(--fast) var(--ease)}
.btn:hover{background:#EFF063;border-color:#EFF063}.btn:active{background:#CFD126}
.btn.ghost{background:transparent;color:var(--onDark);border-color:rgba(246,245,242,.38)}.btn.ghost:hover{background:rgba(255,255,255,.08);border-color:rgba(246,245,242,.7)}
.arrow{display:inline-block;transition:translate var(--base) var(--ease)}a:hover>.arrow,a:hover .arrow{translate:4px 0}
.hero-art svg{width:100%;height:auto}
/* On a phone the picture is a third of its size: only the names, large enough to read (C.11C). */
@media (max-width:480px){.eco-s{display:none}.eco-n{font-size:25px;transform:translateY(12px)}svg>.eco-n{font-size:21px;transform:translateY(11px)}.eco-node rect{transform:scale(1.22);transform-box:fill-box;transform-origin:center}}
/* Pictures */
.shot{margin:0}.shot img{border-radius:12px;border:1px solid var(--line2);box-shadow:var(--shadow);background:#fff}
.shot figcaption{font-size:.8125rem;line-height:1.5;color:var(--muted);margin-top:12px}.shot figcaption b{display:block;font-weight:600;color:var(--text2);font-size:.875rem}
.hero .shot figcaption{color:var(--onDarkMuted)}.hero .shot figcaption b{color:var(--onDark)}
.shot.framed img{border-color:rgba(255,255,255,.16);box-shadow:0 34px 70px -28px rgba(0,0,0,.65)}
.shot.phone{max-width:290px;margin-inline:auto}.shot.phone img{border-radius:30px;border:7px solid #1b1d22}
/* Sections */
main section{padding:clamp(56px,7.5vw,96px) 0}
main section.tinted{background:#EFEDE7}section.dark{background:var(--deep2);color:var(--onDark)}section.dark p{color:var(--onDarkMuted)}
main section.tight{padding-top:0}
.intro{max-width:66ch;color:var(--text2);margin:0 0 32px;font-size:1.125rem}
.split{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.4fr);gap:28px 64px}
@media (max-width:900px){.split{grid-template-columns:1fr}}
@media (min-width:901px){.split>.head{position:sticky;top:calc(var(--bar) + 32px);align-self:start}}
.qa{margin:0}.qa>div{border-top:1px solid var(--line2);padding:24px 0}.qa>div:last-child{border-bottom:1px solid var(--line2)}
.qa dt{font-weight:600;font-size:clamp(1.1875rem,1.9vw,1.4375rem);letter-spacing:-.015em;line-height:1.25;margin:0 0 8px}.qa dd{margin:0;color:var(--text2);max-width:62ch}
.pillars{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:20px}
.pillar{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px}.pillar p{margin:0;color:var(--text2)}
/* The portfolio in its three groups */
.portfolio{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
.group{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:28px 28px 16px;min-width:0}
.group.wide{grid-column:1/-1}
@media (max-width:900px){.portfolio{grid-template-columns:1fr}.group{padding:22px 20px 10px}}
.group>p{color:var(--text2);margin:0 0 10px;max-width:60ch}.group h3{font-size:1.375rem}
.plist{list-style:none;margin:0;padding:0;display:grid;gap:0 28px}
@media (min-width:901px){.group.wide .plist{grid-template-columns:repeat(3,minmax(0,1fr))}.group:not(.wide) .plist{grid-template-columns:repeat(2,minmax(0,1fr))}}
.plink{display:block;padding:18px 0 20px;border-top:1px solid var(--line);text-decoration:none;color:inherit;height:100%}
.plink .picon{width:28px;height:28px;color:var(--accent);transition:color var(--base) var(--ease)}
.plink b{display:block;font-weight:600;font-size:1.125rem;margin:10px 0 4px;letter-spacing:-.01em}.plink:hover b{color:var(--accent)}
.plink span.d{color:var(--text2);font-size:.9688rem;line-height:1.5;display:block}
.plink .go{display:inline-block;margin-top:10px;font-weight:600;font-size:.9375rem;color:var(--accent)}
.corebar{margin-top:20px;background:var(--deep2);color:var(--onDark);border-radius:20px;padding:22px 28px;display:flex;flex-wrap:wrap;gap:6px 26px;align-items:baseline}
.corebar b{font-weight:600}.corebar span{color:var(--onDarkMuted);font-size:.9688rem}
/* Catalogue: the Products page */
.cgroup+.cgroup{margin-top:64px}.cgroup>p{color:var(--text2);margin:0 0 24px;max-width:64ch}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:22px}
.cards.two{grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))}.cards.two .pic{aspect-ratio:16/8.4}.cards.two .pic.phone img{width:34%}
.card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:18px;overflow:hidden;text-decoration:none;color:inherit;transition:border-color var(--base) var(--ease),box-shadow var(--base) var(--ease),translate var(--base) var(--ease)}
.card:hover{border-color:#A9C6C5;box-shadow:var(--shadow);translate:0 -3px}
.card .pic{background:var(--teal50);border-bottom:1px solid var(--line);aspect-ratio:16/10;overflow:hidden}
.card .pic img{width:100%;height:100%;object-fit:cover;object-position:top left}
.card .pic.phone{padding:22px 0 0}.card .pic.phone img{width:46%;height:auto;margin:0 auto;border-radius:16px 16px 0 0;border:5px solid #1b1d22;border-bottom:0;object-fit:initial}
.card .txt{padding:20px 22px 22px;display:flex;flex-direction:column;flex:1}
.card h3{font-size:1.3125rem;margin:0 0 6px;display:flex;align-items:center;gap:10px}.card h3 .picon{width:24px;height:24px;color:var(--accent);flex:none}
.card p{margin:0 0 12px;color:var(--text2)}.card .who{font-size:.875rem;color:var(--muted);margin:0 0 14px}.card .go{margin-top:auto;font-weight:600;color:var(--accent)}
/* From the equipment to the report */
.chain{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));counter-reset:c}
.chain li{position:relative;padding:44px 26px 0 0;counter-increment:c}
.chain li::before{content:counter(c);position:absolute;top:0;left:0;width:30px;height:30px;border-radius:50%;background:var(--deep2);color:var(--lime);font-weight:600;font-size:.875rem;display:grid;place-items:center;z-index:1}
.chain li::after{content:"";position:absolute;top:15px;left:30px;right:0;height:1px;background:var(--line2)}.chain li:last-child::after{display:none}
.chain b{display:block;font-weight:600;font-size:1.125rem;margin-bottom:6px}.chain p{margin:0;color:var(--text2);font-size:1rem}.chain a{font-weight:600}
@media (max-width:820px){.chain{grid-template-columns:1fr}.chain li{padding:0 0 28px 48px}.chain li::after{top:30px;left:15px;right:auto;bottom:0;width:1px;height:auto}}
/* Steps */
.steps{list-style:none;margin:28px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:20px;counter-reset:s}
.steps li{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:24px;counter-increment:s}
.steps li::before{content:counter(s);display:block;font-weight:600;font-size:.9375rem;color:var(--accent);margin-bottom:12px}
.steps p{margin:0;color:var(--text2);font-size:1rem}
.feature{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:32px 60px;align-items:center}
@media (max-width:900px){.feature{grid-template-columns:1fr}}
.feature p{color:var(--text2);max-width:58ch}.textlink{font-weight:600}
.values{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:28px 36px;margin-top:28px}
.value{border-top:2px solid var(--lime);padding-top:16px}.value h3{color:var(--onDark)}.value p{margin:0}
.chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px}
.chips a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid var(--line2);background:var(--card);text-decoration:none;color:var(--text);font-weight:500;transition:border-color var(--fast) var(--ease),color var(--fast) var(--ease),background var(--fast) var(--ease)}
.chips a:hover{border-color:var(--accent);color:var(--accent);background:var(--teal50)}
.segments{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px}
.segment{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px;scroll-margin-top:calc(var(--bar) + 20px)}
.segment:target{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent)}
.segment h2{font-size:1.375rem;margin-bottom:8px}.segment .need{color:var(--text2);margin:0 0 12px}.segment ul{margin:0 0 14px;padding-left:20px}.segment li{margin:5px 0}.segment .uses{margin:0;font-weight:600;font-size:.9375rem}
/* What it does, under the state each thing is in */
.states{display:grid;gap:0;margin-top:20px}
.state{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.9fr);gap:10px 48px;border-top:1px solid var(--line2);padding:26px 0}
.state:last-child{border-bottom:1px solid var(--line2)}
@media (max-width:760px){.state{grid-template-columns:1fr}}
.state .note{font-size:.875rem;line-height:1.5;color:var(--muted);margin:10px 0 0;max-width:34ch}
.state ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.state li{padding-left:24px;position:relative}
.state li::before{content:"";position:absolute;left:2px;top:.62em;width:8px;height:8px;border-radius:50%;background:currentColor;opacity:.32}
.tag{display:inline-block;font-weight:500;font-size:.8125rem;line-height:1.4;border-radius:999px;padding:4px 12px;white-space:nowrap}
.t-live{background:var(--okBg);color:var(--ok)}.t-demo{background:var(--infoBg);color:var(--info)}.t-lab{background:var(--teal50);color:var(--accent)}.t-verify{background:var(--warnBg);color:var(--warn)}.t-planned{background:var(--planBg);color:var(--plan)}
section.tinted .t-planned{background:#fff}
.related{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:16px}
.related a{display:grid;grid-template-columns:30px 1fr;gap:2px 14px;height:100%;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 20px;text-decoration:none;color:inherit;transition:border-color var(--base) var(--ease),background var(--base) var(--ease)}
.related a:hover{border-color:#A9C6C5;background:#FCFDFC}.related .picon{width:26px;height:26px;color:var(--accent);grid-row:span 2}
.related b{font-weight:600}.related span{color:var(--text2);font-size:.9688rem;line-height:1.5}
.service .pillars{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}.service .sub{color:var(--accent);font-weight:500;margin:0 0 12px}.service .intro{max-width:62ch}.service-note{margin:28px 0 8px;color:var(--text2);max-width:70ch}.service-note .tag{margin-right:8px}
.relation{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:20px}
.relation>div{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:28px}.relation h3{font-size:1.5rem;margin:0 0 2px}.relation .sub{color:var(--accent);font-weight:500;margin:0 0 12px}.relation p{margin:0;color:var(--text2)}
.picnote{margin:28px 0 0;font-size:.8125rem;color:var(--muted)}.after{margin:28px 0 0}
.diagram{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px;overflow-x:auto}.diagram svg{width:100%;min-width:640px;height:auto;display:block}
.prose p{max-width:66ch;color:var(--text2)}.prose p:last-child{margin-bottom:0}
.cta{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px 40px;background:radial-gradient(700px 300px at 100% 0,rgba(227,229,44,.12),transparent 60%),var(--deep);color:var(--onDark);border-radius:22px;padding:clamp(28px,4vw,48px)}
.cta p{color:var(--onDarkMuted);margin:0;max-width:56ch}.cta h2{margin-bottom:10px;font-size:clamp(1.5rem,2.6vw,2rem)}
.notice{background:var(--warnBg);color:var(--warn);border-radius:12px;padding:16px 18px;max-width:70ch}
.dl{display:grid;grid-template-columns:max-content 1fr;gap:10px 28px;margin:0}.dl dt{color:var(--muted)}.dl dd{margin:0;font-weight:500}
/* Footer */
footer.site{background:var(--deep);color:var(--onDarkMuted);padding:60px 0 40px;font-size:.9375rem}
footer .cols{display:grid;grid-template-columns:1.5fr repeat(3,1fr);gap:32px}
@media (max-width:820px){footer .cols{grid-template-columns:1fr 1fr}}@media (max-width:480px){footer .cols{grid-template-columns:1fr}}
footer h2{font-size:.875rem;color:var(--onDark);margin:0 0 12px;font-weight:600;letter-spacing:0}
footer ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}footer li a{display:inline-flex;align-items:center;min-height:28px}
footer a{color:var(--onDarkMuted);text-decoration:none}footer a:hover{color:var(--onDark);text-decoration:underline}footer a[aria-current=page]{color:var(--onDark)}
footer .fine{border-top:1px solid rgba(255,255,255,.1);margin-top:40px;padding-top:20px;font-size:.8438rem;max-width:none}
/* ── Movement ── Text moves and never fades (C.11A): while it came in, it was below the contrast that people need to read it, and a reader who
   stopped scrolling half-way stayed with half-visible text. */
@media (prefers-reduced-motion:no-preference){
html{scroll-behavior:smooth}
@view-transition{navigation:auto}
::view-transition-old(root){animation-duration:140ms}::view-transition-new(root){animation-duration:220ms}
.menu{opacity:0;translate:0 -10px;transition:opacity var(--base) var(--ease),translate var(--base) var(--ease),display var(--base) allow-discrete,overlay var(--base) allow-discrete}
.menu:popover-open{opacity:1;translate:0 0}
@starting-style{.menu:popover-open{opacity:0;translate:0 -10px}}
.menu::backdrop{opacity:0;transition:opacity var(--base) var(--ease),display var(--base) allow-discrete,overlay var(--base) allow-discrete}.menu:popover-open::backdrop{opacity:1}
@starting-style{.menu:popover-open::backdrop{opacity:0}}
.hero.home .rise{animation:rise 560ms var(--ease) backwards}.hero.home .rise:nth-child(2){animation-delay:60ms}.hero.home .rise:nth-child(3){animation-delay:120ms}.hero.home .rise:nth-child(4){animation-delay:180ms}
.hero.home .eco-node{animation:appear 420ms var(--ease) backwards;animation-delay:200ms}
.eco-node:nth-of-type(3){animation-delay:250ms!important}.eco-node:nth-of-type(4){animation-delay:300ms!important}.eco-node:nth-of-type(5){animation-delay:350ms!important}.eco-node:nth-of-type(6){animation-delay:400ms!important}.eco-node:nth-of-type(7){animation-delay:450ms!important}.eco-node:nth-of-type(8){animation-delay:500ms!important}
.hero.home .eco-link{animation:flow 2.4s linear 2}
@keyframes rise{from{translate:0 14px}}
@keyframes appear{from{translate:0 8px}}
@keyframes flow{to{stroke-dashoffset:-20}}
}
/* Sections come in as they are scrolled to, where the browser can tie an animation to scrolling. Nothing is hidden, there or elsewhere. */
@supports (animation-timeline:view()){@media (prefers-reduced-motion:no-preference) and (min-width:700px){
.reveal{animation:reveal linear both;animation-timeline:view();animation-range:entry 0% entry 45%}
@keyframes reveal{from{translate:0 22px}}
}}
@media print{*{animation:none!important;transition:none!important}header.site{position:static}.hero,.cta,section.dark,footer.site{background:#fff!important;color:#000!important}.hero *,.cta *,section.dark *,footer.site *{color:#000!important}.menu,.menu-btn,.more-btn{display:none!important}}`;
