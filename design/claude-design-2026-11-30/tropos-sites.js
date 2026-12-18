// Tropos charger registry — Grenada, Carriacou & Petite Martinique.
// Prototype dataset. Three networks: REAP Charge (proposed REAP sites),
// Green Power (existing commercial operator, greenpowergrenada.com) and the
// Government of Grenada fleet programme (public or restricted access).
(function () {
  const DRIVER = { lat: 12.0208, lng: -61.758, label: "Grand Anse, St. George's" };

  const NETWORKS = {
    reap: { id: 'reap', name: 'REAP Charge', short: 'REAP', color: '#174C4F', ink: '#FFFFFF', tint: '#E7EEEE', deep: '#0E3336' },
    green: { id: 'green', name: 'Green Power', short: 'GP', color: '#0E8F6E', ink: '#FFFFFF', tint: '#E6F4F0', deep: '#0A6E55' },
    gog: { id: 'gog', name: 'Government of Grenada', short: 'GoG', color: '#3D5A98', ink: '#FFFFFF', tint: '#EAEEF7', deep: '#2B4171' },
  };

  const C = (type, kw, mode, state, extra) => Object.assign({ type, kw, mode, state }, extra || {});

  const SITES = [
    // ── REAP Charge ────────────────────────────────────────────────────────
    {
      id: 'reap-grand-anse', network: 'reap', name: 'REAP Charge · Grand Anse',
      address: 'Camerhogne Park, Grand Anse', parish: 'St. George',
      lat: 12.0220, lng: -61.7606, access: 'public', status: 'live',
      hours: '24/7', price: 1.85, idle: 0.5, photo: 'GRAND ANSE',
      why: 'Highest EV density on the island; beach-park dwell time suits a 30-minute DC stop.',
      amenities: ['Covered parking', 'Restrooms', 'Café 200m', 'Step-free access', 'Lighting'],
      connectors: [
        C('CCS2', 60, 'DC', 'available'),
        C('CCS2', 60, 'DC', 'inuse', { eta: '~18 min left' }),
        C('Type 2', 22, 'AC', 'available'),
        C('CHAdeMO', 50, 'DC', 'faulted', { note: 'Connector locked by the charger. REAP has been notified; the other connectors are unaffected.', since: '11:04' }),
      ],
    },
    {
      id: 'reap-airport', network: 'reap', name: 'REAP Charge · MBIA',
      address: 'Maurice Bishop International Airport, Point Salines', parish: 'St. George',
      lat: 12.0042, lng: -61.7854, access: 'public', status: 'live',
      hours: '24/7', price: 1.95, idle: 0.75, photo: 'MBIA ARRIVALS',
      why: 'Rental fleets and airport taxis turn around here; the only site that needs 150 kW.',
      amenities: ['Short-stay bays', 'Restrooms', 'Food court', 'Lighting', 'CCTV'],
      connectors: [C('CCS2', 150, 'DC', 'available'), C('CCS2', 150, 'DC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: '~1 h 10 m left' })],
    },
    {
      id: 'reap-port-louis', network: 'reap', name: 'REAP Charge · Port Louis Marina',
      address: 'Port Louis Marina, Lagoon Road', parish: 'St. George',
      lat: 12.0478, lng: -61.7508, access: 'public', status: 'live',
      hours: '06:00 – 23:00', price: 1.85, idle: 0.5, photo: 'PORT LOUIS',
      why: 'Long dwell, marina shore-power already on site — AC is cheaper to build here than DC.',
      amenities: ['Marina berth', 'Restaurant', 'Restrooms', 'Lighting'],
      connectors: [C('Type 2', 22, 'AC', 'inuse', { eta: '~42 min left' }), C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'reap-true-blue', network: 'reap', name: 'REAP Charge · True Blue',
      address: 'True Blue Bay, near St. George’s University', parish: 'St. George',
      lat: 12.0072, lng: -61.7700, access: 'public', status: 'live',
      hours: '24/7', price: 1.75, idle: 0.5, photo: 'TRUE BLUE',
      why: 'SGU staff and student vehicles park for the working day — AC at low tariff.',
      amenities: ['Shaded bays', 'Restrooms', 'Café on site', 'Lighting'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'reap-grenville', network: 'reap', name: 'REAP Charge · Grenville',
      address: 'Grenville Town Centre, Victoria Street', parish: 'St. Andrew',
      lat: 12.1240, lng: -61.6268, access: 'public', status: 'live',
      hours: '24/7', price: 1.85, idle: 0.5, photo: 'GRENVILLE',
      why: "Second-largest town and the east-coast anchor — closes the St. George's → Grenville range gap.",
      amenities: ['Market 100m', 'Restrooms', 'Lighting'],
      connectors: [C('CCS2', 60, 'DC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'reap-sauteurs', network: 'reap', name: 'REAP Charge · Sauteurs',
      address: 'Sauteurs Bay Road', parish: 'St. Patrick',
      lat: 12.2170, lng: -61.6400, access: 'public', status: 'live',
      hours: '24/7', price: 1.85, idle: 0.5, photo: 'SAUTEURS',
      why: 'Northern terminus. Without it the north of the island is unreachable and back on one charge.',
      amenities: ['Street parking', 'Shops nearby', 'Lighting'],
      connectors: [C('CCS2', 60, 'DC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'reap-grand-etang', network: 'reap', name: 'REAP Charge · Grand Etang',
      address: 'Grand Etang National Park visitor centre', parish: 'St. Andrew',
      lat: 12.0942, lng: -61.6965, access: 'public', status: 'live',
      hours: '07:00 – 18:00', price: 1.65, idle: 0, photo: 'GRAND ETANG',
      why: 'Solar canopy and battery — the interior crossing point, and the network’s renewable showcase.',
      amenities: ['Solar canopy', 'Visitor centre', 'Restrooms', 'Trailheads'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'reap-gouyave', network: 'reap', name: 'REAP Charge · Gouyave',
      address: 'Gouyave fish market car park', parish: 'St. John',
      lat: 12.1648, lng: -61.7300, access: 'public', status: 'planned',
      hours: '24/7 (from Q2 2027)', price: 1.85, idle: 0.5, photo: 'GOUYAVE',
      why: 'Mid-point of the west-coast road; Friday night market gives reliable evening utilisation.',
      amenities: ['Fish market', 'Restrooms', 'Lighting'],
      connectors: [C('CCS2', 60, 'DC', 'planned'), C('Type 2', 22, 'AC', 'planned')],
    },
    {
      id: 'reap-hillsborough', network: 'reap', name: 'REAP Charge · Hillsborough',
      address: 'Hillsborough ferry terminal', parish: 'Carriacou',
      lat: 12.4788, lng: -61.4555, access: 'public', status: 'planned',
      hours: '24/7 (from Q4 2027)', price: 1.95, idle: 0.5, photo: 'HILLSBOROUGH',
      why: 'Carriacou’s only viable public site — ferry arrivals, taxis and the island’s microgrid tie-in.',
      amenities: ['Ferry terminal', 'Restrooms', 'Shops nearby'],
      connectors: [C('CCS2', 60, 'DC', 'planned'), C('Type 2', 22, 'AC', 'planned')],
    },
    {
      id: 'reap-westerhall', network: 'reap', name: 'REAP Charge · Westerhall',
      address: 'Westerhall Point junction', parish: 'St. David',
      lat: 12.0125, lng: -61.6840, access: 'public', status: 'live',
      hours: '24/7', price: 1.85, idle: 0.5, photo: 'WESTERHALL',
      why: 'Serves St. David and the south-east coast road, none of which has any charging today.',
      amenities: ['Roadside bays', 'Lighting'],
      connectors: [C('CCS2', 60, 'DC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: '~25 min left' })],
    },

    // ── Green Power (existing operator) ────────────────────────────────────
    {
      id: 'gp-spiceland', network: 'green', name: 'Green Power · Spiceland Mall',
      address: 'Spiceland Mall, Morne Rouge', parish: 'St. George',
      lat: 12.0098, lng: -61.7618, access: 'public', status: 'live',
      hours: 'Mall hours · 08:00 – 21:00', price: 1.99, idle: 0, photo: 'SPICELAND MALL',
      amenities: ['Supermarket', 'Food court', 'Restrooms', 'Covered parking'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: '~55 min left' })],
    },
    {
      id: 'gp-le-phare-bleu', network: 'green', name: 'Green Power · Le Phare Bleu',
      address: 'Le Phare Bleu Marina, Petite Calivigny', parish: 'St. George',
      lat: 12.0045, lng: -61.7035, access: 'public', status: 'live',
      hours: '07:00 – 22:00', price: 1.99, idle: 0, photo: 'LE PHARE BLEU',
      amenities: ['Marina', 'Restaurant', 'Restrooms'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 11, 'AC', 'available')],
    },
    {
      id: 'gp-radisson', network: 'green', name: 'Green Power · Radisson Grenada',
      address: 'Radisson Grenada Beach Resort, Grand Anse', parish: 'St. George',
      lat: 12.0170, lng: -61.7625, access: 'public', status: 'live',
      hours: '24/7 · guests and visitors', price: 2.10, idle: 0.5, photo: 'RADISSON',
      amenities: ['Hotel', 'Beach access', 'Restaurant', 'Valet'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'gp-ariza', network: 'green', name: 'Green Power · Ariza Grand Anse',
      address: 'Ariza Credit Union, Grand Anse', parish: 'St. George',
      lat: 12.0105, lng: -61.7578, access: 'public', status: 'live',
      hours: 'Mon–Fri 08:00 – 16:00', price: 1.99, idle: 0, photo: 'ARIZA GRAND ANSE',
      amenities: ['Banking hall', 'Restrooms'],
      connectors: [C('Type 2', 22, 'AC', 'unknown', { note: 'Charger has not reported recently. Status unknown.', lastSeen: '08 Sep' })],
    },
    {
      id: 'gp-cruise-terminal', network: 'green', name: 'Green Power · Melville Street',
      address: 'Melville Street Cruise Terminal, St. George’s', parish: 'St. George',
      lat: 12.0533, lng: -61.7522, access: 'public', status: 'live',
      hours: '06:00 – 20:00', price: 2.10, idle: 0.75, photo: 'CRUISE TERMINAL',
      amenities: ['Esplanade Mall', 'Restrooms', 'Taxi rank', 'CCTV'],
      connectors: [C('CCS2', 50, 'DC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: '~30 min left' })],
    },

    // ── Government of Grenada ──────────────────────────────────────────────
    {
      id: 'gog-ministerial', network: 'gog', name: 'GoG · Ministerial Complex',
      address: 'Ministerial Complex, Botanical Gardens, Tanteen', parish: 'St. George',
      lat: 12.0512, lng: -61.7492, access: 'public', status: 'live',
      hours: 'Mon–Fri 07:00 – 18:00', price: 1.50, idle: 0,
      accessNote: 'Two of the six bays are open to the public during office hours. The rest are reserved for government vehicles.',
      photo: 'MINISTERIAL COMPLEX',
      amenities: ['Visitor parking', 'Restrooms', 'Lighting', 'Security post'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'gog-hospital', network: 'gog', name: 'GoG · General Hospital',
      address: 'Grenada General Hospital, St. George’s', parish: 'St. George',
      lat: 12.0500, lng: -61.7550, access: 'public', status: 'live',
      hours: '24/7', price: 1.50, idle: 0.5,
      accessNote: 'Visitor bays. Ambulance and service vehicles have priority on the two bays nearest the entrance.',
      photo: 'GENERAL HOSPITAL',
      amenities: ['Visitor parking', 'Restrooms', 'Lighting', '24h security'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: '~1 h 05 m left' })],
    },
    {
      id: 'gog-carriacou-admin', network: 'gog', name: 'GoG · Carriacou Administration',
      address: 'Administrative Building, Hillsborough', parish: 'Carriacou',
      lat: 12.4780, lng: -61.4560, access: 'public', status: 'live',
      hours: 'Mon–Fri 08:00 – 16:00', price: 1.50, idle: 0,
      accessNote: 'Single public bay behind the administrative building.',
      photo: 'CARRIACOU ADMIN',
      amenities: ['Government offices', 'Restrooms'],
      connectors: [C('Type 2', 11, 'AC', 'available')],
    },
    {
      id: 'gog-parliament', network: 'gog', name: 'GoG · Parliament Building',
      address: 'Parliament Building, Mt. Wheldale', parish: 'St. George',
      lat: 12.0546, lng: -61.7492, access: 'restricted', status: 'live',
      hours: 'Mon–Fri 07:00 – 19:00', price: null, idle: 0,
      accessNote: 'Government fleet only. Access by fleet card; not available to private drivers.',
      photo: 'PARLIAMENT',
      amenities: ['Secure compound', 'Security post'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'gog-infrastructure', network: 'gog', name: 'GoG · Infrastructure Depot',
      address: 'Ministry of Infrastructure depot, Tempe', parish: 'St. George',
      lat: 12.0605, lng: -61.7480, access: 'restricted', status: 'live',
      hours: '24/7', price: null, idle: 0,
      accessNote: 'Government fleet only. Depot charging for the ministry’s light vehicles and inspection fleet.',
      photo: 'TEMPE DEPOT',
      amenities: ['Secure yard', 'Workshop', 'Lighting'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'inuse', { eta: 'overnight' }), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'gog-airport-authority', network: 'gog', name: 'GoG · Airport Authority Yard',
      address: 'Airport Authority staff yard, Point Salines', parish: 'St. George',
      lat: 12.0030, lng: -61.7885, access: 'restricted', status: 'live',
      hours: '24/7', price: null, idle: 0,
      accessNote: 'Airport Authority vehicles only. Airside pass required; not a public site.',
      photo: 'AIRPORT AUTHORITY',
      amenities: ['Airside', 'Security controlled'],
      connectors: [C('Type 2', 22, 'AC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
    {
      id: 'gog-police-hq', network: 'gog', name: 'GoG · RGPF Headquarters',
      address: 'Royal Grenada Police Force HQ, Fort George', parish: 'St. George',
      lat: 12.0522, lng: -61.7532, access: 'restricted', status: 'live',
      hours: '24/7', price: null, idle: 0,
      accessNote: 'Police fleet only. Rapid-response bays; not available to private drivers.',
      photo: 'RGPF HQ',
      amenities: ['Secure compound', '24h staffed'],
      connectors: [C('CCS2', 60, 'DC', 'available'), C('Type 2', 22, 'AC', 'available')],
    },
  ];

  function haversine(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const la1 = a.lat * rad, la2 = b.lat * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function derive(s) {
    const live = s.status === 'live';
    const avail = s.connectors.filter((c) => c.state === 'available').length;
    const inuse = s.connectors.filter((c) => c.state === 'inuse').length;
    // A charger that has not reported recently is never 'available': its status is unknown.
    const bad = s.connectors.filter((c) => c.state === 'faulted' || c.state === 'offline' || c.state === 'unknown').length;
    const unknownStatus = s.connectors.some((c) => c.state === 'unknown');
    const maxKw = Math.max.apply(null, s.connectors.map((c) => c.kw));
    const dc = s.connectors.some((c) => c.mode === 'DC');
    let state = 'available';
    if (!live) state = 'planned';
    else if (bad === s.connectors.length) state = 'offline';
    else if (avail === 0) state = 'busy';
    const crow = haversine(DRIVER, s);
    return Object.assign({}, s, {
      avail, inuse, bad, maxKw, dc, state, unknownStatus,
      types: s.connectors.map((c) => c.type).filter((t, i, a) => a.indexOf(t) === i),
      crow, km: crow * 1.42, // road factor until a route is fetched
      pill: !live ? 'SOON' : state === 'offline' ? 'OFFLINE' : state === 'busy' ? 'IN USE' : maxKw + 'kW',
    });
  }

  window.TROPOS_NETWORKS = NETWORKS;
  window.TROPOS_DRIVER = DRIVER;
  window.TROPOS_SITES = SITES.map(derive);
  window.TROPOS_HAVERSINE = haversine;
})();
