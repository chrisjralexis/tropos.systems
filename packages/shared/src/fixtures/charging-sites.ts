// Tropos charger registry fixture — Grenada, Carriacou & Petite Martinique. Single source for Driver, seed data and API.
//
// PROTOTYPE DATA. REAP placements are proposals with a stated rationale; the
// Green Power and Government of Grenada entries are plausible placements, not a
// verified registry. Replace with the real site list and live availability
// (OCPP/OCPI) before release.
//
// Coordinates are WGS84 and were reverse-geocoded against OpenStreetMap by the
// design team — do not round or "tidy" them.

// 'other' (Phase C.3, DRV-01): any operator network Tropos Driver has no brand style for (every newly onboarded
// customer network). Before, an unknown code crashed the Driver map; such sites now render with a neutral style.
export type NetworkId = 'reap' | 'green' | 'gog' | 'other';
export type SiteAccess = 'public' | 'restricted';
export type SiteStatus = 'live' | 'planned';
/** `unknown` = no current report (e.g. a cached registry shown offline). Never treated as available. */
export type ConnectorState = 'available' | 'inuse' | 'faulted' | 'offline' | 'planned' | 'unknown';
/** Rollup state used by the pin label and status chips. */
export type SiteState = 'available' | 'busy' | 'offline' | 'planned' | 'unknown';

export interface Connector {
  type: string;
  kw: number;
  mode: 'DC' | 'AC';
  state: ConnectorState;
  eta?: string;
  note?: string;
  since?: string;
  /** Live registry only: the physical charger and its own connector number (OCPP), used to start on exactly this connector. */
  chargerId?: string;
  connectorNo?: number;
  ocppId?: string;
}

export interface Site {
  id: string;
  network: NetworkId;
  name: string;
  address: string;
  parish: string;
  lat: number;
  lng: number;
  access: SiteAccess;
  status: SiteStatus;
  hours: string;
  price: number | null;
  idle: number;
  photo: string;
  why?: string;
  accessNote?: string;
  amenities: string[];
  connectors: Connector[];
  /** Live registry only: the tariff version in force, its currency, and the site's territory and time zone. */
  tariff?: { id: string; currency: string; energyPriceMinorPerKwh: number; idleFeeMinorPerMin: number; idleGraceMin: number; sessionFeeMinor: number; taxRate: number } | null;
  currency?: string | null;
  territory?: string | null;
  timeZone?: string | null;
}

export interface Network {
  id: NetworkId;
  name: string;
  short: string;
  color: string;
  ink: string;
  tint: string;
  deep: string;
}

export const NETWORKS: Record<NetworkId, Network> = {
  reap: { id: 'reap', name: 'REAP Charge', short: 'REAP', color: '#174C4F', ink: '#FFFFFF', tint: '#E7EEEE', deep: '#0E3336' },
  green: { id: 'green', name: 'Green Power', short: 'GP', color: '#0E8F6E', ink: '#FFFFFF', tint: '#E6F4F0', deep: '#0A6E55' },
  gog: { id: 'gog', name: 'Government of Grenada', short: 'GoG', color: '#3D5A98', ink: '#FFFFFF', tint: '#EAEEF7', deep: '#2B4171' },
  other: { id: 'other', name: 'Other operator', short: 'Other', color: '#5F6270', ink: '#FFFFFF', tint: '#F3F1EC', deep: '#3E404C' },
};

/** Network style for a code from Core: a known brand, else the neutral 'other' style (never undefined). */
export const networkIdOf = (code: string | null | undefined): NetworkId => (code && code in NETWORKS ? (code as NetworkId) : 'other');


const c = (type: string, kw: number, mode: 'DC' | 'AC', state: ConnectorState, extra?: Partial<Connector>): Connector => ({
  type,
  kw,
  mode,
  state,
  ...extra,
});

const SITES: Site[] = [
  // ── REAP Charge ──────────────────────────────────────────────────────────
  {
    id: 'reap-grand-anse',
    network: 'reap',
    name: 'REAP Charge · Grand Anse',
    address: 'Camerhogne Park, Grand Anse',
    parish: 'St. George',
    lat: 12.022,
    lng: -61.7606,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.85,
    idle: 0.5,
    photo: 'GRAND ANSE',
    why: 'Highest EV density on the island; beach-park dwell time suits a 30-minute DC stop.',
    amenities: ['Covered parking', 'Restrooms', 'Café 200m', 'Step-free access', 'Lighting'],
    connectors: [
      c('CCS2', 60, 'DC', 'available'),
      c('CCS2', 60, 'DC', 'inuse', { eta: '~18 min left' }),
      c('Type 2', 22, 'AC', 'available'),
      c('CHAdeMO', 50, 'DC', 'faulted', {
        note: 'Connector locked by the charger. REAP has been notified; the other connectors are unaffected.',
        since: '11:04',
      }),
    ],
  },
  {
    id: 'reap-airport',
    network: 'reap',
    name: 'REAP Charge · MBIA',
    address: 'Maurice Bishop International Airport, Point Salines',
    parish: 'St. George',
    lat: 12.0042,
    lng: -61.7854,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.95,
    idle: 0.75,
    photo: 'MBIA ARRIVALS',
    why: 'Rental fleets and airport taxis turn around here; the only site that needs 150 kW.',
    amenities: ['Short-stay bays', 'Restrooms', 'Food court', 'Lighting', 'CCTV'],
    connectors: [
      c('CCS2', 150, 'DC', 'available'),
      c('CCS2', 150, 'DC', 'available'),
      c('Type 2', 22, 'AC', 'inuse', { eta: '~1 h 10 m left' }),
    ],
  },
  {
    id: 'reap-port-louis',
    network: 'reap',
    name: 'REAP Charge · Port Louis Marina',
    address: 'Port Louis Marina, Lagoon Road',
    parish: 'St. George',
    lat: 12.0478,
    lng: -61.7508,
    access: 'public',
    status: 'live',
    hours: '06:00 – 23:00',
    price: 1.85,
    idle: 0.5,
    photo: 'PORT LOUIS',
    why: 'Long dwell, marina shore-power already on site — AC is cheaper to build here than DC.',
    amenities: ['Marina berth', 'Restaurant', 'Restrooms', 'Lighting'],
    connectors: [
      c('Type 2', 22, 'AC', 'inuse', { eta: '~42 min left' }),
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
    ],
  },
  {
    id: 'reap-true-blue',
    network: 'reap',
    name: 'REAP Charge · True Blue',
    address: 'True Blue Bay, near St. George’s University',
    parish: 'St. George',
    lat: 12.0072,
    lng: -61.77,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.75,
    idle: 0.5,
    photo: 'TRUE BLUE',
    why: 'SGU staff and student vehicles park for the working day — AC at low tariff.',
    amenities: ['Shaded bays', 'Restrooms', 'Café on site', 'Lighting'],
    connectors: [
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
    ],
  },
  {
    id: 'reap-grenville',
    network: 'reap',
    name: 'REAP Charge · Grenville',
    address: 'Grenville Town Centre, Victoria Street',
    parish: 'St. Andrew',
    lat: 12.124,
    lng: -61.6268,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.85,
    idle: 0.5,
    photo: 'GRENVILLE',
    why: "Second-largest town and the east-coast anchor — closes the St. George's → Grenville range gap.",
    amenities: ['Market 100m', 'Restrooms', 'Lighting'],
    connectors: [c('CCS2', 60, 'DC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'reap-sauteurs',
    network: 'reap',
    name: 'REAP Charge · Sauteurs',
    address: 'Sauteurs Bay Road',
    parish: 'St. Patrick',
    lat: 12.217,
    lng: -61.64,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.85,
    idle: 0.5,
    photo: 'SAUTEURS',
    why: 'Northern terminus. Without it the north of the island is unreachable and back on one charge.',
    amenities: ['Street parking', 'Shops nearby', 'Lighting'],
    connectors: [c('CCS2', 60, 'DC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'reap-grand-etang',
    network: 'reap',
    name: 'REAP Charge · Grand Etang',
    address: 'Grand Etang National Park visitor centre',
    parish: 'St. Andrew',
    lat: 12.0942,
    lng: -61.6965,
    access: 'public',
    status: 'live',
    hours: '07:00 – 18:00',
    price: 1.65,
    idle: 0,
    photo: 'GRAND ETANG',
    why: 'Solar canopy and battery — the interior crossing point, and the network’s renewable showcase.',
    amenities: ['Solar canopy', 'Visitor centre', 'Restrooms', 'Trailheads'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'reap-gouyave',
    network: 'reap',
    name: 'REAP Charge · Gouyave',
    address: 'Gouyave fish market car park',
    parish: 'St. John',
    lat: 12.1648,
    lng: -61.73,
    access: 'public',
    status: 'planned',
    hours: '24/7 (from Q2 2027)',
    price: 1.85,
    idle: 0.5,
    photo: 'GOUYAVE',
    why: 'Mid-point of the west-coast road; Friday night market gives reliable evening utilisation.',
    amenities: ['Fish market', 'Restrooms', 'Lighting'],
    connectors: [c('CCS2', 60, 'DC', 'planned'), c('Type 2', 22, 'AC', 'planned')],
  },
  {
    id: 'reap-hillsborough',
    network: 'reap',
    name: 'REAP Charge · Hillsborough',
    address: 'Hillsborough ferry terminal',
    parish: 'Carriacou',
    lat: 12.4788,
    lng: -61.4555,
    access: 'public',
    status: 'planned',
    hours: '24/7 (from Q4 2027)',
    price: 1.95,
    idle: 0.5,
    photo: 'HILLSBOROUGH',
    why: 'Carriacou’s only viable public site — ferry arrivals, taxis and the island’s microgrid tie-in.',
    amenities: ['Ferry terminal', 'Restrooms', 'Shops nearby'],
    connectors: [c('CCS2', 60, 'DC', 'planned'), c('Type 2', 22, 'AC', 'planned')],
  },
  {
    id: 'reap-westerhall',
    network: 'reap',
    name: 'REAP Charge · Westerhall',
    address: 'Westerhall Point junction',
    parish: 'St. David',
    lat: 12.0125,
    lng: -61.684,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.85,
    idle: 0.5,
    photo: 'WESTERHALL',
    why: 'Serves St. David and the south-east coast road, none of which has any charging today.',
    amenities: ['Roadside bays', 'Lighting'],
    connectors: [c('CCS2', 60, 'DC', 'available'), c('Type 2', 22, 'AC', 'inuse', { eta: '~25 min left' })],
  },

  // ── Green Power (existing operator) ───────────────────────────────────────
  {
    id: 'gp-spiceland',
    network: 'green',
    name: 'Green Power · Spiceland Mall',
    address: 'Spiceland Mall, Morne Rouge',
    parish: 'St. George',
    lat: 12.0098,
    lng: -61.7618,
    access: 'public',
    status: 'live',
    hours: 'Mall hours · 08:00 – 21:00',
    price: 1.99,
    idle: 0,
    photo: 'SPICELAND MALL',
    amenities: ['Supermarket', 'Food court', 'Restrooms', 'Covered parking'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'inuse', { eta: '~55 min left' })],
  },
  {
    id: 'gp-le-phare-bleu',
    network: 'green',
    name: 'Green Power · Le Phare Bleu',
    address: 'Le Phare Bleu Marina, Petite Calivigny',
    parish: 'St. George',
    lat: 12.0045,
    lng: -61.7035,
    access: 'public',
    status: 'live',
    hours: '07:00 – 22:00',
    price: 1.99,
    idle: 0,
    photo: 'LE PHARE BLEU',
    amenities: ['Marina', 'Restaurant', 'Restrooms'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 11, 'AC', 'available')],
  },
  {
    id: 'gp-radisson',
    network: 'green',
    name: 'Green Power · Radisson Grenada',
    address: 'Radisson Grenada Beach Resort, Grand Anse',
    parish: 'St. George',
    lat: 12.017,
    lng: -61.7625,
    access: 'public',
    status: 'live',
    hours: '24/7 · guests and visitors',
    price: 2.1,
    idle: 0.5,
    photo: 'RADISSON',
    amenities: ['Hotel', 'Beach access', 'Restaurant', 'Valet'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'gp-ariza',
    network: 'green',
    name: 'Green Power · Ariza Grand Anse',
    address: 'Ariza Credit Union, Grand Anse',
    parish: 'St. George',
    lat: 12.0105,
    lng: -61.7578,
    access: 'public',
    status: 'live',
    hours: 'Mon–Fri 08:00 – 16:00',
    price: 1.99,
    idle: 0,
    photo: 'ARIZA GRAND ANSE',
    amenities: ['Banking hall', 'Restrooms'],
    connectors: [
      c('Type 2', 22, 'AC', 'offline', {
        note: 'Charger has not reported to its network since 08 Sep. Status unknown.',
      }),
    ],
  },
  {
    id: 'gp-cruise-terminal',
    network: 'green',
    name: 'Green Power · Melville Street',
    address: 'Melville Street Cruise Terminal, St. George’s',
    parish: 'St. George',
    lat: 12.0533,
    lng: -61.7522,
    access: 'public',
    status: 'live',
    hours: '06:00 – 20:00',
    price: 2.1,
    idle: 0.75,
    photo: 'CRUISE TERMINAL',
    amenities: ['Esplanade Mall', 'Restrooms', 'Taxi rank', 'CCTV'],
    connectors: [c('CCS2', 50, 'DC', 'available'), c('Type 2', 22, 'AC', 'inuse', { eta: '~30 min left' })],
  },

  // ── Government of Grenada ─────────────────────────────────────────────────
  {
    id: 'gog-ministerial',
    network: 'gog',
    name: 'GoG · Ministerial Complex',
    address: 'Ministerial Complex, Botanical Gardens, Tanteen',
    parish: 'St. George',
    lat: 12.0512,
    lng: -61.7492,
    access: 'public',
    status: 'live',
    hours: 'Mon–Fri 07:00 – 18:00',
    price: 1.5,
    idle: 0,
    accessNote:
      'Two of the six bays are open to the public during office hours. The rest are reserved for government vehicles.',
    photo: 'MINISTERIAL COMPLEX',
    amenities: ['Visitor parking', 'Restrooms', 'Lighting', 'Security post'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'gog-hospital',
    network: 'gog',
    name: 'GoG · General Hospital',
    address: 'Grenada General Hospital, St. George’s',
    parish: 'St. George',
    lat: 12.05,
    lng: -61.755,
    access: 'public',
    status: 'live',
    hours: '24/7',
    price: 1.5,
    idle: 0.5,
    accessNote: 'Visitor bays. Ambulance and service vehicles have priority on the two bays nearest the entrance.',
    photo: 'GENERAL HOSPITAL',
    amenities: ['Visitor parking', 'Restrooms', 'Lighting', '24h security'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'inuse', { eta: '~1 h 05 m left' })],
  },
  {
    id: 'gog-carriacou-admin',
    network: 'gog',
    name: 'GoG · Carriacou Administration',
    address: 'Administrative Building, Hillsborough',
    parish: 'Carriacou',
    lat: 12.478,
    lng: -61.456,
    access: 'public',
    status: 'live',
    hours: 'Mon–Fri 08:00 – 16:00',
    price: 1.5,
    idle: 0,
    accessNote: 'Single public bay behind the administrative building.',
    photo: 'CARRIACOU ADMIN',
    amenities: ['Government offices', 'Restrooms'],
    connectors: [c('Type 2', 11, 'AC', 'available')],
  },
  {
    id: 'gog-parliament',
    network: 'gog',
    name: 'GoG · Parliament Building',
    address: 'Parliament Building, Mt. Wheldale',
    parish: 'St. George',
    lat: 12.0546,
    lng: -61.7492,
    access: 'restricted',
    status: 'live',
    hours: 'Mon–Fri 07:00 – 19:00',
    price: null,
    idle: 0,
    accessNote: 'Government fleet only. Access by fleet card; not available to private drivers.',
    photo: 'PARLIAMENT',
    amenities: ['Secure compound', 'Security post'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'gog-infrastructure',
    network: 'gog',
    name: 'GoG · Infrastructure Depot',
    address: 'Ministry of Infrastructure depot, Tempe',
    parish: 'St. George',
    lat: 12.0605,
    lng: -61.748,
    access: 'restricted',
    status: 'live',
    hours: '24/7',
    price: null,
    idle: 0,
    accessNote: 'Government fleet only. Depot charging for the ministry’s light vehicles and inspection fleet.',
    photo: 'TEMPE DEPOT',
    amenities: ['Secure yard', 'Workshop', 'Lighting'],
    connectors: [
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'available'),
      c('Type 2', 22, 'AC', 'inuse', { eta: 'overnight' }),
      c('Type 2', 22, 'AC', 'available'),
    ],
  },
  {
    id: 'gog-airport-authority',
    network: 'gog',
    name: 'GoG · Airport Authority Yard',
    address: 'Airport Authority staff yard, Point Salines',
    parish: 'St. George',
    lat: 12.003,
    lng: -61.7885,
    access: 'restricted',
    status: 'live',
    hours: '24/7',
    price: null,
    idle: 0,
    accessNote: 'Airport Authority vehicles only. Airside pass required; not a public site.',
    photo: 'AIRPORT AUTHORITY',
    amenities: ['Airside', 'Security controlled'],
    connectors: [c('Type 2', 22, 'AC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
  {
    id: 'gog-police-hq',
    network: 'gog',
    name: 'GoG · RGPF Headquarters',
    address: 'Royal Grenada Police Force HQ, Fort George',
    parish: 'St. George',
    lat: 12.0522,
    lng: -61.7532,
    access: 'restricted',
    status: 'live',
    hours: '24/7',
    price: null,
    idle: 0,
    accessNote: 'Police fleet only. Rapid-response bays; not available to private drivers.',
    photo: 'RGPF HQ',
    amenities: ['Secure compound', '24h staffed'],
    connectors: [c('CCS2', 60, 'DC', 'available'), c('Type 2', 22, 'AC', 'available')],
  },
];

export const CHARGING_SITES: readonly Site[] = SITES;
