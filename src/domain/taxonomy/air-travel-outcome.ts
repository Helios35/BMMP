/**
 * T-75 · Air travel outcome
 *
 * **Stored on:** the air travel packet's snapshot (not a column)
 * **Cardinality:** single-select · **Phase:** B3 (from `b3-15`)
 *
 * **Set by the rule, never by a person (Rule 11.16).** The outcome comes from
 * the `transport.air_travel_mobility` version in force, the catalog entry and
 * the person's answers; nothing on any screen chooses one. `not_allowed` and
 * `undetermined` issue no packet (Rule 11.17).
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-75, which is the
 * single source of truth. This module owns the stored value, the value order
 * and the display label, and owns no transition.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const AIR_TRAVEL_OUTCOMES = [
  "travels_installed",
  "remove_carry_on",
  "remove_pack",
  "not_allowed",
  "undetermined",
] as const;

export type AirTravelOutcome = (typeof AIR_TRAVEL_OUTCOMES)[number];

/**
 * Stored value to display label. **The only place a T-75 label exists in this
 * codebase** (TAXONOMY.md §5.3).
 */
export const AIR_TRAVEL_OUTCOME_LABELS: Readonly<
  Record<AirTravelOutcome, string>
> = {
  travels_installed: "Travels installed",
  remove_carry_on: "Remove and carry on",
  remove_pack: "Remove and pack",
  not_allowed: "Not allowed under this rule",
  undetermined: "Can't tell",
};
