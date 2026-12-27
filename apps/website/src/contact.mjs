// The four public addresses of Tropos Systems by REAP and the subject of every enquiry link, in one place (C.11F). The owner approved the
// publication of these four addresses on 26 December 2026. No page writes an address of its own: it names a route from ROUTES.
// A link only opens the visitor's own mail program with a subject. Nothing is sent, stored or added: no person, no record, no tracking.

export const ADDRESS = { enquiries: 'enquiries@tropos.systems', info: 'info@tropos.systems', pilots: 'pilots@tropos.systems', partnerships: 'partnerships@tropos.systems' };
export const COMPANY = { sender: 'Tropos Systems by REAP', name: 'Renewable Energy Asset Performance Ltd.', short: 'REAP', place: 'Grenada, Caribbean' };

/** Offered in the pilot email for the writer to fill in or delete. All of it is optional, and none of it is sensitive. */
const PILOT_BODY = ['Any of the following would help us to understand your interest. Please leave out whatever you prefer not to share.', '', 'Name:', 'Organisation:', 'Country:', 'Type of installation:', 'Approximate installed capacity, if applicable:', 'Monitoring requirements:', '', 'Please do not send passwords, credentials, customer files or detailed operational records.'].join('\r\n');

/** Offered in a request for further information (docs/118). The first two lines are what REAP needs to answer; the rest is optional. */
const INFORMATION_BODY = ['Please tell us who you are and what you would like to know. Leave out whatever you prefer not to share.', '', 'Name:', 'Organisation:', 'Information requested:', 'Purpose, in a sentence:', '', 'Please do not send confidential documents, passwords or credentials.'].join('\r\n');

/** route: [address, subject, optional body] */
export const ROUTES = {
  commercial: ['enquiries', 'Tropos Systems | Commercial Enquiry'],
  demonstration: ['enquiries', 'Tropos Systems | Demonstration Request'],
  general: ['info', 'Tropos Systems | General Information'],
  privacy: ['info', 'Tropos Systems | Privacy Question'],
  energy: ['enquiries', 'Tropos Energy | Solar Asset Performance'],
  field: ['enquiries', 'Tropos Field | Service and Maintenance'],
  edge: ['enquiries', 'Tropos Edge | Equipment Monitoring'],
  operations: ['enquiries', 'Tropos Operations | EV Charging and Fleets'],
  driver: ['enquiries', 'Tropos Driver | General Enquiry'],
  intelligence: ['enquiries', 'Tropos Intelligence | Energy Analytics'],
  transition: ['enquiries', 'Tropos Transition | Energy Reporting'],
  transitionPartner: ['partnerships', 'Tropos Transition | Institutional Collaboration'],
  pilot: ['pilots', 'Tropos Systems | Pilot Programme Interest', PILOT_BODY],
  pilotSolar: ['pilots', 'Tropos Energy | Pilot Expression of Interest', PILOT_BODY],
  pilotField: ['pilots', 'Tropos Field | Pilot Expression of Interest', PILOT_BODY],
  pilotInstitution: ['pilots', 'Tropos Transition | Institutional Pilot', PILOT_BODY],
  partnerBusiness: ['partnerships', 'Tropos Systems | Commercial Partnership'],
  partnerTechnology: ['partnerships', 'Tropos Systems | Technology Partnership'],
  partnerInstitution: ['partnerships', 'Tropos Systems | Institutional Partnership'],
  investor: ['partnerships', 'Tropos Systems | Investor and Finance Enquiry'],
  information: ['partnerships', 'Tropos Systems | Request for Information', INFORMATION_BODY],
};
export const addressOf = (route) => ADDRESS[ROUTES[route][0]];
/** The link of a route. An unknown route stops the build instead of leading nowhere. */
export function mailto(route) {
  if (!Object.hasOwn(ROUTES, route)) throw new Error(`unknown enquiry route: ${route}`);
  const [, subject, body] = ROUTES[route];
  return `mailto:${addressOf(route)}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
}

/** The enquiry offered at the end of a product, on its page and in the public demonstration. */
export const PRODUCT_ENQUIRY = {
  energy: { h: 'Discuss your solar installation', p: 'Tell us about the installation, the monitoring you already have and what you need to know.', label: 'Discuss your installation', also: ['pilotSolar', 'Express interest in a pilot'] },
  field: { h: 'Discuss your field service requirements', p: 'For service companies and owners who want a dependable record of the work carried out on site.', label: 'Enquire about field services', also: ['pilotField', 'Express interest in a pilot'] },
  edge: { h: 'Enquire about equipment connectivity', p: 'If you are considering read-only data collection from meters or inverters, tell us which equipment is installed.', label: 'Enquire about connectivity' },
  operations: { h: 'Discuss your charging infrastructure', p: 'For charging operators, site hosts and fleet managers who are planning or already running chargers.', label: 'Discuss charging infrastructure' },
  driver: { h: 'Enquire about Tropos Driver', p: 'Questions about the application, or about offering it to the drivers who use your chargers.', label: 'Enquire about Tropos Driver' },
  transition: { h: 'Discuss institutional reporting', p: 'For ministries, regulators, utilities, statistics offices and regional organisations.', label: 'Discuss reporting requirements', also: ['transitionPartner', 'Explore a partnership'] },
  intelligence: { h: 'Enquire about energy analytics', p: 'Tell us which questions your performance data should be able to answer.', label: 'Enquire about analytics' },
};
