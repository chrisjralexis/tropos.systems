// Inline SVG artwork for the corporate website (C.9.2.6). Original, drawn for Tropos; no third-party imagery and no
// depiction of any real or REAP facility. Each diagram has a title and description for assistive technology.
export const LOGO = '<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="15" fill="none" stroke="#E3E52C" stroke-width="2"/><path d="M9 11h14M16 11v13" stroke="#F6F5F2" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="21" r="3" fill="#E3E52C"/></svg>';

/** The ecosystem: Tropos Core at the centre, the five products around it, and the data sources it connects. */
export function ecosystemSvg() {
  const nodes = [
    ['Energy', 'Solar & storage', 300, 70], ['Operations', 'Charging & fleets', 505, 175], ['Driver', 'EV drivers', 455, 385],
    ['Transition', 'Institutions', 145, 385], ['Intelligence', 'Explanations', 95, 175],
  ];
  const sources = [['Inverters', 300, 8], ['Chargers (OCPP)', 572, 268], ['Vehicles', 300, 470], ['Public data', 28, 268]];
  const link = (x, y) => `<line x1="300" y1="250" x2="${x}" y2="${y}" stroke="#2F6E71" stroke-width="1.5" stroke-dasharray="4 6"/>`;
  return `<svg viewBox="-60 0 720 490" role="img" aria-labelledby="eco-t eco-d" xmlns="http://www.w3.org/2000/svg">
<title id="eco-t">The Tropos ecosystem</title>
<desc id="eco-d">Tropos Core sits at the centre, providing identity, data isolation, audit and provenance. Around it are five products: Tropos Energy for solar and storage, Tropos Operations for charging and fleets, Tropos Driver for EV drivers, Tropos Transition for institutions, and Tropos Intelligence for explanations. Data arrives from inverters, chargers, vehicles and public data sources.</desc>
<defs><radialGradient id="eco-g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#E3E52C" stop-opacity=".22"/><stop offset="1" stop-color="#E3E52C" stop-opacity="0"/></radialGradient></defs>
<circle cx="300" cy="250" r="230" fill="none" stroke="#1C4A4C" stroke-width="1"/><circle cx="300" cy="250" r="150" fill="none" stroke="#1C4A4C" stroke-width="1"/>
${nodes.map(([, , x, y]) => link(x, y)).join('')}
<circle cx="300" cy="250" r="110" fill="url(#eco-g)"/>
<circle cx="300" cy="250" r="70" fill="#123A3C" stroke="#E3E52C" stroke-width="2"/>
<text x="300" y="242" text-anchor="middle" fill="#F6F5F2" font-family="Archivo,sans-serif" font-size="19" font-weight="600">Tropos Core</text>
<text x="300" y="264" text-anchor="middle" fill="#B4CFCE" font-family="Archivo,sans-serif" font-size="11.5">identity · isolation · audit</text>
${nodes.map(([n, s, x, y]) => `<g><rect x="${x - 70}" y="${y - 30}" width="140" height="60" rx="14" fill="#0F3335" stroke="#3B7C7F"/>
<text x="${x}" y="${y - 3}" text-anchor="middle" fill="#F6F5F2" font-family="Archivo,sans-serif" font-size="15" font-weight="600">${n}</text>
<text x="${x}" y="${y + 16}" text-anchor="middle" fill="#B4CFCE" font-family="Archivo,sans-serif" font-size="11.5">${s}</text></g>`).join('')}
${sources.map(([n, x, y]) => `<text x="${x}" y="${y + 12}" text-anchor="middle" fill="#E3E52C" font-family="Archivo,sans-serif" font-size="11" letter-spacing="1.2">${n.toUpperCase()}</text>`).join('')}
</svg>`;
}

/** Layered architecture: sources → Core → products → people. */
export function architectureSvg() {
  const row = (y, label, boxes, fill, stroke, color = '#14151A') => {
    const w = (720 - 24 * (boxes.length - 1)) / boxes.length;
    return `<text x="0" y="${y + 33}" fill="#5F6270" font-family="Archivo,sans-serif" font-size="12" letter-spacing="1.4">${label}</text>
${boxes.map((b, i) => `<rect x="${160 + i * (w + 24)}" y="${y}" width="${w}" height="52" rx="12" fill="${fill}" stroke="${stroke}"/>
<text x="${160 + i * (w + 24) + w / 2}" y="${y + 31}" text-anchor="middle" fill="${color}" font-family="Archivo,sans-serif" font-size="14" font-weight="600">${b}</text>`).join('')}`;
  };
  return `<svg viewBox="0 0 880 330" role="img" aria-labelledby="arch-t arch-d" xmlns="http://www.w3.org/2000/svg">
<title id="arch-t">How the Tropos platform fits together</title>
<desc id="arch-d">Four layers. People: asset owners, operators, drivers and institutions. Products: Energy, Operations, Driver, Transition and Intelligence. Tropos Core: organisations and roles, row-level isolation, audit trail, provenance and background jobs, on PostgreSQL and private object storage. Sources: inverter portals, OCPP chargers, vehicles and licensed public data, connected read-only.</desc>
${row(0, 'PEOPLE', ['Asset owners', 'Operators', 'Drivers', 'Institutions'], '#FFFFFF', '#E4E2DD')}
${row(86, 'PRODUCTS', ['Energy', 'Operations', 'Driver', 'Transition', 'Intelligence'], '#EAF2F1', '#B9D3D1', '#174C4F')}
${row(172, 'TROPOS CORE', ['Organisations & roles', 'Row-level isolation', 'Audit & provenance'], '#0E2E30', '#0E2E30', '#F6F5F2')}
${row(258, 'SOURCES', ['Inverter portals', 'OCPP chargers', 'Vehicles', 'Public data'], '#FCFCE6', '#E3E52C')}
</svg>`;
}
