# Pilot pathways (Phase C.6.4)

This document describes how a first pilot customer is brought onto Tropos today, using synthetic or documented public data. Every step listed as software is tested (see Evidence).

**Nothing here sets a price, tax rate, contract term or settlement arrangement.** Those are decisions for REAP, listed as decision points. Live billing, settlement, payments and equipment control stay off.

## Common steps (every commercial pilot)

| # | Step | Who | How | Evidence |
|---|---|---|---|---|
| 1 | Create the organisation (kind, territory, products, plan id) | REAP platform administrator | Operations → Organisations, or `POST /v1/tenants`. The administrator invitation is created with it | `c6-pilot-pathways.test.ts`; e2e "platform admin onboards an organisation" |
| 2 | Configure the product entitlement: plan, licensed quantities (users, sites, chargers, vehicles), trial if any, agreement reference | REAP platform administrator | Operations → Subscriptions (`POST /v1/platform/subscriptions`). Until then, licensed things cannot be created (enforce mode) | e2e "workflow 10"; pilot test |
| 3 | Invite the organisation administrator | REAP | Single-use link, valid 7 days, bound to the address. In production it is e-mailed (**delivery not built**) | C.3 invitation tests |
| 4 | Roles and permissions | Organisation administrator | Users & access → invite with the least role needed. Administrators cannot grant platform roles or invite themselves | Pilot test; e2e "organisation admin invites a driver" |
| 5 | First assets | Organisation staff | Sites (`POST /v1/sites`, created as *planned*), vehicles (single or CSV import with a line-by-line dry run), Energy sites (`POST /v1/energy/sites`) | Pilot test; C.2.2 import tests |
| 6 | A meaningful dashboard | Organisation staff | Fleet readiness, network sites, Energy site overview. Missing data is shown as "—", never 0 | Pilot test |
| 7 | First business workflow | Organisation staff | Fleet: assign a vehicle to a driver. Network: site planned, then commissioning. Energy: commissioning work order | Pilot test; C.5.4 and C.6.1 journeys |
| 8 | Available and unavailable integrations | Everyone | Users & access → **Getting started** → "Which integrations are available" (`/v1/integrations/register`): level, evidence and blocker for each | e2e C.6.4 |

The organisation administrator's **Getting started** checklist (Operations → Users & access) shows steps 2 and 4–8 from live usage.

## Pathways

| Customer | Plan id (demonstration catalogue) | Roles | First assets | First workflow | Not available yet |
|---|---|---|---|---|---|
| **EV fleet operator** | `fleet_per_vehicle` | `org_admin`, `fleet_manager`, `fleet_driver` | Vehicles (CSV import) | Assignment to a driver; readiness and departures | Live telematics (OEM consent flows are built; no OEM is connected) |
| **Charging network operator** | `cpo_per_charger` | `org_admin`, `charge_operator` | Sites (planned), chargers | Tariff versioning, support cases, maintenance (C.6.1) | A live CSMS (CitrineOS adapter built, not verified live); a payment provider (simulated only) |
| **Renewable installer or asset manager** | `energy_per_site` | `org_admin`, `energy_manager`, `om_technician`, `energy_owner` | Energy sites | Commissioning and corrective work orders, reports with sign-off | Vendor connectors are read-only and off until credentials and a test plan are authorised (Huawei, SolarEdge) |
| **Government energy department** | Tropos Transition (no commercial plan) | Transition contributor, reviewer, publisher, viewer | Jurisdiction, agencies, systems (C.5.2) | Submission → review → approval → publication by different people | Production identity provider; methodology approval; institutional mandate |
| **Regional energy transition institution** | Tropos Transition, regional | Regional analyst | — | Regional comparison of opted-in, published indicators | Opt-in decisions by each jurisdiction |

Government and regional pathways are onboarded by a platform administrator: Transition → Onboarding, including invitations (C.6.2). The step-by-step checklist is in `docs/qa/c4-jurisdiction-onboarding-checklist.md`.

## Decision points for REAP (none decided here)

| Decision | Where it would be configured | Today |
|---|---|---|
| Prices, discounts, currencies per plan | The agreement; `priceRef` on the subscription | Not held in Tropos (`priced: false`) |
| Tax treatment and invoicing | Accounting system | Usage figures are measurements, not invoices |
| Trial length and conversion | `trialDays` on the subscription | Optional, set per customer |
| Host revenue share (charging at third-party sites) | Site agreement; host statement | Report exists; terms are not in Tropos |
| Payment provider and settlement | Payments capability | Simulated provider only |
| Which integrations a pilot may connect, and its test plan | docs/06-integrations.md | All live connections off |
| Support hours and response targets | Support process | The design's targets are shown as samples |

## Pilot administrator checklist (to copy into the pilot plan)

1. Agreement signed: scope, duration, data handling, exit.
2. Organisation created, and entitlement set with the agreed licensed quantities.
3. Administrator invited and signed in. Their MFA status is checked once a production identity provider exists.
4. Roles assigned with least privilege; the list reviewed in Users & access.
5. First assets registered. For an import, the dry run must be clean.
6. Dashboard reviewed with the customer: "—" means unknown, never zero; SYNTHETIC labels are understood.
7. First workflow completed together.
8. Integrations: the customer has read the availability list; nothing live is promised.
9. Support contact agreed (UX-01: the help content still needs the owner's support channel).
10. Backup and restore rehearsed in the hosting environment before any real data is entered.
