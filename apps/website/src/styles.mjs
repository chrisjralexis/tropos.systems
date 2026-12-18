// Tropos Systems website stylesheet (C.9.2.6). Brand: deep teal, off-white and lime (the products' palette).
// Self-hosted Archivo; no external requests. Responsive from 320 px; focus always visible; reduced motion respected.
export const CSS = `@font-face{font-family:Archivo;font-style:normal;font-weight:400;font-display:swap;src:url(fonts/archivo-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:500;font-display:swap;src:url(fonts/archivo-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:600;font-display:swap;src:url(fonts/archivo-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:Archivo;font-style:normal;font-weight:700;font-display:swap;src:url(fonts/archivo-latin-700-normal.woff2) format("woff2")}
:root{--surface:#F6F5F2;--card:#FFFFFF;--line:#E4E2DD;--text:#14151A;--text2:#4A4D5E;--muted:#5F6270;--brand:#174C4F;--deep:#0B2627;--deep2:#0E2E30;
--accent:#1F5C5F;--lime:#E3E52C;--onDark:#F6F5F2;--onDarkMuted:#B4CFCE;--ok:#0A6E55;--okBg:#E6F4F0;--warn:#7A5510;--warnBg:#FCF3E2;--info:#2B4171;--infoBg:#EAEEF7;--plan:#54576A;--planBg:#F0EEE8;
--r:16px;--shadow:0 1px 2px rgba(11,38,39,.06),0 12px 32px -12px rgba(11,38,39,.18)}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{transition:none!important}}
body{margin:0;background:var(--surface);color:var(--text);font:400 17px/1.65 Archivo,"Helvetica Neue",Arial,sans-serif;font-feature-settings:"ss01"}
img{max-width:100%;height:auto;display:block}
a{color:var(--accent);text-underline-offset:3px}
a:focus-visible,summary:focus-visible{outline:3px solid var(--lime);outline-offset:3px;border-radius:6px}
.skip{position:absolute;left:-9999px}.skip:focus{left:16px;top:8px;background:#fff;color:var(--deep);padding:8px 12px;z-index:20;border-radius:8px}
.wrap{max-width:1180px;margin:0 auto;padding:0 20px}
h1,h2,h3{letter-spacing:-.015em;line-height:1.15}
h2{font-size:clamp(26px,3.2vw,36px);font-weight:600;margin:0 0 18px}
h3{font-size:19px;font-weight:600;margin:0 0 8px}
/* Header */
header.site{background:var(--deep);color:var(--onDark);position:sticky;top:0;z-index:10;border-bottom:1px solid rgba(255,255,255,.08)}
.bar{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:68px}
.brand{color:var(--onDark);text-decoration:none;display:inline-flex;align-items:center;gap:10px;font-weight:600;letter-spacing:.14em;font-size:14px}
.brand b{font-weight:400;color:var(--onDarkMuted)}
.brand svg{width:30px;height:30px;flex:none}
nav ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 22px}
nav a{color:var(--onDarkMuted);text-decoration:none;font-size:15px;padding:6px 0;display:inline-block;border-bottom:2px solid transparent}
nav a:hover{color:var(--onDark)}nav a[aria-current=page]{color:var(--onDark);border-bottom-color:var(--lime)}
details.mobile{display:none}
details.mobile summary{cursor:pointer;list-style:none;color:var(--onDark);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:6px 14px;font-size:15px}
details.mobile summary::-webkit-details-marker{display:none}
@media (max-width:980px){nav.desktop{display:none}details.mobile{display:block}
 details.mobile[open] nav{position:absolute;left:0;right:0;top:68px;background:var(--deep);padding:12px 20px 20px;border-bottom:1px solid rgba(255,255,255,.1)}
 details.mobile nav ul{flex-direction:column;gap:2px}details.mobile nav a{font-size:17px;padding:10px 0}}
/* Hero */
.hero{background:radial-gradient(1200px 500px at 85% -10%,rgba(227,229,44,.12),transparent 60%),radial-gradient(900px 600px at -10% 120%,rgba(42,100,103,.55),transparent 60%),var(--deep);color:var(--onDark);padding:56px 0 64px;overflow:hidden}
.hero.home{padding:72px 0 88px}
.hero-grid{display:grid;gap:40px;align-items:center}
.hero.with-art .hero-grid{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)}
@media (max-width:900px){.hero.with-art .hero-grid{grid-template-columns:1fr}}
.eyebrow{display:inline-flex;align-items:center;gap:8px;margin:0 0 16px;font:500 13px/1 Archivo,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--lime)}
.eyebrow::before{content:"";width:22px;height:2px;background:var(--lime)}
.hero h1{font-size:clamp(34px,5.4vw,60px);font-weight:600;margin:0 0 20px;max-width:16ch}
.hero:not(.home) h1{max-width:20ch}
.hero .lede{color:var(--onDarkMuted);font-size:clamp(17px,1.6vw,20px);max-width:60ch;margin:0}
.ctas{display:flex;flex-wrap:wrap;gap:12px;margin:32px 0 0}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:999px;background:var(--lime);color:var(--deep);font-weight:600;text-decoration:none;border:2px solid var(--lime)}
.btn:hover{filter:brightness(.96)}.btn.ghost{background:transparent;color:var(--onDark);border-color:rgba(246,245,242,.4)}
.hero-art svg{width:100%;height:auto}
/* Screenshots */
.shot{margin:0}.shot img{border-radius:14px;border:1px solid var(--line);box-shadow:var(--shadow);background:#fff}
.shot figcaption{font-size:13px;color:var(--muted);margin-top:10px}
.hero .shot figcaption{color:var(--onDarkMuted)}
.shot.framed img{border:1px solid rgba(255,255,255,.18);box-shadow:0 30px 60px -20px rgba(0,0,0,.55)}
.shot.phone{max-width:300px;margin-inline:auto}.shot.phone img{border-radius:28px;border-width:6px;border-color:#1b1d22}
/* Sections */
main section{padding:72px 0}
main section+section{border-top:1px solid var(--line)}
section.tinted{background:#EFEDE7}section.dark{background:var(--deep2);color:var(--onDark);border-top:0}
section.dark p{color:var(--onDarkMuted)}
.intro{max-width:68ch;color:var(--text2);margin:-4px 0 28px}
.pillars{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:20px}
.pillar{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px}
.pillar .num{font:500 13px/1 Archivo,sans-serif;color:var(--accent);letter-spacing:.1em}
.pillar h3{margin-top:14px}.pillar p{margin:0;color:var(--text2)}
.products{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:20px}
.product{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:24px;text-decoration:none;color:inherit;box-shadow:var(--shadow);transition:transform .15s}
.product:hover{transform:translateY(-2px)}
.product .kicker{font:500 12px/1 Archivo,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.product h3{font-size:22px;margin:10px 0 6px}.product p{margin:0 0 18px;color:var(--text2)}
.product img{border-radius:10px;border:1px solid var(--line);margin-top:auto;aspect-ratio:16/10;object-fit:cover;object-position:top left;width:100%}
.product img.phone{aspect-ratio:16/10;object-fit:cover;object-position:top center}
.product .more{margin-top:16px;font-weight:600;color:var(--accent)}
.feature{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:48px;align-items:center}
@media (max-width:900px){.feature{grid-template-columns:1fr}}
.feature p{color:var(--text2);max-width:60ch}
.values{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:28px 32px}
.value{border-top:2px solid var(--lime);padding-top:16px}.value h3{color:var(--onDark)}.value p{margin:0}
.chips{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px}
.chips a{display:inline-block;padding:10px 18px;border-radius:999px;border:1px solid var(--line);background:var(--card);text-decoration:none;color:var(--text);font-weight:500}
.chips a:hover{border-color:var(--accent);color:var(--accent)}
.segments{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:20px}
.segment{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:26px;scroll-margin-top:90px}
.segment h2{font-size:22px;margin-bottom:8px}.segment .need{color:var(--text2);margin:0 0 12px}
.segment ul{margin:0 0 14px;padding-left:20px}.segment li{margin:4px 0}
.segment .uses{margin:0;font-weight:600;font-size:15px}
ul.items{list-style:none;margin:0;padding:0;display:grid;gap:10px}
ul.items li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:baseline}
.tag{flex:none;font:500 12px/1.4 Archivo,ui-sans-serif,sans-serif;letter-spacing:.02em;border-radius:999px;padding:3px 10px;white-space:nowrap}
.t-live{background:var(--okBg);color:var(--ok)}.t-demo{background:var(--infoBg);color:var(--info)}.t-verify{background:var(--warnBg);color:var(--warn)}.t-planned{background:var(--planBg);color:var(--plan)}
.diagram{background:var(--card);border:1px solid var(--line);border-radius:var(--r);padding:20px}.diagram svg{width:100%;height:auto}
.cta{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;background:var(--deep);color:var(--onDark);border-radius:24px;padding:40px}
.cta p{color:var(--onDarkMuted);margin:0;max-width:56ch}.cta h2{margin-bottom:10px}
.s-legend{padding:40px 0}.s-legend h2{font-size:18px}
.legend{display:flex;flex-wrap:wrap;gap:10px 22px;font-size:14px;color:var(--muted);margin:0;padding:0;list-style:none}
.notice{background:var(--warnBg);color:var(--warn);border-radius:12px;padding:12px 14px}
/* Footer */
footer.site{background:var(--deep);color:var(--onDarkMuted);padding:56px 0 40px;font-size:15px}
footer .cols{display:grid;grid-template-columns:1.4fr repeat(3,1fr);gap:28px}
@media (max-width:820px){footer .cols{grid-template-columns:1fr 1fr}}
@media (max-width:480px){footer .cols{grid-template-columns:1fr}}
footer h2{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:var(--onDark);margin:0 0 12px}
footer ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
footer a{color:var(--onDarkMuted);text-decoration:none}footer a:hover{color:var(--onDark);text-decoration:underline}
footer a[aria-current=page]{color:var(--onDark)}
footer .fine{border-top:1px solid rgba(255,255,255,.1);margin-top:40px;padding-top:20px;font-size:13px}
@media print{header.site,details.mobile{position:static}.hero{background:#fff;color:#000}}`;
