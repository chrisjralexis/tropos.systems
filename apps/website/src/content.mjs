// Tropos Systems corporate website: CONTENT (C.9.0.14; rewritten C.11F). How it is written: docs/handbook/17-editorial-guide.md.
// Every capability on a product page carries its state:
//   live      implemented and tested; not yet operated for customers
//   lab       tested in the laboratory, against a simulator; never with real equipment
//   verify    built, but not yet proved with the real external system, equipment or people
//   planned   not built
// Rules: no testimonials, customers, partners, deployments, prices or savings; nothing presented as operating that is not. Pictures show the
// demonstration with sample data and say so. "Tropos Systems" is a working name, subject to trademark clearance.
// Where a statement about a product comes from: docs/handbook/products/<product>.md. Change that page first. Addresses: src/contact.mjs.
export const STATUS = {
  live: { label: 'Implemented', note: 'Built and tested. Not yet in service with customers.' },
  lab: { label: 'Laboratory testing', note: 'Tested with a simulator and interrupted connections. No physical equipment so far.' },
  verify: { label: 'Awaiting validation', note: 'Built, and still to be proved with real equipment, provider accounts or field users.' },
  planned: { label: 'Planned', note: 'Not yet started.' },
};
/** How far a product has come, in one label. "Available" is not among them: nothing is in service with a customer. */
export const STAGE = {
  pilot: { label: 'Pilot preparation', note: 'Developed and tested with sample data. The first evaluation with an operating installation is being prepared.' },
  lab: { label: 'Laboratory testing', note: 'Tested with an equipment simulator. Compatibility with physical equipment has not yet been demonstrated.' },
  dev: { label: 'In development', note: 'The application works with sample data and has not yet been used by customers.' },
};

export const SITE = {
  name: 'Tropos Systems',
  tagline: 'Energy and mobility intelligence. Developed in Grenada for the Caribbean by REAP.',
  operator: 'Tropos Systems is developed by Renewable Energy Asset Performance Ltd. (REAP), Grenada.',
  nameNote: '“Tropos Systems” is a working name, subject to trademark clearance.',
};

/** Screenshots, taken by scripts/capture-screens.mjs from the demonstrations (sample data). */
const wide = { w: 1600, h: 1000 }, phone = { w: 780, h: 1688 };
export const SCREENS = {
  energyPortfolio: { file: 'energy-portfolio.jpg', alt: 'Tropos Energy portfolio page: operating capacity, generation over the last 30 days, open alarms and data completeness for four facilities, with one facility listed under Needs attention', caption: 'Portfolio view. Facilities requiring attention are listed first, with the reason.', ...wide },
  energySite: { file: 'energy-site.jpg', alt: 'Tropos Energy performance page for one facility: generation, performance ratio, self-consumption and data completeness above a daily bar chart in which two days are hatched because no readings arrived', caption: 'Site performance. Two days without readings appear as a gap in the record.', ...wide },
  energyOverview: { file: 'energy-overview.jpg', alt: 'Tropos Energy overview of a facility with a low performance ratio: its operating state, current generation, open alarm, data reliability and the recommended next step', caption: 'Site overview. A low performance ratio and an open alarm, with links to the supporting records.', ...wide },
  energyMaintenance: { file: 'energy-maintenance.jpg', alt: 'Tropos Energy maintenance record of a facility: a cleared alarm, a completed work order with the technician’s findings, and the checked service visit', caption: 'Maintenance record. The alarm, the work order, the findings and the service visit are kept together.', ...wide },
  energyWork: { file: 'energy-work.jpg', alt: 'Tropos Energy maintenance page: a facility under Needs attention with an open alarm and a low performance ratio, and below it the list of work orders with due date, severity and assignment', caption: 'The work order raised after the investigation, with its due date and severity.', ...wide },
  energyReport: { file: 'energy-report.jpg', alt: 'Tropos Energy report page: an issued performance report with who prepared it, who approved it and the customer’s acceptance', caption: 'An issued report, with its preparer, its approver and the customer’s response.', ...wide },
  field: { file: 'field-visit.jpg', alt: 'Tropos Field on a phone: an assigned service visit, the customer’s authorisation, and buttons to accept it and download it for offline use', caption: 'An assigned service visit on the technician’s phone.', ...phone },
  fieldRecord: { file: 'field-record.jpg', alt: 'Tropos Field on a phone: a form for an observation, with its type, severity, equipment and description', caption: 'Recording an observation without a connection.', ...phone },
  fieldWaiting: { file: 'field-waiting.jpg', alt: 'Tropos Field on a phone: an observation marked Waiting to send in the list of what was recorded on the visit', caption: 'The observation is stored on the phone and marked as waiting to be sent.', ...phone },
  fieldReview: { file: 'field-review.jpg', alt: 'Field work in Tropos Energy: planning a visit from a work order, with tabs for the review queue, unsaved work, instruments and service delegations', caption: 'Planning a service visit in Tropos Energy.', ...wide },
  edge: { file: 'edge-connectivity.jpg', alt: 'Edge and connectivity page in Tropos Energy: a laboratory gateway with its connectivity, queued readings, health report, reported data loss and key', caption: 'Gateway status in the laboratory: connectivity, queued readings and reported data loss.', ...wide },
  operations: { file: 'operations-overview.jpg', alt: 'Tropos Operations overview: a faulted connector and five open billing disputes, each with a button that opens the record', caption: 'The operator overview lists faults and open disputes in order of urgency.', ...wide },
  driver: { file: 'driver-home.jpg', alt: 'Tropos Driver on a phone: the vehicle’s charge and range, the closest charger with two of four connectors available, its power and price, and this month’s charging', caption: 'The vehicle, the closest compatible charger and the month’s charging.', ...phone },
  transition: { file: 'transition-dashboard.jpg', alt: 'Tropos Transition national dashboard: renewable generation share, renewable capacity share, electricity supplied and power-sector emissions, each with its method', caption: 'A national dashboard, with the method available beside each indicator.', ...wide },
  transitionRegional: { file: 'transition-regional.jpg', alt: 'Tropos Transition regional comparison of Grenada, Barbados, Jamaica and Saint Lucia, with a notice naming the indicators that cannot be compared and why', caption: 'A regional comparison that identifies the indicators which are not comparable. All figures are fictional.', ...wide },
  intelligence: { file: 'energy-copilot.jpg', alt: 'Energy Copilot in Tropos Energy: the answer to a question about the last 30 days, in which each statement names the figure it is based on and possible causes are marked as unconfirmed', caption: 'Each statement refers to the figure it is based on. Possible causes are marked as unconfirmed.', ...wide },
};
/** Said once on a page that shows pictures: in full on the Products page, short under the first picture elsewhere. Each picture is marked "Sample data". */
export const SCREEN_NOTE = 'Product images show the Tropos demonstration. The organisations, installations, chargers and figures in them are fictional.';
export const SCREEN_SHORT = 'The organisations, sites and figures shown are fictional.';
export const SAMPLE = 'Sample data';

/** The seven products, in the three groups of the Products page. `demo`: what a visitor can open in the Experience Centre. */
export const GROUPS = [
  { id: 'assets', h: 'Renewable energy assets', p: 'Know how an installation is performing, send someone when it is worth the journey, and keep the evidence of what was done.' },
  { id: 'mobility', h: 'Electric mobility', p: 'The operator and the motorist look at the same charging session. When something goes wrong, they start from the same facts.' },
  { id: 'insight', h: 'Reporting and analysis', p: 'Figures that will be questioned, by a parliament, a lender or a client, need their method and their evidence beside them.' },
];
export const PRODUCTS = [
  { slug: 'energy', group: 'assets', name: 'Tropos Energy', stage: 'pilot', demo: 'open', kicker: 'Solar and battery asset performance', short: 'Solar and battery performance, maintenance and reviewed reports.', p: 'Assess generation against expectation, manage maintenance and prepare reviewed reports for solar and battery installations.', who: 'Asset owners, asset managers and O&M companies', screen: 'energyPortfolio' },
  { slug: 'field', group: 'assets', name: 'Tropos Field', stage: 'pilot', demo: 'preview', kicker: 'Service visits and evidence', short: 'Service visits recorded on site, with or without a connection.', p: 'Plan service visits and record observations, measurements and photographs on site, with or without a connection.', who: 'Technicians, coordinators and supervisors', screen: 'field' },
  { slug: 'edge', group: 'assets', name: 'Tropos Edge', stage: 'lab', demo: 'preview', kicker: 'Read-only site data', short: 'Read-only data collection from site equipment.', p: 'Gateway software that reads site equipment and holds the readings while the internet connection is down.', who: 'Asset managers and engineers', screen: 'edge' },
  { slug: 'operations', group: 'mobility', name: 'Tropos Operations', stage: 'dev', demo: 'preview', kicker: 'EV charging and fleets', short: 'EV charging sites, sessions, tariffs and fleets.', p: 'Monitor chargers, investigate sessions, manage tariffs and disputes, and allocate fleet charging costs.', who: 'Charging operators, site hosts and fleet managers', screen: 'operations' },
  { slug: 'driver', group: 'mobility', name: 'Tropos Driver', stage: 'dev', demo: 'preview', kicker: 'EV charging for motorists', short: 'Compatible chargers, clear prices and receipts for motorists.', p: 'Find a compatible charger, check its price and status, follow the session and keep the receipt.', who: 'EV drivers', screen: 'driver' },
  { slug: 'transition', group: 'insight', name: 'Tropos Transition', stage: 'dev', demo: 'preview', kicker: 'National energy reporting', short: 'National energy indicators, reviewed and ready for publication.', p: 'Prepare, review and publish energy-transition indicators, with their methodology, coverage and reporting boundary.', who: 'Ministries, regulators, utilities and statistics offices', screen: 'transition' },
  { slug: 'intelligence', group: 'insight', name: 'Tropos Intelligence', stage: 'dev', demo: 'preview', kicker: 'Evidence-based explanations', short: 'Performance results explained, with the evidence beside the answer.', p: 'Ask how a site performed, and see the figures, the gaps and the limits behind the answer.', who: 'Asset managers and owners', screen: 'intelligence' },
];

export const SEGMENTS = [
  { id: 'asset-owners', h: 'Solar asset owners', need: 'An installation is bought to generate for decades. You need to know whether this year’s share arrived, and to have the answer in writing.',
    offer: ['Generation assessed against a reference yield for the site', 'Gaps in the data reported separately from low output', 'Warranties, equipment records and maintenance history in one place'], products: ['energy', 'intelligence'], next: ['page', 'pilot', 'What a solar pilot involves'] },
  { id: 'properties', h: 'Hotels and commercial properties', need: 'The solar installation was bought to reduce the electricity bill. You should be able to see how much of the property’s demand it is meeting, and when its output needs attention.',
    offer: ['Generation and consumption reviewed together', 'Charging tariffs and receipts for guests, tenants and staff', 'Separate access for owners, managers and contractors'], products: ['energy', 'operations'], next: ['demo', 'energy/?journey=owner', 'Look at a portfolio in the demo'] },
  { id: 'renewable-companies', h: 'Renewable energy developers', need: 'A growing portfolio usually means several inverter brands, several portals and clients who expect consistent reporting.',
    offer: ['One portfolio view across equipment brands', 'Commissioning records and acceptance by a second person', 'Client reports with documented review and approval'], products: ['energy', 'field', 'edge'], next: ['demo', 'energy/?journey=report', 'Open a sample client report'] },
  { id: 'engineering-om', h: 'Engineering and maintenance companies', need: 'Clients expect a record of each repair: what was found, what was done and who accepted it.',
    offer: ['Work orders linked to the alarms and readings that led to them', 'Site records with measurements, photographs and instrument details', 'Access limited to the installations and activities the client has authorised'], products: ['field', 'energy'], next: ['demo', 'energy/?journey=fault', 'Follow a repair in the demo'] },
  { id: 'charge-operators', h: 'EV charging operators', need: 'Drivers judge a network by whether the charger works and whether the price is right.',
    offer: ['Charger faults and communication failures presented by urgency', 'Tariff history, so that each session keeps the price at which it began', 'Refunds, disputes and reconciliation with a full record'], products: ['operations', 'driver'], next: ['demo', 'operations/#step-2', 'See a session investigated'] },
  { id: 'fleets', h: 'Fleet managers', need: 'You need to know the evening before which vehicles will be ready in the morning, and what charging them has cost.',
    offer: ['Vehicle and driver assignments with charging readiness', 'Charging costs by vehicle and by driver', 'Advisory charging plans for staff to follow'], products: ['operations', 'driver'], next: ['demo', 'operations/#step-3', 'See a fleet prepared'] },
  { id: 'institutions', h: 'Utilities, regulators and ministries', need: 'National figures have to withstand questions about their source, their coverage and the way they were calculated.',
    offer: ['Data submission, review and publication by separate people', 'Indicators with documented methodology, coverage and uncertainty', 'Regional comparison that identifies differences in reporting boundaries'], products: ['transition'], next: ['demo', 'transition/', 'Preview a national dashboard'] },
];

/** The interactive example on the Tropos Energy page: who does what, and what it leaves behind. Only `auto` steps happen without a person. */
export const WALK = [
  { h: 'Collect readings', who: 'Asset manager', p: 'Generation records exported from the existing monitoring portal are imported as CSV files. Each file is checked before its readings are accepted.', result: 'Validated readings that keep their source', screen: 'energySite' },
  { h: 'Review performance', who: 'Asset manager or engineer', p: 'Output is compared with a reference yield for the site, which is not adjusted for the weather. Low output and missing data are reported separately.', result: 'Performance indicators and data completeness', screen: 'energyPortfolio' },
  { h: 'Investigate an issue', who: 'Engineer', p: 'The engineer considers the alarm, the equipment and earlier work, and decides whether a visit is justified. A shortfall does not raise a work order by itself.', result: 'A work order, where one is needed', screen: 'energyWork' },
  { h: 'Complete a service visit', who: 'Technician', p: 'Observations, measurements and photographs are recorded in Tropos Field while the technician is on site.', result: 'A dated record of the visit', screen: 'fieldRecord' },
  { h: 'Review the findings', who: 'Supervisor', p: 'Someone who did not carry out the work verifies the record or returns it for correction. Engineering acceptance is a separate decision.', result: 'A verified maintenance history', screen: 'energyMaintenance' },
  { h: 'Prepare the report', who: 'Engineer and approver', p: 'One person prepares the report and another approves it. A later correction is issued as a new revision.', result: 'An issued report the customer can accept or question', screen: 'energyReport' },
];

/** "See Tropos at work": three situations on the home page, each across more than one product. Everything said happens in the demonstration or its
 *  preview; `demo` is the address there. The first is the journey "From low output to recovery" (apps/energy/demo/journeys.ts). */
export const WORK = [
  { h: 'Solar output falls at a cold store', tag: 'Energy and Field', screen: 'energyMaintenance',
    p: 'Generation at a cold store drops by about half. Are readings missing, or has equipment stopped?',
    steps: ['The readings are complete, and one of the two inverters has stopped producing.', 'A technician finds a fan blocked by dust, replaces it and records the work in Tropos Field.', 'The lost output, the repair and the recovery appear in a report approved by a second person.'],
    demo: ['energy/?journey=fault', 'Follow the repair in the demo'], page: ['energy', 'About Tropos Energy'] },
  { h: 'A driver questions a charge', tag: 'Operations and Driver', screen: 'operations',
    p: '“Charging stopped at 41% but I was billed for the full time.” The operator needs to answer fairly, and to be able to show why.',
    steps: ['The dispute opens with the session it concerns: its timeline, the energy delivered and the messages from the charger.', 'The amount is checked against the tariff that applied when the session began.', 'A refund or a refusal is recorded with the reason. The driver has the same session and receipt in Tropos Driver.'],
    demo: ['operations/#step-2', 'View the guided preview'], page: ['operations', 'About Tropos Operations'] },
  { h: 'Four countries compare their progress', tag: 'Transition', screen: 'transitionRegional',
    p: 'A regional analyst wants to set the renewable share of four countries side by side. One figure may include rooftop solar where another counts only the utility’s own plants.',
    steps: ['Each indicator carries its method, its reporting period and what it covers.', 'Where a country has no data, or uses a different boundary, the comparison names it and gives the reason.', 'The analyst can present what is comparable, and explain what is not.'],
    demo: ['transition/#step-3', 'View the guided preview'], page: ['transition', 'About Tropos Transition'] },
];

export const PAGES = [
  {
    slug: 'index', nav: 'Home', seo: 'Tropos Systems | Energy and mobility intelligence', summary: 'Caribbean technology for solar performance, field service, EV charging, fleets and national energy reporting. Developed in Grenada by REAP.',
    eyebrow: 'Developed in Grenada for the Caribbean', title: 'Energy and mobility intelligence',
    lede: 'Solar plants, chargers and electric fleets have to perform for years after they are switched on. Tropos shows owners and operators how they are doing and what needs attention, and gives public institutions energy figures they can explain.',
    by: 'By Renewable Energy Asset Performance Ltd. (REAP), a renewable energy engineering company.',
    heroArt: 'ecosystem',
    sections: [
      { type: 'challenge', h: 'The work begins after installation', p: 'On a small island, the records needed to run energy infrastructure well are often spread across manufacturers’ portals, spreadsheets and the memory of whoever visited last.', items: [
        { h: 'Solar and storage', p: 'An installation can fall short for months unnoticed. The portal shows production; nobody has compared it with what the site should deliver.', to: 'assets', label: 'Renewable energy assets' },
        { h: 'Charging and fleets', p: 'A connector stops responding, a driver disputes a bill, a van is not ready for the morning. Each is easier to settle with the full record to hand.', to: 'mobility', label: 'Electric mobility' },
        { h: 'Public reporting', p: 'Energy targets are tracked with data from many organisations. When methods differ, figures can disagree without anyone having made a mistake.', to: 'insight', label: 'Reporting and analysis' },
      ] },
      { type: 'work', h: 'See Tropos at work', p: 'Three situations from the demonstration, with fictional organisations and figures.' },
      { type: 'portfolio', h: 'Seven products, one platform', p: 'Start with one and add others as the need grows. The label shows how far each has come.' },
      { type: 'segments-teaser', h: 'Find your sector' },
      { type: 'service', h: 'REAP Solar Asset Performance Service', p: 'The first offering pairs Tropos Energy with a REAP engineer. Owners keep their existing monitoring and receive a written assessment.', items: [
        { h: 'How the site has performed', p: 'Generation against expectation, with the method stated.' },
        { h: 'Where the record is incomplete', p: 'Missing readings and sources that disagree.' },
        { h: 'What justifies a visit', p: 'Findings followed through to a checked repair.' },
        { h: 'A report others can rely on', p: 'Prepared by one person, approved by another.' },
      ], note: 'The service is being prepared for its first pilots and has not yet been delivered to a customer. Performance figures show where to look; establishing the physical cause of a shortfall requires investigation on site.', link: ['pilot', 'What a pilot involves'] },
      { type: 'invite', h: 'A Caribbean starting point', p: ['Small grids, equipment from many manufacturers, sites on different islands and few specialists: Tropos was designed in Grenada for these conditions. Other island states share them, and REAP would like to hear from institutions, companies and investors who see the same need.'], link: ['partners', 'For partners and investors'], also: ['about', 'About REAP and Tropos'] },
      { type: 'closing', h: 'Discuss your site, network or programme', p: 'Tell us what you operate and what you would like to know about it.', actions: [['page', 'contact', 'Get in touch'], ['page', 'pilot', 'Discuss a pilot']] },
    ],
  },
  {
    slug: 'products', nav: 'Products', seo: 'Solar, EV charging and energy reporting products', summary: 'Seven connected products for solar asset management, field service, EV charging, fleets and national energy reporting, with the current status of each.',
    title: 'The Tropos platform', eyebrow: 'Seven products, one shared record',
    lede: 'A solar fault, a charging dispute and a national indicator look like separate concerns. Each depends on knowing where a figure came from, who checked it and what was done about it. That is what the seven products have in common.',
    sections: [
      { type: 'catalogue' },
      { type: 'values', h: 'Tropos Core', p: 'The common foundation of all seven products. It is not offered separately. An organisation can begin with one product and add another without a second set of accounts or records.', items: [
        { h: 'Accounts and roles', p: 'One account for each person, with roles granted by each organisation and withdrawn when they are no longer needed.' },
        { h: 'Separation of data', p: 'Each organisation’s records are kept apart in the database itself, whichever product requests them.' },
        { h: 'Source and history', p: 'Readings keep their origin, and changes are recorded with the person who made them.' },
        { h: 'Documented interface', p: 'Every product uses the same published programming interface.' },
      ] },
      { type: 'closing', h: 'Not sure which product applies?', p: 'Describe what you operate and what you need to know. We will tell you which parts of Tropos are relevant, and which are not ready.', actions: [['mail', 'commercial', 'Discuss your requirements'], ['demo', '', 'Explore the demonstration']] },
    ],
  },
  {
    slug: 'energy', nav: 'Energy', product: true, seo: 'Tropos Energy: solar performance monitoring and asset management', summary: 'Solar and battery asset management alongside manufacturer portals: performance assessment, data completeness, maintenance history and reviewed reports.',
    title: 'Tropos Energy', strap: 'Find out whether your solar installation is performing as it should.',
    lede: 'For owners, asset managers and engineers who answer for solar and battery installations, from a commercial rooftop to a utility-scale plant.',
    heroScreen: 'energyPortfolio',
    sections: [
      { type: 'feature', h: 'Alongside the manufacturer’s portal', screen: 'energyOverview', p: [
        'Inverter portals are the right place to see live equipment status. They are less helpful when an owner has three brands on five roofs, or when a lender asks for twelve months of performance on one page.',
        'Tropos Energy brings those records into a single portfolio and assesses each site on the same basis. Every indicator states whether it is measured, reported by a file or portal, calculated, estimated or simulated.',
      ] },
      { type: 'cap', h: 'What an owner or engineer can see', items: [
        { h: 'Whether the site is delivering', p: 'Output for the day, month and year is compared with a reference yield for the site. Where irradiance has been measured, the performance ratio takes the available sunlight into account.' },
        { h: 'How far the figure can be trusted', p: 'The share of expected readings received stands beside the result. A day without data is never counted as a day without generation.' },
        { h: 'What is still under warranty', p: 'Serial numbers, documents, inspections and warranty dates for each device, to be checked before a replacement is paid for.' },
        { h: 'What is overdue', p: 'Open alarms, repairs and preventive work for every site on one page, with the person responsible.' },
        { h: 'When a new plant is ready', p: 'A commissioning checklist and acceptance by a second person before a facility is treated as operating.' },
        { h: 'What the client was told', p: 'Every issued report is preserved as it was sent. A correction becomes a new revision beside it.' },
      ] },
      { type: 'walk', h: 'From a low figure to a documented repair', p: 'A performance figure tells an engineer that something deserves attention, not what is wrong. Select a stage to see how the question is settled, and by whom.' },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Performance assessment, maintenance, commissioning, documents and reviewed reports'],
        ['live', 'Import of historical and current readings from CSV files, validated before use'],
        ['verify', 'Files exported from real monitoring platforms. Each platform’s format has to be tested once before a pilot'],
        ['verify', 'Direct read-only connections to Huawei FusionSolar and SolarEdge, which still require a customer account for testing'],
        ['planned', 'A reference yield adjusted for measured weather, and Tropos Edge readings in performance figures'],
        ['planned', 'Connections to further inverter brands, forecasting and anomaly detection'],
      ] },
      { type: 'text', h: 'Monitoring only', p: ['Tropos Energy reads data and has no function for sending commands to inverters or batteries. Its calculations support an engineer’s judgement and do not replace an inspection.'] },
      { type: 'related', h: 'Works with', items: [['field', 'Plan a service visit from the work order and receive a verified record.'], ['edge', 'See readings from site equipment beside the equipment record. In laboratory testing.'], ['intelligence', 'Ask for an explanation of a site’s results.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'field', nav: 'Field', product: true, seo: 'Tropos Field: service visits for solar maintenance teams', summary: 'Field service management for renewable energy: customer authorisation, technician assignment, offline site records, evidence and supervisor review.',
    title: 'Tropos Field', strap: 'A dependable record of every service visit.',
    lede: 'When an inverter fails for the second time, the engineer needs to know what was done the first time. Tropos Field keeps who went, what they found and measured, and who checked the record.',
    heroScreen: 'field',
    sections: [
      { type: 'steps', h: 'A service visit from start to finish', items: [
        { h: 'Customer authorisation', p: 'The customer approves the service company for named installations, activities and dates, and may withdraw the approval at any time.' },
        { h: 'Technician assignment', p: 'The visit is planned from an open work order. The technician receives the instructions and equipment details before travelling.' },
        { h: 'Work on site', p: 'Observations, measurements and photographs are recorded as the work proceeds.' },
        { h: 'Supervisor review', p: 'A supervisor who was not on the visit verifies the record, or returns it with a request for correction.' },
      ] },
      { type: 'cap', h: 'What the technician records', items: [
        { h: 'Observations', p: 'Condition, defect type and severity, linked to the item of equipment.' },
        { h: 'Measurements', p: 'Value, unit and instrument, with the instrument’s calibration record available to the reviewer.' },
        { h: 'Photographic evidence', p: 'Images are checked for malicious content on arrival, and the location stored in the file is removed.' },
        { h: 'Work done', p: 'The technician’s note of what was done and what remains. Parts and materials are not yet itemised.' },
      ] },
      { type: 'feature', h: 'Working without a connection', screen: 'fieldRecord', p: [
        'Many installations are on roofs, in plant rooms or on another island. A technician can download the visit before leaving and complete the record with no signal. It is sent when the phone is online and the application is open again.',
        'The application shows what is still waiting. Until it has been sent, the work exists only on that phone. If the device is lost or damaged first, the unsent work is lost with it.',
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Visit planning, offline recording, evidence, time records, instrument register and supervisor review'],
        ['live', 'Conflicting changes held for a person to resolve, so that one record does not silently replace another'],
        ['verify', 'Use by technicians on their own phones. A field trial has not yet taken place, and the inspection forms are drafts awaiting engineering approval'],
        ['planned', 'Applications for the iOS and Android stores'],
      ] },
      { type: 'text', h: 'For service companies', p: ['A maintenance company works in Tropos Field under its client’s authorisation, limited to the installations, activities and dates agreed. The finished record is kept with the client’s installation, where the next technician will find it.', 'Tropos Field does not track location, score productivity or calculate pay. Verification means that a supervisor has checked the record. It is not commissioning acceptance or an engineer’s certificate.'] },
      { type: 'related', h: 'Works with', items: [['energy', 'The alarm, the work order and the customer report.'], ['edge', 'Readings taken before and after the work.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'edge', nav: 'Edge', product: true, seo: 'Tropos Edge: read-only data collection from energy equipment', summary: 'Gateway software that reads meters and inverters on site, holds readings during an internet outage and reports data loss. Read-only, in laboratory testing.',
    title: 'Tropos Edge', strap: 'Site readings that survive an interrupted connection.',
    lede: 'When the internet fails at a site, monitoring can fail with it, and the day becomes a gap in the record. Tropos Edge is gateway software that goes on reading the equipment and forwards what it kept.',
    heroScreen: 'edge',
    sections: [
      { type: 'steps', h: 'An afternoon without a connection', items: [
        { h: 'The line goes down', p: 'The gateway carries on reading the equipment on site and stores each reading with its time.' },
        { h: 'Tropos Energy raises an alert', p: 'The gateway has stopped reporting. That is shown as a loss of contact, separately from the state of the equipment.' },
        { h: 'The connection returns', p: 'The stored readings are sent and matched against what has already arrived, so that none is counted twice.' },
        { h: 'What was lost is stated', p: 'If the outage outlasts the gateway’s storage, it reports how many readings are missing. They are not estimated.' },
      ] },
      { type: 'cap', h: 'When it is not the connection', p: 'An engineer has to know whether to call the internet provider or visit the inverter. Tropos Edge reports each condition separately.', items: [
        { h: 'Equipment not responding', p: 'The gateway is online but a meter or inverter has stopped answering. The affected device is identified.' },
        { h: 'Gateway without power', p: 'Nothing can be read during this period. It remains a gap in the record.' },
        { h: 'Storage full or damaged', p: 'If storage fills, the gateway reports how many readings were lost. If it is damaged, it reports a loss of unknown size.' },
      ] },
      { type: 'text', h: 'Read-only by design', p: ['Tropos Edge uses only the read functions of the equipment’s communication protocol. It cannot change a setting, switch a device or adjust a battery, and Tropos Energy has no function to request it.'] },
      { type: 'items', h: 'Current position', items: [
        ['lab', 'Reading equipment over Modbus TCP, storage during an outage, delivery after reconnection and reporting of losses, all with an equipment simulator'],
        ['live', 'Gateway status, approval and withdrawal of a gateway, and an alert when its reports stop'],
        ['verify', 'Compatibility with real meters, inverters and gateway computers. No physical equipment has been connected so far'],
        ['planned', 'Laboratory tests with selected equipment, followed by profiles for named models'],
      ] },
      { type: 'text', h: 'Technical notes', p: [
        'Tropos does not make or sell gateway hardware. The software is intended for a suitable small industrial computer, to be selected after laboratory testing.',
        'Each gateway holds its own signing key and is approved by a person, who compares a fingerprint before any reading is accepted. The private key is stored on the gateway, so physical access to that computer has to be controlled. A gateway’s approval can be withdrawn immediately.',
      ] },
      { type: 'related', h: 'Works with', items: [['energy', 'Readings appear beside the registered equipment, with their source and age. They do not yet feed performance figures or reports.'], ['field', 'A technician can compare readings from before and after the work.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'operations', nav: 'Operations', product: true, seo: 'Tropos Operations: EV charging and fleet management', summary: 'EV charging management for operators, site hosts and fleets: charger availability, session investigation, tariffs, disputes, reconciliation and fleet costs.',
    title: 'Tropos Operations', strap: 'Keep chargers available and every session accounted for.',
    lede: 'See which chargers are out of service, settle a disputed session from its full record, and know which vehicles are ready for tomorrow.',
    heroScreen: 'operations',
    sections: [
      { type: 'steps', h: 'Getting a fleet ready for the morning', items: [
        { h: 'The next departure', p: 'Each vehicle has a driver and a departure time. Where it shares its battery level, one without enough charge stands out. The connection to vehicles has so far been simulated.' },
        { h: 'A plan for the night', p: 'Tropos Operations suggests which vehicles to charge and when. The fleet manager accepts the plan or changes it, and staff carry it out.' },
        { h: 'The cost, where it belongs', p: 'Charging is allocated to the vehicle or the driver, so that it reaches the right account.' },
      ] },
      { type: 'cap', h: 'Running a charging network', items: [
        { h: 'Charger availability', p: 'Faults and chargers that have stopped communicating are listed in order of urgency, with the affected site.' },
        { h: 'Session investigation', p: 'When a driver says that a session ended early, the operator can review its timeline, energy, price and messages from the charger.' },
        { h: 'Tariff history', p: 'A tariff can be changed without altering past sessions. Each session keeps the price at which it began.' },
        { h: 'Refunds and disputes', p: 'Each decision is recorded with the person who made it and the reason.' },
        { h: 'Reconciliation', p: 'Charging transactions are compared with payment records, and differences are presented for review.' },
        { h: 'Site hosts', p: 'A hotel or an employer can offer charging to guests, tenants or staff and see what each site delivers.' },
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Network overview, tariffs, sessions, disputes, reconciliation, support cases and fleet management, tested with simulated chargers and payments'],
        ['live', 'Advisory charging plans for fleets, which staff accept and carry out themselves'],
        ['verify', 'Physical chargers connected through OCPP, card payments and vehicle telematics. None of these is connected at present'],
      ] },
      { type: 'text', h: 'Payments', p: ['No payment provider is connected and no real payment has been processed. Before that changes, the financial records will need to be examined by an accountant and tested with the provider.'] },
      { type: 'related', h: 'Works with', items: [['driver', 'The motorist sees the same session, price and receipt.'], ['energy', 'Solar generation and charging at the same property.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'driver', nav: 'Driver', product: true, seo: 'Tropos Driver: find, use and pay for EV charging', summary: 'An EV charging application for motorists: compatible connectors, current charger status, prices, session progress, receipts and charging history.',
    title: 'Tropos Driver', strap: 'Find a charger that suits your car, and know the price before you plug in.',
    lede: 'On an island there may be only a handful of chargers within reach. A driver needs to know that the one ahead fits the car, is working, and what it will cost.',
    heroScreen: 'driver',
    sections: [
      { type: 'cap', h: 'Before, during and after a charge', items: [
        { h: 'Compatible chargers', p: 'Tropos Driver shows which connectors fit your vehicle and how many are available now.' },
        { h: 'Recent status', p: 'Each charger shows when it last reported. If it has been silent for too long, it is no longer listed as available.' },
        { h: 'The price first', p: 'The tariff appears before charging starts, and applies to the whole session.' },
        { h: 'Session progress', p: 'Follow energy, time and cost while you are elsewhere. If the connection drops, the application says what it can and cannot confirm.' },
        { h: 'Receipts and history', p: 'Receipts, monthly spending and past sessions are kept together, with a log for charging at home.' },
        { h: 'Your information', p: 'You decide what your vehicle shares, and can withdraw that permission.' },
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Charger search, charging sessions, receipts, history and vehicle settings in the web application'],
        ['verify', 'Real chargers and payments. Both are simulated at present'],
        ['planned', 'Publication in the iOS and Android stores. Tropos Driver is not available for download'],
      ] },
      { type: 'related', h: 'Works with', items: [['operations', 'The operator sees the same session and can respond when something goes wrong.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'transition', nav: 'Transition', product: true, seo: 'Tropos Transition: national energy statistics and indicators', summary: 'National energy reporting for ministries, regulators, utilities and statistics offices: indicators, methodologies, review, NDC tracking and comparison.',
    title: 'Tropos Transition', strap: 'National energy indicators with their evidence attached.',
    lede: 'When a national figure is questioned, the institution has to show its data, method, coverage and approval. Tropos Transition keeps these with every indicator, for ministries, regulators, utilities and statistics offices.',
    heroScreen: 'transition',
    sections: [
      { type: 'text', h: 'Why similar figures may not be comparable', p: [
        'Suppose two countries each report that a quarter of their electricity is renewable. In the first, the figure covers generation fed into the utility’s grid. In the second, it also includes solar energy used behind the customer’s meter. Both figures may be correct, yet a comparison would be misleading.',
        'Differences of this kind arise in reporting periods, in the treatment of imports and storage, and in the share of installations that report at all. Tropos Transition records these boundaries with each indicator and identifies comparisons that they do not support.',
      ] },
      { type: 'feature', h: 'Regional comparison', screen: 'transitionRegional', p: [
        'The demonstration presents Grenada, Barbados, Saint Lucia and Jamaica. Two, three or four countries that have agreed to share their data can be placed side by side.',
        'All country figures in the demonstration are fictional. They were created to show how the application behaves and say nothing about actual conditions in these countries. Where published public statistics are shown, they are kept separate and carry their source and licence.',
      ] },
      { type: 'cap', h: 'What it supports', items: [
        { h: 'Data submission and validation', p: 'Generation, capacity, fuel and vehicle data entered or imported by period, with checks for completeness and consistency.' },
        { h: 'Methodology', p: 'Each indicator is linked to a documented method, its version, its coverage and a statement of uncertainty.' },
        { h: 'Review and approval', p: 'Submission, review and authorised publication are carried out by different people.' },
        { h: 'Reporting periods', p: 'Calendar years or an institution’s own fiscal year, with the history of retired power systems preserved.' },
        { h: 'NDC tracking', p: 'Progress towards national energy targets, using the same approved indicators.' },
        { h: 'Published releases', p: 'A published release is not altered. A correction appears as a new release, and both remain available.' },
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Submission, review, publication, NDC tracking and regional comparison, tested with sample data'],
        ['live', 'Licensed public statistics with attribution, kept apart from submitted data'],
        ['verify', 'Methodologies, which are drafts and require review by the institution that would use them'],
        ['planned', 'Pilots with institutions under a formal agreement'],
      ] },
      { type: 'text', h: 'Role of the institution', p: ['Tropos Transition is a working tool and not a source of official statistics. Authority over the figures remains with the institution that publishes them. No institution has adopted the platform or supplied data to it, and commercial data would be shared only with consent and disclosure controls.'] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'intelligence', nav: 'Intelligence', product: true, seo: 'Tropos Intelligence: explaining solar performance results', summary: 'Explanations of solar performance results that refer to the figures used, identify missing information and leave conclusions to engineering judgement.',
    title: 'Tropos Intelligence', strap: '“How did this site perform over the last 30 days?”',
    lede: 'Tropos Intelligence answers in plain language and shows the figure behind each statement, so that an owner can follow it and an engineer can check it.',
    heroScreen: 'intelligence',
    sections: [
      { type: 'cap', h: 'What an answer contains', items: [
        { h: 'Supporting figures', p: 'Every statement refers to a figure that Tropos has already calculated, with its period and source.' },
        { h: 'Missing information', p: 'If irradiance was not measured or a week of readings is absent, the answer says so.' },
        { h: 'Possible causes', p: 'Explanations that the data cannot confirm are marked as unconfirmed.' },
        { h: 'Suggested checks', p: 'Points an engineer may wish to examine during the next visit.' },
      ] },
      { type: 'text', h: 'The limits of an explanation', p: [
        'Calculated performance figures can show that output fell on a certain day. They cannot show that a connector has corroded or that a tree has grown. Establishing a physical cause remains the work of an engineer with access to the site.',
        'The language model is designed to select from statements prepared by Tropos. It does not write figures of its own, and an answer that does not match its evidence is rejected. It cannot operate equipment, approve a payment or change a record.',
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Explanations of site results with their evidence, usage budgets and a control that disables the assistant'],
        ['verify', 'External AI services, which are disabled. The demonstration uses a controlled test model that runs within Tropos'],
        ['planned', 'Forecasting and anomaly detection, once sufficient operating data is available to assess them'],
      ] },
      { type: 'related', h: 'Works with', items: [['energy', 'Questions are asked on the performance page of a facility.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'solutions', nav: 'Solutions', seo: 'Energy solutions for owners, operators and institutions', summary: 'How Tropos supports solar owners, hotels, developers, maintenance companies, EV charging operators, fleets, utilities and energy ministries.',
    title: 'Solutions by sector', eyebrow: 'Who Tropos is for',
    lede: 'Start with the problem you are trying to solve. Each section shows where Tropos can help and what you can look at today.',
    sections: [{ type: 'segments' }, { type: 'closing', h: 'Discuss your requirements', p: 'Tell us what you operate, how it is monitored today and what you would like to improve.', actions: [['mail', 'commercial', 'Send an enquiry'], ['demo', '', 'Explore the demonstration']] }],
  },
  {
    slug: 'about', nav: 'About', seo: 'About REAP and Tropos Systems: Caribbean energy technology', summary: 'Tropos is developed by Renewable Energy Asset Performance Ltd. (REAP), a renewable energy engineering company in Grenada, from practical requirements.',
    title: 'Engineering behind the software', eyebrow: 'About REAP and Tropos',
    lede: 'Renewable Energy Asset Performance Ltd. (REAP) is an engineering company in Grenada. Tropos Systems is the platform it is developing to look after energy and mobility infrastructure across the Caribbean.',
    sections: [
      { type: 'text', h: 'Where Tropos began', p: [
        'Managing renewable energy installations often means consulting one portal for each inverter brand, a spreadsheet for the equipment, a folder of maintenance reports and the memory of whoever last visited the site. Even a simple question about performance then requires a good deal of preparation.',
        'Tropos brings those records together, so that the engineer’s time goes into assessment and the owner receives an answer that can be checked. The same need appeared in other places: in a charging session that nobody could reconstruct, and in a national figure whose method had been forgotten.',
      ] },
      { type: 'cap', h: 'Shaped by Caribbean operating conditions', items: [
        { h: 'Small electricity systems', p: 'On a small grid, one large solar plant or a passing bank of cloud can noticeably change the balance of supply. Performance has to be assessed in that context.' },
        { h: 'Many small installations', p: 'Generation is spread across hotels, shops, schools and homes, often with equipment from different manufacturers.' },
        { h: 'Travel between sites and islands', p: 'A return visit may need a ferry or a flight. Technicians benefit from knowing the equipment, the history and the likely parts before they leave.' },
        { h: 'Interrupted connections', p: 'Field records and site readings have to continue when the internet does not.' },
        { h: 'Limited specialist capacity', p: 'A small number of engineers may look after a wide area. Good records allow their knowledge to be shared.' },
        { h: 'National reporting', p: 'Institutions must report progress on energy targets, frequently from data held by many separate organisations.' },
      ] },
      { type: 'relation', h: 'REAP and Tropos', items: [
        { h: 'REAP', sub: 'The company', p: 'Renewable Energy Asset Performance Ltd. directs the development of Tropos. Its engineers will review the calculation methods before the first report is issued to a customer. In the pilots they will also review each assessment and discuss the findings with the owner.' },
        { h: 'Tropos Systems', sub: 'The platform', p: 'A family of seven products. Each organisation has its own account and controls access to its records. REAP’s staff may use a customer’s data only where the customer has granted a role or approved support for a limited period. As operator of the platform, REAP will also maintain the systems on which the data is stored, under an agreement with each customer.' },
      ] },
      { type: 'text', h: 'Current stage', p: [
        'Tropos is preparing for its first pilots. The applications have been developed and tested with sample data. They have not yet been used by customers or examined by an independent security company.',
        'The initial focus is solar performance and field service in Grenada. Electric mobility and institutional reporting will follow as suitable partners and agreements are in place.',
      ] },
      { type: 'architecture', h: 'How the platform fits together' },
      { type: 'closing', h: 'Speak with REAP', p: 'We welcome questions about the company and its work, media enquiries, and discussions with prospective partners.', actions: [['mail', 'general', 'Contact REAP'], ['page', 'partners', 'For partners and investors']] },
    ],
  },
  {
    slug: 'pilot', nav: 'Pilots', seo: 'Solar monitoring pilot programme in Grenada', summary: 'Register interest in the first Tropos Energy and Tropos Field pilots: a 14-day solar performance comparison reviewed by REAP engineers in Grenada.',
    title: 'See how your solar site is performing', eyebrow: 'Pilot programme',
    lede: 'REAP is preparing its first pilots with owners of commercial solar installations in Grenada. For fourteen days Tropos runs beside the monitoring you already have, and a REAP engineer goes through the result with you.',
    heroMail: ['pilot', 'Express interest in a pilot'],
    sections: [
      { type: 'cap', h: 'What you would receive', items: [
        { h: 'A comparison', p: 'What your site generated over the fourteen days, beside a reference yield for the site. The reference is not adjusted for the weather of those days, and the engineer will explain what that means for the result.' },
        { h: 'An account of the data', p: 'Where readings are missing or two sources disagree, and how far that limits the result.' },
        { h: 'Matters worth a visit', p: 'Findings that justify an inspection, and those that do not. The figures alone do not establish a physical cause.' },
        { h: 'A conversation', p: 'Time with the engineer who reviewed the record, and no obligation to continue.' },
      ] },
      { type: 'steps', h: 'What participation would involve', items: [
        { h: 'Agree the scope', p: 'The installation, the period, the use of the data and the measures of success are set out in writing before anything begins.' },
        { h: 'Provide generation data', p: 'You need an operating installation and a monitoring platform that can export CSV files. Formats differ, so we test a sample file from your platform before the fourteen days begin. No equipment is connected and no portal password is required.' },
        { h: 'Compare fourteen days', p: 'Tropos runs alongside the existing monitoring for fourteen days. Differences between the two are examined and explained.' },
        { h: 'Review the results', p: 'A REAP engineer goes through the findings with you, including gaps in the data and any matters that warrant a site visit.' },
        { h: 'Decide what follows', p: 'You decide whether monitoring should continue, and what happens to your data.' },
      ] },
      { type: 'cap', h: 'Other evaluations in preparation', items: [
        { h: 'Field service', p: 'Service visits recorded in Tropos Field by REAP technicians, beginning with practice work orders.', mail: ['pilotField', 'Express interest in Tropos Field'] },
        { h: 'Institutional reporting', p: 'A defined set of energy data prepared in Tropos Transition, under a written agreement with the institution.', mail: ['pilotInstitution', 'Discuss an institutional pilot'] },
        { h: 'Charging and site equipment', p: 'Controlled tests with a charger and with metering equipment are planned before either is offered for a pilot.' },
      ] },
      { type: 'text', h: 'When you write to us', p: [
        'Your name, organisation, general location, approximate installed capacity, existing monitoring platform and requirements are useful, if you know them and are happy to share them.',
        'Please do not send passwords, monitoring credentials, customer files or detailed performance exports at this stage. An expression of interest does not guarantee selection and does not create a service agreement. The pilot has not yet started, and participation will be agreed individually.',
      ] },
      { type: 'closing', h: 'Express interest in a pilot', p: 'We would like to hear about your installation and what you hope to learn from it.', actions: [['mail', 'pilotSolar', 'Write to us about a pilot'], ['demo', 'energy/?journey=report', 'Open a sample report']] },
    ],
  },
  {
    // Public, and written to stay so: no projection, valuation, price, cost, market size, customer or term. REAP is not announcing a fundraising;
    // the notice at the end says it. What else exists is given on request (docs/118).
    slug: 'partners', nav: 'Partners & investors', seo: 'Partners and investors: Caribbean energy technology', summary: 'The need behind Tropos Systems, the proposed commercial model, what has been tested, what is still to be proved, and how to begin a discussion with REAP.',
    title: 'Partners and investors', eyebrow: 'Working with REAP', heroArt: 'ecosystem',
    lede: 'Power plants now stand on hotel roofs and beside cold stores, and belong to businesses whose trade is something else. REAP is developing the engineering service and the software to look after them, beginning in Grenada.',
    heroPage: [['mail', 'investor', 'Request a discussion'], ['hash', 'information', 'Further information']],
    sections: [
      { type: 'text', h: 'The opportunity', p: [
        'A supermarket that installs solar becomes the owner of a small power plant. A property that installs chargers takes on tariffs, receipts and complaints. A ministry that sets a renewable target has to show, year after year, how far the country has come. Each has taken on a responsibility that lasts for decades, often without specialist staff or a complete record.',
        'Tropos brings the records into one system, and REAP adds the engineering judgement. That can begin as a service for a few solar sites and extend, on the same software, to portfolios, charging networks and public institutions.',
      ] },
      { type: 'cap', tinted: true, h: 'The problems behind it', items: [
        { h: 'Shortfalls that go unseen', p: 'An owner with three brands of inverter has three separate portals. Lost generation is found only when output is compared with expectation.' },
        { h: 'Repairs without a record', p: 'When maintenance is kept apart from performance, nobody can say whether a repair restored the output.' },
        { h: 'Sessions that cannot be explained', p: 'Charging disputes cost time and goodwill when tariff, session and payment are held in different places.' },
        { h: 'Figures that do not compare', p: 'National indicators rest on different methods and boundaries, and conclusions are drawn from them regardless.' },
      ] },
      { type: 'text', h: 'Why begin in the Caribbean', p: [
        'The region concentrates the difficulty. Electricity systems are small, equipment comes from many manufacturers, a replacement part or a specialist may be a flight away, and salt air and storms are hard on everything outdoors. REAP expects the same approach to be useful elsewhere, and the pilots will help to show whether it is.',
        'Owners, engineers, utilities and ministries work close to one another, so a pilot can be followed at first hand and corrected quickly. Each territory has its own tariffs, taxes and rules, and Tropos treats them as separate from the start.',
      ] },
      { type: 'sequence', h: 'A service first, on a platform that can grow', p: 'The products will be offered in turn. Each step depends on what the previous one has shown.', items: [
        { h: 'Solar performance and field service', p: 'Proposed for the first pilots in Grenada: REAP engineers assess commercial solar sites with Tropos Energy and document their visits in Tropos Field.', products: ['energy', 'field'], stage: 'pilot' },
        { h: 'Data direct from the site', p: 'Tropos Edge moves from the simulator to selected meters and inverters, and Tropos Intelligence explains the results.', products: ['edge', 'intelligence'], stage: 'lab' },
        { h: 'Charging and fleets', p: 'Operators, hosts and motorists, once physical chargers and a payment provider have been connected and tested.', products: ['operations', 'driver'], stage: 'dev' },
        { h: 'Institutional reporting', p: 'National indicators with an institution that has reviewed the methods and signed an agreement.', products: ['transition'], stage: 'dev' },
      ] },
      { type: 'table', h: 'Proposed commercial model', p: 'These are proposals to be tested in the first pilots. None of them is on sale yet.', head: ['Offer', 'Intended for', 'Proposed basis', 'Depends on'], rows: [
        ['Engineering-supported performance service', 'Owners of commercial solar installations', 'Fee for the assessment and for later reviews', 'The first pilots in Grenada'],
        ['Monitoring and reporting', 'Hotels, commercial properties, asset owners', 'Recurring, for each site', 'Direct portal connections, tested with customer accounts'],
        ['Portfolio management software', 'Developers, asset managers, maintenance companies', 'Subscription', 'Several operating sites in regular use'],
        ['Charging-network and fleet software', 'Charging operators, site hosts, fleet managers', 'Subscription', 'Physical chargers and payments in service'],
        ['Institutional licence', 'Ministries, utilities, regulators', 'Licence under a formal agreement', 'A pilot with an institution, using methods it has reviewed'],
        ['Implementation and support', 'All of the above', 'By agreement', 'A support team and agreed service levels'],
      ] },
      { type: 'relation', h: 'The role of REAP', items: [
        { h: 'Engineering direction', sub: 'Methods and responsibility', p: 'REAP directs the development. Its engineers will review the calculation methods before the first report is issued to a customer.' },
        { h: 'First service provider', sub: 'Planned first use', p: 'REAP will be the first to work with the platform. Customers remain free to authorise another service company for their installations.' },
        { h: 'Operator of the platform', sub: 'Separate from customers’ data', p: 'The software opens a customer’s records to REAP’s staff only through a role the customer has granted or support approved for a limited period. Who sees what is agreed before a pilot starts.' },
      ] },
      { type: 'columns', h: 'Where development stands', p: 'Tropos has been tested by its developers with sample data. No customer has used it and no independent company has examined it.', items: [
        { h: 'Built and tested', list: ['Seven products on one shared platform, tested with sample data and simulated equipment', 'Performance calculations compared with cases worked by hand', 'Reports and national releases approved by different people', 'A public demonstration, open to anyone'] },
        { h: 'Still to be proved', list: ['Results from operating installations', 'Meters, inverters and chargers on site', 'Use by technicians, operators and institutions in their daily work', 'What customers are prepared to pay for'] },
        { h: 'The next evidence', list: ['Fourteen-day comparisons at commercial solar sites', 'An engineer’s review of the calculation methods', 'An independent security assessment', 'Tests with selected equipment'] },
      ] },
      { type: 'text', h: 'Beyond Grenada', p: [
        'Expansion would follow the pilots, one territory at a time, with a local partner and verified tariffs, taxes and rules. The conditions that shaped Tropos are shared by other island states and by many places where assets are small, scattered and hard to visit.',
        'A further direction is the monitoring of programmes. Counting installed systems is simple; a funder also has to show what each one has delivered since. Tropos Transition works today with national indicators; extending its approach to method, evidence and separate approval to programme-level monitoring and verification is a development objective. It has not been built, and no institution has approved it.',
      ] },
      { type: 'collaborate', h: 'Ways to work together', items: [
        { h: 'Utilities and public institutions', p: 'Define one reporting or monitoring need and examine it with sample data before any of your own is shared.', route: 'partnerInstitution', label: 'Discuss institutional collaboration' },
        { h: 'Energy and charging companies', p: 'Bring an operating site, a service team or a charging location to an evaluation with a written scope.', route: 'partnerBusiness', label: 'Discuss a commercial partnership' },
        { h: 'Technology and research', p: 'Test equipment or a documented interface together, or examine a method with REAP’s engineers.', route: 'partnerTechnology', label: 'Discuss technology and research' },
        { h: 'Finance and investment', p: 'Learn how the pilots will be judged, what they are expected to answer and how the company intends to develop.', route: 'investor', label: 'Request a discussion' },
      ] },
      { type: 'information', h: 'Further information', p: 'This website says what can be said to everyone. More detailed material is shared individually, after a conversation about its purpose, and may require a confidentiality agreement.',
        open: ['What each product does and how far it has come', 'The proposed commercial model', 'The interactive demonstration', 'The terms on which a pilot would take place'],
        request: ['Company profile and product capability statement', 'Technology overview and development roadmap', 'Pilot framework and its measures of success', 'Business information, for parties REAP has approved'],
        note: 'Some of this material is still being prepared, and REAP will say which. There is no public registration and no shared password. Please do not send confidential documents with your request.', route: 'information', label: 'Request further information' },
      { type: 'notice', h: 'About this page', p: 'This page is general information about a company and its development plans. It is not an offer of securities, an invitation to invest or financial advice, and REAP is not announcing a fundraising. Statements about future products, services and territories describe intentions, which may change.' },
    ],
  },
  {
    slug: 'contact', nav: 'Contact', seo: 'Contact Tropos Systems and REAP in Grenada', summary: 'Contact Tropos Systems by REAP about solar performance, EV charging, energy reporting, pilot participation or an institutional partnership.',
    title: 'Get in touch', eyebrow: 'Grenada, Caribbean',
    lede: 'Tell us what you own, operate or oversee, and what you would like to know about it. We welcome the opportunity to discuss your requirements.',
    sections: [
      { type: 'contact', h: 'Choose the right contact', items: [
        { icon: 'enquiry', h: 'Product and technical enquiries', p: 'Discuss your energy assets, monitoring requirements or interest in a Tropos product.', route: 'commercial', label: 'Send an enquiry' },
        { icon: 'info', h: 'General information', p: 'For information about Tropos Systems and REAP, media enquiries and general correspondence.', route: 'general', label: 'Contact us' },
        { icon: 'pilot', h: 'Pilot programme', p: 'Express interest in evaluating Tropos with your organisation or solar installation.', route: 'pilot', label: 'Express your interest' },
        { icon: 'partner', h: 'Partners and investors', p: 'Institutional collaboration, technology integration, research, commercial partnership and investor enquiries.', route: 'partnerBusiness', label: 'Discuss a partnership' },
      ], after: 'Each link opens your own email program. If you do not use one on this device, select an address to copy it.' },
      { type: 'partners' },
      { type: 'closing', h: 'See Tropos before you write', p: 'Tropos Energy can be tried in the browser with fictional facilities. No account is needed.', actions: [['demo', '', 'Explore the demonstration'], ['mail', 'demonstration', 'Request a guided demonstration']], signin: true },
    ],
  },
  {
    // Linked from the footer. Accurate for this static site, the public demonstration and voluntary email only; the products have their own drafts
    // (packages/shared/src/privacy-notice.ts). The owner decided on 24 December 2026 to publish without a review by counsel (OA-15); the page says
    // so. When the host changes, this page changes first.
    slug: 'privacy', nav: 'Privacy', footer: true, seo: 'Privacy: this website, the demonstration and email', summary: 'How this website, the Tropos demonstration and email correspondence with REAP handle personal information. No cookies, forms or tracking.', title: 'Privacy',
    lede: 'How personal information is handled on this website, in the public demonstration and when you write to us.',
    sections: [
      { type: 'text', h: 'This website', p: [
        'The pages REAP publishes contain no cookies, scripts, forms or visitor statistics, and load nothing from other websites. Our hosting provider, Netlify, adds a small script for a badge of its own to the pages it delivers. The security policy of this website instructs your browser not to run it.',
        'It is hosted for REAP by Netlify, a company in the United States. Like any web host, Netlify receives the internet address (IP address) of the device requesting a page and the time of the request, and keeps them in its logs for a limited period. Netlify’s own privacy statement describes this. REAP does not use these logs to identify visitors.',
      ] },
      { type: 'text', h: 'The public demonstration', p: [
        'The public demonstration contains fictional organisations and sample data. It requires no account, and nothing you select or type in it is sent to REAP. Your place in a guided tour is remembered by your browser until you close the tab. The demonstration is hosted by Cloudflare, a company in the United States, which receives the same technical information as any web host.',
      ] },
      { type: 'text', h: 'Email correspondence', mail: 'privacy', p: [
        'If you choose to write to us, REAP receives your email address and whatever you include in your message. We use it to respond to you and to discuss relevant services, a pilot, possible collaboration or a request for further information.',
        'The four published addresses separate product enquiries, general information, pilots and partnerships. Please do not send passwords, customer records or other sensitive information by email.',
        'For questions about your correspondence, or to ask us to correct or delete it, write to:',
      ] },
      { type: 'text', h: 'The Tropos applications', p: [
        'The Tropos applications are separate from this website and are not yet in service with customers. When they are, they will process personal information such as names, work records and charging sessions, under privacy notices of their own. Those notices are being prepared and will require legal review.',
        'This statement was last revised by REAP on 28 December 2026. It has not been reviewed by a lawyer.',
      ] },
    ],
  },
  {
    // Served by the host for any unknown address (status 404), at any depth: its links are absolute (build.mjs).
    slug: '404', nav: 'Not found', footer: true, hidden: true, title: 'Page not found',
    lede: 'The address may have been mistyped, or the page may have moved.',
    sections: [{ type: 'lost', h: 'You may be looking for' }],
  },
];

/** The second part of the Contact page. */
export const PARTNERS = { h: 'Institutional and technical partnerships', p: 'REAP welcomes discussions with Caribbean and international organisations interested in energy performance monitoring, electric mobility, institutional reporting and digital tools for the energy transition.', items: [
  { h: 'Institutions', p: 'Ministries, energy agencies, regulators, utilities, regional organisations, research institutions and development partners.', route: 'partnerInstitution', label: 'Discuss institutional collaboration' },
  { h: 'Technology', p: 'Equipment manufacturers and software providers interested in tested, documented integration.', route: 'partnerTechnology', label: 'Discuss technology integration' },
  { h: 'Business', p: 'Project developers, energy and charging companies, and implementation partners.', route: 'partnerBusiness', label: 'Discuss a commercial partnership' },
] };
