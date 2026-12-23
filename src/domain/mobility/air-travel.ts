import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import {
  DAMAGE_FINDING_TYPES,
  DAMAGED_OR_DEFECTIVE_FINDING_TYPES,
  type DamageFindingType,
} from "@/domain/taxonomy/damage-finding-type";
import { readTaxonomyValue } from "@/domain/taxonomy/lookup";
import type { AirTravelOutcome } from "@/domain/taxonomy/air-travel-outcome";
import { validateFindings } from "@/domain/condition/damage";
import type { Decimal } from "@/types/common";

import {
  energyCalculation,
  printedDecimal,
  withinLimit,
  type EnergyCalculation,
} from "./energy";
import {
  familyFor,
  type AirTravelFamily,
  type AirTravelPayload,
} from "./schema";
import { AIR_STOP_WORDS, overLimitWords, possibleRecallWords } from "./words";

/**
 * The air travel outcome — Rules 11.13–11.17; T-75; D-85 #3, #5, #8, #9.
 *
 * **From a catalog entry and the person's answers, never a battery record**
 * (Rule 11.13). The entry's facts are read-only; the person answers what
 * only someone looking at the device can (Rule 11.14), and **nothing is
 * preselected or inferred** — an unanswered question is unanswered, never a
 * default. The limits, the marks and every citation come from the
 * `transport.air_travel_mobility` version in force (Rule 11.4); the family
 * is found by the chemistry it lists, so **no code branches on a chemistry**.
 *
 * What stops a packet (Rule 11.17) is reported **each on its own**, with its
 * citation and what to do next. A damaged, defective or recalled battery is
 * stopped whatever else is true, and **nothing here admits an override**:
 * there is no role, flag or parameter that does (Rules 6.7, 6.8, 11.3).
 * Airline notes are printed and **never read** here (Rule 11.19).
 *
 * The outcome: any prohibition reads **Not allowed under this rule**; any
 * missing or unsure fact reads **Can't tell**; otherwise Rule 11.16's table.
 * **A missing file or a silent rule is not a prohibition** (D-86 #2): no test
 * summary, and a chemistry the rule doesn't cover, read "Can't tell".
 * Pure — the rule, the entry, the answers and the recall check arrive as
 * arguments.
 */

export const YES_NO = ["yes", "no"] as const;
export type YesNo = (typeof YES_NO)[number];

export const YES_NO_NOT_SURE = ["yes", "no", "not_sure"] as const;
export type YesNoNotSure = (typeof YES_NO_NOT_SURE)[number];

/** Rule 11.17 — the answer to "is this battery part of the possible recall?". */
export const POSSIBLE_RECALL_ANSWERS = [
  "not_part_of_it",
  "part_of_it",
  "not_sure",
] as const;
export type PossibleRecallAnswer = (typeof POSSIBLE_RECALL_ANSWERS)[number];

/** The entry's facts — from the catalog, not editable here (Rule 11.14). */
export interface AirTravelEntryFacts {
  readonly catalogEntryId: string;
  readonly manufacturerName: string;
  readonly modelName: string | null;
  readonly partNumber: string | null;
  /** T-01 as stored. */
  readonly chemistry: string;
  readonly nominalVoltageV: Decimal | null;
  readonly ratedCapacityAh: Decimal | null;
  readonly ratedEnergyWh: Decimal | null;
  readonly massKg: Decimal | null;
  /** The UN 38.3 test summary reference, or `null` — not on file (Rule 11.12). */
  readonly testSummaryRef: string | null;
}

/** The person's answers (Rule 11.14). `null` is unanswered — never a default. */
export interface AirTravelAnswers {
  /** T-29 findings, "None observed" included. Empty is unanswered. */
  readonly damageFindings: readonly string[];
  readonly recalledOrReturning: YesNo | null;
  readonly deviceProtectsBattery: YesNoNotSure | null;
  readonly installedCount: number | null;
  readonly spareCount: number | null;
  /** Asked only where the family requires the mark (Rule 11.14 question 5). */
  readonly markedNonSpillable: YesNo | null;
  /** Asked only where the recall check found a possible match (Rule 11.17). */
  readonly possibleRecall: PossibleRecallAnswer | null;
}

/** One recall the check found that may match the entry's maker and model. */
export interface PossibleRecall {
  readonly recallNumber: string;
  readonly title: string;
  readonly url: string | null;
}

/** What the recall check on the entry's maker and model concluded (Rules 10.11, 10.12). */
export type AirTravelRecallCheck =
  | { readonly kind: "no_match" }
  | { readonly kind: "nothing_to_match" }
  | {
      readonly kind: "possible_match";
      readonly recalls: readonly PossibleRecall[];
    }
  | { readonly kind: "failed"; readonly reason: string };

export const AIR_TRAVEL_STOP_CODES = [
  "damage",
  "recall",
  "possible_recall",
  "recall_check_failed",
  "recall_not_searchable",
  "no_test_summary",
  "not_non_spillable",
  "chemistry_not_covered",
  "too_many_spares",
  "not_allowed",
  "undetermined",
  "no_rule_version",
] as const;
export type AirTravelStopCode = (typeof AIR_TRAVEL_STOP_CODES)[number];

/** A prohibition reads "Not allowed"; anything else stops as "Can't tell". */
const PROHIBITIONS: readonly AirTravelStopCode[] = [
  "damage",
  "recall",
  "not_non_spillable",
  "too_many_spares",
  "not_allowed",
];

export interface AirTravelStop {
  readonly code: AirTravelStopCode;
  /** What stops it, in plain words. */
  readonly words: string;
  /** Its citation from the rule data, where the rule data carries one. */
  readonly citation: string | null;
  /** What to do next. */
  readonly nextStep: string;
  /** Only a failed recall check offers to try again (Rule 11.17). */
  readonly canTryAgain: boolean;
}

/** The questions a person must answer — named when one is not (Rule 11.14). */
export const AIR_TRAVEL_QUESTIONS = [
  "damage",
  "recalled",
  "protects",
  "counts",
  "non_spillable",
  "possible_recall",
] as const;
export type AirTravelQuestion = (typeof AIR_TRAVEL_QUESTIONS)[number];

export interface AirTravelEvaluationInput {
  /** The version in force's payload, or `null` — none in force (Rule 11.17). */
  readonly rule: AirTravelPayload | null;
  readonly entry: AirTravelEntryFacts;
  readonly answers: AirTravelAnswers;
  readonly recallCheck: AirTravelRecallCheck;
  /**
   * The air prohibition's citation for a damaged, defective or recalled
   * battery, from `transport.ddr_packaging` (D-58 #5), or `null` where none
   * is on file — the stop holds regardless (Rule 6.7).
   */
  readonly airProhibitionCitation: string | null;
}

export interface AirTravelEvaluation {
  readonly outcome: AirTravelOutcome;
  readonly stops: readonly AirTravelStop[];
  /** The questions this entry asks, in order. */
  readonly asked: readonly AirTravelQuestion[];
  /** Asked and not answered. Non-empty means no outcome yet. */
  readonly unanswered: readonly AirTravelQuestion[];
  readonly family: AirTravelFamily | null;
  readonly energy: EnergyCalculation;
  /** The limit the energy was compared with, and its citation (Rule 11.15). */
  readonly limit: {
    readonly wh: Decimal | null;
    readonly citation: string;
  } | null;
  /** The possible recalls the person was asked about. */
  readonly possibleRecalls: readonly PossibleRecall[];
}

/** Which questions this entry asks — question 5 only where the rule requires the mark. */
export function askedQuestions(
  family: AirTravelFamily | null,
  recallCheck: AirTravelRecallCheck,
): readonly AirTravelQuestion[] {
  return AIR_TRAVEL_QUESTIONS.filter((question) => {
    if (question === "non_spillable") {
      return family?.requiresNonSpillableMark === true;
    }
    if (question === "possible_recall") {
      return recallCheck.kind === "possible_match";
    }
    return true;
  });
}

function isCount(value: number | null, minimum: number): value is number {
  return value !== null && Number.isInteger(value) && value >= minimum;
}

function unansweredOf(
  asked: readonly AirTravelQuestion[],
  answers: AirTravelAnswers,
): readonly AirTravelQuestion[] {
  return asked.filter((question) => {
    switch (question) {
      case "damage":
        return !validateFindings(answers.damageFindings).ok;
      case "recalled":
        return answers.recalledOrReturning === null;
      case "protects":
        return answers.deviceProtectsBattery === null;
      case "counts":
        return (
          !isCount(answers.installedCount, 1) || !isCount(answers.spareCount, 0)
        );
      case "non_spillable":
        return answers.markedNonSpillable === null;
      case "possible_recall":
        return answers.possibleRecall === null;
    }
  });
}

function damagedFindings(findings: readonly string[]): readonly string[] {
  const damaged: readonly string[] = DAMAGED_OR_DEFECTIVE_FINDING_TYPES;
  return findings.filter((finding) => damaged.includes(finding));
}

function stop(
  code: AirTravelStopCode,
  citation: string | null,
  words: string = AIR_STOP_WORDS[code].words,
): AirTravelStop {
  return {
    code,
    words,
    citation,
    nextStep: AIR_STOP_WORDS[code].nextStep,
    canTryAgain: code === "recall_check_failed",
  };
}

/** What the stops alone say — a definite no beats "Can't tell"; `null` where nothing stops it. */
function stoppedOutcome(
  stops: readonly AirTravelStop[],
): Extract<AirTravelOutcome, "not_allowed" | "undetermined"> | null {
  if (stops.length === 0) return null;
  return stops.some((entry) => PROHIBITIONS.includes(entry.code))
    ? "not_allowed"
    : "undetermined";
}

/** Whether `spares` batteries of `energy` fit any line the rule permits. */
function sparesFit(
  family: AirTravelFamily,
  spares: number,
  energy: Decimal | null,
): "fits" | "too_many" | "unknown" {
  if (spares === 0) return "fits";
  let unknown = false;
  for (const line of family.spares) {
    if (spares > line.maxCount) continue;
    if (line.maxEnergyWh === null) return "fits";
    if (energy === null) {
      unknown = true;
      continue;
    }
    if (withinLimit(energy, line.maxEnergyWh)) return "fits";
  }
  return unknown ? "unknown" : "too_many";
}

export function evaluateAirTravel(
  input: AirTravelEvaluationInput,
): AirTravelEvaluation {
  const { rule, entry, answers, recallCheck } = input;
  const energy = energyCalculation(entry);
  const possibleRecalls =
    recallCheck.kind === "possible_match" ? recallCheck.recalls : [];

  if (rule === null) {
    const asked = askedQuestions(null, recallCheck);
    return {
      outcome: "undetermined",
      stops: [stop("no_rule_version", null)],
      asked,
      unanswered: unansweredOf(asked, answers),
      family: null,
      energy,
      limit: null,
      possibleRecalls,
    };
  }

  const family = familyFor(rule.families, entry.chemistry);
  const asked = askedQuestions(family, recallCheck);
  const unanswered = unansweredOf(asked, answers);
  const stops: AirTravelStop[] = [];

  // Damage or recall — whatever else is true, and for every role (Rules
  // 6.7, 6.8, 11.3). Cosmetic findings never set it (T-29).
  if (damagedFindings(answers.damageFindings).length > 0) {
    stops.push(stop("damage", input.airProhibitionCitation));
  }
  if (
    answers.recalledOrReturning === "yes" ||
    answers.possibleRecall === "part_of_it"
  ) {
    stops.push(stop("recall", input.airProhibitionCitation));
  }
  if (recallCheck.kind === "failed") {
    stops.push(stop("recall_check_failed", null));
  }
  // No model or part number: no check ran, which is not "no match" (D-86 #21).
  if (recallCheck.kind === "nothing_to_match") {
    stops.push(stop("recall_not_searchable", null));
  }
  if (
    recallCheck.kind === "possible_match" &&
    answers.possibleRecall === "not_sure"
  ) {
    stops.push(
      stop(
        "possible_recall",
        null,
        possibleRecallWords(
          possibleRecalls.map((recall) => recall.recallNumber),
        ),
      ),
    );
  }

  if (family === null) {
    const read = readTaxonomyValue(
      CHEMISTRIES,
      CHEMISTRY_LABELS,
      entry.chemistry,
    );
    const chemistryLabel = read.recognised ? read.label : read.storedValue;
    stops.push(
      stop(
        "chemistry_not_covered",
        rule.citation,
        `${AIR_STOP_WORDS.chemistry_not_covered.words} (${chemistryLabel}).`,
      ),
    );
    return {
      outcome: stoppedOutcome(stops) ?? "undetermined",
      stops,
      asked,
      unanswered,
      family,
      energy,
      limit: null,
      possibleRecalls,
    };
  }

  if (family.requiresTestSummary && entry.testSummaryRef === null) {
    stops.push(stop("no_test_summary", family.testSummaryCitation));
  }
  if (family.requiresNonSpillableMark && answers.markedNonSpillable === "no") {
    stops.push(stop("not_non_spillable", family.nonSpillableCitation));
  }
  if (isCount(answers.spareCount, 0)) {
    const spares = sparesFit(family, answers.spareCount, energy.usedWh);
    if (spares === "too_many") {
      stops.push(stop("too_many_spares", family.sparesCitation));
    } else if (spares === "unknown") {
      stops.push(
        stop(
          "undetermined",
          family.sparesCitation,
          AIR_STOP_WORDS.undetermined.energyWords,
        ),
      );
    }
  }

  // Rule 11.16's table.
  let tableOutcome: AirTravelOutcome | null = null;
  let limit: AirTravelEvaluation["limit"] = null;
  switch (answers.deviceProtectsBattery) {
    case "yes": {
      limit = {
        wh: family.installed.energyLimitWh,
        citation: family.installed.energyLimitCitation,
      };
      tableOutcome = pathOutcome(
        "travels_installed",
        family.installed.energyLimitWh,
        energy.usedWh,
      );
      break;
    }
    case "no": {
      limit = {
        wh: family.removed.energyLimitWh,
        citation: family.removed.energyLimitCitation,
      };
      tableOutcome = pathOutcome(
        family.removed.where === "cabin" ? "remove_carry_on" : "remove_pack",
        family.removed.energyLimitWh,
        energy.usedWh,
      );
      break;
    }
    case "not_sure":
      stops.push(
        stop(
          "undetermined",
          family.citation,
          AIR_STOP_WORDS.undetermined.protectsWords,
        ),
      );
      break;
    case null:
      break;
  }
  if (tableOutcome === "not_allowed" && limit !== null && limit.wh !== null) {
    stops.push(
      stop(
        "not_allowed",
        limit.citation,
        overLimitWords(
          printedDecimal(energy.usedWh ?? "0"),
          printedDecimal(limit.wh),
        ),
      ),
    );
  }
  if (tableOutcome === "undetermined") {
    stops.push(
      stop(
        "undetermined",
        limit?.citation ?? family.citation,
        AIR_STOP_WORDS.undetermined.energyWords,
      ),
    );
  }

  const outcome: AirTravelOutcome =
    stoppedOutcome(stops) ??
    (unanswered.length > 0 || tableOutcome === null
      ? "undetermined"
      : tableOutcome);

  return {
    outcome,
    stops,
    asked,
    unanswered,
    family,
    energy,
    limit,
    possibleRecalls,
  };
}

/** One row of Rule 11.16: within the limit (or none stated), the path; over, not allowed; unknown, can't tell. */
function pathOutcome(
  path: Extract<
    AirTravelOutcome,
    "travels_installed" | "remove_carry_on" | "remove_pack"
  >,
  limitWh: Decimal | null,
  usedWh: Decimal | null,
): AirTravelOutcome {
  if (limitWh === null) return path;
  if (usedWh === null) return "undetermined";
  return withinLimit(usedWh, limitWh) ? path : "not_allowed";
}

/** Whether a packet may issue: an allowed outcome, every question answered, and nothing stopping it. */
export function packetMayIssue(evaluation: AirTravelEvaluation): boolean {
  return (
    evaluation.stops.length === 0 &&
    evaluation.unanswered.length === 0 &&
    evaluation.outcome !== "not_allowed" &&
    evaluation.outcome !== "undetermined"
  );
}

/** T-29's findings as the question lists them, "None observed" last — never preselected. */
export const DAMAGE_QUESTION_FINDINGS: readonly DamageFindingType[] =
  DAMAGE_FINDING_TYPES;
