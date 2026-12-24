// What the public Experience Centre says (docs/115). Interactive or a guided preview: each product says which, and only what is true today.
// Pictures come from apps/website/assets/screens (the local demonstration, synthetic data). To add a product to try: build it into its own
// folder, like energy/, and set `open`; to add a preview: write its steps here.
export const DISCLOSURE = 'Interactive demonstration — synthetic data. Not a live customer installation.';
/** Pictures are not interactive, and do not say so. */
export const PREVIEW_DISCLOSURE = 'Guided preview — synthetic data. Not a live customer installation.';
export const JOURNEYS = [['owner', 'My facilities at a glance', 'For the owner of solar facilities: what needs a decision, how much was generated, and what is not known.'],
  ['fault', 'From an alarm to a repair', 'An inverter falls behind. Follow the alarm, the equipment, the job and the finding of the technician.'],
  ['report', 'The monthly report', 'Prepared by one person, approved by another, accepted by the customer.']];

export const PREVIEWS = {
  field: { lede: 'A visit from the work order to the checked record, on a phone. This is a preview in pictures: Tropos Field is not open to visitors, because it works with photographs, files and locations.', steps: [
    { h: 'The visit', p: 'The technician sees the job, the instructions and the equipment before leaving. The list stays on the phone, also without a signal.', screen: 'field' },
    { h: 'What was seen and measured', p: 'Observations, measurements with their unit and instrument, photographs and a form for the kind of visit. Without a signal the work goes on.', screen: 'fieldRecord' },
    { h: 'Nothing is lost on the way', p: 'What was recorded stays on the phone, marked as not yet sent, until Tropos has confirmed it. It is sent once, also when the connection fails in between.', screen: 'fieldWaiting' },
    { h: 'Somebody else checks', p: 'A supervisor who did not do the work verifies the record or asks for changes. A visit that was changed by two people waits for a decision; nothing is overwritten.', screen: 'fieldReview' }],
    try: ['../energy/?journey=fault', 'See the result of such a visit in the Energy demonstration'] },
  edge: { lede: 'Software for a small computer on site. In the demonstration it reads a simulator; no real equipment has been connected. It has no function that writes to equipment.', steps: [
    { h: 'Read on site', p: 'The gateway reads registers of inverters and meters over Modbus, with a profile for each type of equipment. Today there is one profile, for the simulator.' },
    { h: 'Keep and send', p: 'Without a connection the readings wait on the gateway. They are sent signed, and each one counts once.' },
    { h: 'See its state', p: 'Contact, communication with the equipment, age of the readings and losses are separate facts, so that a silent gateway is not taken for a quiet plant.', screen: 'edge' }] },
  operations: { lede: 'For organisations that run EV charging sites and fleets. Chargers, sessions and payments are simulated, and this preview sends no command to a charger.', steps: [
    { h: 'What needs attention', p: 'The day starts with faults, silent chargers, open disputes and payments that do not match.', screen: 'operations' },
    { h: 'Sessions and money', p: 'A session keeps the tariff that was in force when it started. Refunds and disputes record who acted and why.' },
    { h: 'Fleets', p: 'Vehicles, drivers, readiness for the next trip and charging costs. A charging plan is advice: people start the chargers.' }] },
  driver: { lede: 'Find a charger, check that it fits and what it costs, charge, and keep the receipt. No real charger, card or payment is connected.', steps: [
    { h: 'The closest charger that fits', p: 'With the vehicle, the free connectors, the power, the price and the age of the status.', screen: 'driver' },
    { h: 'A session', p: 'Energy, time and cost while charging. If the connection fails, Tropos says what is known and what is not.' },
    { h: 'Afterwards', p: 'The receipt, the history and a summary of the month, also for charging at home.' }] },
  transition: { lede: 'Energy-transition data for ministries, regulators and statistics offices. The figures in the pictures are invented and say nothing about the countries named.', steps: [
    { h: 'A country', p: 'Indicators with their method, their period and their review status.', screen: 'transition' },
    { h: 'From a figure to a publication', p: 'A figure is entered or imported, validated, reviewed by a second person and published as a version that no longer changes.' },
    { h: 'Four countries side by side', p: 'Grenada, Barbados, Saint Lucia and Jamaica with invented figures. What cannot be compared is said, not drawn.', screen: 'transitionRegional' }] },
  intelligence: { lede: 'Explanations of results that Tropos has already calculated. No external AI service is connected: the demonstration uses a test model.', steps: [
    { h: 'An answer with its evidence', p: 'The model chooses among statements that Tropos wrote and calculated. The figures are listed underneath.', screen: 'intelligence' },
    { h: 'What it does not do', p: 'It writes no figure of its own, says what is missing, and never acts on equipment, money or official records.' }],
    try: ['../energy/#/site/esite_nutmeg_bay/performance', 'Ask one of three questions in the Energy demonstration (Energy Copilot)'] },
};
