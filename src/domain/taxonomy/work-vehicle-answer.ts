/**
 * T-76 · Work-vehicle answer
 *
 * **Stored on:** the swap record's snapshot (not a column)
 * **Cardinality:** single-select · **Phase:** B3 (from `b3-15`)
 *
 * Whether one pack fits the federal exception for materials carried in a work
 * vehicle (Rule 11.11). **`undetermined` is never shown as "Fits"**, and a
 * damaged, defective or recalled lithium pack is always `undetermined`.
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-76, which is the
 * single source of truth. This module owns the stored value, the value order
 * and the display label, and owns no transition.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const WORK_VEHICLE_ANSWERS = [
  "fits_with_conditions",
  "does_not_fit",
  "undetermined",
] as const;

export type WorkVehicleAnswer = (typeof WORK_VEHICLE_ANSWERS)[number];

/**
 * Stored value to display label. **The only place a T-76 label exists in this
 * codebase** (TAXONOMY.md §5.3).
 */
export const WORK_VEHICLE_ANSWER_LABELS: Readonly<
  Record<WorkVehicleAnswer, string>
> = {
  fits_with_conditions: "Fits, if the conditions are met",
  does_not_fit: "Doesn't fit",
  undetermined: "Can't tell",
};
