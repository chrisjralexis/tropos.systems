// Public document references (Phase 6.7.2): NDCs and energy policies, recorded as references only — title, date,
// link, version. No text, chart or figure is copied or extracted into Tropos data until the reuse rights for the
// intended (commercial) use are cleared (docs/public-data/permission-requests.md #7).
//
// These references are NOT part of the institutional submission, review and publication workflow in Tropos
// Transition: a public document never becomes a government-approved Tropos dataset by being listed here.
// Economy-wide emissions progress is never inferred from electricity-sector figures.

export interface PublicDocument {
  id: string;
  territory: string;                 // ISO 3166-1 alpha-2
  kind: 'ndc' | 'energy_policy' | 'btr' | 'inventory';
  title: string;
  publisher: string;
  documentDate: string | null;       // as stated on the document (YYYY-MM)
  registeredOn: string | null;       // date of registration in the UNFCCC NDC Registry (YYYY-MM), when known
  version: string | null;
  url: string;
  sourceId: string;                  // register entry for the hosting source (licence status)
  extraction: 'reference_only' | 'pending_clearance' | 'cleared';
  verified: boolean;                 // the link and details were checked against the live page
  note: string;
}

export const PUBLIC_DOCUMENTS: PublicDocument[] = [
  {
    id: 'gd-ndc-3.0', territory: 'GD', kind: 'ndc', title: 'Grenada — Nationally Determined Contribution (NDC 3.0)', publisher: 'Government of Grenada',
    documentDate: '2025-10', registeredOn: '2026-10', version: 'NDC 3.0 (file NDC_Grenada_2025-v4-WEB.pdf)',
    url: 'https://unfccc.int/sites/default/files/2026-10/NDC_Grenada_2025-v4-WEB.pdf', sourceId: 'unfccc.ndc', extraction: 'pending_clearance', verified: false,
    note: 'Details from the Phase 6.7 owner brief; the PDF could not be opened from the development environment. Reported content (economy-wide GHG target of 40% below 2010, conditional; about 6.2 MW solar PV operating at end-2024) is not entered as data until reuse is cleared and the figures are checked against the document.',
  },
];
