# 47 · Caribbean expansion: regional configuration

**Status:** the mechanism is implemented and tested. Only Grenada is configured. Tropos seeds **no**
tax, tariff or emission values for other territories. Nothing in this document is a regulatory or
tax compliance claim.

## 1 · How territories are managed

| Item | Where |
|---|---|
| Configuration fields | `territories`: currency, IANA time zone, standard UTC offset, VAT (basis points) and a *verified* flag, emission factor id, locale, utility, regulatory notes, **source citation**, status, version |
| History | `territory_versions`: an immutable snapshot for every change, with a reason and who made it. Database triggers block update and delete. |
| API | `GET /v1/territories` (public); `POST /v1/platform/territories` and `GET /v1/platform/territories/{code}/history` (platform admin) |
| Going live | A new territory is always `planned`. Activation is the approval kind `territory_activate` and needs **a second platform admin**. Readiness is checked at request time and again at decision time. |
| Readiness rules | Currency supported by the money type; valid IANA zone; UTC offset set; VAT marked verified; registered emission factor; source citation present |
| Guards | Organisations can only be onboarded into an **active** territory. The currency of an active territory cannot change, because wallets, tariffs and statements are held in it. |
| Currencies | XCD, USD, BBD, TTD, JMD, BSD, KYD, BZD, GYD. Display conversion exists only for XCD↔USD, at the ECCB peg. Other pairs raise an error instead of using an invented rate. |
| Energy | Site summaries, performance and reports use the territory's currency and emission factor. Portfolio money totals are never summed across currencies. |
| Emission factors | Versioned in `packages/shared/src/domain/emissions.ts` with method, source, vintage and status. A territory without a registered factor cannot go live. |

## 2 · Candidate territories: what is known and what REAP must obtain

Columns marked **obtain** must be filled from a primary source, such as the revenue authority, the
regulator, the utility tariff schedule or the UNFCCC/CDM baseline. The citation goes in `source_note`.

| Territory | ISO | Currency | Standard time | Main utility (verify) | VAT / tax | Tariffs | Grid emission factor |
|---|---|---|---|---|---|---|---|
| Grenada | GD | XCD | UTC−4 | GRENLEC | 15 % *flagged for verification* | Placeholder per site | CDM PSB0023 *(lapsed vintage; verify)* |
| Saint Lucia | LC | XCD | UTC−4 | LUCELEC | obtain | obtain | obtain |
| St Vincent & the Grenadines | VC | XCD | UTC−4 | VINLEC | obtain | obtain | obtain |
| Dominica | DM | XCD | UTC−4 | DOMLEC | obtain | obtain | obtain |
| Antigua & Barbuda | AG | XCD | UTC−4 | APUA | obtain | obtain | obtain |
| St Kitts & Nevis | KN | XCD | UTC−4 | SKELEC / NEVLEC | obtain | obtain | obtain |
| Barbados | BB | BBD | UTC−4 | Barbados Light & Power | obtain | obtain | obtain |
| Trinidad & Tobago | TT | TTD | UTC−4 | T&TEC | obtain | obtain | obtain |
| Guyana | GY | GYD | UTC−4 | GPL | obtain | obtain | obtain |
| Jamaica | JM | JMD | UTC−5 | JPS | obtain | obtain | obtain |
| Cayman Islands | KY | KYD | UTC−5 | CUC | obtain | obtain | obtain |
| Belize | BZ | BZD | UTC−6 | BEL | obtain | obtain | obtain |
| The Bahamas | BS | BSD | UTC−5 **with DST** | BPL | obtain | obtain | obtain |

**Known limitation:** `utc_offset_hours` is the standard offset. It is used for the 06:00–18:00
daylight window in availability KPIs. Report day buckets use the IANA zone, so they are DST-correct.
For a DST territory such as The Bahamas, the daylight-window KPIs would be off by an hour during
summer time until the calculation moves to the IANA zone. That change is about 4 h of work and is
needed before activating any DST territory.

**Also per territory:** the data-protection law and the regulator's position on charging resale;
payment providers available locally (see `docs/48-payments.md` once written); language. All listed
territories are English-speaking (`en`). French Creole is used informally in Dominica and Saint
Lucia, but the UI is not localised for it.

## 3 · Procedure to add a territory

1. A platform admin `POST`s the configuration with a reason. It is saved as `planned`, and the response lists readiness blockers.
2. Obtain VAT treatment for charging services and energy services from a tax adviser. Set `vatVerified: true` and cite the source.
3. Register an emission factor (method, source, vintage) in `emissions.ts` through a reviewed code change, then reference it.
4. Request `territory_activate`. A second platform admin reviews the version history and approves.
5. Onboard organisations. Their sites and tariffs then use the territory's currency and tax.

Effort per territory, once the source information exists: roughly 2–4 h of configuration and review. Legal, tax and regulatory advice comes on top.
