// Public-data source register (Phase 6.7). The single source of truth for which public sources Tropos knows about and
// what it may do with each. Core copies this into `public_data_sources` on ingestion; docs/public-data/source-register.md
// is the readable version.
//
// Rules applied here:
// - Unknown terms are AMBER. A source becomes GREEN only with recorded evidence for the intended (commercial) use.
// - The World Bank source is AMBER as a whole because some WDI series carry third-party terms. Individual indicators
//   become GREEN only when the licence stated in that indicator's own metadata (retrieved from the API and kept with
//   the ingestion run) is CC BY 4.0: see `indicatorLicenceFromMetadata`.
// - "Reviewed" dates and reviewers are recorded honestly. This environment could not reach the publishers' sites on
//   6 Dec 2026; terms marked "pending" must be checked on the live page before the status changes.

import type { LicenceTerms } from './licence';

export interface PublicSource extends LicenceTerms {
  id: string;
  publisher: string;
  datasetName: string;
  originalUrl: string;
  accessUrl: string | null;          // API or download location
  /** Hosts Tropos may contact for this source. Anything else is refused by the ingestion client. */
  allowedHosts: string[];
  geographicCoverage: string;
  temporalCoverage: string;
  updateFrequency: string;
  lastLicenceReview: string | null;  // ISO date
  verification: 'verified' | 'pending' | 'unverified';
  qualityLimitations: string;
  reviewer: string;
  /** Integration state in Tropos today. */
  integration: 'ingested' | 'adapter_ready' | 'reference_only' | 'blocked';
  note: string;
}

const UNKNOWN = { commercialReuse: 'unknown', storageCaching: 'unknown', commercialDisplay: 'unknown', derivatives: 'unknown', redistribution: 'unknown', exportDownload: 'unknown', publicRepository: 'unknown' } as const;
// CC BY 4.0 grants commercial use, sharing and adaptation with attribution. Publication of raw data files in the
// public repository stays 'unknown' until the publisher's dataset terms page has been reviewed (fail closed).
const CC_BY_4 = { commercialReuse: 'conditional', storageCaching: 'permitted', commercialDisplay: 'conditional', derivatives: 'conditional', redistribution: 'conditional', exportDownload: 'conditional', publicRepository: 'unknown' } as const;

export const PUBLIC_SOURCES: PublicSource[] = [
  {
    id: 'worldbank.wdi', publisher: 'World Bank', datasetName: 'World Development Indicators',
    originalUrl: 'https://data.worldbank.org/country/grenada', accessUrl: 'https://api.worldbank.org/v2/', allowedHosts: ['api.worldbank.org'],
    status: 'amber', licenceName: 'CC BY 4.0 (most series); some series carry third-party terms',
    licenceUrl: 'https://www.worldbank.org/ext/en/legal/terms-conditions/datasets', ...CC_BY_4,
    attribution: 'Source: World Bank, World Development Indicators (CC BY 4.0).',
    thirdPartyRestrictions: 'Series compiled from third parties (for example IEA energy balances) may carry their own terms; checked per indicator from its metadata.',
    geographicCoverage: 'World Bank member economies; Caribbean territories listed in territories.ts (Montserrat is not covered).',
    temporalCoverage: 'Annual, 1960 onward (varies by series).', updateFrequency: 'Several times a year (dataset "lastupdated" date).',
    lastLicenceReview: null, verification: 'pending', reviewer: 'Tropos engineering (evidence check); REAP legal confirmation requested',
    qualityLimitations: 'Annual national figures, often 2–4 years behind; some values are World Bank estimates; recent years frequently missing.',
    integration: 'adapter_ready', note: 'Indicators become GREEN individually when their own metadata states CC BY 4.0.',
  },
  {
    id: 'nasa.power', publisher: 'NASA Langley Research Center (POWER project)', datasetName: 'NASA POWER meteorology and solar',
    originalUrl: 'https://power.larc.nasa.gov/', accessUrl: 'https://power.larc.nasa.gov/api/', allowedHosts: ['power.larc.nasa.gov'],
    status: 'amber', licenceName: null, licenceUrl: 'https://power.larc.nasa.gov/docs/referencing/', ...UNKNOWN,
    attribution: 'Data obtained from the NASA Langley Research Center POWER Project funded through the NASA Earth Science Directorate Applied Science Program (wording to confirm on the referencing page).',
    thirdPartyRestrictions: null, geographicCoverage: 'Global grid (about 0.5° × 0.625° for meteorology).', temporalCoverage: '1981 onward (solar), daily/monthly/climatology.',
    updateFrequency: 'Near real time to monthly.', lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned',
    qualityLimitations: 'Modelled and satellite-derived; coarse grid; for resource assessment only, never a substitute for measured inverter or meter data.',
    integration: 'blocked', note: 'Host not reachable from the development environment (6 Dec 2026). Adapter planned in 6.7.3.',
  },
  {
    id: 'solargis.gsa', publisher: 'World Bank Group / ESMAP (prepared by Solargis)', datasetName: 'Global Solar Atlas',
    originalUrl: 'https://globalsolaratlas.info/downloads/grenada', accessUrl: null, allowedHosts: [],
    status: 'amber', licenceName: 'CC BY 4.0 (to verify, with additional terms)', licenceUrl: 'https://globalsolaratlas.info/support/faq', ...UNKNOWN,
    attribution: null, thirdPartyRestrictions: 'Additional terms on the site; no documented bulk API assumed.',
    geographicCoverage: 'Global; country downloads.', temporalCoverage: 'Long-term averages.', updateFrequency: 'Irregular (model versions).',
    lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned', qualityLimitations: 'Long-term modelled averages, not year-specific.',
    integration: 'reference_only', note: 'Register only. No automated download.',
  },
  {
    id: 'unfccc.ndc', publisher: 'UNFCCC secretariat', datasetName: 'NDC Registry and national submissions',
    originalUrl: 'https://unfccc.int/NDCREG', accessUrl: null, allowedHosts: [],
    status: 'amber', licenceName: 'UNFCCC terms of use', licenceUrl: 'https://unfccc.int/this-site/terms-of-use', ...UNKNOWN,
    attribution: null, thirdPartyRestrictions: 'Submissions are the Parties\' documents; reuse rights for extracted figures to confirm.',
    geographicCoverage: 'UNFCCC Parties.', temporalCoverage: 'NDC versions since 2015.', updateFrequency: 'On submission.',
    lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned',
    qualityLimitations: 'Documents, not datasets; targets may be economy-wide and conditional.',
    integration: 'reference_only', note: 'Document references and links only; no copied text, charts or extracted datasets.',
  },
  {
    id: 'osm', publisher: 'OpenStreetMap contributors', datasetName: 'OpenStreetMap',
    originalUrl: 'https://www.openstreetmap.org/copyright', accessUrl: null, allowedHosts: [],
    status: 'amber', licenceName: 'ODbL 1.0', licenceUrl: 'https://www.openstreetmap.org/copyright',
    commercialReuse: 'conditional', redistribution: 'conditional', storageCaching: 'conditional', derivatives: 'conditional',
    commercialDisplay: 'conditional', exportDownload: 'conditional', publicRepository: 'unknown',
    attribution: '© OpenStreetMap contributors', thirdPartyRestrictions: 'Share-alike for derived databases; tile servers have a separate usage policy (no bulk or commercial-scale use of the public tiles).',
    geographicCoverage: 'Global.', temporalCoverage: 'Current state with history.', updateFrequency: 'Continuous.',
    lastLicenceReview: null, verification: 'pending', reviewer: 'unassigned',
    qualityLimitations: 'Community-maintained; completeness varies by island.',
    integration: 'reference_only', note: 'AMBER until the share-alike separation (OSM-derived tables apart from customer data) is implemented and reviewed.',
  },
  {
    id: 'openchargemap', publisher: 'Open Charge Map', datasetName: 'Open Charge Map POI data',
    originalUrl: 'https://openchargemap.org/develop/api', accessUrl: 'https://api.openchargemap.io/v3/', allowedHosts: ['api.openchargemap.io'],
    status: 'amber', licenceName: 'Per record and provider (open-data filter)', licenceUrl: 'https://www.openchargemap.org/about/terms', ...UNKNOWN,
    attribution: null, thirdPartyRestrictions: 'Some data providers restrict reuse; user comments and photos excluded.',
    geographicCoverage: 'Global.', temporalCoverage: 'Current listings (community-submitted).', updateFrequency: 'Continuous.',
    lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned',
    qualityLimitations: 'Listings are not live availability and may be out of date.',
    integration: 'blocked', note: 'Needs an API key (none issued; none created). Adapter to be built against labelled fixtures in 6.7.3.',
  },
  {
    id: 'grenlec.reports', publisher: 'GRENLEC', datasetName: 'Annual reports and published rates',
    originalUrl: 'https://grenlec.com/ourcompany/annualreports/', accessUrl: null, allowedHosts: [], status: 'amber',
    licenceName: null, licenceUrl: null, ...UNKNOWN, attribution: null, thirdPartyRestrictions: 'Copyright of the company; reuse not granted.',
    geographicCoverage: 'Grenada.', temporalCoverage: 'Annual.', updateFrequency: 'Annual.', lastLicenceReview: null, verification: 'unverified',
    reviewer: 'unassigned', qualityLimitations: 'Company publications; definitions vary by year.', integration: 'reference_only',
    note: 'Permission request listed in docs/public-data/permission-requests.md.',
  },
  {
    id: 'purc.gd', publisher: 'Public Utilities Regulatory Commission (Grenada)', datasetName: 'Regulatory publications',
    originalUrl: 'https://www.purc.gd/', accessUrl: null, allowedHosts: [], status: 'amber', licenceName: null, licenceUrl: null, ...UNKNOWN,
    attribution: null, thirdPartyRestrictions: null, geographicCoverage: 'Grenada.', temporalCoverage: 'Varies.', updateFrequency: 'Irregular.',
    lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned', qualityLimitations: 'Documents.', integration: 'reference_only', note: '',
  },
  {
    id: 'caricom', publisher: 'CARICOM Secretariat', datasetName: 'Member states and publications', originalUrl: 'https://caricom.org/',
    accessUrl: null, allowedHosts: [], status: 'amber', licenceName: null, licenceUrl: null, ...UNKNOWN, attribution: null, thirdPartyRestrictions: null,
    geographicCoverage: 'CARICOM.', temporalCoverage: 'Current.', updateFrequency: 'Irregular.', lastLicenceReview: null, verification: 'unverified',
    reviewer: 'unassigned', qualityLimitations: 'Membership list to verify (territories.ts).', integration: 'reference_only', note: '',
  },
  {
    id: 'ccreee', publisher: 'CARICOM Centre for Renewable Energy and Energy Efficiency', datasetName: 'Publications and energy data',
    originalUrl: 'https://www.ccreee.org/', accessUrl: null, allowedHosts: [], status: 'amber', licenceName: null, licenceUrl: null, ...UNKNOWN,
    attribution: null, thirdPartyRestrictions: null, geographicCoverage: 'CARICOM.', temporalCoverage: 'Varies.', updateFrequency: 'Irregular.',
    lastLicenceReview: null, verification: 'unverified', reviewer: 'unassigned', qualityLimitations: 'Documents.', integration: 'reference_only', note: '',
  },
  {
    id: 'irena', publisher: 'IRENA', datasetName: 'IRENASTAT and data tools', originalUrl: 'https://www.irena.org/Data/Downloads/Tools',
    accessUrl: null, allowedHosts: [], status: 'red', licenceName: 'IRENA terms and conditions', licenceUrl: 'https://www.irena.org/terms-and-conditions',
    ...UNKNOWN, commercialReuse: 'not_permitted', attribution: null,
    thirdPartyRestrictions: 'General terms restrict use to non-commercial purposes unless other terms or written permission apply.',
    geographicCoverage: 'Global.', temporalCoverage: 'Annual.', updateFrequency: 'Annual.', lastLicenceReview: null, verification: 'pending',
    reviewer: 'unassigned', qualityLimitations: '—', integration: 'reference_only', note: 'Not ingested into a commercial dataset. Permission request listed.',
  },
];

export const sourceById = (id: string) => PUBLIC_SOURCES.find((s) => s.id === id) ?? null;

/** World Bank indicators in scope for 6.7.1. Unit is what Tropos displays; the API value is used unchanged. */
export const WB_INDICATORS: { code: string; name: string; unit: string; decimals: number }[] = [
  { code: 'SP.POP.TOTL', name: 'Population, total', unit: 'people', decimals: 0 },
  { code: 'NY.GDP.MKTP.CD', name: 'GDP (current US$)', unit: 'USD', decimals: 0 },
  { code: 'EG.ELC.ACCS.ZS', name: 'Access to electricity (% of population)', unit: '%', decimals: 1 },
  { code: 'EG.ELC.RNEW.ZS', name: 'Renewable electricity output (% of total electricity output)', unit: '%', decimals: 1 },
  { code: 'EG.ELC.RNWX.ZS', name: 'Electricity production from renewable sources, excluding hydroelectric (% of total)', unit: '%', decimals: 1 },
  { code: 'EG.FEC.RNEW.ZS', name: 'Renewable energy consumption (% of total final energy consumption)', unit: '%', decimals: 1 },
  { code: 'EG.USE.ELEC.KH.PC', name: 'Electric power consumption (kWh per capita)', unit: 'kWh per person', decimals: 0 },
  { code: 'EG.ELC.LOSS.ZS', name: 'Electric power transmission and distribution losses (% of output)', unit: '%', decimals: 1 },
];

/** What kind of data each ingested source provides (contracts.ts QualityClass). National-statistics routes
 *  (profile, compare, CSV) serve only 'official_statistic' sources; point models and listings have their own routes. */
export const SOURCE_QUALITY: Record<string, import('./contracts').QualityClass> = {
  'worldbank.wdi': 'official_statistic',
  'nasa.power': 'modelled_resource',
  openchargemap: 'community_reported',
};
export const NATIONAL_STAT_SOURCES = Object.entries(SOURCE_QUALITY).filter(([, k]) => k === 'official_statistic').map(([id]) => id);
