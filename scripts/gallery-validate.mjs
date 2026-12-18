// C.9.6.1 (C961-09): a gallery capture is evidence only if it shows the page it claims to show. C.9.6 stored a sign-in
// screen with a "too many requests" toast as the "before" Energy portfolio. Every capture is now classified from the
// page's visible text, its sign-in state and the API responses seen while it loaded; anything else is marked invalid
// and kept apart from the gallery.

/** Text that means the page is not the screen that was asked for. */
export const BAD_PATTERNS = [
  [/too many requests|rate[- ]limited|HTTP 429/i, 'rate limited'],
  [/Choose a synthetic account|Development sandbox\. Choose/i, 'sign-in screen'],
  [/Tropos Core could not be reached|API unreachable|Failed to fetch/i, 'API unreachable'],
  [/Something went wrong|Unexpected Application Error|Minified React error/i, 'application error'],
  [/Not found or not shared with your account/i, 'not found or not permitted'],
  [/No Tropos Transition access|has no access to energy data/i, 'no access for this persona'],
  [/This site can.t be reached|ERR_CONNECTION_REFUSED/i, 'server not running'],
];

/** Products whose screens are only meaningful when signed in (they show "Sign out" then). */
export const SIGNED_IN_PRODUCTS = new Set(['energy', 'transition', 'operations']);

/**
 * @param {{ id: string, product: string, text: string, signOutVisible: boolean, driverSignInVisible?: boolean,
 *           apiStatuses: number[], expect?: string | RegExp, pageErrors?: string[] }} c
 * @returns {{ valid: boolean, reasons: string[] }}
 */
export function classifyCapture(c) {
  const reasons = [];
  for (const [re, why] of BAD_PATTERNS) if (re.test(c.text)) reasons.push(why);
  if (c.apiStatuses.includes(429)) reasons.push('API answered 429 while loading');
  if (c.apiStatuses.some((s) => s >= 500)) reasons.push(`API server error (${[...new Set(c.apiStatuses.filter((s) => s >= 500))].join(', ')})`);
  if (SIGNED_IN_PRODUCTS.has(c.product) && !c.signOutVisible) reasons.push('not signed in (no "Sign out")');
  if (c.product === 'driver' && c.driverSignInVisible) reasons.push('Driver sign-in screen');
  // innerText applies CSS text-transform (metric labels are upper-case), so plain-text expectations ignore case.
  if (c.expect && !(typeof c.expect === 'string' ? c.text.toLowerCase().includes(c.expect.toLowerCase()) : c.expect.test(c.text))) reasons.push(`expected content missing: ${String(c.expect)}`);
  if (c.text.trim().length < 40) reasons.push('page is (almost) empty');
  if (c.pageErrors?.length) reasons.push(`script error: ${c.pageErrors[0].slice(0, 80)}`);
  return { valid: reasons.length === 0, reasons: [...new Set(reasons)] };
}
