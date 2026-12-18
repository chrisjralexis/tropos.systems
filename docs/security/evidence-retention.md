# Evidence and controlled-report retention (draft procedure, awaiting owner approval)

**Status:** draft for owner decision **OA-C963-02**. Nothing here is approved REAP policy. The database enforces the
technical controls described below; the retention periods and who may authorise a disposal are for REAP to decide.

## What the database retains (enforced since migrations 0064 and 0065)

| Record | Protection | Where |
|---|---|---|
| A document used as evidence by a **submitted or accepted** commissioning record, or by a **pending, confirmed or superseded** legacy attestation | Cannot be deleted, soft-deleted, moved to another owner or tenant, or have its storage reference, SHA-256 or kind changed | `documents_evidence_retention_guard` (0065) |
| Issued, superseded and withdrawn report revisions, their stored artifacts and digests | Immutable once issued; a correction is a new revision, never an edit | 0064 revision guard, `energy_report_immutable` (0065) |
| Customer acknowledgements (accept or dispute) | Permanent; one decision per person per revision; bound to the stored document the person opened | `report_ack_immutable`, `report_ack_revision_guard` (0065) |
| Disposal log | Permanent; rows cannot be changed or deleted | `evidence_disposals` (0065) |

Uploaded documents that are **not** relied on by any of the above can be deleted in the normal way. Not every upload
is permanent.

## The reviewed-disposal path (never automatic; C.9R RC-01)

Until C.9R a disposal was unlocked by two custom session settings. Any database role, including the application role,
could set them, so they did not demonstrate authority (reproduced on PostgreSQL 16). Migration 0066 removes that route.

The only path now is the database function `tropos_dispose_evidence(document, organisation, authorisation reference,
reason, requested by, approved by)`:

* it runs only for a login that has been granted `tropos_evidence_custodian`. The application's login is not granted
  it, so neither request handling nor the application's privileged system path can dispose of evidence;
* the reference (the owner's ticket or signed form), a reason of at least 10 characters and two different named people
  are required; the organisation must match the document's;
* it soft-deletes only the named document. Its bytes, identity and classification still cannot change, and hard
  deletion stays refused;
* each disposal is recorded in `evidence_disposal_authorisations` (with the database login that ran it) and in
  `evidence_disposals`. Neither can be changed or deleted.

How a custodian login is created is in `deploy/managed-db-setup.sql` (block B2). No such login exists until the owner
approves the procedure. **Residual:** the application's login owns the schema (it runs migrations), so whoever holds
that credential can still change the database directly; separating the migration login from the runtime login is
recommended for production (see the C.9R report).

## Decisions REAP needs to make (OA-C963-02)

1. Retention period for commissioning evidence, issued reports and acknowledgements (for example, the asset's life
   plus a stated number of years), taking counsel's advice (OA-15).
2. Who may authorise a reviewed disposal, and whether a second person must approve it.
3. How a disposal request is recorded outside the database (ticket, signed form) and referenced in the reason.
4. Whether the object-store copy is removed at the same time, and how that is evidenced. Orphan removal on S3 stays
   refused until the provider's conditional delete is verified (OA-C961-02).

Until REAP decides, the safe default applies: retained evidence is kept.
