// What the public Experience Centre says (docs/115; how it is written: docs/handbook/17-editorial-guide.md). Interactive or a guided preview: each
// product says which. Pictures come from apps/website/assets/screens (sample data). To add a product to try: build it into its own folder, like
// energy/, and set its `demo` to 'open' in apps/website/src/content.mjs; to add a preview: write its steps here.
/** An owner's decision: this wording is shown on every page and is tested. */
export const DISCLOSURE = 'Interactive demonstration — synthetic data. Not a live customer installation.';
/** Pictures are not interactive, and do not say so. */
export const PREVIEW_DISCLOSURE = 'Guided preview — synthetic data. Not a live customer installation.';
export const JOURNEYS = [
  ['owner', 'My facilities at a glance', 'For the owner of several solar installations. See which facility requires attention, how the others performed and where data is missing.', 6],
  ['fault', 'From low output to recovery', 'Follow one loss of output at a cold store: what the readings show and what they cannot, the visit, the technician’s record, its review and the recovery.', 6],
  ['report', 'The monthly report', 'Open a performance report that was prepared by one person, approved by another and accepted by the customer.', 3]];

export const PREVIEWS = {
  field: { lede: 'One visit to a solar site, from the work order to the supervisor’s review, as the technician sees it on a phone.', why: 'Tropos Field is shown as a guided preview because it works with photographs, files and personal accounts.', steps: [
    { h: 'The assignment', p: 'The technician receives the work order, the instructions and the equipment details before travelling. The customer’s authorisation is shown at the top of the visit, and the visit can be downloaded for use without a connection.', screen: 'field' },
    { h: 'Work on site', p: 'Observations, measurements and photographs are recorded as the work proceeds. In this example the phone has no connection while the technician describes a blocked fan.', screen: 'fieldRecord' },
    { h: 'Waiting to synchronise', p: 'The observation is stored on the phone and marked as waiting to be sent. It leaves the device when the connection returns. Until then, losing the phone would mean losing the entry.', screen: 'fieldWaiting' },
    { h: 'Planning and supervisor review', p: 'Visits are planned in Tropos Energy, and completed records return there. A supervisor who was not on the visit verifies the record or asks for a correction.', screen: 'fieldReview' }],
    try: ['../energy/?journey=fault', 'Follow a completed repair in Tropos Energy'] },
  edge: { lede: 'What happens to a site’s readings when the internet fails, shown with an equipment simulator.', why: 'Tropos Edge is in laboratory testing. No physical equipment has been connected to it.', steps: [
    { h: 'Reading the equipment', p: 'The gateway reads inverters and meters on site through a standard industrial protocol. It uses read functions only and cannot change a setting. Each type of equipment requires a tested profile; at present there is one, for the simulator.' },
    { h: 'Keeping readings during an outage', p: 'When the internet connection fails, the gateway continues to read and stores the results. After reconnection they are sent and matched, so that a reading is not counted twice.' },
    { h: 'Finding the fault', p: 'Connectivity, equipment communication, the age of the readings and any loss of data are shown separately. An engineer can see whether to call the internet provider or visit the inverter.', screen: 'edge' }] },
  operations: { lede: 'A day in the office of a charging operator: a fault, a disputed session and a fleet to prepare. Chargers and payments are simulated.', why: 'No charger or payment provider is connected, and this preview sends no command.', steps: [
    { h: 'What requires attention today', p: 'The operator begins with charger faults and open disputes, in order of urgency. Each item opens the record behind it.', screen: 'operations' },
    { h: 'Investigating a session', p: 'When a driver questions a charge, the operator reviews the session’s timeline, the energy delivered and the tariff that applied when it began. A refund or a refusal is recorded with its reason.' },
    { h: 'Managing a fleet', p: 'Vehicles are assigned to drivers, and those that are not ready for the next departure stand out. Charging plans are advisory; staff decide and start the charge.' }] },
  driver: { lede: 'A motorist finds a charger that fits, sees the price and keeps the receipt. Chargers and payments are simulated.', why: 'Tropos Driver is in development and is not available for download.', steps: [
    { h: 'Choosing a charger', p: 'The home screen shows the vehicle’s charge, the closest compatible charger, the number of connectors available and the price. The charger’s status includes the time it last reported.', screen: 'driver' },
    { h: 'During the session', p: 'Energy, time and cost can be followed from anywhere. If the connection to the charger is lost, the application states what it last knew.' },
    { h: 'Afterwards', p: 'The receipt and the session remain in the driver’s history, together with monthly spending and an optional log of charging at home.' }] },
  transition: { lede: 'How a national energy figure is submitted, reviewed and published, and what happens when four countries compare theirs.', why: 'Grenada, Barbados, Saint Lucia and Jamaica are used as examples. All figures shown for them are fictional and say nothing about actual conditions.', steps: [
    { h: 'A national dashboard', p: 'Each indicator is shown with its reporting period, its coverage and the method by which it was calculated.', screen: 'transition' },
    { h: 'From submission to publication', p: 'Data is submitted, checked for completeness and reviewed by a second person before an authorised officer publishes it. A published release is not altered; a correction becomes a new release.' },
    { h: 'Regional comparison', p: 'Up to four countries can be compared. Where a country has no data, or uses a different reporting boundary, the application names the indicator that is not comparable and gives the reason.', screen: 'transitionRegional' }] },
  intelligence: { lede: 'One question about a solar site, with the evidence for the answer and the point at which it stops.', why: 'The demonstration uses a controlled test model within Tropos. External AI services are disabled.', steps: [
    { h: 'A question and its evidence', p: '“How did this site perform over the last 30 days?” The answer lists generation, specific yield and performance ratio, and states whether each is measured, estimated or simulated. A possible cause is marked as unconfirmed.', screen: 'intelligence' },
    { h: 'Where the explanation ends', p: 'The figures can show that output was low. They cannot establish the physical cause, which remains a matter for an engineer. Missing information is stated, and the assistant cannot operate equipment or change a record.' }],
    try: ['../energy/#/site/esite_nutmeg_bay/performance', 'Ask a suggested question in the Energy demonstration'] },
};
