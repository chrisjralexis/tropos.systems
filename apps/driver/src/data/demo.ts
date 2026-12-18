// Demo-mode fixtures from the original Tropos Driver design prototype (Tropos Driver.dc.html).
// Used when the app runs without EXPO_PUBLIC_TROPOS_API_URL, and for screens whose
// data Tropos Core does not provide yet (connected services, retention, devices).
import type { ConnectedService, DeviceSession, HistorySession, RetentionRow, Scope, SplitRow, VehicleLink } from '../state/AppState';

export const ISSUE_REASONS = [
  'Charging stopped before I expected',
  'It never started but I was charged',
  'The amount looks wrong',
  'I was charged an idle fee unfairly',
  'The charger is damaged or unsafe',
  'Something else',
];

export const SCOPE_DEFS: { key: Scope['key']; name: string; tag: Scope['tag']; why: string }[] = [
  {
    key: 'battery',
    name: 'Battery & charging',
    tag: 'REQUIRED',
    why: 'Battery level, charging status and charge limit. Without it there is nothing to show.',
  },
  {
    key: 'info',
    name: 'Vehicle information',
    tag: 'REQUIRED',
    why: 'Model, battery capacity and connector, so the app filters chargers your car can actually use.',
  },
  {
    key: 'odo',
    name: 'Odometer',
    tag: 'OPTIONAL',
    why: 'Distance travelled, used for efficiency and cost per kilometre. Turn it off and those figures disappear.',
  },
  {
    key: 'loc',
    name: 'Vehicle location',
    tag: 'OPTIONAL',
    why: 'Where the car is. Not needed to find chargers — your phone does that. Off by default.',
  },
  {
    key: 'ctrl',
    name: 'Remote charging controls',
    tag: 'OPTIONAL',
    why: 'Lets Tropos start, stop or set a charge limit on the car. Off by default.',
  },
];

export const ENERGY_BY_MONTH: [string, number][] = [
  ['APR', 96],
  ['MAY', 104],
  ['JUN', 118],
  ['JUL', 131],
  ['AUG', 138],
  ['SEP', 142],
];
export const ENERGY_BAR_SCALE = 150;
export const ENERGY_BAR_MAX_PX = 92;

export const SPLIT_ROWS: SplitRow[] = [
  { label: 'Public DC fast', value: '88 kWh', pct: '62%', color: '#174C4F' },
  { label: 'Home charger', value: '46 kWh', pct: '32%', color: '#0E8F6E' },
  { label: 'Workplace AC', value: '8 kWh', pct: '6%', color: '#C9C6BE' },
];

export const SERVICES: ConnectedService[] = [
  {
    name: 'Hyundai Bluelink',
    shares:
      'Battery, charging status, vehicle model and odometer flow from Hyundai to Tropos. Location and remote control are not requested.',
    state: 'CONNECTED',
    tone: 'success',
    meta: 'SINCE 04 AUG 2026 · LAST READ 2 MIN AGO',
    action: 'Manage',
  },
  {
    name: 'Smartcar',
    shares:
      'Aggregator used for makes without a direct Tropos integration. Nothing is shared unless you connect a vehicle through it.',
    state: 'NOT USED',
    tone: 'neutral',
    meta: 'NO CONNECTION',
    action: 'Learn more',
  },
  {
    name: 'Payment processor',
    shares:
      'Card details go straight to the processor; Tropos stores a token and the last four digits, never the card number.',
    state: 'REQUIRED',
    tone: 'brand',
    meta: 'PCI DSS · TOKEN ONLY',
    action: 'Details',
  },
  {
    name: 'Map provider',
    shares: 'Map tiles are fetched as you pan. Your searches are not sent with an account identifier.',
    state: 'REQUIRED',
    tone: 'brand',
    meta: 'NO ACCOUNT DATA SENT',
    action: 'Details',
  },
  {
    name: 'REAP Charge — network operator',
    shares:
      'The operator of a charger you use receives the session record it billed: energy, time, tariff and payment state. Not your other sessions, not your vehicle data.',
    state: 'PER SESSION',
    tone: 'brand',
    meta: 'LAST SHARED 12 SEP · TX-90412',
    action: 'Details',
  },
];

export const RETENTION: RetentionRow[] = [
  { name: 'Charging receipts', why: 'Accounting and tax records; also your evidence in a dispute.', keep: '7 YEARS' },
  { name: 'Vehicle telemetry', why: 'Battery, charging status and odometer readings.', keep: '90 DAYS' },
  { name: 'Vehicle location', why: 'Permission is off, so none is collected.', keep: 'NOT HELD' },
  { name: 'Support messages', why: 'So a reopened case still has its history.', keep: '24 MONTHS' },
  { name: 'Sign-in and audit records', why: 'Security investigation.', keep: '12 MONTHS' },
];

export const DEVICES: DeviceSession[] = [
  {
    name: 'iPhone 14 Pro',
    tag: 'THIS DEVICE',
    where: 'St. George’s, Grenada',
    when: 'active now',
    action: '',
    current: true,
    unrecognised: false,
  },
  {
    name: 'Chrome on macOS',
    tag: '',
    where: 'St. George’s, Grenada',
    when: 'yesterday 17:22',
    action: 'Sign out',
    current: false,
    unrecognised: false,
  },
  {
    name: 'Firefox on Windows',
    tag: 'UNRECOGNISED',
    where: 'Bridgetown, Barbados',
    when: '11 Sep 03:41',
    action: 'Sign out',
    current: false,
    unrecognised: true,
  },
];

export const VEHICLE_LINK_LABEL: Record<VehicleLink, string> = {
  live: 'LIVE · HYUNDAI BLUELINK · 2 MIN AGO',
  stale: 'DATA STALE · 3 H 40 M AGO',
  lost: 'CONNECTION LOST · RECONNECT',
  manual: 'ADDED MANUALLY · NO LIVE DATA',
};

export const RAW_SESSIONS: [string, string, string, string, string, number][] = [
  ['TX-90412', 'REAP Charge · Grand Anse', '9 Sep · 14:12', 'Kona Electric', '38.4', 71.04],
  ['TX-90366', 'Port Louis Marina', '5 Sep · 09:41', 'Kona Electric', '22.1', 44.2],
  ['TX-90301', 'True Blue Bay', '1 Sep · 18:55', 'Kona Electric', '15.8', 28.44],
  ['TX-90244', 'Maurice Bishop Airport', '27 Aug · 07:20', 'Kona Electric', '41.0', 82.00],
  ['TX-90188', 'Grenville Town Centre', '22 Aug · 16:08', 'Kona Electric', '25.3', 45.54],
];

export const SESSIONS: HistorySession[] = RAW_SESSIONS.map(([id, site, date, vehicle, kwh, costXcd]) => ({
  id,
  site,
  date,
  vehicle,
  kwh,
  costXcd,
}));

export const TOPUP_AMOUNTS = [50, 100, 200, 500];

