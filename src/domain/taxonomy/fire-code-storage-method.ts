/**
 * T-72 · Fire-code storage method
 *
 * **Stored on:** the site fire-code profile's storage method
 * **Cardinality:** single-select · **Phase:** B1b (from `b1b-14`)
 *
 * How a site stores lithium batteries, as P2 or P6 recorded it (Rule 9.6).
 * **Which limits apply to each method is rule data** (Rule 9.7): a version
 * with no limits for a method lists none, and the reading says so. Recorded
 * by a person, **never inferred**.
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-72, which is the
 * single source of truth. This module owns the stored value, the value order
 * and the display label, and owns no transition.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const FIRE_CODE_STORAGE_METHODS = [
  "limited_indoor_containers",
  "indoor_storage_area",
  "outdoor_storage",
] as const;

export type FireCodeStorageMethod = (typeof FIRE_CODE_STORAGE_METHODS)[number];

/**
 * Stored value to display label. **The only place a T-72 label exists in this
 * codebase** (TAXONOMY.md §5.3).
 */
export const FIRE_CODE_STORAGE_METHOD_LABELS: Readonly<
  Record<FireCodeStorageMethod, string>
> = {
  limited_indoor_containers: "Limited indoor storage in containers",
  indoor_storage_area: "Indoor storage area",
  outdoor_storage: "Outdoor storage",
};
