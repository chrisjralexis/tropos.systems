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

/** The ecosystem: Tropos Core at the centre, the seven products around it. */
export function ecosystemSvg() {
  const R = 212, names = [['Energy', 'Solar & storage'], ['Edge', 'Site data'], ['Operations', 'Charging & fleets'], ['Driver', 'EV drivers'], ['Transition', 'Institutions'], ['Intelligence', 'Explanations'], ['Field', 'Service work']];
  const nodes = names.map(([n, s], i) => { const a = (-90 + (360 / names.length) * i) * Math.PI / 180; return [n, s, Math.round(300 + R * 1.12 * Math.cos(a)), Math.round(262 + R * Math.sin(a))]; });
  return `<svg viewBox="-20 0 640 520" role="img" aria-labelledby="eco-t eco-d" xmlns="http://www.w3.org/2000/svg">
<title id="eco-t">The Tropos ecosystem</title>
<desc id="eco-d">Tropos Core sits at the centre, providing identity, data isolation, audit and provenance. Around it are seven products: Energy for solar and storage, Edge for data from the site, Operations for charging and fleets, Driver for EV drivers, Transition for institutions, Intelligence for explanations, and Field for service work.</desc>
<defs><radialGradient id="eco-g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#E3E52C" stop-opacity=".2"/><stop offset="1" stop-color="#E3E52C" stop-opacity="0"/></radialGradient></defs>
<g fill="none" stroke="#1C4A4C"><ellipse cx="300" cy="262" rx="${Math.round(R * 1.12)}" ry="${R}"/><ellipse cx="300" cy="262" rx="140" ry="128" stroke-dasharray="2 7"/></g>
<circle cx="300" cy="262" r="124" fill="url(#eco-g)"/>
${nodes.map(([, , x, y]) => `<line class="eco-link" x1="300" y1="262" x2="${x}" y2="${y}" stroke="#2F6E71" stroke-width="1.5" stroke-dasharray="4 6"/>`).join('')}
<circle cx="300" cy="262" r="72" fill="#123A3C" stroke="#E3E52C" stroke-width="2"/>
<text class="eco-n" x="300" y="257" text-anchor="middle" fill="#F6F5F2" ${F} font-size="19" font-weight="600">Tropos Core</text>
<text class="eco-s" x="300" y="279" text-anchor="middle" fill="#B4CFCE" ${F} font-size="11.5">identity · isolation · audit</text>
${nodes.map(([n, s, x, y]) => `<g class="eco-node"><rect x="${x - 72}" y="${y - 29}" width="144" height="58" rx="14" fill="#0F3335" stroke="#3B7C7F"/>
<text class="eco-n" x="${x}" y="${y - 3}" text-anchor="middle" fill="#F6F5F2" ${F} font-size="15" font-weight="600">${n}</text>
<text class="eco-s" x="${x}" y="${y + 16}" text-anchor="middle" fill="#B4CFCE" ${F} font-size="11.5">${s}</text></g>`).join('')}
</svg>`;
}

/** Layered architecture: sources → Core → products → people. */
export function architectureSvg() {
  const row = (y, label, boxes, fill, stroke, color = '#14151A', size = 14) => {
    const gap = boxes.length > 5 ? 10 : 24, w = (720 - gap * (boxes.length - 1)) / boxes.length;
    return `<text x="0" y="${y + 33}" fill="#5F6270" ${F} font-size="12" letter-spacing="1.4">${label}</text>
${boxes.map((b, i) => `<rect x="${(160 + i * (w + gap)).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="52" rx="12" fill="${fill}" stroke="${stroke}"/>
<text x="${(160 + i * (w + gap) + w / 2).toFixed(1)}" y="${y + 31}" text-anchor="middle" fill="${color}" ${F} font-size="${size}" font-weight="600">${b}</text>`).join('')}`;
  };
  return `<svg viewBox="0 0 880 330" role="img" aria-labelledby="arch-t arch-d" xmlns="http://www.w3.org/2000/svg">
<title id="arch-t">How the Tropos platform fits together</title>
<desc id="arch-d">Four layers. People: asset owners, technicians, operators, drivers and institutions. Products: Energy, Field, Edge, Operations, Driver, Transition and Intelligence. Tropos Core: organisations and roles, row-level isolation, audit and provenance, on PostgreSQL and private object storage. Sources: inverter portals, site equipment, OCPP chargers, vehicles and licensed public data, read only.</desc>
${row(0, 'PEOPLE', ['Asset owners', 'Technicians', 'Operators', 'Drivers', 'Institutions'], '#FFFFFF', '#E4E2DD')}
${row(86, 'PRODUCTS', ['Energy', 'Field', 'Edge', 'Operations', 'Driver', 'Transition', 'Intelligence'], '#EAF2F1', '#B9D3D1', '#174C4F', 13)}
${row(172, 'TROPOS CORE', ['Organisations & roles', 'Row-level isolation', 'Audit & provenance'], '#0E2E30', '#0E2E30', '#F6F5F2')}
${row(258, 'SOURCES', ['Inverter portals', 'Site equipment', 'OCPP chargers', 'Vehicles', 'Public data'], '#FCFCE6', '#E3E52C')}
</svg>`;
}
