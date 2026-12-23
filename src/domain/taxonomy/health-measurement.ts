/**
 * T-77 · Health measurement
 *
 * **Stored on:** the measurements inside `damage_assessment.instrument_reading`
 * (not a column)
 * **Cardinality:** multi-select · **Phase:** B3 (from `b3-16`)
 *
 * The only values a health tester reports that this product shows. A tester
 * can send anything, a chance of fire included, and nothing outside this list
 * is ever shown, exported, printed or audited (Rules 10.3, 11.25).
 *
 * Definitions for every value are in `docs/TAXONOMY.md` T-77, which is the
 * single source of truth. This module owns the stored value, the value order —
 * which is the display order (TAXONOMY.md §5.7) — and the display label.
 *
 * **Never invent a value.** If one is needed and is not here, it does not exist
 * yet — raise it to P6 (TAXONOMY.md §1.1).
 */

export const HEALTH_MEASUREMENTS = [
  "state_of_health_percent",
  "remaining_capacity_ah",
  "internal_resistance_mohm",
  "open_circuit_voltage_v",
  "cycle_count",
] as const;

export type HealthMeasurement = (typeof HEALTH_MEASUREMENTS)[number];

/**
 * Stored value to display label. **The only place a T-77 label exists in this
 * codebase** (TAXONOMY.md §5.3). The unit is part of the label.
 */
export const HEALTH_MEASUREMENT_LABELS: Readonly<
  Record<HealthMeasurement, string>
> = {
  state_of_health_percent: "State of health (%)",
  remaining_capacity_ah: "Remaining capacity (Ah)",
  internal_resistance_mohm: "Internal resistance (mΩ)",
  open_circuit_voltage_v: "Open-circuit voltage (V)",
  cycle_count: "Charge cycles",
};
