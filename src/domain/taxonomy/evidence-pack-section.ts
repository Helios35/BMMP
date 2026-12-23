/**
 * T-74 · Evidence pack section
 *
 * **Stored on:** each section of an evidence pack, in order — not a column
 * **Cardinality:** single per section · **Phase:** B1b (from `b1b-14`)
 *
 * The sections a pack holds, **in this order** (Rule 9.12). A section with
 * nothing in it says "None in this period"; a section the platform doesn't
 * keep says "Not held here", by name. **Neither is ever left out.**
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-74, which is the
 * single source of truth. This module owns the stored value, the value order
 * and the display label, and owns no transition.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const EVIDENCE_PACK_SECTIONS = [
  "scope",
  "emergency_contact",
  "site_profile",
  "fire_code_reading",
  "quantity_alerts",
  "containers",
  "storage_clocks",
  "damaged_and_recalled",
  "hazard_ranking",
  "shipments_out",
  "training",
  "emergency_plan",
  "inspections",
] as const;

export type EvidencePackSection = (typeof EVIDENCE_PACK_SECTIONS)[number];

/**
 * Stored value to display label. **The only place a T-74 label exists in this
 * codebase** (TAXONOMY.md §5.3).
 */
export const EVIDENCE_PACK_SECTION_LABELS: Readonly<
  Record<EvidencePackSection, string>
> = {
  scope: "Scope and period",
  emergency_contact: "24-hour emergency number",
  site_profile: "Fire-code profile",
  fire_code_reading: "Fire-code reading",
  quantity_alerts: "Quantity alerts",
  containers: "Containers on site",
  storage_clocks: "Overdue clocks",
  damaged_and_recalled: "Damaged and recalled batteries",
  hazard_ranking: "Hazard ranking",
  shipments_out: "Shipments out",
  training: "Training records",
  emergency_plan: "Emergency response plan",
  inspections: "Inspection log",
};

/**
 * The sections the platform doesn't keep — printed "Not held here", by name
 * (T-74; Rule 9.15). Training records, and the two Rule 9.15 reserves.
 */
export const NOT_HELD_EVIDENCE_PACK_SECTIONS = [
  "training",
  "emergency_plan",
  "inspections",
] as const satisfies readonly EvidencePackSection[];
