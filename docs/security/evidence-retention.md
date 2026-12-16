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

## The reviewed-disposal path (never automatic)

A retained evidence document can be removed only by a reviewed database change run by an authorised operator, in one
transaction, that sets both:

* `tropos.evidence_disposal` to the document's id, and
* `tropos.evidence_disposal_reason` to a written reason of at least 10 characters.

The database then writes a permanent row to `evidence_disposals` (document, tenant, the record holding it, reason,
acting user) before allowing the change. The application never sets these values and offers no button for it.

## Decisions REAP needs to make (OA-C963-02)

1. Retention period for commissioning evidence, issued reports and acknowledgements (for example, the asset's life
   plus a stated number of years), taking counsel's advice (OA-15).
2. Who may authorise a reviewed disposal, and whether a second person must approve it.
3. How a disposal request is recorded outside the database (ticket, signed form) and referenced in the reason.
4. Whether the object-store copy is removed at the same time, and how that is evidenced. Orphan removal on S3 stays
   refused until the provider's conditional delete is verified (OA-C961-02).

Until REAP decides, the safe default applies: retained evidence is kept.
