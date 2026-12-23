/**
 * T-43 · Audit event type
 *
 * **Stored on:** `audit_event.event_type`
 * **Cardinality:** single-select per event · **Phase:** B1a
 *
 * Names what happened, in a stable vocabulary, so the audit log is queryable rather than a pile of prose.
 *
 * `<entity>.<past_tense_verb>`, lower `snake_case` both sides (TAXONOMY.md §4.1).
 *
 * **`denial.recorded` is required by Rule 12.6**: a blocked air-transport selection,
 * a rejected P5 write and a prohibited-activity attempt are all audited, not merely
 * refused. Attempted actions are evidence.
 *
 * **`document.render_failed`, `document.reprinted` and `document.viewed` are
 * required by behaviour, not by convenience**: a failed render is recorded as an
 * event because `document_render` rows are inserted only on success
 * (`TECHNICAL_SPEC.md` §10.4), and every view and every reprint appends one
 * because `document_render` carries no reprint counter (§8.4).
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-43, which is the
 * single source of truth. This module owns the stored value, the value order —
 * which is the display order (TAXONOMY.md §5.7) — and the display label, and
 * owns no transition: `BUSINESS_RULES.md` owns what triggers a move between
 * values.
 *
 * **`catalog_entry.proposed` and `catalog_entry.status_changed` are D-45**, added
 * at TAXONOMY.md v1.3 for the catalog proposal lifecycle — a proposal from a
 * catalog miss, and P6 approving or rejecting it at `/settings/catalog`.
 * **`alert.resolved` is D-48**: a person resolving an open alert with a stated
 * reason, written on both exits of a Flow F re-match raise.
 * **`catalog_entry.updated`, `shipment.created` and `document_render.voided`**
 * were approved by the owner in `b1a-05-shipments` and added at TAXONOMY.md
 * v1.5: a P6 edit of an entry's shipping identity with its reason (D-50), a
 * shipment's creation, and a shipping paper voided by a contents change
 * (Rules 5.13, 5.14).
 * **`organization.emergency_contact_updated` and
 * `organization.emergency_contact_verified` are D-63**, added at TAXONOMY.md
 * v1.6: a change to the 24-hour number or its emergency response reference,
 * which clears the verification, and a person's attestation that the number
 * reaches the provider (Rule 5.6; D-32).
 * **`lot.created`, `lot.status_changed` and `lot.membership_changed`** were
 * approved by the owner in `b1a-08-leftovers` and added at TAXONOMY.md v1.7:
 * a lot's creation, its T-25 moves, and a container joining or leaving it.
 * A lot holds containers, so a battery joins one by its container.
 * **`recall_check.completed`, `recall_check.failed`, `recall_match.found`,
 * `recall_match.confirmed`, `recall_match.recorded` and
 * `recall_match.dismissed`** were authored by planning (D-73) and added at
 * TAXONOMY.md v1.8: every check run, a candidate written as a possible match,
 * and the three human decisions on one (Rules 10.14–10.18).
 * **`photo_check.completed`, `photo_check.failed` and
 * `catalog_entry.reference_photo_set`** were authored by planning (D-75) and
 * added at TAXONOMY.md v1.9: every photo check run, a failed one with its
 * reason (Rule 6.26), and P6 setting or replacing an entry's reference label
 * photo (Rule 2.36).
 * **`hazard_ranking.computed`** was authored by planning (D-77) and added at
 * TAXONOMY.md v1.10: one ranking run over an organization's held batteries,
 * containers and lots, with the scheme version (Rules 10.24, 10.26).
 * **`producer_product.added`, `.changed`, `.removed`,
 * `producer_obligation.evaluated`, `obligation_deadline.completed` and
 * `.reopened`** were authored by planning (D-78) and added at TAXONOMY.md
 * v1.11: a declared product and its states (Rule 8.6), one evaluation run
 * with its trigger and rule versions (Rule 8.11), and a deadline marked done
 * or reopened (Rule 8.12).
 * **`producer_sales.recorded` and `producer_sales.corrected`** were authored
 * by planning (D-81) and added at TAXONOMY.md v1.12: units for a product,
 * state and year (Rule 8.17), and an entry replaced, with the old and new
 * units.
 * **`site_fire_profile.changed` and `evidence_pack.issued`** were authored by
 * planning (D-82) and added at TAXONOMY.md v1.13: a site's method or permit
 * recorded, with old and new (Rule 9.6), and a pack issued, with its scope,
 * period, grant and the pack it supersedes (Rule 9.12).
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const AUDIT_EVENT_TYPES = [
  "intake_session.started",
  "intake_photo.captured",
  "label_extraction.completed",
  "catalog_entry.matched",
  "catalog_entry.proposed",
  "catalog_entry.status_changed",
  "catalog_entry.updated",
  "catalog_entry.reference_photo_set",
  "battery_record.routed_to_review",
  "battery_record.confirmed",
  "battery_record.status_changed",
  "classification_decision.recorded",
  "damage_assessment.recorded",
  "damage_assessment.reading_recorded",
  "damage_assessment.reading_refused",
  "photo_check.completed",
  "photo_check.failed",
  "battery_record.ddr_flag_set",
  "recall_check.completed",
  "recall_check.failed",
  "recall_match.found",
  "recall_match.confirmed",
  "recall_match.recorded",
  "recall_match.dismissed",
  "hazard_ranking.computed",
  "producer_product.added",
  "producer_product.changed",
  "producer_product.removed",
  "producer_obligation.evaluated",
  "obligation_deadline.completed",
  "obligation_deadline.reopened",
  "producer_sales.recorded",
  "producer_sales.corrected",
  "site_fire_profile.changed",
  "evidence_pack.issued",
  "container.status_changed",
  "lot.created",
  "lot.status_changed",
  "lot.membership_changed",
  "storage_event.recorded",
  "storage_clock.status_changed",
  "alert.resolved",
  "shipment.created",
  "shipment.status_changed",
  "document_render.issued",
  "document_render.superseded",
  "document_render.voided",
  "document.render_failed",
  "document.reprinted",
  "document.viewed",
  "membership.role_changed",
  "organization.emergency_contact_updated",
  "organization.emergency_contact_verified",
  "jurisdiction_rule.version_activated",
  "override.recorded",
  "denial.recorded",
  "export.generated",
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/**
 * Stored value to display label. **The only place a T-43 label exists in this
 * codebase.** A label written inline in a component, a PDF template, an email or
 * a test is a defect, even when it happens to match (TAXONOMY.md §5.3).
 *
 * The two are related by this lookup and never by a string transform, in either
 * direction — a transform looks like it works until the first label with a
 * slash, an ampersand, an accent or a regulatory phrase in it, and then it fails
 * silently, in a PDF, in front of an auditor (§5.1).
 */
export const AUDIT_EVENT_TYPE_LABELS: Readonly<Record<AuditEventType, string>> =
  {
    "intake_session.started": "Intake started",
    "intake_photo.captured": "Photo captured",
    "label_extraction.completed": "Label read",
    "catalog_entry.matched": "Catalog matched",
    "catalog_entry.proposed": "Catalog entry proposed",
    "catalog_entry.status_changed": "Catalog entry status changed",
    "catalog_entry.updated": "Catalog entry edited",
    "catalog_entry.reference_photo_set": "Reference photo set",
    "battery_record.routed_to_review": "Routed to review",
    "battery_record.confirmed": "Identification confirmed",
    "battery_record.status_changed": "Record status changed",
    "classification_decision.recorded": "Waste classification recorded",
    "damage_assessment.recorded": "Damage assessment recorded",
    "damage_assessment.reading_recorded": "Tester reading recorded",
    "damage_assessment.reading_refused": "Tester reading refused",
    "photo_check.completed": "Photo check completed",
    "photo_check.failed": "Photo check failed",
    "battery_record.ddr_flag_set": "DDR flag set",
    "recall_check.completed": "Recall check completed",
    "recall_check.failed": "Recall check failed",
    "recall_match.found": "Possible recall match found",
    "recall_match.confirmed": "Recall confirmed",
    "recall_match.recorded": "Recall recorded",
    "recall_match.dismissed": "Recall dismissed",
    "hazard_ranking.computed": "Hazard ranking run",
    "producer_product.added": "Product added",
    "producer_product.changed": "Product changed",
    "producer_product.removed": "Product removed",
    "producer_obligation.evaluated": "Obligations checked",
    "obligation_deadline.completed": "Deadline marked done",
    "obligation_deadline.reopened": "Deadline reopened",
    "producer_sales.recorded": "Sales recorded",
    "producer_sales.corrected": "Sales corrected",
    "site_fire_profile.changed": "Fire-code profile changed",
    "evidence_pack.issued": "Evidence pack issued",
    "container.status_changed": "Container status changed",
    "lot.created": "Lot created",
    "lot.status_changed": "Lot status changed",
    "lot.membership_changed": "Lot membership changed",
    "storage_event.recorded": "Storage event recorded",
    "storage_clock.status_changed": "Storage clock changed",
    "alert.resolved": "Alert resolved",
    "shipment.created": "Shipment created",
    "shipment.status_changed": "Shipment status changed",
    "document_render.issued": "Document issued",
    "document_render.superseded": "Document superseded",
    "document_render.voided": "Document voided",
    "document.render_failed": "Document render failed",
    "document.reprinted": "Document reprinted",
    "document.viewed": "Document viewed",
    "membership.role_changed": "Role changed",
    "organization.emergency_contact_updated": "Emergency contact changed",
    "organization.emergency_contact_verified": "Emergency contact verified",
    "jurisdiction_rule.version_activated": "Rule version activated",
    "override.recorded": "Override recorded",
    "denial.recorded": "Action denied",
    "export.generated": "Export generated",
  };
