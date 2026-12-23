import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import { readTaxonomyValue } from "@/domain/taxonomy/lookup";
import type { WorkVehicleAnswer } from "@/domain/taxonomy/work-vehicle-answer";
import {
  ddrPackagingFamilyFor,
  type DdrPackagingItem,
  type DdrPackagingRule,
} from "@/domain/transport/rule-data";
import type { Decimal } from "@/types/common";

import { printedDecimal, withinLimit } from "./energy";
import {
  familyFor,
  type RuleCondition,
  type WorkVehicleFamily,
  type WorkVehiclePayload,
} from "./schema";

/**
 * Carrying a pack back — Rule 11.11; T-76; D-85 #2, #8.
 *
 * A technician's trip from a customer to their own site is not a shipment.
 * The swap record says whether the pack fits the federal exception for
 * materials carried in a work vehicle, from the `transport.work_vehicle`
 * version in force:
 *
 * - **Fits, if the conditions are met** — every condition is printed with its
 *   citation and marked "You check", because the platform can't see the
 *   vehicle.
 * - **Doesn't fit** — the pack is classified full hazardous, or weighs more
 *   than the rule allows; each reason is named. **This is read first: a
 *   definite no beats "Can't tell"** (D-86 #20).
 * - **Can't tell** — a needed fact is missing, or the rule doesn't address the
 *   case; what is missing is named. **It never reads as "Fits".**
 *
 * **A damaged, defective or recalled pack of a family whose rule doesn't
 * address one never reads "Fits"** — today every lithium family. It reads
 * "Can't tell", or "Doesn't fit" where the rule excludes it anyway, and the
 * record prints the packaging the damaged-battery rule requires (Rule 6.15).
 * That is the payload's `whenDamaged: null`, never a branch on a chemistry
 * here. Pure.
 */

export interface WorkVehicleInput {
  /** The version in force's payload, or `null` — none in force. */
  readonly rule: WorkVehiclePayload | null;
  /** The record's confirmed chemistry (T-01 as stored). */
  readonly chemistry: string;
  /** The record's confirmed mass, or `null` — not on file. */
  readonly massKg: Decimal | null;
  /** T-13, from the active classification decision. */
  readonly wasteClassification: string;
  /** T-30 — any flag puts the pack on the damaged path. */
  readonly ddrFlags: readonly string[];
  /** The matched entry's UN 38.3 test summary reference, or `null`. */
  readonly testSummaryRef: string | null;
  /** `transport.ddr_packaging` in force, read — what a damaged pack is packed in (Rule 6.15). */
  readonly ddrPackaging: DdrPackagingRule | null;
}

/** The packaging the damaged-battery rule requires, printed where the exception can't be relied on. */
export type DamagedPackaging =
  | {
      readonly kind: "on_file";
      readonly items: readonly DdrPackagingItem[];
      readonly markingText: string;
      readonly markingCitation: string;
    }
  | { readonly kind: "not_on_file" };

export interface WorkVehicleEvaluation {
  readonly answer: WorkVehicleAnswer;
  /** Why it doesn't fit, or what is missing. Empty when it fits. */
  readonly reasons: readonly RuleCondition[];
  /** Printed with "You check" — only when it fits. */
  readonly conditions: readonly RuleCondition[];
  readonly family: WorkVehicleFamily | null;
  /** Printed with "do not rely on the exception" — a damaged pack the rule doesn't address. */
  readonly damagedPackaging: DamagedPackaging | null;
}

/** A reason with no citation of its own carries the rule version's. */
function reason(text: string, citation: string): RuleCondition {
  return { text, citation };
}

function chemistryLabel(chemistry: string): string {
  const read = readTaxonomyValue(CHEMISTRIES, CHEMISTRY_LABELS, chemistry);
  return read.recognised ? read.label : read.storedValue;
}

function damagedPackagingFor(
  rule: DdrPackagingRule | null,
  chemistry: string,
): DamagedPackaging {
  if (rule === null) return { kind: "not_on_file" };
  const family = ddrPackagingFamilyFor(rule, chemistry);
  if (family === null) return { kind: "not_on_file" };
  return {
    kind: "on_file",
    items: rule.packaging,
    markingText: family.markingText,
    markingCitation: rule.marking.citation,
  };
}

export function evaluateWorkVehicle(
  input: WorkVehicleInput,
): WorkVehicleEvaluation {
  const { rule } = input;
  const none = {
    conditions: [],
    family: null,
    damagedPackaging: null,
  } as const;
  if (rule === null) {
    return {
      ...none,
      answer: "undetermined",
      reasons: [
        reason(
          "No work-vehicle rule is in force on this date, so the rule on file doesn't address this pack.",
          "",
        ),
      ],
    };
  }

  const family = familyFor(rule.families, input.chemistry);
  const onDamagedPath = input.ddrFlags.length > 0;
  const damagedPackaging =
    onDamagedPath && family !== null && family.whenDamaged === null
      ? damagedPackagingFor(input.ddrPackaging, input.chemistry)
      : null;

  // What the rule excludes outright comes first, whatever else is missing.
  const exclusions: RuleCondition[] = [];
  if (
    rule.excludesFullHazardous &&
    input.wasteClassification === "fully_regulated"
  ) {
    exclusions.push(
      reason(
        "The pack is classified fully regulated hazardous, a waste that needs a manifest. The exception never covers one.",
        rule.excludesFullHazardousCitation ?? rule.citation,
      ),
    );
  }
  // A family's own damaged conditions replace its weight limit (D-86 #5).
  const usesDamagedConditions =
    onDamagedPath && family !== null && family.whenDamaged !== null;
  if (
    family !== null &&
    !usesDamagedConditions &&
    input.massKg !== null &&
    !withinLimit(input.massKg, family.maxMassKg)
  ) {
    exclusions.push(
      reason(
        `At ${printedDecimal(input.massKg)} kg the pack weighs more than the ${printedDecimal(family.maxMassKg)} kg the exception allows.`,
        family.maxMassCitation,
      ),
    );
  }
  if (exclusions.length > 0) {
    return {
      answer: "does_not_fit",
      reasons: exclusions,
      conditions: [],
      family,
      damagedPackaging,
    };
  }

  if (family === null) {
    return {
      ...none,
      answer: "undetermined",
      reasons: [
        reason(
          `The rule on file doesn't address ${chemistryLabel(input.chemistry)} batteries.`,
          rule.citation,
        ),
      ],
    };
  }

  if (onDamagedPath && family.whenDamaged === null) {
    return {
      answer: "undetermined",
      reasons: [
        reason(
          "The exception doesn't mention a damaged, defective or recalled battery.",
          rule.citation,
        ),
      ],
      conditions: [],
      family,
      damagedPackaging,
    };
  }

  if (onDamagedPath && family.whenDamaged !== null) {
    return {
      answer: "fits_with_conditions",
      reasons: [],
      conditions: family.whenDamaged.conditions,
      family,
      damagedPackaging: null,
    };
  }

  const missing: RuleCondition[] = [];
  if (family.requiresTestSummary && input.testSummaryRef === null) {
    missing.push(
      reason(
        "No UN 38.3 test summary is on file for this model.",
        family.testSummaryCitation ?? rule.citation,
      ),
    );
  }
  if (input.massKg === null) {
    missing.push(
      reason("The pack's weight is not on file.", family.maxMassCitation),
    );
  }
  if (missing.length > 0) {
    return {
      answer: "undetermined",
      reasons: missing,
      conditions: [],
      family,
      damagedPackaging: null,
    };
  }

  return {
    answer: "fits_with_conditions",
    reasons: [],
    conditions: [...rule.conditions, ...family.conditions],
    family,
    damagedPackaging: null,
  };
}
