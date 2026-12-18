# Public data source register

**Source of truth:** `packages/shared/src/public-data/sources.ts`. This page is a readable summary, also served by `GET /v1/public-data/sources` and shown in Transition → Public data.

**World Bank indicators (evidence: each indicator's own metadata in the 2026-11-11 snapshot, all `License_Type: CC BY-4.0`):**

| Indicator | Original provider (from the metadata) | Display | API | Export | Derived figures | Public repository |
|---|---|---|---|---|---|---|
| SP.POP.TOTL | UN World Population Prospects; national statistical offices | Yes | Yes | Yes | Yes | No (pending review) |
| NY.GDP.MKTP.CD | National statistical organisations and central banks; OECD national accounts | Yes | Yes | Yes | Yes | No |
| EG.ELC.ACCS.ZS | SDG 7.1.1 Electrification Dataset, World Bank (ESMAP) | Yes | Yes | Yes | Yes | No |
| EG.ELC.RNEW.ZS, EG.ELC.RNWX.ZS, EG.FEC.RNEW.ZS, EG.USE.ELEC.KH.PC, EG.ELC.LOSS.ZS | IEA Energy Statistics Data Browser (International Energy Agency) | Yes, with World Bank and IEA attribution | **No** | **No** | **No** | No |

The IEA rows are held at display only because the World Bank licence string does not settle the IEA's own terms for redistribution and derived works (permission request #1). The World Bank dataset terms pages (worldbank.org terms-conditions/datasets, datacatalog public-licenses) could not be opened from the development environment; the review is pending.

**Status as of 6 Dec 2026.** No licence page could be opened from the development environment: its network policy blocks the publishers' hosts. Statuses therefore stay conservative, and every "pending" item must be checked on the live page before the status changes.

| Source | Publisher | Licence (as recorded) | Status | Integration | Notes |
|---|---|---|---|---|---|
| `worldbank.wdi` | World Bank: World Development Indicators | CC BY 4.0 for most series; some carry third-party terms | **AMBER** (source); all 8 indicators GREEN per their own metadata (below) | **Ingested** (dataset 2026-11-11, 2,912 observations) | Per-indicator evidence and original provider stored; IEA-derived series display-only |
| `nasa.power` | NASA Langley Research Center, POWER project | To confirm on the referencing page | AMBER | Blocked: host not reachable | Resource assessment only; never a substitute for measured data |
| `solargis.gsa` | World Bank Group / ESMAP (Solargis): Global Solar Atlas | CC BY 4.0, to verify with additional terms | AMBER | Reference only | No bulk API assumed |
| `unfccc.ndc` | UNFCCC: NDC Registry | UNFCCC terms of use | AMBER | Reference only | Document links only; no copied text, charts or extracted datasets |
| `osm` | OpenStreetMap contributors | ODbL 1.0 | AMBER | Reference only | Share-alike separation to implement; no use of public tile servers at scale |
| `openchargemap` | Open Charge Map | Per record and provider | AMBER | Blocked: needs an API key (none created) | Listings are not live availability |
| `grenlec.reports` | GRENLEC | Not granted | AMBER | Reference only | Permission request listed |
| `purc.gd` | PURC Grenada | Unknown | AMBER | Reference only | |
| `caricom` | CARICOM Secretariat | Unknown | AMBER | Reference only | Membership list in `territories.ts`, marked for verification |
| `ccreee` | CCREEE | Unknown | AMBER | Reference only | |
| `irena` | IRENA | Terms restrict use to non-commercial purposes by default | **RED** | Reference only | Not ingested into a commercial dataset |

**Reference facts from the Phase 6.7 brief** (World Bank display values for Grenada; Grenada NDC 3.0):
- They are **not** entered as data.
- The World Bank values will come from the API itself, as exact values with their dataset version, once a snapshot is ingested.
- The NDC items need rights clearance first.
