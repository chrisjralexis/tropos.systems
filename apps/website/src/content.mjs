// Tropos Systems corporate website: CONTENT (C.9.0.14; redesigned C.9.2.6). Every capability carries an honest status:
//   live      — working software in Tropos today (tested; not yet operated for customers)
//   demo      — shown in the demonstration with synthetic or simulated data
//   verify    — built, but the external system (vendor, provider) has not been verified with real equipment or accounts
//   planned   — on the roadmap, not built
// Rules: no testimonials, customers, partners, endorsements, deployments, prices or performance claims; nothing
// presented as operational that is not. Screenshots are of the demonstration with SYNTHETIC data and say so. No
// illustration depicts a real or REAP facility. "Tropos Systems" is a working name, subject to trademark clearance.
export const STATUS = {
  live: { label: 'Working software', note: 'Built and tested in Tropos today; not yet operated for customers.' },
  demo: { label: 'Demonstration', note: 'Shown with synthetic or simulated data.' },
  verify: { label: 'Awaiting external verification', note: 'Built, but not yet verified with real equipment or provider accounts.' },
  planned: { label: 'Planned', note: 'On the roadmap; not built.' },
};

export const SITE = {
  name: 'Tropos Systems',
  tagline: 'Energy and mobility intelligence, built in Grenada for the Caribbean.',
  description: 'Tropos Systems is an integrated platform for renewable energy assets, EV charging and fleets, and energy-transition data, developed in Grenada by REAP for Caribbean and small-island markets.',
  operator: 'Developed by REAP (Renewable Energy Asset Performance Ltd.), Grenada.',
  nameNote: '“Tropos Systems” is a working name, subject to trademark clearance.',
};

/** Screenshots: captured from the local demonstration (synthetic data) by scripts/capture-screens.mjs. */
export const SCREENS = {
  energyPortfolio: { file: 'screens/energy-portfolio.jpg', alt: 'Tropos Energy portfolio table listing a fictional site with capacity, generation, specific yield, performance ratio, data completeness and alarms', w: 1440, h: 540 },
  energySite: { file: 'screens/energy-site.jpg', alt: 'Tropos Energy site page for a synthetic solar site, with generation against expected yield and labelled data quality', w: 1440, h: 900 },
  operations: { file: 'screens/operations-overview.jpg', alt: 'Tropos Operations overview for a charge point operator, showing charger status, sessions and revenue on simulated data', w: 1440, h: 900 },
  driver: { file: 'screens/driver-map.jpg', alt: 'Tropos Driver mobile web app showing nearby chargers with status freshness, connectors and prices', w: 390, h: 844 },
  transition: { file: 'screens/transition-register.jpg', alt: 'Tropos Transition register for a synthetic demonstration jurisdiction, with indicators, coverage and review status', w: 1440, h: 900 },
  intelligence: { file: 'screens/energy-copilot.jpg', alt: 'Energy Copilot card answering a suggested question with cited figures and a hypothesis label, using the built-in test model', w: 1440, h: 900 },
};
export const SCREEN_NOTE = 'Screenshot of the Tropos demonstration with synthetic data: the organisations, sites, chargers and figures shown are fictional or simulated. Not a customer installation or a REAP facility.';

const PRODUCTS = [
  { slug: 'energy', name: 'Tropos Energy', kicker: 'Renewable asset performance', p: 'Monitoring, performance analytics, maintenance and client reporting for solar and battery assets.', screen: 'energyPortfolio' },
  { slug: 'operations', name: 'Tropos Operations', kicker: 'EV charging and fleets', p: 'Charging network, tariffs, sessions, fleet vehicles and support for operators and organisations.', screen: 'operations' },
  { slug: 'driver', name: 'Tropos Driver', kicker: 'For EV drivers', p: 'Find a compatible charger, see the price, charge, and keep receipts.', screen: 'driver' },
  { slug: 'transition', name: 'Tropos Transition', kicker: 'Institutional energy intelligence', p: 'Energy-transition data with validation, review, approval and governed publication.', screen: 'transition' },
  { slug: 'intelligence', name: 'Tropos Intelligence', kicker: 'Explainable assistance', p: 'Plain-language explanations of calculated results, with citations and strict cost and data controls.', screen: 'intelligence' },
];

export const SEGMENTS = [
  { id: 'renewable-companies', h: 'Renewable energy companies', need: 'Several sites, several inverter brands, and clients who expect regular, credible reporting.',
    offer: ['One portfolio view across brands, with data quality shown for every figure', 'Client reports with review and sign-off, exportable for each customer', 'Maintenance and work orders tied to the alarms that triggered them'], products: ['energy'] },
  { id: 'asset-owners', h: 'Solar asset owners', need: 'Clear answers to “is my system performing, and if not, why?” without reading an inverter portal.',
    offer: ['Generation against expected yield, with the method explained', 'Missing data shown as missing, never as zero', 'Documents, warranties and maintenance history in one place'], products: ['energy'] },
  { id: 'engineering-om', h: 'Engineering and O&M companies', need: 'Field work that follows from evidence and leaves a record a client can trust.',
    offer: ['Alarm-to-work-order journeys with an enforced lifecycle', 'Inspection evidence and documents, scanned for malware on upload', 'Separate client organisations, each seeing only its own assets'], products: ['energy'] },
  { id: 'properties', h: 'Commercial properties and hotels', need: 'Rooftop solar today, EV charging for guests and staff tomorrow, and one account for both.',
    offer: ['Generation and charging seen together, within the property’s own account', 'Tariffs for charging, with receipts', 'Roles for owners, managers and service providers'], products: ['energy', 'operations'] },
  { id: 'charge-operators', h: 'EV charging operators', need: 'Reliable sessions, correct prices and quick resolution when something goes wrong.',
    offer: ['Versioned tariffs: a session keeps the tariff that priced it', 'Refunds, disputes and reconciliation with an audit trail', 'Charger connectivity through an open OCPP back-end (awaiting a commissioning test)'], products: ['operations', 'driver'] },
  { id: 'fleets', h: 'Fleet managers', need: 'Vehicles ready when needed, and charging costs allocated correctly.',
    offer: ['Fleet vehicles, driver assignments and charging readiness', 'Charging costs per vehicle and per driver', 'Drivers use Tropos Driver for sessions and receipts'], products: ['operations', 'driver'] },
  { id: 'institutions', h: 'Utilities and institutions', need: 'Energy-transition information that is validated, reviewed and published under the institution’s own rules.',
    offer: ['Submissions with validation; review and approval by different people', 'Indicators with documented methods, coverage and uncertainty', 'Commercial data shared only with consent and disclosure controls'], products: ['transition'] },
];

export const PAGES = [
  {
    slug: 'index', nav: 'Home', title: 'Energy and mobility intelligence for small-island markets',
    eyebrow: 'Built in Grenada · for the Caribbean',
    lede: 'Tropos brings renewable energy assets, EV charging and fleets, drivers and institutional energy-transition data onto one secure platform, engineered for small grids, mixed equipment and island realities.',
    heroArt: 'ecosystem',
    sections: [
      // C.9.6.1 (package F): lead with the problems customers bring, in their words; each answer states only what the
      // software does today. No customer, result, saving or guarantee is claimed.
      { type: 'pillars', h: 'The questions Tropos is built to answer', items: [
        { h: '“Is my solar plant really performing?”', p: 'Generation is compared with an expected-yield model for days with data, gaps in the data are shown as gaps, and every figure says whether it was measured, calculated or estimated. A planned plant is never shown as operating.' },
        { h: '“Which charger needs attention, and why?”', p: 'Faulted and silent chargers, open disputes and payment mismatches come first, each with the record behind it and a way to act. Revenue is never added across currencies.' },
        { h: '“Can we publish this figure?”', p: 'Indicators carry their numerator, denominator, method and review status. Nothing is published without review and approval, and synthetic data can never be released as official.' },
      ] },
      { type: 'pillars', h: 'One platform for the energy and mobility transition', items: [
        { h: 'Renewable asset performance', p: 'Solar and battery monitoring that explains every figure: measured, calculated, estimated or simulated.' },
        { h: 'EV charging and fleets', p: 'Charging networks, tariffs, sessions, fleets and drivers, with payments reconciled to the cent.' },
        { h: 'Institutional intelligence', p: 'Energy-transition indicators that institutions can review, approve and publish with confidence.' },
      ] },
      { type: 'products', h: 'Five products, one ecosystem', p: 'Each product stands on its own; together they share one identity, one data model and one security boundary per organisation.' },
      { type: 'feature', h: 'Engineering first', screen: 'energySite', p: [
        'Tropos is developed by REAP, a renewable energy engineering company in Grenada. It is built by people who commission, maintain and report on energy systems, and it shows.',
        'Performance indicators follow documented methods. A planned facility is never shown as operating. Data from an estimate is labelled as an estimate.',
      ] },
      { type: 'values', h: 'Built on honest data and strong boundaries', items: [
        { h: 'Provenance on every figure', p: 'Where a number came from, and how fresh it is, travels with it.' },
        { h: 'Each organisation separate', p: 'Row-level isolation in the database; access is granted, recorded and auditable.' },
        { h: 'No silent control', p: 'Tropos monitors equipment. It does not switch inverters, batteries or chargers.' },
        { h: 'Consent before sharing', p: 'Commercial data reaches an institution only with consent and disclosure controls.' },
      ] },
      { type: 'segments-teaser', h: 'Who Tropos is for' },
      { type: 'status', h: 'Where Tropos stands today', p: ['Tropos is in pilot preparation. The software below is built and tested; it has not yet been operated for customers, and no customer, partner or institution is named on this site.'], items: [
        ['live', 'Core platform: organisations, roles, row-level data isolation, audit trail, invitations and background processing'],
        ['live', 'Energy, Operations, Driver (web) and Transition applications'],
        ['verify', 'Connections to inverter portals, chargers, payment and identity providers'],
        ['planned', 'Customer pilots and native mobile app store releases'],
      ] },
      { type: 'cta', h: 'See Tropos in a guided demonstration', p: 'Demonstrations use synthetic data. Enquiries open once privacy and delivery arrangements are approved.', link: 'contact', label: 'How to arrange a demonstration' },
    ],
  },
  {
    slug: 'energy', nav: 'Energy', product: true, title: 'Tropos Energy', eyebrow: 'Renewable asset performance',
    lede: 'Asset management for solar and battery systems, from a single rooftop to a utility-scale plant, for asset owners and for engineering and O&M companies.',
    heroScreen: 'energyPortfolio',
    sections: [
      { type: 'feature', h: 'Performance you can explain', screen: 'energySite', p: [
        'Generation is compared with what the site should have produced, and every indicator states its method: specific yield, performance ratio where irradiance is measured, availability, self-consumption, losses and avoided emissions.',
        'Data completeness is shown beside each site, so a quiet day is never confused with a missing day.',
      ] },
      { type: 'items', h: 'Capabilities', items: [
        ['live', 'Portfolio overview with generation, availability, alarms and status against expected yield'],
        ['live', 'Site onboarding guide; a planned facility is shown as planned, with no performance figures, until its commissioning date'],
        ['live', 'Commissioning checklist and operational acceptance by a second person before a facility counts as operating'],
        ['live', 'Alarms, work orders with an enforced lifecycle, preventive maintenance, inspections and documents'],
        ['live', 'Client reports with a two-person review: the preparer cannot approve, approval is tied to the reviewed document, and corrections are issued as new revisions'],
        ['live', 'Portfolio maintenance view: due, overdue and completed work across every site, by assignee and severity'],
        ['live', 'Replaced or withdrawn reports say so before they are opened; the original issued document is kept unchanged'],
        ['planned', 'First live pilot with two or three operating installations: read-only monitoring, reconciliation against the vendor portal, reviewed monthly reports (in preparation)'],
        ['live', 'Manufacturer-independent historical data import (validated CSV)'],
        ['verify', 'Huawei FusionSolar and SolarEdge connections (read-only; awaiting pilot accounts)'],
        ['planned', 'Further inverter brands, forecasting and anomaly detection'],
      ] },
      { type: 'text', h: 'Monitoring, not control', p: ['Tropos reads data from equipment; it does not send commands to inverters, batteries or chargers. Any future control capability would require separate engineering, safety review and the asset owner’s written authorisation.'] },
    ],
  },
  {
    slug: 'operations', nav: 'Operations', product: true, title: 'Tropos Operations', eyebrow: 'EV charging and fleets',
    lede: 'For organisations that run EV charging sites and fleets: network status, sessions, tariffs, payments, disputes, vehicles and support in one place.',
    heroScreen: 'operations',
    sections: [
      { type: 'items', h: 'Capabilities', items: [
        ['live', 'Organisation onboarding, roles, invitations and subscriptions'],
        ['live', 'Versioned tariffs (sessions keep the tariff that priced them), receipts, refunds and disputes'],
        ['live', 'Payment reconciliation and charger transaction records with an audit trail'],
        ['live', 'Fleet vehicles, driver assignments, charging readiness and charging costs'],
        ['live', 'Saved advisory charging plans with versions, acceptance and audit (advice only: chargers are started by people)'],
        ['live', 'Support cases with assignment, history and resolution'],
        ['demo', 'Chargers and charging sessions run on a simulator in the demonstration'],
        ['verify', 'OCPP chargers through the CitrineOS back-end, card payments and vehicle telematics'],
      ] },
      { type: 'text', h: 'Financial integrity', p: ['Every amount is stored in minor units with its currency, every refund and dispute is recorded with who acted and why, and a session is always priced by the tariff in force when it started. Payments in the demonstration are simulated; no live payment provider is connected.'] },
    ],
  },
  {
    slug: 'driver', nav: 'Driver', product: true, title: 'Tropos Driver', eyebrow: 'For EV drivers',
    lede: 'Find a charger, check compatibility and price, start and follow a session, and keep receipts.',
    heroScreen: 'driver',
    sections: [
      { type: 'items', h: 'Capabilities', items: [
        ['live', 'Charger map with status freshness, connector compatibility and prices'],
        ['live', 'Charging journey with interruption handling, receipts and history'],
        ['live', 'Vehicle profiles and wallet'],
        ['live', 'Personal charging summary with its data source labelled, and a manual home-charging log'],
        ['demo', 'Charging and payments are simulated in the demonstration'],
        ['planned', 'iOS and Android store releases (native builds prepared, not yet device-tested)'],
      ] },
    ],
  },
  {
    slug: 'transition', nav: 'Transition', product: true, title: 'Tropos Transition', eyebrow: 'Institutional energy intelligence',
    lede: 'For ministries, regulators, statistical offices, utilities and regional institutions: energy-transition data with validation, review, approval and governed publication.',
    heroScreen: 'transition',
    sections: [
      { type: 'items', h: 'Capabilities', items: [
        ['live', 'Data submission with validation; review, approval and publication by different people'],
        ['live', 'Energy-transition indicators with documented methods, coverage and uncertainty; NDC tracking'],
        ['live', 'Regional comparison that states when data are not comparable; licensed public data with attribution'],
        ['live', 'Institutional invitations with separation of duties'],
        ['live', 'Calendar or institution-defined fiscal-year views; retired electricity systems keep their history'],
        ['demo', 'Demonstration jurisdictions use synthetic data'],
        ['planned', 'Institutional pilots under formal agreement'],
      ] },
      { type: 'text', h: 'Safeguards', p: ['Commercial data is never shared with government without consent, an approved methodology and statistical disclosure controls. Tropos does not publish official statistics on anyone’s behalf.'] },
    ],
  },
  {
    slug: 'intelligence', nav: 'Intelligence', product: true, title: 'Tropos Intelligence', eyebrow: 'Explainable assistance',
    lede: 'Assistance that explains the results Tropos has already calculated: citing the figures it uses, marking inferences as hypotheses, and never acting on equipment, money or official records.',
    heroScreen: 'intelligence',
    sections: [
      { type: 'items', h: 'Capabilities', items: [
        ['live', 'A provider-independent gateway with budgets, alerts, an emergency switch and metadata-only usage records'],
        ['demo', 'Energy Copilot explanations, shown with a built-in test model'],
        ['verify', 'External AI providers: off until approved; no customer data is sent to them'],
        ['planned', 'Solar forecasting, anomaly detection and inspection analytics, built on engineering and statistical baselines first'],
      ] },
    ],
  },
  {
    slug: 'solutions', nav: 'Solutions', title: 'Solutions by sector',
    eyebrow: 'Who Tropos is for',
    lede: 'Tropos is designed around the organisations that build, own, operate and govern the energy and mobility transition in small-island markets.',
    sections: [{ type: 'segments' }],
  },
  {
    slug: 'about', nav: 'About', title: 'About Tropos Systems', eyebrow: 'Caribbean origins',
    lede: 'Tropos is developed in Grenada by REAP, a renewable energy engineering company, to serve energy and mobility needs that large off-the-shelf platforms rarely fit: small grids, mixed equipment, island logistics and institutional reporting.',
    sections: [
      { type: 'text', h: 'Why Tropos', p: [
        'Small-island energy systems combine utility-scale and rooftop solar, batteries, a growing number of electric vehicles and public institutions that must report on national commitments. The data sits in different vendor portals and spreadsheets.',
        'Tropos brings these together on one secure platform, with each organisation’s data kept separate and shared only with consent.',
      ] },
      { type: 'text', h: 'Long-term direction', p: [
        'The first priority is dependable monitoring and reporting for renewable assets, then charging and fleet operations, then institutional reporting under formal agreements.',
        'Forecasting, anomaly detection and regional expansion follow only once real operational data and the right agreements are in place.',
      ] },
      { type: 'architecture', h: 'How the platform fits together' },
    ],
  },
  {
    slug: 'pilot', nav: 'Pilots', title: 'Pilot programme', eyebrow: 'Pilot preparation',
    lede: 'Tropos is preparing its first pilots. A pilot is a structured, time-limited evaluation with clear acceptance criteria.',
    sections: [
      { type: 'items', h: 'What a pilot involves', items: [
        ['planned', 'Energy: read-only monitoring of an authorised installation, a 14-day parallel run against the vendor portal, historical backfill and monthly reports'],
        ['planned', 'Operations: one OCPP charger in a controlled commissioning test with a payment sandbox'],
        ['planned', 'Institutions: a defined dataset under a written agreement, with review and approval by the institution'],
      ] },
      { type: 'text', h: 'Conditions', p: ['Pilots start only with written consent from the data owner, agreed acceptance criteria and the required approvals. Nothing is connected to live equipment or payments without an authorised test plan.'] },
    ],
  },
  {
    slug: 'contact', nav: 'Contact', title: 'Contact and demonstrations', eyebrow: 'Not yet open',
    lede: 'Enquiries are not open yet. Contact details and a demonstration request route will be published once privacy and delivery arrangements are approved.',
    sections: [
      { type: 'text', h: 'Sign in', p: ['Product sign-in links appear here when the products are available to customers.'], signin: true },
    ],
  },
  {
    // C.9.1.5: linked from the footer, not the main navigation. Accurate for this static site only; the products have
    // their own privacy notice (Driver: tropos-privacy-2026-11-draft), and counsel approves both before publication.
    slug: 'privacy', nav: 'Privacy', footer: true, title: 'Privacy',
    lede: 'This website collects no personal information through cookies, scripts or forms.',
    sections: [
      { type: 'text', h: 'This website', p: [
        'This website sets no cookies, runs no scripts, has no forms and contacts no other website when you read it. Its typeface is served from this site.',
        'The organisation hosting it may keep standard server logs (such as the address that requested a page and the time) to keep the service secure. Those logs are not used to identify or profile visitors.',
      ] },
      { type: 'text', h: 'The Tropos products', p: [
        'The Tropos applications are separate from this website and have their own privacy notice, shown before an account is used.',
        'This statement is a draft and will be reviewed by counsel before the website is published.',
      ] },
    ],
  },
];
export { PRODUCTS };
