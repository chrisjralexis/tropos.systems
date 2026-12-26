// The three guided journeys of the public demonstration. Each step opens a real page of the application and says what to look at. They name no
// figure: the application shows it, calculated from the readings.
export interface Step { h: string; p: string; to: string }
export interface Journey { id: string; name: string; who: string; steps: Step[] }
const mill = '#/site/esite_old_mill', hill = '#/site/esite_cinnamon_hill', hotel = '#/site/esite_nutmeg_bay';

export const JOURNEYS: Journey[] = [
  { id: 'owner', name: 'My facilities at a glance', who: 'For the owner of solar facilities', steps: [
    { h: 'All facilities on one page', p: 'Four facilities at work and one that is planned. The list at the top says which of them need a decision, and why.', to: '#/' },
    { h: 'One facility', p: 'Nutmeg Bay Hotel has a roof system and a battery. Every figure carries a label that says where it comes from. Here most say SIMULATED. At a customer they say MEASURED, REPORTED (from a file or a portal), CALCULATED or ESTIMATED.', to: `${hotel}/overview` },
    { h: 'Generation over time', p: 'Choose 48 hours, 30 days, 12 months or 3 years. Select a bar to read that day. "Show table" gives the same figures as text.', to: `${hotel}/performance` },
    { h: 'A facility that delivers too little', p: 'Cinnamon Hill Market: its performance ratio is below the limit, the alarm says since when, and a job with a date is open.', to: `${hill}/overview` },
    { h: 'What is not known is not zero', p: 'Fort View Offices sent nothing for two days. These days are shown as a gap. Tropos does not fill them, and says how much of the period it knows.', to: '#/site/esite_fort_view/performance' },
    { h: 'Not yet built', p: 'Breadfruit Ridge is planned. Tropos shows no figures for it, because there are none.', to: '#/site/esite_breadfruit_ridge/overview' },
  ] },
  { id: 'fault', name: 'From an alarm to a repair', who: 'How a technician investigates a fault', steps: [
    { h: 'A new problem', p: 'Cinnamon Hill Market: the second inverter delivers less than the first. The alarm says what was seen and when.', to: `${hill}/maintenance` },
    { h: 'Which device?', p: 'The equipment of the facility with serial numbers and warranties, so the technician knows what to bring. SIMULATED means that nothing is connected here.', to: `${hill}/equipment` },
    { h: 'Work across all facilities', p: 'The alarm became a job with a date. All open jobs are here; sort them by due date or by severity.', to: '#/maintenance' },
    { h: 'How such a case ends', p: 'Old Mill Cold Store had a similar fault in November. The job is done: the technician found a blocked fan, replaced it and compared both inverters again. A supervisor checked the record.', to: `${mill}/maintenance` },
    { h: 'And the result', p: 'The first days of the chart show half of the usual generation. Since the repair on 19 November it is back.', to: `${mill}/performance` },
  ] },
  { id: 'report', name: 'The monthly report', who: 'What the customer receives', steps: [
    { h: 'A report with two names', p: 'One person prepared the report for November, another one reviewed and approved it. Nobody approves their own report. After that it no longer changes.', to: `${mill}/reports` },
    { h: 'Read it', p: 'Select the reference of the report, then "View issued document". It says where the readings came from, what is missing, which methods were used and where the limits are. It also lists the work that was done.', to: `${mill}/reports` },
    { h: 'Readings to take along', p: 'The readings can be saved as a table (CSV) that says where each one came from. Nothing is locked in.', to: `${mill}/data` },
  ] },
];
