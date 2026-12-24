// Tropos Systems branding (Phase 6.7.3): one place for the ecosystem and product names, the proposed tagline,
// product descriptions and application titles, so screens, page titles and documents stay consistent.
//
// Deliberately light-touch and reversible:
// - "Tropos Systems" is the WORKING commercial identity, subject to trademark clearance. Changing it here changes
//   every title that reads from this file; nothing else (repository, npm scopes, database, native identifiers) uses it.
// - The owner intends to use tropos.systems (C.10.6). Whether REAP holds it is not verified here, and nothing is configured or cleared. The domains appear
//   only in PROPOSED_DOMAINS for planning; no URL, callback or default in the code points to them.
// - Ecosystem URLs are configuration: an app links to another through ecosystemUrl(), which uses the
//   deployment's configured URL when one is given and otherwise the environment-aware development default.

export const BRAND = {
  ecosystem: 'Tropos Systems',
  tagline: 'Intelligence. Integration. Transformation.',
  status: 'working name, subject to trademark clearance',
  operatedBy: 'REAP (Renewable Energy Asset Performance Ltd.)',
} as const;

export type ProductId = 'operations' | 'energy' | 'driver' | 'transition' | 'core';

export const PRODUCTS: Record<ProductId, { name: string; title: string; description: string }> = {
  operations: { name: 'Tropos Operations', title: 'Tropos Operations', description: 'Charging network, fleet, site-host and national oversight for operators and institutions.' },
  energy: { name: 'Tropos Energy', title: 'Tropos Energy', description: 'Solar and battery asset performance, maintenance, reporting and solar-resource intelligence.' },
  driver: { name: 'Tropos Driver', title: 'Tropos Driver', description: 'Find, start and pay for charging; vehicles, history and receipts for EV drivers.' },
  transition: { name: 'Tropos Transition', title: 'Tropos Transition', description: 'Energy-transition data, governed publication, NDC tracking and public-data intelligence for governments.' },
  core: { name: 'Tropos Core', title: 'Tropos Core', description: 'Shared identity, data, integrations and APIs behind every Tropos product.' },
};

/** Browser title for a product screen: "<section> · <product>", or the product alone. */
export const appTitle = (product: ProductId, section?: string) => (section ? `${section} · ${PRODUCTS[product].title}` : PRODUCTS[product].title);

/** Proposed for Phase 6.8 planning only (docs/branding/domain-architecture.md). Not in use. */
export const PROPOSED_DOMAINS = { primary: 'tropos.systems', secondary: 'tropos.systems.com', state: 'intended by the owner: ownership not verified, nothing configured or legally cleared' } as const;

/**
 * URL of another Tropos application. `configured` comes from deployment configuration (for example a value served
 * by /v1/meta or a build-time setting); without it, development uses the same host with the app's local port.
 */
export function ecosystemUrl(app: Exclude<ProductId, 'core'>, loc: { protocol: string; hostname: string }, configured?: Partial<Record<Exclude<ProductId, 'core'>, string>>): string {
  const c = configured?.[app];
  if (c && /^https:\/\/[^/\s]+/.test(c)) return c;
  const replit = /replit\.(dev|app)|repl\.co/.test(loc.hostname);
  const port = replit ? { operations: '', energy: ':3001', driver: ':3003', transition: ':4200' }[app] : { operations: ':3000', energy: ':5174', driver: ':8081', transition: ':5176' }[app];
  return `${loc.protocol}//${loc.hostname}${port}/`;
}
