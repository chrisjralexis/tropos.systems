# C.9H-3 · Tropos Edge gateway procurement specification (draft for REAP decision)

**Status:** draft requirements for requesting quotes. **No supplier is approved, no quote has been requested, no
purchase is authorised, and no supplier has been contacted.** Model names below are *categories to evaluate*, taken
from [docs/98 §6](98-field-edge-contracts-and-plan.md#6-edge-reference-hardware-categories-for-c9h-no-supplier-approved);
none is recommended until the laboratory ([docs/100](100-c9h-edge-laboratory-plan.md)) has tested it. Every
specification a supplier states must be verified from the manufacturer's own datasheet or documentation, and is
recorded with its source. Items marked **OWNER** are REAP's decisions; **ELECTRICAL** items are set by qualified
electrical personnel. No prices are given here.

## 1. What is being procured (two stages)

| Stage | Quantity | Purpose |
|---|---|---|
| Evaluation | **OWNER** (suggest one or two units per category, at most two categories) | Laboratory tests L1–L14 (docs/100) |
| Pilot (later, separate approval) | **OWNER**, after the laboratory report | Only for installations whose owners have agreed in writing |

## 2. Categories to evaluate

| Category | Examples to evaluate (not approved) | Use |
|---|---|---|
| A. Laboratory gateway | Commodity ARM64 single-board computer (Raspberry Pi-class) in an enclosure | Low-cost bench work; not for installation outdoors |
| B. Industrial DIN-rail gateway | Industrial ARM64 or x86-64 Linux gateways (classes such as Moxa, Revolution Pi, Seeed reComputer/reTerminal; others welcome) | Candidate for pilot installations |

## 3. Mandatory requirements (a quote not meeting these is not evaluated)

| Id | Requirement | How verified |
|---|---|---|
| M1 | Runs a maintained Linux distribution on ARM64 or x86-64 for which Node.js 22 LTS has official builds | Datasheet / OS documentation; L1 |
| M2 | At least one Ethernet port (two preferred: equipment side and uplink side) | Datasheet |
| M3 | For category B: an **electrically isolated** RS-485 interface (built-in or via a specified isolated module), or a documented isolated Modbus RTU/TCP gateway | Datasheet with the isolation statement; **ELECTRICAL** confirms suitability |
| M4 | Non-volatile storage with a stated endurance figure (industrial or high-endurance flash/eMMC/SSD) and capacity for the agent's queue | Datasheet; L12 compares measured writes with the endurance figure |
| M5 | Hardware real-time clock or reliable time synchronisation | Datasheet; L9 |
| M6 | The supplier publishes security updates for the OS image (or the OS is a standard distribution REAP can update) for a stated period | Supplier statement with dates |
| M7 | No mandatory vendor cloud, remote-access service or telemetry that cannot be disabled | Supplier statement; laboratory network capture |
| M8 | Documentation available in English: datasheet, installation manual, OS image and recovery procedure | Provided with the quote |
| M9 | Operating temperature and humidity ranges stated by the manufacturer, to be compared by **ELECTRICAL** with the intended enclosure location | Datasheet |

## 4. Desirable requirements (scored)

| Id | Requirement | Weight (**OWNER** may change) |
|---|---|---|
| D1 | Hardware-backed key storage (TPM 2.0 or secure element) usable from Linux | High |
| D2 | Secure or verified boot | Medium |
| D3 | Optional LTE modem (with the bands used in Grenada and the Eastern Caribbean confirmed by the supplier) | Medium |
| D4 | Wide-range DC power input suitable for the site's supply, and a stated surge rating (**ELECTRICAL** sets the need) | High for category B |
| D5 | Conformal coating or a stated corrosion resistance suitable for coastal (salt-air) locations | High for category B |
| D6 | DIN-rail mounting; enclosure options with a stated ingress-protection rating (**ELECTRICAL** sets the required rating) | Medium |
| D7 | Watchdog timer | Medium |
| D8 | Stated product availability (years) and warranty terms; local or regional support | High |
| D9 | Local status indication (LEDs or GPIO) | Low |
| D10 | Power consumption figure | Low |

## 5. Environment and installation (category B; ELECTRICAL)

The installation requirements are set by qualified electrical personnel for each site and are **not** decided here:
enclosure type and ingress rating, surge protection on power and communication lines, earthing, cable routing,
ventilation and solar heat load, and access for maintenance. Caribbean conditions to consider: heat, humidity, salt air,
lightning and surge, and hurricane-season power interruptions. The gateway's stated ranges (M9, D4–D6) are inputs to
that design, not a substitute for it.

## 6. Security requirements for any unit installed at a site

- Default credentials changed or disabled; SSH (if enabled) by key only, from the maintenance network only.
- No inbound connection from the internet; the agent connects outbound over HTTPS only (ADR-0010).
- Disk encryption where the hardware supports it without weakening recovery; otherwise recorded as a limitation.
- The gateway key never leaves the device; hardware-backed storage where available (D1, laboratory L11).
- OS updates applied by REAP under its maintenance procedure; no automatic remote agent updates (ADR-0010 §10).
- Physical: enclosure locked; tamper indication where available.

## 7. Request for quotation (template; not sent)

To be sent only after **OWNER** approval (C9H-P2), to suppliers **OWNER** selects:

1. Product and exact model / variant; datasheet links.
2. Statement against M1–M9 (yes/no, with the datasheet page) and D1–D10.
3. OS image: distribution, kernel, security-update policy and period; recovery procedure.
4. Isolation details for RS-485 (or the isolated module/gateway offered).
5. Lead time to Grenada, shipping and import terms, warranty and returns, availability period.
6. Price per unit for the evaluation quantity, and indicative pricing for pilot quantities.
7. Any mandatory cloud service, licence or subscription, and whether it can be disabled.

## 8. Evaluation

1. Exclude quotes that fail any mandatory requirement.
2. Score desirable requirements with the weights in §4.
3. Buy evaluation units only with **OWNER** approval; test them in the laboratory (docs/100).
4. Choose for a pilot only on the laboratory evidence (L1–L14), not on datasheets alone.

Record every supplier claim with its source; mark anything not verified as unverified.

## 9. Owner decisions (none taken)

| Id | Decision |
|---|---|
| C9H-P1 | Categories to evaluate, evaluation quantities and weights |
| C9H-P2 | Suppliers to approach and permission to send the request for quotation |
| C9H-P3 | Budget for evaluation units (after quotes) and approval of any purchase |
| C9H-P4 | Electrical personnel to define site installation requirements |
| C9H-P5 | Pilot quantity and sites, after the laboratory report (separate approval) |
