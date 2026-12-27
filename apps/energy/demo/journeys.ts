// The three guided journeys of the public demonstration (how they are written: docs/handbook/17-editorial-guide.md). Each step opens a real page of the
// application and names the part to look at. They state no result that the application does not show itself: it is calculated from the readings.
// `look`: the heading of the part that is marked on the page. A journey stays with one facility, or says in words that another one follows.
export interface Step { h: string; p: string; to: string; look?: string }
export interface Journey { id: string; name: string; who: string; steps: Step[] }
const mill = '#/site/esite_old_mill', hill = '#/site/esite_cinnamon_hill', hotel = '#/site/esite_nutmeg_bay';

export const JOURNEYS: Journey[] = [
  { id: 'owner', name: 'My facilities at a glance', who: 'For the owner of several installations', steps: [
    { h: 'The portfolio', p: 'Four operating facilities and one that is planned. Under “Needs attention” you find the facility that should be examined first, and the reason.', to: '#/', look: 'Needs attention' },
    { h: 'One facility in detail', p: 'Nutmeg Bay Hotel has a rooftop array and a battery. Each figure is labelled with its origin. Here most are SIMULATED; at a real site they would be marked as measured, reported by a file or portal, calculated or estimated.', to: `${hotel}/overview`, look: 'Site at a glance' },
    { h: 'Generation over time', p: 'Switch between 48 hours, 30 days, 12 months and several years. Select a bar to read that day, or choose “Show table” for the figures.', to: `${hotel}/performance`, look: 'Daily generation and consumption' },
    { h: 'A facility below expectation', p: 'We now turn to Cinnamon Hill Market. Its performance ratio is below the threshold, an alarm has been open since 28 November, and a work order has been raised to measure the strings.', to: `${hill}/overview`, look: 'Site at a glance' },
    { h: 'Missing data is not low output', p: 'Fort View Offices sent no readings for two days in December. They appear as a gap. Tropos does not estimate them, and the data completeness figure takes them into account.', to: '#/site/esite_fort_view/performance', look: 'Daily generation and consumption' },
    { h: 'A facility still being planned', p: 'Breadfruit Ridge has not been built. It is listed with its intended capacity, and no performance is attributed to it.', to: '#/site/esite_breadfruit_ridge/overview' },
  ] },
  { id: 'fault', name: 'From an alarm to a repair', who: 'One inverter fault at Old Mill Cold Store', steps: [
    { h: 'Output falls', p: 'Old Mill Cold Store has two inverters. In November one of them stopped. The first days of this chart show about half of the usual generation, and the recovery from 19 November.', to: `${mill}/performance`, look: 'Daily generation and consumption' },
    { h: 'The equipment concerned', p: 'The equipment register gives the serial number, the rating and the warranty date of inverter 2, so that the technician can prepare before travelling.', to: `${mill}/equipment` },
    { h: 'Alarm, work order and finding', p: 'The alarm of 10 November led to a work order. The technician found the fan blocked by dust with one blade broken, replaced it and compared both inverters. The customer accepted the work on 20 November.', to: `${mill}/maintenance`, look: 'Work orders' },
    { h: 'The service visit', p: 'The visit was recorded in Tropos Field and checked by a supervisor who had not carried out the work. That check confirms the record; it is not an engineering certificate.', to: `${mill}/maintenance`, look: 'Visits by technicians' },
    { h: 'The repair in the monthly report', p: 'The report for November covers the loss of output and the work that was done. Open its reference and select “View issued document” to read it.', to: `${mill}/reports`, look: 'Engineering reports' },
  ] },
  { id: 'report', name: 'The monthly report', who: 'What the customer of Old Mill Cold Store received', steps: [
    { h: 'Prepared, approved and accepted', p: 'One person prepared the November report and another approved it. After it was issued, the customer accepted it. A later correction would appear as a new revision beside this one.', to: `${mill}/reports`, look: 'Engineering reports' },
    { h: 'Read the report', p: 'Open the reference and select “View issued document”. The report states the origin of the readings, the gaps, the methods used, their limits and the maintenance carried out.', to: `${mill}/reports`, look: 'Engineering reports' },
    { h: 'Take the data with you', p: 'The underlying readings can be exported as a CSV file in which each value carries its origin.', to: `${mill}/data`, look: 'Energy data' },
  ] },
];
