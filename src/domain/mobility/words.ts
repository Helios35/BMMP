/**
 * The words the swap record and the air travel packet print that are the
 * product's, not the law's — Rules 11.10, 11.11, 11.17–11.19.
 *
 * **No limit, mark, condition, shipping name or citation is here**: those
 * are the rule versions' (Rule 1.23). These say what the platform does and
 * doesn't know. A packet **never** says "approved", "cleared to fly", "safe"
 * or "guaranteed", never says an airline must accept the device (Rule
 * 11.19), and nothing here states a probability of anything (Rule 1.25) —
 * `PROHIBITED_MOBILITY_PATTERNS` is the test.
 */

// --- the air travel packet ------------------------------------------------------------------

/** The packet covers United States federal rules, and says so (Rule 11.13; D-85 #12). */
export const PACKET_SCOPE =
  "This packet covers United States federal rules only. It is not an airline's approval, and an airline sets its own rules.";

/** Rule 11.18 item 8 — the words airline notes sit under. */
export const AIRLINE_NOTES_HEADING =
  "Your airline may have stricter rules. Call before you fly.";

/** Each airline note's caption — never law, never the outcome (Rule 11.19). */
export const AIRLINE_NOTE_CAPTION =
  "An airline's own guidance, not law. It does not change the outcome above.";

/** UX §3.16 — the damage stop, word for word. */
export const DAMAGED_CANNOT_FLY =
  "A damaged battery can't fly, even inside the device.";

/** Rule 11.19 — where no airline note is for this kind of battery. */
export const NO_AIRLINE_NOTES =
  "No airline note is on file for this kind of battery.";

/** A question with no answer. An issued packet has none (Rule 11.14). */
export const NOT_ANSWERED = "Not answered";

export const TEST_SUMMARY_NOT_ON_FILE = "Not on file";

/** Rule 11.15 — how the figure used was chosen. */
export const ENERGY_BASIS_WORDS = {
  calculated:
    "The calculation is larger than the rated energy, so the calculation is used.",
  rated:
    "The rated energy is larger than the calculation, so the rated energy is used.",
  equal: "The calculation and the rated energy agree.",
  none: "Neither the voltage and capacity nor the rated energy is on file.",
} as const;

/** No energy limit is stated by the rule for this path. */
export const NO_ENERGY_LIMIT = "The rule states no energy limit";

/** Rule 11.17 — each stop, what it is and what to do next. */
export const AIR_STOP_WORDS = {
  damage: {
    words: DAMAGED_CANNOT_FLY,
    nextStep:
      "Replace the battery before the trip. No role or setting can override this.",
  },
  recall: {
    words:
      "A recalled battery, or one going back to its maker for a safety problem, can't fly, even inside the device.",
    nextStep:
      "Follow the maker's recall instructions. No role or setting can override this.",
  },
  possible_recall: {
    words: "This model may be part of a recall.",
    nextStep:
      "Check the battery against the recall notice. A packet is made only once you can say it isn't part of it.",
  },
  recall_check_failed: {
    words:
      "The recall check couldn't reach its source, so whether this model is recalled is not known.",
    nextStep: "Try again.",
  },
  recall_not_searchable: {
    words:
      "This entry has no model or part number, so it can't be checked for recalls.",
    nextStep: "An Admin adds the model or part number to the catalog entry.",
  },
  no_test_summary: {
    words: "No UN 38.3 test summary is on file for this model.",
    nextStep:
      "An Admin adds the test summary to the catalog entry from the maker's records.",
  },
  not_non_spillable: {
    words: "The battery is not marked non-spillable.",
    nextStep:
      "Only a battery marked non-spillable is covered by this rule. Ask the airline.",
  },
  chemistry_not_covered: {
    words: "No rule here covers this chemistry by air",
    nextStep: "Ask the airline.",
  },
  too_many_spares: {
    words: "More spare batteries than the rule allows.",
    nextStep: "Carry fewer spares, then answer again.",
  },
  not_allowed: {
    words: "The battery is outside what the rule permits.",
    nextStep: "It can't travel under this rule.",
  },
  undetermined: {
    words: "Can't tell: a needed fact is missing.",
    protectsWords:
      "Can't tell: you weren't sure whether the device holds the battery securely and protects it.",
    energyWords:
      "Can't tell: the battery's energy is not on file, so it can't be compared with the limit.",
    nextStep: "Check the device, then answer again.",
  },
  no_rule_version: {
    words: "No air travel rule is in force today.",
    nextStep: "An Admin adds the rule version.",
  },
} as const;

/** The removed battery is over the rule's limit (Rules 11.15, 11.16). */
export function overLimitWords(usedWh: string, limitWh: string): string {
  return `At ${usedWh} Wh the battery is over the ${limitWh} Wh limit for a battery taken out of the device.`;
}

/** Which recalls may match (Rule 11.17). */
export function possibleRecallWords(recallNumbers: readonly string[]): string {
  return recallNumbers.length === 0
    ? AIR_STOP_WORDS.possible_recall.words
    : `This model may be part of recall ${recallNumbers.join(", ")}, and you weren't sure this battery isn't.`;
}

// --- the swap record ------------------------------------------------------------------------

/** Rule 11.10 — printed on every swap record. */
export const NOT_A_SHIPPING_PAPER = "This is not a shipping paper.";

/** Rule 11.11 — every work-vehicle condition, because the platform can't see the vehicle. */
export const YOU_CHECK = "You check";

/** Rule 11.11 — a damaged lithium pack: the record says not to rely on the exception. */
export const DO_NOT_RELY =
  "Do not rely on the work-vehicle exception for this pack. Pack it as the damaged-battery rule below requires.";

/** Rule 11.11 — a pack that doesn't fit. */
export const NEEDS_SHIPMENT =
  "This pack needs a shipment and a shipping paper. It can't be carried back under the work-vehicle exception.";

export const NOT_IN_A_CONTAINER = "Not placed in a container";

export const NO_SOURCE_REFERENCE = "No source reference recorded";

/** A rule whose plain name can't be read — its internal key is never printed. */
export const RULE_NAME_NOT_ON_FILE = "Rule name not on file";

/** Rule 11.10 — the lines a person fills in by hand. */
export const SWAP_HAND_LINES = [
  "Taken from",
  "Handed over by",
  "Signature",
  "Date",
] as const;

/**
 * Rule 11.19's words and Rule 1.25's: none may appear in either document's
 * text. Read by the tests over every string a document prints.
 */
export const PROHIBITED_MOBILITY_PATTERNS: readonly RegExp[] = [
  /\bapproved\b/iu,
  /\bcleared\b/iu,
  /\bsafe to fly\b/iu,
  /\bsafe\b/iu,
  /\bguarantee(?:d|s)?\b/iu,
  /\bmust accept\b/iu,
  /\bprobabilit(?:y|ies)\b/iu,
  /\blikelihood\b/iu,
  /\bchance of\b/iu,
  /\brisk of (?:fire|ignition)\b/iu,
  /\d\s*%/u,
  /\bper\s?cent\b/iu,
];
