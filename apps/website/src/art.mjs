// Inline SVG artwork for the corporate website (C.9.2.6; seven products C.10.6). Original, drawn for Tropos; no third-party
// imagery and no depiction of any real or REAP facility. Each diagram has a title and description for assistive technology.
export const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="15" fill="none" stroke="#E3E52C" stroke-width="2"/><path d="M9 11h14M16 11v13" stroke="#F6F5F2" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="21" r="3" fill="#E3E52C"/></svg>';
/** The same mark on its own dark ground, for the browser tab and home screens. */
export const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0B2627"/><circle cx="32" cy="32" r="23" fill="none" stroke="#E3E52C" stroke-width="3.4"/><path d="M21.5 25h21M32 25v20" stroke="#F6F5F2" stroke-width="4.6" stroke-linecap="round"/><circle cx="43.5" cy="39.5" r="4.6" fill="#E3E52C"/></svg>';

const F = 'font-family="Archivo,sans-serif"';
/** A small line icon for each product. Decorative: the name always stands beside it. */
const P = {
  energy: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  field: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.4"/><path d="M9.6 12.4l1.8 1.8 3.4-3.8M10.8 18.6h2.4"/>',
  edge: '<rect x="4" y="12" width="16" height="8" rx="2"/><path d="M8 16h.01M11.5 16h4.5M12 12V8.4M8.6 7.2a5 5 0 016.8 0M6 4.6a8.8 8.8 0 0112 0"/>',
  operations: '<rect x="4" y="3" width="10" height="18" rx="2"/><path d="M14 11h2.2a2 2 0 012 2v3.4a1.6 1.6 0 003.2 0V9.2L18.6 6.4M9.8 7l-2.4 4.6h3.4L8.6 16"/>',
  driver: '<path d="M12 21.5s7-6.3 7-11.6a7 7 0 10-14 0c0 5.3 7 11.6 7 11.6z"/><path d="M12.8 6.4l-2.6 4h3.6l-2.4 3.8"/>',
  transition: '<path d="M3.5 20.5h17M5.5 20.5V13M10 20.5V9M14.5 20.5v-6M19 20.5V6"/><path d="M4.6 8.4L10 4.4l4.4 3 4.8-4"/>',
  intelligence: '<path d="M4 5.5h16v10.6h-8.4L7.4 20v-3.9H4z"/><path d="M8 9.2h8M8 12.4h4.6"/>',
};
export const productIcon = (slug) => `<svg class="picon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[slug] ?? ''}</svg>`;

/** Icons of the contact page and of actions. Decorative: words always stand beside them. */
const A = {
  enquiry: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="M3.6 7l8.4 6.2L20.4 7"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.4M12 7.7h.01"/>',
  pilot: '<path d="M5 21V4M5 4.6c4.7-2.6 8.3 2.6 14 0v9c-5.7 2.6-9.3-2.6-14 0"/>',
  partner: '<circle cx="8.4" cy="12" r="5.4"/><circle cx="15.6" cy="12" r="5.4"/>',
  zoom: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L21 21M10.5 7.8v5.4M7.8 10.5h5.4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};
export const icon = (name) => `<svg class="aicon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${A[name] ?? ''}</svg>`;

/** Which products work together in the applications themselves (docs/handbook/products/): the lines of the picture, and what is said beside it. */
export const RELATIONS = [['energy', 'field'], ['energy', 'edge'], ['field', 'edge'], ['energy', 'intelligence'], ['energy', 'operations'], ['operations', 'driver']];
export const ECO = [
  ['energy', 'Energy', 'Solar and storage', 'Energy holds the equipment and performance record that Field, Edge and Intelligence refer to.'],
  ['edge', 'Edge', 'Site data', 'Edge shows site readings in Energy, and to the technician in Field.'],
  ['operations', 'Operations', 'EV charging', 'Operations manages the sessions that motorists follow in Driver.'],
  ['driver', 'Driver', 'Motorists', 'Driver shows the motorist the session, price and receipt held in Operations.'],
  ['transition', 'Transition', 'Institutions', 'Transition is used on its own by the institutions that publish energy figures.'],
  ['intelligence', 'Intelligence', 'Analysis', 'Intelligence explains the results calculated in Energy.'],
  ['field', 'Field', 'Service visits', 'Field returns the findings of a service visit to the record in Energy.'],
];
/** The platform: Tropos Core at the centre and the seven products around it, each a link to its page. `href` gives the address of a product.
 *  Pointing at a product, or reaching it with the keyboard, lights its lines and the products it works with (styles.mjs). */
export function ecosystemSvg(href) {
  const R = 206, X = 1.13, at = Object.fromEntries(ECO.map(([k], i) => { const a = (-90 + (360 / ECO.length) * i) * Math.PI / 180; return [k, { x: Math.round(300 + R * X * Math.cos(a)), y: Math.round(262 + R * Math.sin(a)) }]; }));
  /** A line between two products, bent a little towards the centre and clear of Core. */
  const bend = (a, b) => { const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; return `M${a.x} ${a.y}Q${Math.round(300 + (mx - 300) * 0.86)} ${Math.round(262 + (my - 262) * 0.86)} ${b.x} ${b.y}`; };
  /** A sentence below the picture, in two lines of about the same length. It is part of the link, so that plain :hover and :focus show it: WebKit does
   *  not redraw a paragraph beside the picture that depends on :has() (C.11G). Decorative: the name of the link says the same. */
  const say = (cls, text) => { const w = text.split(' '), n = [...w.keys()].reduce((b, i) => (Math.abs(w.slice(0, i).join(' ').length - text.length / 2) < Math.abs(w.slice(0, b).join(' ').length - text.length / 2) ? i : b), 0), lines = text.length > 44 ? [w.slice(0, n).join(' '), w.slice(n).join(' ')] : [text]; return `<text class="eco-say${cls}" text-anchor="middle" fill="#B4CFCE" ${F} font-size="17" aria-hidden="true">${lines.map((l, i) => `<tspan x="300" y="${534 + i * 24}">${l}</tspan>`).join('')}</text>`; };
  return `<svg class="eco" viewBox="-20 0 640 566" role="group" aria-labelledby="eco-t" xmlns="http://www.w3.org/2000/svg">
<title id="eco-t">The seven Tropos products, connected through Tropos Core</title>
<defs><radialGradient id="eco-g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#E3E52C" stop-opacity=".2"/><stop offset="1" stop-color="#E3E52C" stop-opacity="0"/></radialGradient></defs>
<g fill="none" stroke="#1C4A4C"><ellipse cx="300" cy="262" rx="${Math.round(R * X)}" ry="${R}"/></g>
<circle cx="300" cy="262" r="124" fill="url(#eco-g)"/>
<g fill="none" stroke="#2F6E71" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round">${RELATIONS.map(([a, b]) => `<path class="eco-rel r-${a} r-${b}" d="${bend(at[a], at[b])}"/>`).join('')}</g>
${ECO.map(([k, n, s, say_]) => { const { x, y } = at[k]; return `<a class="eco-node n-${k}" href="${href(k)}" aria-label="Tropos ${n}: ${s}. ${say_}"><line class="eco-link" x1="300" y1="262" x2="${x}" y2="${y}" stroke="#2F6E71" stroke-width="1.5"/><line class="eco-pulse" x1="300" y1="262" x2="${x}" y2="${y}" pathLength="100" stroke="#E3E52C" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="7 200" stroke-dashoffset="8"/>
<g class="eco-box"><rect x="${x - 82}" y="${y - 30}" width="164" height="60" rx="15" fill="#0F3335" stroke="#3B7C7F"/><svg class="eco-i" x="${x - 68}" y="${y - 13}" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#E3E52C" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${P[k]}</svg>
<text class="eco-w" x="${x - 30}" y="${y - 3}" fill="#F6F5F2" ${F} font-size="16" font-weight="600">${n}</text><text class="eco-w" x="${x - 30}" y="${y + 16}" fill="#B4CFCE" ${F} font-size="12.5">${s}</text>
<text class="eco-m" x="${x}" y="${y + 9}" text-anchor="middle" fill="#F6F5F2" ${F} font-size="26" font-weight="600">${n}</text></g>${say('', say_)}</a>`; }).join('\n')}
${say(' eco-ask', 'Select a product to see what it does.')}
<circle class="eco-core" cx="300" cy="262" r="72" fill="#123A3C" stroke="#E3E52C" stroke-width="2"/>
<g class="eco-w" text-anchor="middle" ${F}><text x="300" y="258" fill="#F6F5F2" font-size="19" font-weight="600">Tropos Core</text><text x="300" y="280" fill="#B4CFCE" font-size="12">one shared record</text></g>
<text class="eco-m" x="300" y="270" text-anchor="middle" fill="#F6F5F2" ${F} font-size="26" font-weight="600">Core</text>
</svg>`;
}
/** Lit together: a product, its lines, and the products at the other end. */
export const ECO_CSS = ECO.map(([k]) => {
  const on = `.hero-art:has(.n-${k}:is(:hover,:focus-visible))`, near = RELATIONS.filter((r) => r.includes(k)).map(([a, b]) => (a === k ? b : a));
  return `${on} .r-${k}{stroke:var(--lime);stroke-width:2.5}${near.length ? `${on} :is(${near.map((n) => `.n-${n}`).join(',')}) .eco-box>rect{stroke:var(--lime)}` : ''}`;
}).join('\n');

/** The layers of the platform, as a drawing and (on a phone) as words. */
export const LAYERS = [['People', ['Asset owners', 'Technicians', 'Operators', 'Drivers', 'Institutions']], ['Products', ['Energy', 'Field', 'Edge', 'Operations', 'Driver', 'Transition', 'Intelligence']], ['Tropos Core', ['Accounts and roles', 'Separation of data', 'Source and history']], ['Sources', ['Portal exports', 'Site equipment', 'Chargers', 'Vehicles', 'Public statistics']]];
export function architectureSvg() {
  const row = (y, label, boxes, fill, stroke, color = '#14151A', size = 14) => {
    const gap = boxes.length > 5 ? 10 : 24, w = (720 - gap * (boxes.length - 1)) / boxes.length;
    return `<text x="0" y="${y + 33}" fill="#5F6270" ${F} font-size="12" letter-spacing="1.4">${label}</text>
${boxes.map((b, i) => `<rect x="${(160 + i * (w + gap)).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="52" rx="12" fill="${fill}" stroke="${stroke}"/>
<text x="${(160 + i * (w + gap) + w / 2).toFixed(1)}" y="${y + 31}" text-anchor="middle" fill="${color}" ${F} font-size="${size}" font-weight="600">${b}</text>`).join('')}`;
  };
  return `<svg viewBox="0 0 880 330" role="img" aria-labelledby="arch-t arch-d" xmlns="http://www.w3.org/2000/svg">
<title id="arch-t">How the Tropos platform fits together</title>
<desc id="arch-d">Four layers. People: asset owners, technicians, operators, drivers and institutions. Products: Energy, Field, Edge, Operations, Driver, Transition and Intelligence. Tropos Core: accounts and roles, separation of data, source and history. Sources: portal exports, site equipment, chargers, vehicles and public statistics.</desc>
${row(0, 'PEOPLE', LAYERS[0][1], '#FFFFFF', '#E4E2DD')}
${row(86, 'PRODUCTS', LAYERS[1][1], '#EAF2F1', '#B9D3D1', '#174C4F', 13)}
${row(172, 'TROPOS CORE', LAYERS[2][1], '#0E2E30', '#0E2E30', '#F6F5F2')}
${row(258, 'SOURCES', LAYERS[3][1], '#FCFCE6', '#E3E52C')}
</svg>`;
}
