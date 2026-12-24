// Tropos Systems corporate website: CONTENT (C.9.0.14; redesigned C.9.2.6; seven products C.10.6). Every capability
// carries an honest status:
//   live      — implemented: working software in Tropos today (tested; not yet operated for customers)
//   lab       — tested in the laboratory: against a simulator and broken connections, never with real equipment
//   demo      — shown in the demonstration with synthetic or simulated data
//   verify    — built, but the external system (vendor, provider, equipment) has not been verified for real
//   planned   — on the roadmap, not built
// Rules: no testimonials, customers, partners, deployments, prices or performance claims; nothing presented as
// operational that is not. Screenshots are of the demonstration with SYNTHETIC data and say so. No illustration depicts a
// real or REAP facility. "Tropos Systems" is a working name, subject to trademark clearance.
// Where a statement about a product comes from: docs/handbook/products/<product>.md. Change that page first.
export const STATUS = {
  live: { label: 'Implemented', note: 'Built and tested in Tropos today; not yet operated for customers.' },
  lab: { label: 'Laboratory-tested', note: 'Built, and tested with a simulator and interrupted connections. No real equipment yet.' },
  demo: { label: 'Synthetic demonstration', note: 'Shown with synthetic or simulated data.' },
  verify: { label: 'Awaiting real-world validation', note: 'Built, but not yet verified with real equipment, people in the field or provider accounts.' },
  planned: { label: 'Planned', note: 'On the roadmap; not built.' },
};

export const SITE = {
  name: 'Tropos Systems',
  tagline: 'Energy and mobility intelligence, built in Grenada for the Caribbean.',
  description: 'Tropos Systems is an integrated platform for renewable energy assets, field service, EV charging and fleets, and energy-transition data, developed in Grenada by REAP for Caribbean and small-island markets.',
  operator: 'Developed by REAP (Renewable Energy Asset Performance Ltd.), Grenada.',
  nameNote: '“Tropos Systems” is a working name, subject to trademark clearance.',
};

/** Contact details appear only when REAP has approved them (OA-26). Null means "not published yet", and the page says so.
 *  Set them here, in a reviewed change; nothing is read from the environment, so a build cannot publish an address that
 *  nobody has seen in the code. An e-mail address here opens every page that says "not open yet" (C.11D); what has to be true first: docs/106 §11. */
export const CONTACT = { email: null, phone: null, address: null };

/** Screenshots: captured from the local demonstration (synthetic data) by scripts/capture-screens.mjs. */
const wide = { w: 1600, h: 1000 }, phone = { w: 780, h: 1688 };
export const SCREENS = {
  energyPortfolio: { file: 'energy-portfolio.jpg', alt: 'Tropos Energy portfolio: what needs attention first, then the facilities with generation, performance and data completeness', caption: 'The portfolio starts with what needs a person.', ...wide },
  energySite: { file: 'energy-site.jpg', alt: 'Tropos Energy page of one solar facility, with generation against expected yield and the source of every figure', caption: 'One facility: each figure says whether it was measured, calculated, estimated or simulated.', ...wide },
  field: { file: 'field-visit.jpg', alt: 'Tropos Field on a phone: a service visit with its state, the instructions and the work that can be recorded', caption: 'A visit on a technician’s phone. It also works without a connection.', ...phone },
  fieldRecord: { file: 'field-record.jpg', alt: 'Tropos Field on a phone without a connection: an observation is written and its kind is chosen', caption: 'Writing down what was seen. The phone has no connection; the work goes on.', ...phone },
  fieldWaiting: { file: 'field-waiting.jpg', alt: 'Tropos Field on a phone without a connection: the observation is in the list of the visit and waits to be sent', caption: 'Kept on the phone, and marked as not yet sent.', ...phone },
  fieldReview: { file: 'field-review.jpg', alt: 'Field work in Tropos Energy: planning a visit, with tabs for the review queue, work that was not saved, instruments and service delegations', caption: 'The supervisor’s side: plan a visit here, and check in the review queue what came back.', ...wide },
  edge: { file: 'edge-connectivity.jpg', alt: 'Edge and connectivity in Tropos Energy: a laboratory gateway with its contact, equipment communication, age of readings and losses as separate facts', caption: 'A laboratory gateway reading a simulator: contact, equipment, freshness and losses are separate facts.', ...wide },
  operations: { file: 'operations-overview.jpg', alt: 'Tropos Operations overview for a charging operator: what needs attention, charger status, sessions and revenue', caption: 'The operator’s day: faults, disputes and payments that do not match come first.', ...wide },
  driver: { file: 'driver-home.jpg', alt: 'Tropos Driver on a phone: the vehicle with its charge, the closest charger with free connectors, power and price, and the charging of this month', caption: 'The vehicle, the closest charger with its price, and what charging cost this month.', ...phone },
  transition: { file: 'transition-dashboard.jpg', alt: 'Tropos Transition country dashboard with indicators, their method and their review status', caption: 'A country dashboard. The figures are invented for the demonstration.', ...wide },
  transitionRegional: { file: 'transition-regional.jpg', alt: 'Tropos Transition regional comparison of Grenada, Barbados, Saint Lucia and Jamaica with synthetic figures', caption: 'Four countries side by side, on synthetic data. What cannot be compared is said, not drawn.', ...wide },
  intelligence: { file: 'energy-copilot.jpg', alt: 'Energy Copilot answering a question about a facility, with the figures it used listed under the answer', caption: 'An answer made of statements Tropos can support, with the figures underneath.', ...wide },
};
export const SCREEN_NOTE = 'Tropos demonstration with synthetic data: the organisations, sites, chargers and figures are fictional or simulated. Not a customer installation or a REAP facility.';

/** The portfolio, in the three groups of the Products page. */
export const GROUPS = [
  { id: 'assets', h: 'Renewable assets', p: 'From the reading on site to the reviewed report: three products with one register of equipment.' },
  { id: 'mobility', h: 'Electric mobility', p: 'The same charging session, seen by the people who run it and by the person who drives away.' },
  { id: 'insight', h: 'Institutions and insight', p: 'Figures that can be defended: published by a person who may, explained from the evidence.' },
];
export const PRODUCTS = [
  { slug: 'energy', group: 'assets', name: 'Tropos Energy', kicker: 'Renewable asset performance', p: 'Monitoring, performance, maintenance and client reporting for solar and battery assets.', who: 'Asset owners, asset managers, O&M companies', screen: 'energyPortfolio' },
  { slug: 'field', group: 'assets', name: 'Tropos Field', kicker: 'Service work on site', p: 'Visits, observations, measurements and evidence on a phone, with or without a connection.', who: 'Technicians, dispatchers, supervisors', screen: 'field' },
  { slug: 'edge', group: 'assets', name: 'Tropos Edge', kicker: 'Read-only site data', p: 'Software for a gateway on site: reads equipment, keeps readings through an outage and signs what it sends.', who: 'Asset managers, engineers', screen: 'edge' },
  { slug: 'operations', group: 'mobility', name: 'Tropos Operations', kicker: 'EV charging and fleets', p: 'Chargers, tariffs, sessions, payments, disputes and fleet vehicles in one place.', who: 'Charging operators, fleet managers, site hosts', screen: 'operations' },
  { slug: 'driver', group: 'mobility', name: 'Tropos Driver', kicker: 'For EV drivers', p: 'Find a charger that fits, see the price, charge, and keep the receipt.', who: 'EV drivers', screen: 'driver' },
  { slug: 'transition', group: 'insight', name: 'Tropos Transition', kicker: 'Institutional energy data', p: 'Energy-transition data with validation, review, approval and controlled publication.', who: 'Ministries, regulators, utilities, statistics offices', screen: 'transition' },
  { slug: 'intelligence', group: 'insight', name: 'Tropos Intelligence', kicker: 'Explanations with evidence', p: 'Answers about results Tropos has already calculated, each tied to the figures behind it.', who: 'Asset managers and owners', screen: 'intelligence' },
];

export const SEGMENTS = [
  { id: 'renewable-companies', h: 'Renewable energy companies', need: 'Several sites, several inverter brands, and clients who expect regular, credible reporting.',
    offer: ['One portfolio view across brands, with the completeness of the data beside each facility', 'Client reports with review and sign-off, exportable for each customer', 'Maintenance and work orders tied to the alarms that triggered them'], products: ['energy', 'field', 'edge'] },
  { id: 'asset-owners', h: 'Solar asset owners', need: 'Clear answers to “is my system performing, and if not, why?” without reading an inverter portal.',
    offer: ['Generation against expected yield, with the method explained', 'Missing data shown as missing, never as zero', 'Documents, warranties and maintenance history in one place'], products: ['energy', 'intelligence'] },
  { id: 'engineering-om', h: 'Engineering and O&M companies', need: 'Field work that follows from evidence and leaves a record a client can trust.',
    offer: ['From an alarm to a work order, a visit and a checked record', 'Observations, measurements and photographs recorded on site, also offline', 'The customer approves which installations and activities you may work on, and can withdraw it'], products: ['field', 'energy'] },
  { id: 'properties', h: 'Commercial properties and hotels', need: 'Rooftop solar today, EV charging for guests and staff tomorrow, and one account for both.',
    offer: ['Generation and charging seen together, within the property’s own account', 'Tariffs for charging, with receipts', 'Roles for owners, managers and service providers'], products: ['energy', 'operations'] },
  { id: 'charge-operators', h: 'EV charging operators', need: 'Reliable sessions, correct prices and quick resolution when something goes wrong.',
    offer: ['Versioned tariffs: a session keeps the tariff that priced it', 'Refunds, disputes and reconciliation with an audit trail', 'Charger connectivity through an open OCPP back-end (awaiting a commissioning test)'], products: ['operations', 'driver'] },
  { id: 'fleets', h: 'Fleet managers', need: 'Vehicles ready when needed, and charging costs allocated correctly.',
    offer: ['Fleet vehicles, driver assignments and charging readiness', 'Charging costs per vehicle and per driver', 'Drivers use Tropos Driver for sessions and receipts'], products: ['operations', 'driver'] },
  { id: 'institutions', h: 'Utilities and institutions', need: 'Energy-transition information that is validated, reviewed and published under the institution’s own rules.',
    offer: ['Submissions with validation; review and approval by different people', 'Indicators with documented methods, coverage and uncertainty', 'Commercial data shared only with consent and disclosure controls'], products: ['transition'] },
];

/** What the site says instead once the public demonstration is online (build with SITE_DEMO_URL; docs/106 §12). Until then nothing points to it. */
export const DEMO_OPEN = { h: 'See Tropos at work', p: 'Open Tropos Energy in the browser, or see the other products in guided previews. Invented facilities, no account.', label: 'Explore the demonstration',
  energy: { h: 'Try Tropos Energy', p: 'The real application with invented facilities: from an alarm to the repair and the report. No account; changes are not possible.', label: 'Open the Energy demonstration' },
  preview: { h: 'See it in a guided preview', p: 'Pictures of the demonstration, step by step, with what is not connected yet. Synthetic data.', label: 'See the preview' } };
const DEMO_CTA = { type: 'cta', demo: true, h: 'See it in a guided demonstration', p: CONTACT.email ? 'Demonstrations use synthetic data. Write to us to arrange one.' : 'Demonstrations use synthetic data. Enquiries open once privacy and delivery arrangements are approved.', link: 'contact', label: 'About demonstrations' };

export const PAGES = [
  {
    slug: 'index', nav: 'Home', summary: 'One platform for renewable energy assets, field service, EV charging and national energy-transition data, designed for small grids and island realities.', title: 'Energy and mobility intelligence for small-island markets',
    eyebrow: 'Built in Grenada · for the Caribbean',
    lede: 'Tropos brings renewable energy assets, field service, EV charging and national energy-transition data onto one platform, designed for small grids, mixed equipment and island realities.',
    heroArt: 'ecosystem',
    sections: [
      // C.9.6.1 (package F): lead with the problems customers bring, in their words; each answer states only what the
      // software does today. No customer, result or saving is claimed.
      { type: 'pillars', h: 'The questions Tropos is built to answer', items: [
        { h: '“Is my solar plant really performing?”', p: 'Generation is compared with an expected-yield model for days with data, missing data is shown as missing, and each performance indicator names its method and whether its data was measured, reported, calculated, estimated or simulated.' },
        { h: '“What was done on site, and who checked it?”', p: 'A visit follows from a work order, is recorded where the work happens, and is checked by someone who did not do it. The customer decides who may enter.' },
        { h: '“Which charger needs attention, and why?”', p: 'Faulted and silent chargers, open disputes and payments that do not match come first, each with the record behind it and a way to act.' },
        { h: '“Can we publish this figure?”', p: 'Indicators carry their numerator, denominator, method and review status. Nothing is published without review and approval by different people.' },
      ] },
      // C.11A: what REAP prepares to offer first. A service of people, supported by software; nothing of it has been sold or delivered.
      { type: 'service', h: 'REAP Solar Asset Performance Service', sub: 'Powered by Tropos Energy and Tropos Field', p: 'The first thing REAP prepares to offer is not software alone. REAP’s engineers assess how a solar facility performs, and Tropos holds the evidence.', items: [
        { h: 'Performance assessment', p: 'What the facility produced, against what it should have produced, with the method stated.' },
        { h: 'Data reconciliation', p: 'The figures of the inverter portal, the meter and the files put side by side, and the differences explained.' },
        { h: 'Problems found from evidence', p: 'Each finding refers to the readings, alarms or observations behind it.' },
        { h: 'Maintenance coordination', p: 'What is due and what is overdue, from the finding to the closed job.' },
        { h: 'Accountable visits', p: 'Who went, with the customer’s approval, what was recorded, and who checked it.' },
        { h: 'Reports an engineer has reviewed', p: 'Reviewed and approved by a second person before the customer receives them.' },
      ], note: 'In preparation. The service is not open yet, no facility is under it, and no result or saving is promised here.', link: ['pilot', 'How the first pilots are prepared'] },
      { type: 'portfolio', h: 'Seven products on one platform', p: 'Energy, Operations, Driver and Transition each work on their own. Field, Edge and Intelligence extend Energy. All of them share Tropos Core: one identity, one data model and one security boundary per organisation.' },
      { type: 'chain', h: 'From the equipment to the reviewed report', p: 'Energy, Field and Edge use one register of equipment, so that a reading, a visit and a report can refer to the same piece. Shown with a simulator and invented facilities.' },
      { type: 'feature', h: 'Four countries, one way of counting', screen: 'transitionRegional', p: [
        'Tropos Transition is built for national institutions and for the region. The demonstration covers Grenada, Barbados, Saint Lucia and Jamaica, and compares any two, three or four of them.',
        'The figures in it are invented: no institution of any country has adopted Tropos or supplied data. Where methods or periods differ, Tropos says that the figures cannot be compared.',
      ], link: ['transition', 'About Tropos Transition'] },
      { type: 'values', h: 'Built on honest data and strong boundaries', items: [
        { h: 'Provenance beside the figures', p: 'Readings keep their source. Performance indicators and reports say where their data came from and what is missing.' },
        { h: 'Each organisation separate', p: 'Row-level isolation in the database; access is granted, recorded and auditable.' },
        { h: 'No silent control', p: 'Tropos has no way to send a command to an inverter or a battery. A charging session is started or stopped, and a charger restarted, only when a person asks for it, and each request is recorded.' },
        { h: 'Consent before sharing', p: 'Commercial data reaches an institution only with consent and disclosure controls.' },
      ] },
      { type: 'segments-teaser', h: 'Who Tropos is for' },
      { type: 'status', h: 'Where Tropos stands today', p: ['Tropos is in pilot preparation. The software is built and tested with synthetic data; it has not yet been operated for customers or tested by an independent security company, and no customer, partner or institution is named on this site.'], items: [
        ['live', 'Tropos Core: organisations, roles, data isolation, audit trail, invitations and background processing'],
        ['live', 'The Energy, Field, Operations, Driver (web) and Transition applications'],
        ['lab', 'Tropos Edge, reading a simulator'],
        ['demo', 'Tropos Intelligence with a built-in test model; every organisation, facility and figure shown'],
        ['verify', 'Connections to inverters, meters, chargers, payment and identity providers'],
        ['planned', 'Customer pilots and native mobile app store releases'],
      ] },
      { ...DEMO_CTA, h: 'See Tropos in a guided demonstration' },
    ],
  },
  {
    slug: 'products', nav: 'Products', title: 'Seven products, one platform', eyebrow: 'The Tropos portfolio',
    lede: 'Energy, Operations, Driver and Transition each work on their own. Field, Edge and Intelligence extend Energy. What they have in common is held once, in Tropos Core.',
    sections: [
      { type: 'catalogue' },
      { type: 'core', h: 'Tropos Core, shared by all seven', p: 'Core is the foundation behind every product, not a product of its own.', items: [
        { h: 'Identity and roles', p: 'One account for each person; roles for each organisation. Access is granted, recorded and can be withdrawn.' },
        { h: 'Separate organisations', p: 'The database itself keeps each organisation’s data apart, whichever product asks.' },
        { h: 'Provenance and audit', p: 'Where readings came from, and who changed what and when.' },
        { h: 'One programming interface', p: 'Every product uses the same documented interface; there is no second, hidden one.' },
      ] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'energy', nav: 'Energy', product: true, title: 'Tropos Energy', eyebrow: 'Renewable asset performance',
    lede: 'Asset management for solar and battery systems, from a single rooftop to a utility-scale plant, for asset owners and for engineering and O&M companies.',
    heroScreen: 'energyPortfolio',
    sections: [
      { type: 'feature', h: 'Performance you can explain', screen: 'energySite', p: [
        'Generation is compared with what the site should have produced, and every indicator states its method: specific yield, performance ratio where irradiance is measured, availability, self-consumption, losses and avoided emissions.',
        'Data completeness is shown beside each site, so that a quiet day can be told from a day without data.',
      ] },
      { type: 'items', h: 'What it does', items: [
        ['live', 'Portfolio that starts with what needs attention, then generation, availability and alarms against expected yield'],
        ['live', 'Site onboarding guide; a planned facility is shown as planned, with no performance figures, until its commissioning date'],
        ['live', 'Commissioning checklist and operational acceptance by a second person before a facility counts as operating'],
        ['live', 'Replaced equipment accepted on its own; closing a facility takes two people, and its records are kept'],
        ['live', 'Alarms, work orders with an enforced lifecycle, preventive maintenance, inspections, warranties and documents'],
        ['live', 'Portfolio maintenance: due, overdue and completed work across every site'],
        ['live', 'Client reports with a two-person review; corrections are issued as new revisions and the issued document is kept unchanged'],
        ['live', 'Historical data import from any manufacturer (validated CSV)'],
        ['verify', 'Huawei FusionSolar and SolarEdge connections (read-only; awaiting pilot accounts)'],
        ['planned', 'First pilot with two or three operating installations; further inverter brands; forecasting and anomaly detection'],
      ] },
      { type: 'related', h: 'Works with', items: [['field', 'Send a technician under the work order, and get back a checked record.'], ['edge', 'Read the equipment on site directly, and see when a gateway goes silent.'], ['intelligence', 'Ask why a site performed as it did, with the figures behind the answer.']] },
      { type: 'text', h: 'Monitoring, not control', p: ['Tropos Energy reads data; it does not send commands to inverters or batteries. Requests to chargers belong to Tropos Operations, and a person makes them. Any future control capability would require separate engineering, safety review and the asset owner’s written authorisation.'] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'field', nav: 'Field', product: true, title: 'Tropos Field', eyebrow: 'Service work on site',
    lede: 'A visit from the work order to the checked record: what was seen, what was measured and what was done, recorded where the work happens, also without a connection.',
    heroScreen: 'field',
    sections: [
      { type: 'steps', h: 'How a visit goes', items: [
        { h: 'The customer allows it', p: 'A service provider asks for named installations, activities and a period. The customer approves, and can withdraw it at any time.' },
        { h: 'A dispatcher sends a person', p: 'A visit belongs to an open work order. The technician sees the instructions and the equipment before leaving.' },
        { h: 'The technician records on site', p: 'Observations, measurements, photographs and a form. Without a signal, the work stays on the phone and is sent once when the connection returns.' },
        { h: 'Someone else checks it', p: 'A supervisor who did not do the work verifies the record or asks for changes. The customer keeps the record.' },
      ] },
      { type: 'feature', h: 'Built so that work is not lost or overwritten', screen: 'fieldReview', p: [
        'Each change carries its own identity. Sent twice, it is applied once. If somebody changed the visit in the meantime, the difference waits for a person: Tropos never decides silently which version wins.',
        'Work from someone whose access has ended is held back for the supervisor. It is neither applied nor thrown away.',
        'What the technician has not sent yet is on that phone only. A phone that is lost or erased before it has sent its work takes that work with it.',
      ] },
      { type: 'items', h: 'What it does', items: [
        ['live', 'Visits on a phone: accept, download, start, pause, submit; an installable web application'],
        ['live', 'Observations, measurements with their origin and instrument, forms, and photographs that are scanned before they are accepted'],
        ['live', 'Offline work, sent once when the connection returns; conflicts and refused changes shown to both sides'],
        ['live', 'Dispatch, review and closing of visits in Tropos Energy; permission given and withdrawn by the customer'],
        ['live', 'Hours typed by the technician and confirmed or returned by a supervisor; a register of instruments with their certificates'],
        ['live', 'Readings of an Edge gateway before and after the work, as part of the visit'],
        ['demo', 'Visits, people and equipment in the demonstration are synthetic; the forms are drafts that REAP engineering has not approved'],
        ['verify', 'Use by technicians on their own phones: no field trial has taken place yet'],
        ['planned', 'Applications for the iOS and Android stores'],
      ] },
      { type: 'text', h: 'What Field does not do', p: ['Field does not follow people. There is no location tracking, no productivity score and no pay calculation, and the place that a telephone writes into a photograph is removed before the photograph is kept. “Verified” means that a supervisor checked the record; it is not commissioning acceptance or an engineer’s approval.'] },
      { type: 'related', h: 'Works with', items: [['energy', 'The alarm, the work order and the report are in Energy.'], ['edge', 'Readings from the site show the equipment before and after the visit.']] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'edge', nav: 'Edge', product: true, summary: 'Software for a small computer on site: it reads equipment, keeps readings through an interrupted connection and signs what it sends. Read-only.', title: 'Tropos Edge', eyebrow: 'Read-only site data',
    lede: 'Software for a small computer on site that reads equipment, keeps the readings when the connection fails, and sends them signed. It has no function that writes to equipment.',
    heroScreen: 'edge',
    sections: [
      { type: 'pillars', h: 'Built for islands, outages and doubt', items: [
        { h: 'Made for interrupted connections', p: 'Readings are kept on the gateway, as many as its storage holds, and sent when the connection returns. They are deleted only when Tropos has confirmed that it holds them. While the gateway itself has no power, nothing is read.' },
        { h: 'Losses are reported', p: 'If the store fills up or a file is damaged, the gateway says what was lost. A missing value is never replaced by a zero or a guess.' },
        { h: 'Every message is signed', p: 'A gateway makes its own key and sends only the public half. The other half is a file on the gateway, so whoever can open that computer can copy it. A person approves a gateway by comparing a fingerprint, and can revoke it at once.' },
      ] },
      { type: 'items', h: 'What it does', items: [
        ['live', 'Enrolment with a single-use code, approval by fingerprint, revocation'],
        ['lab', 'Reads equipment over Modbus TCP with read functions only; write functions are refused in the code'],
        ['lab', 'Keeps readings through an outage and delivers them once; counts and reports what was lost'],
        ['live', 'Four separate facts for each gateway in Tropos Energy: in contact, equipment answering, age of the last reading, anything lost'],
        ['live', 'An operator is alerted once when a gateway’s health reports stop arriving or are refused'],
        ['lab', 'Diagnostic windows during a visit, with readings before and after the work'],
        ['demo', 'The gateway in the demonstration reads a simulator that describes no real product'],
        ['verify', 'Real meters, inverters and gateway computers: no equipment has been connected yet'],
        ['planned', 'Laboratory tests with real equipment; profiles for named models, from the manufacturer’s documentation'],
      ] },
      { type: 'text', h: 'Software, not a box', p: ['Tropos does not make or sell gateways, and works with none that has been verified yet. Edge is software that runs on a suitable small computer; which one is a decision for the laboratory tests. It has no way to send a command to equipment, and Tropos has none to ask it to.'] },
      { type: 'related', h: 'Works with', items: [['energy', 'Readings arrive at the registered equipment, with their source and age.'], ['field', 'A technician marks a window of readings during a visit.']] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'operations', nav: 'Operations', product: true, title: 'Tropos Operations', eyebrow: 'EV charging and fleets',
    lede: 'For organisations that run EV charging sites and fleets: network status, sessions, tariffs, payments, disputes, vehicles and support in one place.',
    heroScreen: 'operations',
    sections: [
      { type: 'items', h: 'What it does', items: [
        ['live', 'Overview that starts with faults, silent chargers, open disputes and payments that do not match'],
        ['live', 'Versioned tariffs (sessions keep the tariff that priced them), receipts, refunds and disputes'],
        ['live', 'Payment reconciliation and charger transaction records with an audit trail'],
        ['live', 'Fleet vehicles, driver assignments, charging readiness and charging costs'],
        ['live', 'Saved advisory charging plans with versions, acceptance and audit (advice only: chargers are started by people)'],
        ['live', 'Support cases with assignment, history and resolution'],
        ['live', 'Views for site hosts and organisations with several locations; roles, invitations and subscriptions'],
        ['live', 'Portfolio of an organisation: state, chargers, energy and use of every site it may see'],
        ['demo', 'Chargers and charging sessions run on a simulator in the demonstration'],
        ['verify', 'OCPP chargers through the CitrineOS back-end, card payments and vehicle telematics'],
      ] },
      { type: 'text', h: 'How money is recorded', p: ['Amounts are stored in the smallest unit of their currency, amounts in different currencies are not added, refunds and disputes are recorded with who acted and why, and a session is priced by the tariff in force when it started. These rules are tested with invented payments. No payment provider is connected, no real money has passed through Tropos, and no accountant or auditor has examined it.'] },
      { type: 'related', h: 'Works with', items: [['driver', 'The driver sees the same session, price and receipt.'], ['energy', 'Solar, battery and charging at the same property.']] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'driver', nav: 'Driver', product: true, title: 'Tropos Driver', eyebrow: 'For EV drivers',
    lede: 'Find a charger, check that it fits and what it costs, start and follow the session, and keep the receipt.',
    heroScreen: 'driver',
    sections: [
      { type: 'items', h: 'What it does', items: [
        ['live', 'Charger map with the age of each status, connector compatibility and prices'],
        ['live', 'Charging session with handling of interruptions, receipts and history'],
        ['live', 'Vehicles, wallet and what a vehicle may share, with consent that can be withdrawn'],
        ['live', 'Personal charging summary that names its data source, and a log for charging at home'],
        ['demo', 'Charging and payments are simulated in the demonstration'],
        ['planned', 'iOS and Android store releases (native builds prepared, not yet tested on devices)'],
      ] },
      { type: 'text', h: 'Honest about what it knows', p: ['A charger that has not reported for a while is not shown as available. If the connection drops during a session, the driver is told what is known and what is not.'] },
      { type: 'related', h: 'Works with', items: [['operations', 'The operator sees the same session, and answers when something goes wrong.']] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'transition', nav: 'Transition', product: true, summary: 'Energy-transition data for ministries, regulators, statistics offices and utilities, with validation, review, approval and controlled publication.', title: 'Tropos Transition', eyebrow: 'Institutional energy data',
    lede: 'For ministries, regulators, statistics offices, utilities and regional institutions: energy-transition data with validation, review, approval and controlled publication.',
    heroScreen: 'transition',
    sections: [
      { type: 'feature', h: 'National figures, and a region that can be compared', screen: 'transitionRegional', p: [
        'The demonstration has four countries: Grenada, Barbados, Saint Lucia and Jamaica. Any two, three or four that agreed to share can be set side by side, for one indicator or several.',
        'Every figure of these countries in Tropos is invented. No institution has adopted Tropos or supplied data. Real public statistics, where shown, carry their publisher and licence.',
      ] },
      { type: 'items', h: 'What it does', items: [
        ['live', 'Data submission with validation; review, approval and publication by different people'],
        ['live', 'Energy-transition indicators with documented methods, coverage and uncertainty; tracking of national energy targets'],
        ['live', 'Comparison of two to four countries that says when figures are not comparable'],
        ['live', 'Published releases that cannot be changed afterwards; corrections become a new release'],
        ['live', 'Calendar or institution-defined fiscal years; retired electricity systems keep their history'],
        ['live', 'Licensed public statistics with attribution, kept apart from submitted data'],
        ['demo', 'All four countries, and two fictional islands, use synthetic data'],
        ['planned', 'Institutional pilots under formal agreement'],
      ] },
      { type: 'text', h: 'Safeguards', p: ['Commercial data is never shared with government without consent, an approved methodology and statistical disclosure controls. Tropos does not publish official statistics on anyone’s behalf.'] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'intelligence', nav: 'Intelligence', product: true, title: 'Tropos Intelligence', eyebrow: 'Explanations with evidence',
    lede: 'Answers about results Tropos has already calculated. It cites the figures it uses, says what is missing, and never acts on equipment, money or official records.',
    heroScreen: 'intelligence',
    sections: [
      { type: 'pillars', h: 'The model chooses; Tropos writes', items: [
        { h: 'Statements first', p: 'Tropos lists every statement it can support from a site’s figures. The model may only choose from that list.' },
        { h: 'Checked again', p: 'Each figure in an answer must equal its evidence. An answer with anything else in it is refused as a whole.' },
        { h: 'Off means off', p: 'With the assistant switched off, the figures and cautions remain. Only the answer is missing, and the page says why.' },
      ] },
      { type: 'items', h: 'What it does', items: [
        ['live', 'Explanations of a facility’s results, with the evidence, its coverage and what has no data'],
        ['live', 'Budgets, alerts, an emergency switch and a record of use that holds no questions or answers'],
        ['demo', 'The demonstration uses a free test model inside Tropos; nothing leaves the computer'],
        ['verify', 'External AI providers: switched off, and not evaluated; customer data is refused in the code'],
        ['planned', 'Forecasting, anomaly detection and inspection analytics, built on engineering and statistical baselines first'],
      ] },
      { type: 'related', h: 'Works with', items: [['energy', 'Questions are asked on the page of a facility, beside the figures.']] },
      DEMO_CTA,
    ],
  },
  {
    slug: 'solutions', nav: 'Solutions', title: 'Solutions by sector',
    eyebrow: 'Who Tropos is for',
    lede: 'Tropos is designed around the organisations that build, own, operate and govern the energy and mobility transition in small-island markets.',
    sections: [{ type: 'segments' }, DEMO_CTA],
  },
  {
    slug: 'about', nav: 'About', summary: 'Tropos is developed in Grenada by REAP for the energy and mobility needs of small islands: small grids, mixed equipment and island logistics.', title: 'About Tropos Systems', eyebrow: 'Caribbean origins',
    lede: 'Tropos is developed in Grenada by REAP for the energy and mobility needs of small islands, as REAP sees them in its own work: small grids, mixed equipment, island logistics and institutional reporting.',
    sections: [
      { type: 'text', h: 'Why Tropos', p: [
        'Small-island energy systems combine utility-scale and rooftop solar, batteries, a growing number of electric vehicles and public institutions that must report on national commitments. The data sits in different vendor portals and spreadsheets.',
        'Tropos brings these together on one platform, with each organisation’s data kept separate and shared with others only with consent.',
      ] },
      { type: 'relation', h: 'Tropos and REAP', items: [
        { h: 'REAP', sub: 'The company', p: 'Renewable Energy Asset Performance Ltd., a renewable energy engineering company in Grenada. REAP develops Tropos, and uses its own engineering practice to decide what the software must be able to answer.' },
        { h: 'Tropos', sub: 'The software', p: 'A family of seven products. An organisation that uses Tropos has its own account and its own data. REAP’s staff use that data only where the organisation has given them a role, or has approved support for a limited time. As the operator of the service, REAP also runs the systems on which the data is stored; an agreement with each customer says who may do what there.' },
      ] },
      { type: 'text', h: 'Long-term direction', p: [
        'The first priority is dependable monitoring and reporting for renewable assets, then charging and fleet operations, then institutional reporting under formal agreements.',
        'Forecasting, anomaly detection and regional expansion follow only once real operational data and the right agreements are in place.',
      ] },
      { type: 'architecture', h: 'How the platform fits together' },
    ],
  },
  {
    slug: 'pilot', nav: 'Pilots', title: 'Pilot programme', eyebrow: 'In preparation',
    lede: 'Tropos is preparing its first pilots. A pilot is a structured, time-limited evaluation with acceptance criteria agreed before it starts.',
    sections: [
      { type: 'steps', h: 'How a pilot is meant to run', items: [
        { h: 'Agree', p: 'Written consent from the data owner, the scope, the period and what counts as success.' },
        { h: 'Connect, read-only', p: 'An authorised test plan comes first. Nothing is connected to live equipment or payments without one.' },
        { h: 'Compare', p: 'Tropos runs beside the existing portal, and the differences are explained.' },
        { h: 'Decide', p: 'The results are reviewed against the criteria. The data owner decides what happens next, and with the data.' },
      ] },
      { type: 'items', h: 'What is being prepared', items: [
        ['planned', 'Energy: read-only monitoring of an authorised installation, a 14-day parallel run against the vendor portal, historical data and monthly reports'],
        ['planned', 'Field: service visits by REAP’s own technicians with their agreement, on synthetic work orders first'],
        ['planned', 'Edge: laboratory tests with real equipment, before any installation'],
        ['planned', 'Operations: one OCPP charger in a controlled commissioning test with a payment sandbox'],
        ['planned', 'Institutions: a defined dataset under a written agreement, with review and approval by the institution'],
      ] },
      { type: 'text', h: 'Conditions', p: ['No pilot has started, and none is announced here. Pilots begin only with written consent from the data owner, agreed acceptance criteria and the required approvals.'] },
      { type: 'cta', demo: 'open' },
      { type: 'cta', h: 'Interested in a pilot?', p: CONTACT.email ? 'Tell us about the systems you have in mind.' : 'Enquiries are not open yet. The contact page says how to reach us as soon as they are.', link: 'contact', label: 'Contact' },
    ],
  },
  {
    slug: 'contact', nav: 'Contact', summary: 'How to reach Tropos Systems by REAP, and what a demonstration of the platform shows.', title: 'Contact and demonstrations',
    lede: 'How to reach us, and what a demonstration shows.',
    sections: [
      { type: 'contact', h: 'Contact details' },
      { type: 'items', h: 'What a demonstration shows', items: [
        ['demo', 'All seven products with synthetic organisations, sites, chargers and countries'],
        ['demo', 'One journey from start to finish, for example from an alarm to a checked visit and a reviewed report'],
        ['demo', 'What Tropos says when data is missing, late or not comparable'],
      ] },
      { type: 'cta', demo: 'open' },
      { type: 'text', h: 'Sign in', p: ['Product sign-in links appear here when the products are available to customers.'], signin: true },
    ],
  },
  {
    // C.9.1.5: linked from the footer, not the main navigation. Accurate for this static site only; the products have
    // their own drafts (packages/shared/src/privacy-notice.ts). The owner decided on 24 December 2026 to publish this statement
    // without a review by counsel (OA-15); it says so. When the host changes, this page changes first.
    slug: 'privacy', nav: 'Privacy', footer: true, title: 'Privacy',
    lede: 'This website collects no personal information through cookies, scripts or forms.',
    sections: [
      { type: 'text', h: 'This website', p: [
        'This website sets no cookies, runs no scripts, has no forms and contacts no other website when you read it. Its typeface is served from this site.',
        'Netlify, a company in the United States, hosts this website for REAP. As every web server does, it receives the internet address (IP address) of the device that asks for a page, and the time, and keeps them in its logs for a limited period. How long, and what else Netlify does with them, is described in Netlify’s own privacy statement. REAP uses no visitor statistics and does not try to find out who you are.',
      ] },
      { type: 'text', h: 'The Tropos products', p: [
        'The Tropos applications are separate from this website and process personal information, for example names, work and charging sessions. Tropos Driver, Tropos Energy and Tropos Field show drafts of a privacy notice. The notices of the other applications are still to be written. Counsel has approved none of them, and that has to happen before customers use them.',
        'This is REAP’s own statement of 24 December 2026. A lawyer has not reviewed it yet. When something changes, it is corrected here.',
      ] },
    ],
  },
  {
    // Served by the host for any unknown address (status 404), at any depth: its links are absolute (build.mjs).
    slug: '404', nav: 'Not found', footer: true, hidden: true, title: 'This page does not exist',
    lede: 'The address may be mistyped, or the page may have moved.',
    sections: [{ type: 'lost', h: 'Where you may want to go' }],
  },
];
