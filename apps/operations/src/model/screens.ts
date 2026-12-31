// Operations navigation and screen titles (extracted from OpsApp.tsx in Phase 5.3).
// One place defines which screens each role has, their titles and descriptions, and the release phase used by
// the design prototype. Live mode replaces descriptions that would overstate what Tropos knows.
import type { Role } from '../live';

export type Phase = 'MVP' | 'POST-MVP' | 'FUTURE';
export type NavItem = [id: string, label: string, phase: Phase];

export function navFor(role: Role | string): NavItem[] {
  const M: Phase = 'MVP', P: Phase = 'POST-MVP', F: Phase = 'FUTURE';
  if (role === 'fleet') return [
    ['fleet-overview', 'Overview', M], ['vehicles', 'Vehicles', M], ['readiness', 'Vehicle readiness', P],
    ['schedule', 'Charging schedule', M], ['fleet-access', 'Roles & data access', M],
    ['depot', 'Depot', P], ['costs', 'Cost analytics', P],
  ];
  if (role === 'operator') return [
    ['op-overview', 'Overview', M], ['chargers', 'Chargers', M], ['sessions', 'Sessions', M],
    ['disputes', 'Refunds & disputes', M], ['support', 'Support inbox', M],
    ['tariffs', 'Tariffs', M], ['revenue', 'Revenue', M], ['reconciliation', 'Payment reconciliation', M], ['csms-review', 'Charger transactions', M], ['public-chargers', 'Public charging context', P],
  ];
  if (role === 'orgrole') return [
    ['portfolio', 'Portfolio', M], ['departments', 'Departments & budget', P], ['access', 'Users & access', M],
  ];
  if (role === 'ministry') return [
    ['national', 'National overview', M], ['emissions', 'Decarbonisation report', M], ['grid', 'Grid impact', P], ['public-chargers', 'Public charging context', P],
  ];
  if (role === 'host') return [['host-site', 'Site performance', M]];
  if (role === 'admin') return [['admin', 'Organisations', M], ['approvals', 'Approvals & access', M], ['incidents', 'Incidents & security', M], ['integrations', 'Integrations & jobs', M], ['subscriptions', 'Subscriptions', M], ['territories', 'Territories', M], ['health', 'System health', M], ['privacy', 'Privacy requests', M], ['audit', 'Audit log', M]];
  if (role === 'driver') return [['driver', 'My vehicle', M], ['notice', 'Privacy notice', M]];
  return [['energy', 'Energy flow', F]];
}

/** [title, description, phase] per screen, as written for the design prototype (demo mode). */
export const SCREEN_TITLES: Record<string, [string, string, Phase]> = {
  'fleet-overview': ['Fleet overview', 'Which vehicles need attention before they leave, the state of the whole fleet, and what charging costs.', 'MVP'],
  'vehicles': ['Vehicles', '28 vehicles across Grand Anse and True Blue depots. Sort by state of charge, departure time or priority.', 'MVP'],
  'schedule': ['Charging schedule', 'Advisory plan from the latest vehicle readings: which vehicles can reach their required charge before departure with the chargers available. Tropos does not start, stop or limit charging.', 'MVP'],
  'readiness': ['Vehicle readiness', 'What the vehicles say about themselves, next to what the chargers are doing. Every reading carries its source and its age.', 'POST-MVP'],
  'fleet-access': ['Roles & data access', 'Who in the organisation sees which category of data. Operational need, not general availability.', 'MVP'],
  'notice': ['Privacy notice', 'What the driver is told when they are assigned a connected vehicle.', 'MVP'],
  'approvals': ['Approvals & access', 'Two-person decisions and time-boxed support access. No standing access to customer data.', 'MVP'],
  'incidents': ['Incidents & security', 'Incident timelines, security events and audit-chain verification.', 'MVP'],
  'integrations': ['Integrations & jobs', 'Vendor connections across organisations and background jobs that need a person.', 'MVP'],
  'territories': ['Territories', 'Versioned regional configuration: currency, time zone, tax and emission factor.', 'MVP'],
  'subscriptions': ['Subscriptions', 'Plans, licensed quantities and usage per organisation. No prices are held in Tropos.', 'MVP'],
  'privacy': ['Privacy requests', 'People who asked for a copy of their data or to be erased: what waits, and what happened to each request.', 'MVP'],
  'public-chargers': ['Public charging context', 'Third-party charging locations from a public directory: context only, read-only, never REAP-managed assets, status as last reported.', 'POST-MVP'],
  'csms-review': ['Charger transactions', 'Transactions reported by the charging system that need a decision: unmatched, energy mismatch or silent.', 'MVP'],
  'reconciliation': ['Payment reconciliation', 'Daily comparison of Tropos payments and refunds with provider settlement.', 'MVP'],
  'audit': ['Audit log', 'Who looked at what, who changed what, and when. Telemetry access is logged like any other action.', 'MVP'],
  'depot': ['Depot', 'Physical view of a charging site: bays, connector state, vehicles plugged in and the site load limit.', 'POST-MVP'],
  'costs': ['Cost analytics', 'Energy and cost by vehicle and depot, with cost per kilometre. Export to CSV or PDF.', 'POST-MVP'],
  'op-overview': ['Operator overview', 'Uptime, faults, active sessions and revenue for every site you operate.', 'MVP'],
  'chargers': ['Chargers', 'OCPP state for every charge point, with confirmed remote start, stop and reset.', 'MVP'],
  'sessions': ['Sessions', 'Every transaction with its meter values, tariff applied and payment state.', 'MVP'],
  'disputes': ['Refunds & disputes', 'Every contested session with the meter evidence beside it. A refund is a decision with a reason, not a button.', 'MVP'],
  'support': ['Support inbox', 'Driver contacts across every channel, each one linked to the session it is about.', 'MVP'],
  'tariffs': ['Tariffs', 'Energy price, connection fee, idle fee and per-customer rates, assignable by site or charger.', 'MVP'],
  'revenue': ['Revenue', 'Gross charging revenue down to net operator revenue, with the site-host share and Tropos fee itemised.', 'MVP'],
  'portfolio': ['Charging portfolio', 'One account, many sites. For a ministry, utility, hotel group or campus operating chargers across several locations.', 'MVP'],
  'departments': ['Departments & budget', 'Energy and spend allocated to the department that incurred it, against its quarterly allocation.', 'POST-MVP'],
  'access': ['Users & access', 'Delegated administration: who can see which sites, and who is allowed to spend.', 'MVP'],
  'admin': ['Organisations', 'Every organisation on Tropos. Read-only by default; elevation is explicit and audited.', 'MVP'],
  'driver': ['Fleet driver', 'The deliberately small surface a depot driver sees on their phone.', 'MVP'],
  'host-site': ['Site performance', 'What the owner of the land sees: their own site, its uptime, and the share of revenue due to them. Nothing about drivers, nothing about other sites.', 'MVP'],
  'health': ['System health', 'Platform services as Tropos staff see them. Degradation is described to customers in plain language on the screen it affects.', 'MVP'],
  'energy': ['Energy orchestration', 'Where Tropos goes after EV charging: solar, storage, building load and grid export in the same shell.', 'FUTURE'],
  'national': ['National overview', 'The whole country, across every licensed operator: where charging exists, where it does not, and how far the transport target has moved.', 'MVP'],
  'emissions': ['Decarbonisation report', 'The figures a ministry has to defend, each one shown with the method and assumptions behind it.', 'MVP'],
  'grid': ['Grid impact', 'What charging does to the national load curve today, and what it would do at the 2030 target.', 'POST-MVP'],

};

/** Live-mode descriptions where the prototype wording would mislead (fixed counts, national or grid claims). */
export const LIVE_DESCRIPTIONS: Record<string, string> = {
  vehicles: 'Every vehicle in your fleet with its state of charge, status and departure. Telemetry age is shown; stale or missing data is marked.',
  national: 'Tropos-connected chargers in your territory: where charging exists and how it is used. Not a census of all chargers and not national statistics; small groups are withheld.',
  grid: 'Charging demand on the Tropos network by hour of day. Tropos has no utility data, so system peak and feeder headroom are not shown.',
  emissions: 'Energy delivered to vehicles and the emissions avoided, each figure with its method and assumptions.',
  energy: 'Solar, battery, building load and grid at one of your energy sites. View only.',
  driver: 'The vehicle assigned to you: its battery, the charge it needs and when it leaves.',
  support: 'Problems reported by drivers, each one linked to the charging session it is about.',
  disputes: 'Every contested session with its meter readings. A refund is a decision with a recorded reason.',
  'op-overview': 'Faults, active sessions and revenue for every site you operate.',
  chargers: 'What each charge point last reported, how long ago, and a reset that you confirm.',
  sessions: 'The latest charging sessions with their energy, price and payment state.',
  tariffs: 'The price in force at each site: energy, connection fee and idle fee. A new price is a new version; earlier sessions keep theirs.',
  revenue: 'Charging revenue of the month: gross, VAT, net and refunds. Energy cost, card fees and the site-host share are not recorded in Tropos yet.',
  depot: 'The vehicles at each depot, their battery and the charging load now.',
  departments: 'Charging energy and spend of each department’s vehicles this quarter, against its budget.',
  portfolio: 'Every charging site your organisation operates: status, energy and utilisation this month.',
  costs: 'Charging energy and cost by vehicle, with an estimated cost per kilometre.',
  health: 'Whether the platform services answer, as Tropos staff see them.',
  'host-site': 'Your hosted sites: energy delivered, utilisation and the revenue share due to you. Nothing about individual drivers; small counts are withheld.',
};

export function screenTitle(view: string, live: boolean): [string, string, Phase] {
  const t = SCREEN_TITLES[view] ?? SCREEN_TITLES['fleet-overview']!;
  return live && LIVE_DESCRIPTIONS[view] ? [t[0], LIVE_DESCRIPTIONS[view]!, t[2]] : t;
}
