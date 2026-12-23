import {
  compareDecimal,
  energyWhFromVoltageAndCapacity,
  isDecimalString,
  normalizeDecimal,
} from "@/domain/units";
import type { Decimal } from "@/types/common";

/**
 * The energy calculation — Rule 11.15.
 *
 * Watt-hours are volts times amp-hours. The packet prints the calculation,
 * the entry's rated energy and the limit it is compared with; **where the
 * two differ, the larger one is used** and both are printed. Each battery is
 * compared on its own. A figure that isn't on file is not guessed: with
 * neither known, there is no energy, and a limit can't be compared (Rule
 * 11.16's "a fact is missing").
 */

export interface EnergyCalculation {
  readonly volts: Decimal | null;
  readonly ampHours: Decimal | null;
  /** Volts × amp-hours, where both are on file. */
  readonly calculatedWh: Decimal | null;
  /** The catalog entry's rated energy, where on file. */
  readonly ratedWh: Decimal | null;
  /** The larger of the two, or the one known; `null` with neither. */
  readonly usedWh: Decimal | null;
  /** Which figure was used. */
  readonly basis: "calculated" | "rated" | "equal" | "none";
}

function known(value: string | null): Decimal | null {
  return value !== null && isDecimalString(value) ? value : null;
}

export function energyCalculation(input: {
  readonly nominalVoltageV: string | null;
  readonly ratedCapacityAh: string | null;
  readonly ratedEnergyWh: string | null;
}): EnergyCalculation {
  const volts = known(input.nominalVoltageV);
  const ampHours = known(input.ratedCapacityAh);
  const ratedWh = known(input.ratedEnergyWh);
  const calculatedWh =
    volts === null || ampHours === null
      ? null
      : energyWhFromVoltageAndCapacity(volts, ampHours);
  if (calculatedWh === null && ratedWh === null) {
    return {
      volts,
      ampHours,
      calculatedWh,
      ratedWh,
      usedWh: null,
      basis: "none",
    };
  }
  if (calculatedWh === null) {
    return {
      volts,
      ampHours,
      calculatedWh,
      ratedWh,
      usedWh: ratedWh,
      basis: "rated",
    };
  }
  if (ratedWh === null) {
    return {
      volts,
      ampHours,
      calculatedWh,
      ratedWh,
      usedWh: calculatedWh,
      basis: "calculated",
    };
  }
  const order = compareDecimal(calculatedWh, ratedWh);
  return {
    volts,
    ampHours,
    calculatedWh,
    ratedWh,
    usedWh: order >= 0 ? calculatedWh : ratedWh,
    basis: order === 0 ? "equal" : order > 0 ? "calculated" : "rated",
  };
}

/** Whether `energy` is within `limit` — at the limit is within, a thousandth over is not. */
export function withinLimit(energy: Decimal, limit: Decimal): boolean {
  return compareDecimal(energy, limit) <= 0;
}

/** A decimal as printed: no trailing zeros, no trailing point — `1280.000` is `1280`. */
export function printedDecimal(value: Decimal): string {
  const normal = normalizeDecimal(value);
  return normal.includes(".")
    ? normal.replace(/0+$/u, "").replace(/\.$/u, "")
    : normal;
}
