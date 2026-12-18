// Caribbean territories for public-data intelligence (Phase 6.7; restructured in 6.7.3).
//
// WHAT THIS IS. A registry of places, kept apart from three things it is easily confused with:
//   1. Regional MEMBERSHIP (CARICOM, OECS): political status, with a classification, an effective date and the
//      evidence for it. Recorded per organisation in `memberships`, with history where it changed.
//   2. STATISTICAL COVERAGE: whether a dataset has a series for the place (`coverage`). Membership never implies
//      coverage. No coverage is shown as "no series", never as zero or an estimate.
//   3. CLIMATE REPORTING: only sovereign UNFCCC Parties submit their own NDC. Overseas territories and French
//      overseas regions are covered by their administering state's reporting (`climateReporting`); the registry never
//      implies that each territory submits a national NDC.
//
// VERIFICATION. Every membership states where it comes from and whether it has been checked:
//   evidence 'repository'      Tropos repository knowledge (Phase 6.7.1)
//   evidence 'owner-reported'  stated in an owner brief (Phase 6.7.2 / 6.7.3), with the owner's dates and source pages
//   verifiedOn                 the date an engineer read the official page and confirmed the entry; null = not yet.
// On 6 December 2026 the development environment's network policy refused caricom.org, pressroom.oecs.int and
// oecs.int (HTTP 403 from the egress proxy), so NO entry is engineering-verified yet. The owner reported (checked
// 6 Dec 2026): CARICOM has 15 full and 8 associate members; Martinique became an associate member on 16 June 2026 and
// French Guiana on 7 July 2026; the OECS has 7 Protocol Members and 5 Associate Members including Saint Martin. This
// registry lists 7 CARICOM associate members: the eighth named on caricom.org is not identified here and must be
// added from the official page, not guessed (`KNOWN_GAPS`).

export type CaricomStatus = 'full' | 'associate' | null;
export type OecsStatus = 'full' | 'associate' | null;
export type Organisation = 'CARICOM' | 'OECS';
export type PoliticalStatus = 'sovereign' | 'uk_overseas_territory' | 'french_overseas_region' | 'french_overseas_collectivity';

export interface MembershipRecord {
  organisation: Organisation;
  /** CARICOM: 'full' (Member State) or 'associate'. OECS: 'full' (Protocol Member) or 'associate'. */
  classification: 'full' | 'associate';
  /** ISO date the membership took effect, when known from the evidence; null = not recorded (never guessed). */
  effectiveDate: string | null;
  evidence: 'repository' | 'owner-reported';
  /** Official page to check (and, once checked, the page that confirmed it). */
  sourceUrl: string;
  /** Date an engineer confirmed the entry on `sourceUrl`; null = unverified. */
  verifiedOn: string | null;
  /** Earlier changes, oldest first (e.g. application, observer status), when relevant. */
  history?: { date: string | null; change: string }[];
}

export interface PublicTerritory {
  /** Stable Tropos identifier ("ter_" + ISO 3166-1 alpha-3, lower case); never reused. */
  id: string;
  iso2: string;
  iso3: string;
  name: string;
  politicalStatus: PoliticalStatus;
  /** For non-sovereign territories, the state that administers them (ISO alpha-2). */
  administeringState: string | null;
  memberships: MembershipRecord[];
  /** Derived from `memberships` (kept for existing screens). */
  caricom: CaricomStatus;
  oecs: OecsStatus;
  /** World Bank API country code; null = the World Bank publishes no series for it ("no series", never filled in). */
  wbCode: string | null;
  coverage: { worldBank: boolean; nasaPower: 'point-only'; openChargeMap: 'unknown' };
  unfcccParty: boolean;
  climateReporting: 'own_ndc' | 'via_administering_state';
  /** Kept for existing screens: the evidence of the CARICOM (else OECS) membership. */
  membershipSource: 'repository' | 'owner-brief';
}

const CARICOM_PAGE = 'https://caricom.org/member-states-and-associate-members/';
const OECS_PAGE = 'https://oecs.int/en/who-we-are/member-states';

type Seed = [iso2: string, iso3: string, name: string, status: PoliticalStatus, admin: string | null, wb: string | null, caricom: CaricomStatus, oecs: OecsStatus, extra?: Partial<Record<Organisation, Partial<MembershipRecord>>>];

const SEEDS: Seed[] = [
  // CARICOM Member States (15). Montserrat is a full member although a UK Overseas Territory.
  ['GD', 'GRD', 'Grenada', 'sovereign', null, 'GD', 'full', 'full'],
  ['BB', 'BRB', 'Barbados', 'sovereign', null, 'BB', 'full', null],
  ['LC', 'LCA', 'Saint Lucia', 'sovereign', null, 'LC', 'full', 'full'],
  ['VC', 'VCT', 'Saint Vincent and the Grenadines', 'sovereign', null, 'VC', 'full', 'full'],
  ['DM', 'DMA', 'Dominica', 'sovereign', null, 'DM', 'full', 'full'],
  ['AG', 'ATG', 'Antigua and Barbuda', 'sovereign', null, 'AG', 'full', 'full'],
  ['KN', 'KNA', 'Saint Kitts and Nevis', 'sovereign', null, 'KN', 'full', 'full'],
  ['TT', 'TTO', 'Trinidad and Tobago', 'sovereign', null, 'TT', 'full', null],
  ['JM', 'JAM', 'Jamaica', 'sovereign', null, 'JM', 'full', null],
  ['GY', 'GUY', 'Guyana', 'sovereign', null, 'GY', 'full', null],
  ['SR', 'SUR', 'Suriname', 'sovereign', null, 'SR', 'full', null],
  ['BZ', 'BLZ', 'Belize', 'sovereign', null, 'BZ', 'full', null],
  ['BS', 'BHS', 'The Bahamas', 'sovereign', null, 'BS', 'full', null],
  ['HT', 'HTI', 'Haiti', 'sovereign', null, 'HT', 'full', null],
  ['MS', 'MSR', 'Montserrat', 'uk_overseas_territory', 'GB', null, 'full', 'full'],
  // CARICOM Associate Members (7 listed here; 8 reported by the owner).
  ['AI', 'AIA', 'Anguilla', 'uk_overseas_territory', 'GB', null, 'associate', 'associate'],
  ['BM', 'BMU', 'Bermuda', 'uk_overseas_territory', 'GB', 'BM', 'associate', null],
  ['VG', 'VGB', 'British Virgin Islands', 'uk_overseas_territory', 'GB', 'VG', 'associate', 'associate'],
  ['KY', 'CYM', 'Cayman Islands', 'uk_overseas_territory', 'GB', 'KY', 'associate', null],
  ['TC', 'TCA', 'Turks and Caicos Islands', 'uk_overseas_territory', 'GB', 'TC', 'associate', null],
  ['MQ', 'MTQ', 'Martinique', 'french_overseas_region', 'FR', null, 'associate', 'associate', {
    CARICOM: { evidence: 'owner-reported', effectiveDate: '2026-06-16', sourceUrl: 'https://caricom.org/martinique-joins-caricom/' },
  }],
  ['GF', 'GUF', 'French Guiana', 'french_overseas_region', 'FR', null, 'associate', null, {
    CARICOM: { evidence: 'owner-reported', effectiveDate: '2026-07-07', sourceUrl: 'https://caricom.org/french-guiana-becomes-the-eighth-associate-member-of-caricom/' },
  }],
  // OECS Associate Members that are not CARICOM members (owner-reported: 5 OECS associates including Saint Martin).
  ['GP', 'GLP', 'Guadeloupe', 'french_overseas_region', 'FR', null, null, 'associate'],
  ['MF', 'MAF', 'Saint Martin', 'french_overseas_collectivity', 'FR', null, null, 'associate', {
    OECS: { evidence: 'owner-reported', sourceUrl: 'https://pressroom.oecs.int/saint-martins-accession-to-the-oecs-a-landmark-development-for-regional-integration' },
  }],
];

const membership = (org: Organisation, classification: 'full' | 'associate', over?: Partial<MembershipRecord>): MembershipRecord => ({
  organisation: org, classification, effectiveDate: null, evidence: 'repository', sourceUrl: org === 'CARICOM' ? CARICOM_PAGE : OECS_PAGE, verifiedOn: null, ...over,
});

export const CARIBBEAN_TERRITORIES: PublicTerritory[] = SEEDS.map(([iso2, iso3, name, politicalStatus, admin, wb, caricom, oecs, extra]) => {
  const memberships = [
    ...(caricom ? [membership('CARICOM', caricom, extra?.CARICOM)] : []),
    ...(oecs ? [membership('OECS', oecs, extra?.OECS)] : []),
  ];
  return {
    id: `ter_${iso3.toLowerCase()}`, iso2, iso3, name, politicalStatus, administeringState: admin, memberships, caricom, oecs, wbCode: wb,
    coverage: { worldBank: wb !== null, nasaPower: 'point-only', openChargeMap: 'unknown' },
    unfcccParty: politicalStatus === 'sovereign',
    climateReporting: politicalStatus === 'sovereign' ? 'own_ndc' : 'via_administering_state',
    membershipSource: (memberships[0]?.evidence === 'owner-reported' ? 'owner-brief' : 'repository'),
  };
});

/** True only when every membership has been confirmed on its official page (verifiedOn set). */
export const membershipVerified = CARIBBEAN_TERRITORIES.every((t) => t.memberships.every((m) => m.verifiedOn !== null));

/** Counts the registry holds versus what the owner reported, so screens can say the registry is incomplete. */
export const MEMBERSHIP_COUNTS = {
  reported: { caricomFull: 15, caricomAssociate: 8, oecsProtocol: 7, oecsAssociate: 5, reportedOn: '2026-12-06', by: 'owner' as const },
  registry: {
    caricomFull: CARIBBEAN_TERRITORIES.filter((t) => t.caricom === 'full').length,
    caricomAssociate: CARIBBEAN_TERRITORIES.filter((t) => t.caricom === 'associate').length,
    oecsProtocol: CARIBBEAN_TERRITORIES.filter((t) => t.oecs === 'full').length,
    oecsAssociate: CARIBBEAN_TERRITORIES.filter((t) => t.oecs === 'associate').length,
  },
};

export const KNOWN_GAPS = [
  'CARICOM: the owner reports 8 associate members; this registry lists 7. Identify the eighth on caricom.org (do not infer it).',
  'No membership has been engineering-verified: caricom.org and oecs.int were unreachable from the development environment on 6 December 2026.',
  'Effective dates are recorded only where an owner brief gave them (Martinique, French Guiana); all others are null until checked.',
];

/** CARICOM members (full and associate): the default set for regional comparison. */
export const CARICOM_TERRITORIES = CARIBBEAN_TERRITORIES.filter((t) => t.caricom !== null);

export const territoryByIso2 = (code: string) => CARIBBEAN_TERRITORIES.find((t) => t.iso2 === code.toUpperCase()) ?? null;
