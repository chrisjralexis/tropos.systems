# C.9R · Owner policy drafts (PROPOSED — not approved)

**Status: proposals for REAP to review, change and approve.** Nothing here is REAP policy until the owner approves it in
writing. No professional licence, signature, legal retention period, regulatory approval or contractual commitment is
asserted or created. Software permissions are not proof of competence or authority.

Each section ends with the software support that exists today and what would still need building once REAP decides.

## 1. Professional report approval matrix (RC-09, OA-C963-01)

Five things are kept separate:

| Layer | What it is | Who decides |
|---|---|---|
| Software permission | `reports.prepare`, `reports.approve`, `reports.issue`, `reports.acknowledge` in Tropos | REAP administrator assigns roles |
| Organisational delegation | Which REAP staff may act for REAP on which report kinds | REAP management |
| Professional competence | Training, experience and qualifications relevant to the report | REAP engineering lead |
| Statutory authority | Any act or certificate reserved by law to a licensed professional | The law and the relevant body; counsel to confirm |
| Regulatory approval | Utility or regulator acceptance (e.g. interconnection) | The utility or regulator; never Tropos |

**Proposed matrix (all roles distinct people unless stated):**

| Report kind | Preparer | Reviewer / approver | Issuer | Independence | Competence (proposed) | Evidence | External sign-off |
|---|---|---|---|---|---|---|---|
| Monthly performance | Asset analyst or engineer | Engineer not the preparer | Approver or account lead | Preparer ≠ approver (enforced) | PV performance analysis; data-quality review | Telemetry provenance, data completeness, tariff source | None proposed |
| Annual performance assessment | Engineer | Senior engineer | Senior engineer or director | Preparer ≠ approver; approver not involved in the site's O&M that year (proposed) | Senior PV engineering experience | Year data, availability, losses, maintenance history | Only if the customer's financier requires it |
| Maintenance report | Technician or engineer | Engineer | Engineer or account lead | Preparer ≠ approver | Familiarity with the work performed | Work orders, photos, test records | None proposed |
| Inspection report (incl. thermal/UAV) | Inspector | Engineer qualified for the method | Engineer | Inspector ≠ approver | Method-specific training (e.g. thermography, drone operation as permitted locally) | Raw images, conditions (irradiance), instrument details | Where a client contract requires certification |
| Commissioning acceptance summary | Commissioning engineer | Independent engineer (not on the installation team) | Senior engineer | Approver not involved in installation | Commissioning experience; REAP commissioning policy (§2) | Accepted record, all checklist evidence | Utility interconnection approval is separate and is never implied |
| Specialist engineering assessment | Specialist engineer | Senior or external specialist | Director | Approver independent of the conclusions' consequences | Subject-matter expertise | Method, data, assumptions | As the subject requires; counsel to advise |
| Corrected or replacement report | Original preparer or another | Approver of the original kind, preferably not the original approver | Issuer of the original kind | As for the kind; a correction never reuses the original approval | As for the kind | Reason (internal), customer notice where appropriate | As for the kind |

**Software support today:** two-person rule (preparer cannot approve), approval bound to the reviewed rendering,
separate issue permission, permanent history. **Minimum extension once approved (B36, 1–2 engineer-days):** a
`report_approval_policies` table (policy version, report kind, required reviewer attribute), reviewer attributes on the
user (e.g. "senior engineer", "thermography"), a check at approval time, and the policy version stamped on each
approval. **Until approved:** synthetic approval and issue remain available for private testing; formal issue to real
customers stays behind Gate P.

## 2. Commissioning acceptance policy (OA-C961-03)

| Topic | Proposed rule | Software today |
|---|---|---|
| Required checklist items | All items in `COMMISSIONING_ITEMS`; each passed with evidence, or not applicable with a written reason | Acceptance refused with failed or untested items (0062) |
| Evidence | Each item links a scanned, clean document (photo, test sheet, certificate) | Unscanned evidence blocks submission; evidence retained (0064–0066) |
| Inspection and test records | Insulation resistance, polarity, open-circuit voltage/current, earthing, protection settings, as REAP's method statement lists | Free-form evidence per item |
| Reviewer independence | The acceptor is not on the installation team | Two-person acceptance enforced; independence from the team is a policy check |
| Historical installations | Legacy attestation with evidence, confirmed by a second person | Supported (legacy attestation) |
| Exceptional corrections | Only through the two-person correction procedure, never by editing dates | Supported (0060–0062) |
| Missing evidence | Record as not available with reason; acceptance only with the approver's written justification (needs an owner decision) | Not supported: strict default refuses |
| Equipment replacement | New device recorded; recommissioning checklist for the affected items | Supported since C.10.6: checklist, evidence and two people for each replaced device (B39) |
| Recommissioning | A new commissioning record referencing the previous one | For replaced equipment: a record of its own that names the equipment it replaced. For a whole facility: not built |
| Closing a facility | Asked for with a reason and the last day of operation, decided by another person (owner's representative or energy manager); open work is finished first; history is kept | Supported since C.10.6 (B25). **The wording and the roles are a proposal** (OA-C106-01) |

Tropos does not certify IEC or any other compliance. A commissioning summary is an internal engineering record.

## 3. Evidence and report retention (OA-C963-02)

Detailed draft and the database controls: [evidence-retention.md](../security/evidence-retention.md). Proposed
categories (periods are **placeholders for counsel**, not legal advice):

| Record | Proposed retention basis | Disposal authority | Notes |
|---|---|---|---|
| Commissioning evidence | Asset life + N years (counsel) | Two named people + custodian login | Database-enforced; disposal logged permanently |
| Issued, superseded, withdrawn reports | Asset life + N years | Not disposable in software today | Immutable |
| Customer acknowledgements | As the report | Not disposable | Permanent |
| Inspection evidence | Asset life (warranty claims) | Custodian procedure | |
| Asset documentation (warranties, manuals) | Asset life | Owner of the asset | |
| Maintenance history | Asset life | | |
| Audit records | N years (counsel; security and contractual needs) | Not disposable in software | Hash-chained |
| Personal information | Only as long as needed; privacy requests honoured | Privacy procedure (export, erasure) | Engineering records may need retention despite erasure requests: counsel to advise |
| Backups | Provider retention (e.g. 7–30 days PITR) + monthly archive (proposal) | Operator | Disposal in a backup follows its own expiry |

Matters for counsel: Grenadian and regional record-keeping obligations, contract terms with customers and financiers,
privacy law interaction (legal holds versus erasure requests), cross-border storage.

## 4. Service-level framework (OA-C963-03)

No contractual obligation is created by Tropos. The maintenance workspace keeps reporting **operational due dates**
unless a signed contract and an approved target exist. The framework separates:

| Measure | What it is | Measured in Tropos today |
|---|---|---|
| Software availability | Tropos web and API reachable | Not yet (uptime check in staging, D3) |
| Data ingestion availability | Telemetry arriving from the connector or import | Connection staleness alerts |
| Manufacturer portal availability | The vendor's service | Not controllable; excluded from any REAP commitment |
| Alarm acknowledgement | Time from alarm to a person acknowledging it | Alarm timestamps |
| Technical assessment | Time to an engineer's assessment | Not recorded as a distinct step |
| Maintenance response | Time to schedule or start work | Work-order states and times |
| Site attendance | Time to arrive on site | Not recorded |
| Corrective work completion | Time to close the work | Work-order completion time |
| Report delivery | Issue date versus period end | Report issue time |

To offer an SLA later (B37): approved targets per measure and customer tier, business hours and holidays, exclusions
(vendor outages, access, weather), and measurement from the recorded timestamps above.

## 5. Institutional governance and conflicts (Tropos Transition)

* Commercial (Energy, Operations) and institutional (Transition) datasets stay separate. Commercial-to-institutional
  reporting stays **disabled** (production refuses it).
* Institutions keep independent publication authority: review, approval and publication by their own people.
* Any use of customer data in institutional statistics needs the customer's formal permission and an approved
  disclosure method (OA-22).
* REAP declares its commercial interests to any institution it serves; procurement follows the institution's rules;
  REAP staff do not approve institutional publications.
* Confidentiality and audit: institutional actions are audited and visible to the institution.
* No access to government datasets, accounts or procurement is assumed.

## 6. Intellectual property and licensing decision package (B3)

| Item | Finding (C.9R review) | Decision needed |
|---|---|---|
| Licence | No licence file: all rights reserved by default; the repository is **public** | OA-04 choose a proprietary notice or a licence; OA-03 visibility |
| Third-party dependencies | Inventory and licence check in CI (`docs/sbom/licences.md`, 0 flagged) | Keep the notices file with any distribution |
| Fonts | Self-hosted Archivo via Fontsource (SIL OFL 1.1) | Keep the OFL notice |
| Icons and assets | Project-made SVG and screenshots of synthetic data | — |
| Generated artifacts | Report samples and screenshots are synthetic | — |
| Technology-provider references | Vendor names (Huawei, SolarEdge, …) used descriptively | No endorsement implied; counsel to confirm wording on the website |
| Attribution configuration | Optional tool attribution off (C.9.4); disclosure in `CONTRIBUTING.md` | Keep |
| Trade mark "Tropos" | Not searched or registered | OA-05; no clearance is claimed |
