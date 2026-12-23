/**
 * T-73 · Evidence pack status
 *
 * **Stored on:** `evidence_pack.status`
 * **Cardinality:** single-select · **Phase:** B1b (from `b1b-14`)
 *
 * **A pack is never edited.** A new pack for the same scope and period
 * supersedes the old one, which stays readable and is marked (Rules 9.12,
 * 5.15). A pack has no draft.
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-73, which is the
 * single source of truth. This module owns the stored value, the value order
 * and the display label, and owns no transition.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const EVIDENCE_PACK_STATUSES = ["issued", "superseded"] as const;

export type EvidencePackStatus = (typeof EVIDENCE_PACK_STATUSES)[number];

/**
 * Stored value to display label. **The only place a T-73 label exists in this
 * codebase** (TAXONOMY.md §5.3).
 */
export const EVIDENCE_PACK_STATUS_LABELS: Readonly<
  Record<EvidencePackStatus, string>
> = {
  issued: "Issued",
  superseded: "Superseded",
};
