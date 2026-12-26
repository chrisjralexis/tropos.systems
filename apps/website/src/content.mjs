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
  planned: { label: 'Planned', note: 'Not yet developed.' },
};
/** How far a product has come, in one label. "Available" is not among them: nothing is in service with a customer. */
export const STAGE = {
  pilot: { label: 'Pilot preparation', note: 'Developed and tested with sample data. The first evaluation with an operating installation is being prepared.' },
  lab: { label: 'Laboratory testing', note: 'Tested with an equipment simulator. Compatibility with physical equipment has not yet been demonstrated.' },
  dev: { label: 'In development', note: 'The application works with sample data and has not yet been used by customers.' },
};

export const SITE = {
  name: 'Tropos Systems',
  tagline: 'Energy performance, electric mobility and transition reporting. Developed in Grenada by REAP.',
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
  { id: 'assets', h: 'Renewable energy assets', p: 'Performance assessment, field service and site data for solar and battery installations. The three products share one equipment register.' },
  { id: 'mobility', h: 'Electric mobility', p: 'One charging session, managed by the operator in Tropos Operations and followed by the motorist in Tropos Driver.' },
  { id: 'insight', h: 'Reporting and analysis', p: 'National energy indicators prepared for publication, and explanations of performance results that can be traced to their source.' },
];
export const PRODUCTS = [
  { slug: 'energy', group: 'assets', name: 'Tropos Energy', stage: 'pilot', demo: 'open', kicker: 'Solar and battery asset performance', short: 'Solar and battery performance, maintenance and reviewed reports.', p: 'Assess generation against expectation, manage maintenance and prepare reviewed reports for solar and battery installations.', who: 'Asset owners, asset managers and O&M companies', screen: 'energyPortfolio' },
  { slug: 'field', group: 'assets', name: 'Tropos Field', stage: 'pilot', demo: 'preview', kicker: 'Service visits and evidence', short: 'Service visits recorded on site, with or without a connection.', p: 'Plan service visits and record observations, measurements and photographs on site, with or without a connection.', who: 'Technicians, coordinators and supervisors', screen: 'field' },
  { slug: 'edge', group: 'assets', name: 'Tropos Edge', stage: 'lab', demo: 'preview', kicker: 'Read-only site data', short: 'Read-only data collection from site equipment.', p: 'Gateway software that reads site equipment and holds the readings while the internet connection is down.', who: 'Asset managers and engineers', screen: 'edge' },
  { slug: 'operations', group: 'mobility', name: 'Tropos Operations', stage: 'dev', demo: 'preview', kicker: 'EV charging and fleets', short: 'EV charging sites, sessions, tariffs and fleets.', p: 'Monitor chargers, investigate sessions, manage tariffs and disputes, and allocate fleet charging costs.', who: 'Charging operators, site hosts and fleet managers', screen: 'operations' },
  { slug: 'driver', group: 'mobility', name: 'Tropos Driver', stage: 'dev', demo: 'preview', kicker: 'EV charging for motorists', short: 'Compatible chargers, clear prices and receipts for motorists.', p: 'Find a compatible charger, check its price and status, follow the session and keep the receipt.', who: 'EV drivers', screen: 'driver' },
  { slug: 'transition', group: 'insight', name: 'Tropos Transition', stage: 'dev', demo: 'preview', kicker: 'National energy reporting', short: 'National energy indicators, reviewed and ready for publication.', p: 'Prepare, review and publish energy-transition indicators, with their methodology, coverage and reporting boundary.', who: 'Ministries, regulators, utilities and statistics offices', screen: 'transition' },
  { slug: 'intelligence', group: 'insight', name: 'Tropos Intelligence', stage: 'dev', demo: 'preview', kicker: 'Evidence-based explanations', short: 'Performance results explained, with the evidence beside the answer.', p: 'Ask why a site performed as it did, and see the figures, the gaps and the limits behind the answer.', who: 'Asset managers and owners', screen: 'intelligence' },
];

export const SEGMENTS = [
  { id: 'asset-owners', h: 'Solar asset owners', need: 'You need to know whether the installation is delivering what it should, and to have that answer in writing.',
    offer: ['Generation assessed against an expected yield for the site', 'Gaps in the data reported separately from low output', 'Warranties, equipment records and maintenance history in one place'], products: ['energy', 'intelligence'] },
  { id: 'properties', h: 'Hotels and commercial properties', need: 'Solar generation, electricity demand and guest or staff charging increasingly share one site and one budget.',
    offer: ['Generation and consumption reviewed together', 'Charging tariffs and receipts for guests, tenants and staff', 'Separate access for owners, managers and contractors'], products: ['energy', 'operations'] },
  { id: 'renewable-companies', h: 'Renewable energy developers', need: 'A growing portfolio usually means several inverter brands, several portals and clients who expect consistent reporting.',
    offer: ['One portfolio view across equipment brands', 'Commissioning records and acceptance by a second person', 'Client reports with documented review and approval'], products: ['energy', 'field', 'edge'] },
  { id: 'engineering-om', h: 'Engineering and maintenance companies', need: 'Clients want evidence of what was found, what was done and who accepted the work.',
    offer: ['Work orders linked to the alarms and readings that led to them', 'Site records with measurements, photographs and instrument details', 'Access limited to the installations and activities the client has authorised'], products: ['field', 'energy'] },
  { id: 'charge-operators', h: 'EV charging operators', need: 'Drivers judge a network by whether the charger works and whether the price is right.',
    offer: ['Charger faults and communication failures presented by urgency', 'Tariff history, so that each session keeps the price at which it began', 'Refunds, disputes and reconciliation with a full record'], products: ['operations', 'driver'] },
  { id: 'fleets', h: 'Fleet managers', need: 'Vehicles have to be charged before the next departure, and the cost has to reach the right account.',
    offer: ['Vehicle and driver assignments with charging readiness', 'Charging costs by vehicle and by driver', 'Advisory charging plans for staff to follow'], products: ['operations', 'driver'] },
  { id: 'institutions', h: 'Utilities, regulators and ministries', need: 'National figures have to withstand questions about their source, their coverage and the way they were calculated.',
    offer: ['Data submission, review and publication by separate people', 'Indicators with documented methodology, coverage and uncertainty', 'Regional comparison that identifies differences in reporting boundaries'], products: ['transition'] },
];

/** The interactive example on the home page: who does what, and what it leaves behind. Only `auto` steps happen without a person. */
export const WALK = [
  { h: 'Collect readings', who: 'Asset manager', p: 'Generation records exported from the existing monitoring portal are imported as CSV files. Each file is checked before its readings are accepted.', result: 'Validated readings that keep their source', screen: 'energySite' },
  { h: 'Review performance', who: 'Asset manager or engineer', p: 'Output is compared with the expected yield for the site. Low output and missing data are reported separately.', result: 'Performance indicators and data completeness', screen: 'energyPortfolio' },
  { h: 'Investigate an issue', who: 'Engineer', p: 'The engineer considers the alarm, the equipment and earlier work, and decides whether a visit is justified. A shortfall does not raise a work order by itself.', result: 'A work order, where one is needed', screen: 'energyWork' },
  { h: 'Complete a service visit', who: 'Technician', p: 'Observations, measurements and photographs are recorded in Tropos Field while the technician is on site.', result: 'A dated record of the visit', screen: 'fieldRecord' },
  { h: 'Review the findings', who: 'Supervisor', p: 'Someone who did not carry out the work verifies the record or returns it for correction. Engineering acceptance is a separate decision.', result: 'A verified maintenance history', screen: 'energyMaintenance' },
  { h: 'Prepare the report', who: 'Engineer and approver', p: 'One person prepares the report and another approves it. A later correction is issued as a new revision.', result: 'An issued report the customer can accept or question', screen: 'energyReport' },
];

export const PAGES = [
  {
    slug: 'index', nav: 'Home', seo: 'Tropos Systems: solar performance, EV charging and energy reporting', summary: 'Caribbean energy technology for solar performance monitoring, maintenance, EV charging and national energy reporting. Developed in Grenada by REAP.',
    eyebrow: 'Developed in Grenada for the Caribbean', title: 'A clearer view of how energy systems perform',
    lede: 'Tropos Systems brings solar performance monitoring, maintenance management, electric mobility and energy-transition reporting into one connected platform. It is developed by Renewable Energy Asset Performance Ltd. (REAP), a renewable energy engineering company.',
    heroArt: 'ecosystem',
    sections: [
      { type: 'problem', h: 'Generation is only half of the question', screen: 'energyOverview',
        p: ['A manufacturer’s monitoring portal shows what an inverter produced. The owner also needs to know whether that output was reasonable for the site, whether any readings are missing, and what was done about the last fault.',
          'Tropos Energy works alongside the portal. It assesses the exported generation data against an expected yield and keeps the result with the maintenance record.'], link: ['energy', 'Explore Tropos Energy'] },
      { type: 'service', h: 'REAP Solar Asset Performance Service', p: 'REAP’s first offering combines software with engineering review. Our engineers assess how an installation has performed, reconcile the available records and advise on what should be investigated.', items: [
        { h: 'Performance assessment', p: 'Generation compared with expectation, with the method stated.' },
        { h: 'Data reconciliation', p: 'Portal, meter and file records compared, and their differences explained.' },
        { h: 'Maintenance coordination', p: 'Findings followed through to a work order, a service visit and a verified record.' },
        { h: 'Reviewed reporting', p: 'Reports approved by a second person before they are issued.' },
      ], note: 'The service is being prepared for its first pilots and has not yet been delivered to a customer. Performance figures show where to look; establishing the physical cause of a shortfall requires investigation on site.', link: ['pilot', 'About the pilot programme'] },
      { type: 'portfolio', h: 'Seven products, one platform', p: 'Select a product to see what it does and how far its development has progressed.' },
      { type: 'walk', h: 'From a reading to a reviewed report', p: 'An example of how Tropos Energy and Tropos Field work together. Select a stage.' },
      { type: 'feature', h: 'National indicators that can be explained', screen: 'transitionRegional', p: [
        'Two countries may report the same renewable share and mean different things. One includes rooftop solar; the other counts only the utility’s own plants. Tropos Transition keeps the methodology, coverage and reporting boundary with every indicator, and identifies comparisons that are not valid.',
      ], link: ['transition', 'About Tropos Transition'] },
      { type: 'segments-teaser', h: 'Designed for' },
      { type: 'closing', h: 'Interested in Tropos Systems?', p: 'Speak with REAP about solar asset performance, electric mobility or institutional reporting.', actions: [['page', 'contact', 'Get in touch'], ['demo', '', 'Explore the demonstration']] },
    ],
  },
  {
    slug: 'products', nav: 'Products', seo: 'Solar, EV charging and energy reporting products', summary: 'Seven connected products for solar asset management, field service, EV charging, fleets and national energy reporting, with the current status of each.',
    title: 'Seven products, one platform', eyebrow: 'The Tropos portfolio',
    lede: 'Tropos Energy, Operations, Driver and Transition can each be used independently. Field, Edge and Intelligence extend Tropos Energy. All of them share the same accounts, permissions and audit record.',
    sections: [
      { type: 'catalogue' },
      { type: 'values', h: 'Tropos Core', p: 'The common foundation of all seven products. It is not offered separately.', items: [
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
    lede: 'Asset performance management for solar and battery installations, from a commercial rooftop to a utility-scale plant.',
    heroScreen: 'energyPortfolio',
    sections: [
      { type: 'feature', h: 'Alongside the manufacturer’s portal', screen: 'energySite', p: [
        'Inverter portals are the right place to see live equipment status. They are less helpful when an owner has three brands on five roofs, or when a lender asks for twelve months of performance on one page.',
        'Tropos Energy brings those records into a single portfolio and assesses each site on the same basis. Every indicator states whether it is measured, reported by a file or portal, calculated, estimated or simulated.',
      ] },
      { type: 'cap', h: 'What it covers', items: [
        { h: 'Generation against expectation', p: 'Daily, monthly and annual output compared with an expected yield. Performance ratio is calculated where irradiance has been measured.' },
        { h: 'Data completeness', p: 'The share of expected readings received, shown beside the result. A day without data is never counted as a day without generation.' },
        { h: 'Equipment and warranty records', p: 'Serial numbers, documents, inspections and warranty dates for each device, including replaced equipment.' },
        { h: 'Alarms and maintenance', p: 'Work orders, preventive plans and overdue work across the whole portfolio.' },
        { h: 'Commissioning', p: 'A checklist and acceptance by a second person before a facility is treated as operating.' },
        { h: 'Customer reporting', p: 'Reports are prepared, reviewed and issued. The issued version is preserved, and corrections become new revisions.' },
      ] },
      { type: 'feature', flip: true, h: 'From a low figure to a documented repair', screen: 'energyMaintenance', p: [
        'A performance figure tells an engineer that something deserves attention. It does not identify a blocked fan, a failed string or a shaded module. Tropos Energy keeps the alarm, the investigation, the service visit and the finding together, so that the conclusion can be reviewed later.',
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Performance assessment, maintenance, commissioning, documents and reviewed reports'],
        ['live', 'Import of historical and current readings from compatible CSV files, validated before use'],
        ['verify', 'Direct read-only connections to Huawei FusionSolar and SolarEdge, which still require a customer account for testing'],
        ['planned', 'Connections to further inverter brands, forecasting and anomaly detection'],
      ] },
      { type: 'text', h: 'Monitoring only', p: ['Tropos Energy reads data and has no function for sending commands to inverters or batteries. Its calculations support an engineer’s judgement and do not replace an inspection.'] },
      { type: 'related', h: 'Works with', items: [['field', 'Plan a service visit from the work order and receive a verified record.'], ['edge', 'Collect readings from site equipment directly.'], ['intelligence', 'Ask for an explanation of a site’s results.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'field', nav: 'Field', product: true, seo: 'Tropos Field: service visits for solar maintenance teams', summary: 'Field service management for renewable energy: customer authorisation, technician assignment, offline site records, evidence and supervisor review.',
    title: 'Tropos Field', strap: 'A dependable record of every service visit.',
    lede: 'For the technicians, coordinators and supervisors who maintain energy installations, including REAP’s own field team.',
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
        { h: 'Corrective action', p: 'What was replaced, adjusted or left for a further visit.' },
      ] },
      { type: 'feature', h: 'Working without a connection', screen: 'fieldRecord', p: [
        'Many installations are on roofs, in plant rooms or on another island. A technician can download the visit beforehand and continue recording with no signal. The work is sent when the phone is online and the application is open again.',
        'Until then it exists only on that phone. If the device is lost, damaged or erased before it has synchronised, the unsent work is lost with it, and the application shows clearly what is still waiting.',
      ] },
      { type: 'items', h: 'Current position', items: [
        ['live', 'Visit planning, offline recording, evidence, time records, instrument register and supervisor review'],
        ['live', 'Conflicting changes held for a person to resolve, so that one record does not silently replace another'],
        ['verify', 'Use by technicians on their own phones. A field trial has not yet taken place, and the inspection forms are drafts awaiting engineering approval'],
        ['planned', 'Applications for the iOS and Android stores'],
      ] },
      { type: 'text', h: 'Respect for the people doing the work', p: ['Tropos Field does not track location, score productivity or calculate pay. Verification means that a supervisor has checked the record. It is not commissioning acceptance or an engineer’s certificate.'] },
      { type: 'related', h: 'Works with', items: [['energy', 'The alarm, the work order and the customer report.'], ['edge', 'Readings taken before and after the work.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'edge', nav: 'Edge', product: true, seo: 'Tropos Edge: read-only data collection from energy equipment', summary: 'Gateway software that reads meters and inverters on site, holds readings during an internet outage and reports data loss. Read-only, in laboratory testing.',
    title: 'Tropos Edge', strap: 'Site readings that survive an interrupted connection.',
    lede: 'Gateway software for renewable energy sites. It reads meters and inverters locally and forwards the readings to Tropos Energy.',
    heroScreen: 'edge',
    sections: [
      { type: 'cap', h: 'Four different kinds of failure', p: 'When readings stop arriving, the first question is where the fault lies. Tropos Edge reports each condition separately.', items: [
        { h: 'Internet connection lost', p: 'The gateway continues to read the equipment and stores the results. They are sent when the connection returns.' },
        { h: 'Equipment not responding', p: 'The gateway is online but a meter or inverter has stopped answering. The affected device is identified.' },
        { h: 'Gateway without power', p: 'Nothing can be read during this period. It remains a gap in the record.' },
        { h: 'Storage full or damaged', p: 'A long outage can exceed the available storage. The gateway reports how much was lost, and missing values are not estimated.' },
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
      { type: 'related', h: 'Works with', items: [['energy', 'Readings are attached to the registered equipment, with their source and age.'], ['field', 'A technician can compare readings from before and after the work.']] },
      { type: 'enquiry' },
    ],
  },
  {
    slug: 'operations', nav: 'Operations', product: true, seo: 'Tropos Operations: EV charging and fleet management', summary: 'EV charging management for operators, site hosts and fleets: charger availability, session investigation, tariffs, disputes, reconciliation and fleet costs.',
    title: 'Tropos Operations', strap: 'Keep chargers available and every session accounted for.',
    lede: 'For organisations that operate EV charging sites and fleets.',
    heroScreen: 'operations',
    sections: [
      { type: 'cap', h: 'Supporting the operator’s day', items: [
        { h: 'Charger availability', p: 'Faults and chargers that have stopped communicating are listed in order of urgency, with the affected site.' },
        { h: 'Session investigation', p: 'When a driver says that a session ended early, the operator can review its timeline, energy, price and messages from the charger.' },
        { h: 'Tariff history', p: 'A tariff can be changed without altering past sessions. Each session keeps the price at which it began.' },
        { h: 'Refunds and disputes', p: 'Each decision is recorded with the person who made it and the reason.' },
        { h: 'Reconciliation', p: 'Charging transactions are compared with payment records, and differences are presented for review.' },
        { h: 'Fleet activity', p: 'Vehicle assignments, readiness for the next journey and charging costs by vehicle or driver.' },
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
    lede: 'An EV charging application for motorists, connected to the same records as the charging operator.',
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
    lede: 'For ministries, regulators, utilities, statistics offices and regional institutions responsible for energy statistics and progress towards national targets.',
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
    title: 'Tropos Intelligence', strap: '“Why was generation below expectation last month?”',
    lede: 'Tropos Intelligence answers questions about a site’s results in plain language and refers to the figures behind each statement.',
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
        'The language model selects from statements prepared and checked by Tropos. It does not write figures of its own, and an answer that does not match its evidence is rejected. It cannot operate equipment, approve a payment or change a record.',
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
    lede: 'Select the description closest to your organisation to see which parts of Tropos apply to it.',
    sections: [{ type: 'segments' }, { type: 'closing', h: 'Discuss your requirements', p: 'Tell us what you operate, how it is monitored today and what you would like to improve.', actions: [['mail', 'commercial', 'Send an enquiry'], ['demo', '', 'Explore the demonstration']] }],
  },
  {
    slug: 'about', nav: 'About', seo: 'About REAP and Tropos Systems: Caribbean energy technology', summary: 'Tropos is developed by Renewable Energy Asset Performance Ltd. (REAP), a renewable energy engineering company in Grenada, from practical requirements.',
    title: 'Engineering behind the software', eyebrow: 'About REAP and Tropos',
    lede: 'Tropos Systems is developed by Renewable Energy Asset Performance Ltd. (REAP), a renewable energy engineering company based in Grenada.',
    sections: [
      { type: 'text', h: 'Where Tropos began', p: [
        'Managing renewable energy installations often means consulting one portal for each inverter brand, a spreadsheet for the equipment, a folder of maintenance reports and the memory of whoever last visited the site. Answering a simple question about performance can take a day of preparation.',
        'Tropos was developed to bring those records together, so that the engineer’s time goes into assessment and the owner receives an answer that can be checked.',
      ] },
      { type: 'cap', h: 'Shaped by Caribbean operating conditions', items: [
        { h: 'Small electricity systems', p: 'On a small grid, a single plant or a passing cloud bank can be a noticeable share of supply. Performance has to be assessed in that context.' },
        { h: 'Many small installations', p: 'Generation is spread across hotels, shops, schools and homes, often with equipment from different manufacturers.' },
        { h: 'Travel between sites and islands', p: 'A return visit may need a ferry or a flight. Technicians benefit from knowing the equipment, the history and the likely parts before they leave.' },
        { h: 'Interrupted connections', p: 'Field records and site readings have to continue when the internet does not.' },
        { h: 'Limited specialist capacity', p: 'A small number of engineers may look after a wide area. Good records allow their knowledge to be shared.' },
        { h: 'National reporting', p: 'Institutions must report progress on energy targets, frequently from data held by many separate organisations.' },
      ] },
      { type: 'relation', h: 'REAP and Tropos', items: [
        { h: 'REAP', sub: 'The company', p: 'Renewable Energy Asset Performance Ltd. provides the engineering direction for Tropos. Its practical requirements determine what the software calculates, what it records and where it leaves the decision to a professional.' },
        { h: 'Tropos Systems', sub: 'The platform', p: 'A family of seven products. Each organisation has its own account and controls access to its records. REAP’s staff may use a customer’s data only where the customer has granted a role or approved support for a limited period. As operator of the platform, REAP will also maintain the systems on which the data is stored, under an agreement with each customer.' },
      ] },
      { type: 'text', h: 'Current stage', p: [
        'Tropos is preparing for its first pilots. The applications have been developed and tested with sample data. They have not yet been used by customers or examined by an independent security company.',
        'The initial focus is solar performance and field service in Grenada. Electric mobility and institutional reporting will follow as suitable partners and agreements are in place.',
      ] },
      { type: 'architecture', h: 'How the platform fits together' },
      { type: 'closing', h: 'Speak with REAP', p: 'We welcome questions about the company and its work, media enquiries, and discussions with prospective partners.', actions: [['mail', 'general', 'Contact REAP'], ['page', 'contact', 'All contact options']] },
    ],
  },
  {
    slug: 'pilot', nav: 'Pilots', seo: 'Solar monitoring pilot programme in Grenada', summary: 'Register interest in the first Tropos Energy and Tropos Field pilots: a 14-day solar performance comparison reviewed by REAP engineers in Grenada.',
    title: 'Register your interest in a Tropos pilot', eyebrow: 'Pilot programme',
    lede: 'REAP is preparing an initial evaluation of Tropos Energy and Tropos Field with a small number of existing solar installations in Grenada.',
    heroMail: ['pilot', 'Express interest in a pilot'],
    sections: [
      { type: 'text', h: 'Purpose of the evaluation', p: [
        'The proposed pilot will examine how generation records, performance assessments, maintenance information and service visits can be brought together to support asset management. The results will be compared with the monitoring already in place.',
        'It is intended for owners and managers of operating commercial solar installations who can export generation data from their existing portal.',
      ] },
      { type: 'steps', h: 'What participation would involve', items: [
        { h: 'Agree the scope', p: 'The installation, the period, the use of the data and the measures of success are set out in writing before anything begins.' },
        { h: 'Provide generation data', p: 'You export CSV files from the existing monitoring platform. Tropos checks them before use. No equipment is connected and no portal password is required.' },
        { h: 'Compare fourteen days', p: 'Tropos runs alongside the existing monitoring for fourteen days. Differences between the two are examined and explained.' },
        { h: 'Review the results', p: 'A REAP engineer discusses the findings with you, including gaps in the data and any matters that warrant a site visit.' },
        { h: 'Decide what follows', p: 'You decide whether monitoring should continue, and what happens to your data. There is no obligation to proceed.' },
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
      { type: 'closing', h: 'Express interest in a pilot', p: 'We would like to hear about your installation and what you hope to learn from it.', actions: [['mail', 'pilotSolar', 'Write to the pilot team'], ['demo', 'energy/', 'Try Tropos Energy']] },
    ],
  },
  {
    slug: 'contact', nav: 'Contact', seo: 'Contact Tropos Systems and REAP in Grenada', summary: 'Contact Tropos Systems by REAP about solar performance, EV charging, energy reporting, pilot participation or an institutional partnership.',
    title: 'Get in touch', eyebrow: 'Grenada, Caribbean',
    lede: 'Whether you manage a solar installation, operate charging infrastructure or are considering an institutional partnership, we welcome the opportunity to discuss your requirements.',
    sections: [
      { type: 'contact', h: 'Choose the right contact', items: [
        { icon: 'enquiry', h: 'Product and technical enquiries', p: 'Discuss your energy assets, monitoring requirements or interest in a Tropos product.', route: 'commercial', label: 'Send an enquiry' },
        { icon: 'info', h: 'General information', p: 'For information about Tropos Systems and REAP, media enquiries and general correspondence.', route: 'general', label: 'Contact us' },
        { icon: 'pilot', h: 'Pilot programme', p: 'Express interest in evaluating Tropos with your organisation or solar installation.', route: 'pilot', label: 'Express your interest' },
        { icon: 'partner', h: 'Partnerships', p: 'Explore institutional collaboration, commercial partnership, research or technology integration.', route: 'partnerBusiness', label: 'Discuss a partnership' },
      ], after: 'Each link opens your own email program. If you do not use one on this device, select an address to copy it.' },
      { type: 'partners' },
      { type: 'closing', h: 'See Tropos before you write', p: 'Tropos Energy can be tried in the browser with fictional facilities. No account is needed.', actions: [['demo', '', 'Explore the demonstration'], ['mail', 'demonstration', 'Request a guided demonstration']], signin: true },
    ],
  },
  {
    // Linked from the footer. Accurate for this static site, the public demonstration and voluntary email only; the products have their own drafts
    // (packages/shared/src/privacy-notice.ts). The owner decided on 24 December 2026 to publish without a review by counsel (OA-15); the page says
    // so. When the host changes, this page changes first.
    slug: 'privacy', nav: 'Privacy', footer: true, seo: 'Privacy: this website, the demonstration and email', summary: 'How this website, the Tropos demonstration and email correspondence with REAP handle personal information. No cookies, scripts, forms or tracking.', title: 'Privacy',
    lede: 'How personal information is handled on this website, in the public demonstration and when you write to us.',
    sections: [
      { type: 'text', h: 'This website', p: [
        'This website uses no cookies, scripts, forms or visitor statistics, and loads nothing from other websites while you read it.',
        'It is hosted for REAP by Netlify, a company in the United States. Like any web host, Netlify receives the internet address (IP address) of the device requesting a page and the time of the request, and keeps them in its logs for a limited period. Netlify’s own privacy statement describes this. REAP does not use these logs to identify visitors.',
      ] },
      { type: 'text', h: 'The public demonstration', p: [
        'The public demonstration contains fictional organisations and sample data. It requires no account, and nothing you select or type in it is sent to REAP. Your place in a guided tour is remembered by your browser until you close the tab. The demonstration is hosted by Cloudflare, a company in the United States, which receives the same technical information as any web host.',
      ] },
      { type: 'text', h: 'Email correspondence', mail: 'privacy', p: [
        'If you choose to write to us, REAP receives your email address and whatever you include in your message. We use it to respond to you and to discuss relevant services, a pilot or possible collaboration.',
        'The four published addresses separate product enquiries, general information, pilots and partnerships. Please do not send passwords, customer records or other sensitive information by email.',
        'For questions about your correspondence, or to ask us to correct or delete it, write to:',
      ] },
      { type: 'text', h: 'The Tropos applications', p: [
        'The Tropos applications are separate from this website and are not yet in service with customers. When they are, they will process personal information such as names, work records and charging sessions, under privacy notices of their own. Those notices are being prepared and will require legal review.',
        'This statement was last revised by REAP on 26 December 2026. It has not been reviewed by a lawyer.',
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
  { h: 'Business', p: 'Project developers, implementation partners, financing institutions and prospective investors.', route: 'partnerBusiness', label: 'Discuss a commercial partnership' },
] };
