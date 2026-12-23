import type { DocumentPayloadBuild } from "@/domain/documents/build-shipping-paper-payload";
import {
  printedInstant,
  type DocumentIdentity,
} from "@/domain/documents/document-identity";
import { ruleOutcome, type RuleOutcome } from "@/domain/rules/outcome";
import type { ResolvedRule } from "@/domain/rules/resolve";
import { basisCivilDate } from "@/domain/hazard/words";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  AIR_TRAVEL_OUTCOME_LABELS,
  type AirTravelOutcome,
} from "@/domain/taxonomy/air-travel-outcome";
import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import {
  DAMAGE_FINDING_TYPE_LABELS,
  DAMAGE_FINDING_TYPES,
} from "@/domain/taxonomy/damage-finding-type";
import { readTaxonomyValue } from "@/domain/taxonomy/lookup";
import { appliedVersion } from "@/domain/transport/rule-data";
import type { IsoTimestamp, TimeZone } from "@/types/common";

import {
  evaluateAirTravel,
  packetMayIssue,
  type AirTravelAnswers,
  type AirTravelEntryFacts,
  type AirTravelEvaluation,
  type AirTravelRecallCheck,
  type AirTravelStop,
  type PossibleRecallAnswer,
  type YesNo,
  type YesNoNotSure,
} from "./air-travel";
import { printedDecimal } from "./energy";
import { airTravelPayloadOf, type AirTravelPayload } from "./schema";
import {
  AIRLINE_NOTE_CAPTION,
  AIRLINE_NOTES_HEADING,
  ENERGY_BASIS_WORDS,
  NO_ENERGY_LIMIT,
  NOT_ANSWERED,
  PACKET_SCOPE,
  TEST_SUMMARY_NOT_ON_FILE,
} from "./words";

/**
 * The air travel packet — Rules 11.13–11.19; `TECHNICAL_SPEC.md` §8.7; T-38
 * `air_travel_packet`; T-75; D-85 #3, #5, #6, #11, #12.
 *
 * **One pure builder.** From the catalog entry, the person's answers, the
 * recall check on the entry's maker and model, and the
 * `transport.air_travel_mobility` version in force, it returns what the
 * packet says, in Rule 11.18's order. **Anything that stops a packet (Rule
 * 11.17) is a refusal naming each stop, never a payload** — there is no
 * packet for a damaged, defective or recalled battery, for any role.
 *
 * It never keeps the traveller's name, contact details, flight or health:
 * no input asks for one, and the lines for them are blank (Rule 11.19). It
 * covers United States federal rules and says so. Airline notes are printed
 * under their heading with their source and start date, only for the kind of
 * battery they are for, and **never change the outcome**. Every date it prints is in the snapshot (§8.1).
 */

/** Optional device facts — printed as a blank line when empty (Rule 11.14). */
export interface AirTravelDeviceFacts {
  readonly makerAndModel: string | null;
  readonly totalWeight: string | null;
  readonly size: string | null;
  readonly partsComeOff: string | null;
  readonly disconnectPower: string | null;
  readonly freewheel: string | null;
}

export interface AirTravelPacketInputs {
  readonly entry: AirTravelEntryFacts;
  readonly answers: AirTravelAnswers;
  readonly device: AirTravelDeviceFacts;
  readonly recallCheck: AirTravelRecallCheck;
  /** The version in force on the making date, or `null` — none. */
  readonly rule: ResolvedRule | null;
  readonly airProhibitionCitation: string | null;
  readonly organization: {
    readonly id: string;
    readonly name: string;
    readonly timeZone: TimeZone;
  };
  readonly madeAt: IsoTimestamp;
  readonly madeBy: { readonly userId: string; readonly name: string };
}

// --- content: plain data, because it is stored ------------------------------------------------

export type PacketLine = { readonly text: string; readonly citation: string };

export type AirTravelPacketContent = {
  readonly documentType: "air_travel_packet";
  readonly title: string;
  readonly scope: string;
  readonly organization: { readonly id: string; readonly name: string };
  readonly catalogEntryId: string;
  /** 1. The outcome, in one sentence, with its citation. */
  readonly outcome: {
    readonly value: AirTravelOutcome;
    readonly label: string;
    readonly sentence: string;
    readonly citation: string;
  };
  /** 2. What the traveller does, and what the airline does. */
  readonly traveller: readonly PacketLine[];
  readonly airline: readonly PacketLine[];
  /** 3. The battery and device facts of Rule 11.14. */
  readonly battery: {
    readonly maker: string;
    readonly model: string;
    readonly partNumber: string;
    readonly chemistry: string;
    readonly family: string;
    readonly voltage: string;
    readonly capacity: string;
    readonly energy: string;
    readonly weight: string;
  };
  readonly answers: readonly {
    readonly question: string;
    readonly answer: string;
  }[];
  /** `null` — not given: the packet prints a line to fill in by hand. */
  readonly device: readonly {
    readonly fact: string;
    readonly value: string | null;
  }[];
  /** 4. The energy calculation (Rule 11.15). */
  readonly energy: {
    readonly calculation: string;
    readonly rated: string;
    readonly used: string;
    readonly basis: string;
    readonly limit: string;
    readonly limitCitation: string;
  };
  /** 5. The test summary reference, or the non-spillable mark. */
  readonly testOrMark: PacketLine & { readonly heading: string };
  /** 6. The package mark, at full size, where a removed battery needs one. */
  readonly packageMark: PacketLine | null;
  /** 7. A device card. */
  readonly deviceCard: {
    readonly batteryType: string;
    readonly energy: string;
    /** `null` — not given: a line to fill in by hand, as in `device`. */
    readonly disconnectPower: string | null;
    readonly freewheel: string | null;
  };
  /** 8. Airline notes, under their heading — never the outcome. */
  readonly airlineNotes: {
    readonly heading: string;
    /** `null` where no note is for this kind of battery; the heading still prints. */
    readonly caption: string | null;
    readonly notes: readonly {
      readonly text: string;
      readonly source: string;
      readonly from: string;
    }[];
  };
  /** 9. The rule version, its citation and the date made. */
  readonly rule: {
    readonly versionLabel: string;
    readonly citation: string;
    readonly citationUrl: string | null;
  };
  readonly madeAt: IsoTimestamp;
  readonly madeAtText: string;
  readonly madeOn: string;
  readonly madeBy: { readonly userId: string; readonly name: string };
};

export type AirTravelPacketBuild =
  | {
      readonly ok: true;
      readonly evaluation: AirTravelEvaluation;
      readonly outcome: RuleOutcome<AirTravelPacketContent>;
    }
  | {
      readonly ok: false;
      readonly evaluation: AirTravelEvaluation;
      /** Every stop, each on its own (Rule 11.17). Empty only where questions are unanswered. */
      readonly stops: readonly AirTravelStop[];
    };

// --- the pieces -------------------------------------------------------------------------------

const NOT_ON_FILE = "Not on file";

/** T-75's definitions, as TAXONOMY.md states them — the outcome's sentence. */
const OUTCOME_SENTENCES: Readonly<Record<AirTravelOutcome, string>> = {
  travels_installed:
    "The battery stays in the device, which goes as checked baggage.",
  remove_carry_on: "The battery comes out and travels in the cabin.",
  remove_pack:
    "The battery comes out and goes as checked baggage in rigid, marked packaging.",
  not_allowed: "The battery is outside what the rule permits.",
  undetermined:
    "A needed fact is missing, or the rule doesn't cover the battery.",
};

const YES_NO_WORDS: Readonly<Record<YesNo, string>> = { yes: "Yes", no: "No" };
const PROTECTS_WORDS: Readonly<Record<YesNoNotSure, string>> = {
  yes: "Yes",
  no: "No",
  not_sure: "Not sure",
};
const POSSIBLE_RECALL_WORDS: Readonly<Record<PossibleRecallAnswer, string>> = {
  not_part_of_it: "This battery isn't part of it",
  part_of_it: "This battery is part of it",
  not_sure: "Not sure",
};

/** Rule 11.14's questions, as the packet prints them. */
export const PACKET_QUESTIONS = {
  damage: "Is there any damage?",
  recalled:
    "Is the battery recalled, or going back to the maker for a safety problem?",
  protects:
    "Does the device hold the battery securely and protect it from damage?",
  installed: "How many batteries are installed?",
  spares: "How many spares?",
  nonSpillable: "Is the battery marked non-spillable?",
  possibleRecall: "Is this battery part of the possible recall?",
} as const;

/** Rule 11.14's optional facts, as the packet prints them. */
export const DEVICE_FACT_NAMES: Readonly<
  Record<keyof AirTravelDeviceFacts, string>
> = {
  makerAndModel: "Device maker and model",
  totalWeight: "Total weight",
  size: "Size",
  partsComeOff: "Parts that come off",
  disconnectPower: "How to disconnect the power",
  freewheel: "How to put it in freewheel",
};

/** An optional device fact as given, or `null` — a blank line (Rule 11.14). */
function given(value: string | null): string | null {
  const text = value?.trim() ?? "";
  return text === "" ? null : text;
}

function measured(value: string | null, unit: string): string {
  return value === null ? NOT_ON_FILE : `${printedDecimal(value)} ${unit}`;
}

function chemistryLabel(chemistry: string): string {
  const read = readTaxonomyValue(CHEMISTRIES, CHEMISTRY_LABELS, chemistry);
  return read.recognised ? read.label : read.storedValue;
}

function findingsWords(findings: readonly string[]): string {
  return findings
    .map((finding) => {
      const read = readTaxonomyValue(
        DAMAGE_FINDING_TYPES,
        DAMAGE_FINDING_TYPE_LABELS,
        finding,
      );
      return read.recognised ? read.label : read.storedValue;
    })
    .join(", ");
}

function answerLines(
  inputs: AirTravelPacketInputs,
  evaluation: AirTravelEvaluation,
): AirTravelPacketContent["answers"] {
  const { answers } = inputs;
  const lines: { question: string; answer: string }[] = [
    {
      question: PACKET_QUESTIONS.damage,
      answer: findingsWords(answers.damageFindings),
    },
    {
      question: PACKET_QUESTIONS.recalled,
      answer:
        answers.recalledOrReturning === null
          ? NOT_ANSWERED
          : YES_NO_WORDS[answers.recalledOrReturning],
    },
    {
      question: PACKET_QUESTIONS.protects,
      answer:
        answers.deviceProtectsBattery === null
          ? NOT_ANSWERED
          : PROTECTS_WORDS[answers.deviceProtectsBattery],
    },
    {
      question: PACKET_QUESTIONS.installed,
      answer: String(answers.installedCount ?? NOT_ANSWERED),
    },
    {
      question: PACKET_QUESTIONS.spares,
      answer: String(answers.spareCount ?? NOT_ANSWERED),
    },
  ];
  if (evaluation.asked.includes("non_spillable")) {
    lines.push({
      question: PACKET_QUESTIONS.nonSpillable,
      answer:
        answers.markedNonSpillable === null
          ? NOT_ANSWERED
          : YES_NO_WORDS[answers.markedNonSpillable],
    });
  }
  if (evaluation.asked.includes("possible_recall")) {
    const numbers = evaluation.possibleRecalls
      .map((recall) => recall.recallNumber)
      .join(", ");
    lines.push({
      question: `${PACKET_QUESTIONS.possibleRecall} (${numbers})`,
      answer:
        answers.possibleRecall === null
          ? NOT_ANSWERED
          : POSSIBLE_RECALL_WORDS[answers.possibleRecall],
    });
  }
  return lines;
}

function pathLines(
  payload: AirTravelPayload,
  evaluation: AirTravelEvaluation,
): { traveller: PacketLine[]; airline: PacketLine[] } {
  const family = evaluation.family;
  const traveller: PacketLine[] = [];
  const airline: PacketLine[] = [];
  if (family === null) return { traveller, airline };
  const path =
    evaluation.outcome === "travels_installed"
      ? family.installed.conditions
      : [
          {
            text: family.removed.when,
            citation: family.removed.whenCitation,
            by: "traveller" as const,
          },
          ...family.removed.conditions,
        ];
  for (const line of [...path, ...payload.airlineExpectations]) {
    (line.by === "traveller" ? traveller : airline).push({
      text: line.text,
      citation: line.citation,
    });
  }
  return { traveller, airline };
}

/** Rule 11.15 — the calculation, the rated energy, the figure used and the limit, as printed. */
export function packetEnergyLines(
  evaluation: AirTravelEvaluation,
): AirTravelPacketContent["energy"] {
  const energy = evaluation.energy;
  return {
    calculation:
      energy.calculatedWh === null ||
      energy.volts === null ||
      energy.ampHours === null
        ? NOT_ON_FILE
        : `${printedDecimal(energy.volts)} V × ${printedDecimal(energy.ampHours)} Ah = ${printedDecimal(energy.calculatedWh)} Wh`,
    rated:
      energy.ratedWh === null
        ? NOT_ON_FILE
        : `${printedDecimal(energy.ratedWh)} Wh`,
    used:
      energy.usedWh === null
        ? NOT_ON_FILE
        : `${printedDecimal(energy.usedWh)} Wh`,
    basis: ENERGY_BASIS_WORDS[energy.basis],
    limit:
      evaluation.limit === null || evaluation.limit.wh === null
        ? NO_ENERGY_LIMIT
        : `${printedDecimal(evaluation.limit.wh)} Wh per battery`,
    limitCitation:
      evaluation.limit?.citation ?? evaluation.family?.citation ?? "",
  };
}

// --- the builder ------------------------------------------------------------------------------

/** Read the version, evaluate, and say what stops it — the dialog's preview and Issue both run this. */
export function evaluateAirTravelPacket(
  inputs: AirTravelPacketInputs,
): AirTravelEvaluation {
  const parsed =
    inputs.rule === null ? null : airTravelPayloadOf(inputs.rule.version);
  return evaluateAirTravel({
    rule: parsed?.ok === true ? parsed.payload : null,
    entry: inputs.entry,
    answers: inputs.answers,
    recallCheck: inputs.recallCheck,
    airProhibitionCitation: inputs.airProhibitionCitation,
  });
}

export function buildAirTravelPacketContent(
  inputs: AirTravelPacketInputs,
): AirTravelPacketBuild {
  const parsed =
    inputs.rule === null ? null : airTravelPayloadOf(inputs.rule.version);
  const evaluation = evaluateAirTravelPacket(inputs);
  if (
    !packetMayIssue(evaluation) ||
    inputs.rule === null ||
    parsed === null ||
    !parsed.ok ||
    evaluation.family === null
  ) {
    return { ok: false, evaluation, stops: evaluation.stops };
  }
  const payload = parsed.payload;
  const family = evaluation.family;
  const version = inputs.rule.version;
  const zone = inputs.organization.timeZone;
  const { entry } = inputs;
  const energy = evaluation.energy;
  const usedText =
    energy.usedWh === null
      ? NOT_ON_FILE
      : `${printedDecimal(energy.usedWh)} Wh`;
  const removed = evaluation.outcome !== "travels_installed";
  const { traveller, airline } = pathLines(payload, evaluation);
  // Rule 11.19 — a note about lithium says nothing to a lead-acid traveller.
  const notes = payload.airlineNotes.filter((note) =>
    note.families.includes(family.key),
  );

  const content: AirTravelPacketContent = {
    documentType: "air_travel_packet",
    title:
      `Air travel packet — ${entry.manufacturerName} ${entry.modelName ?? entry.partNumber ?? ""}`.trim(),
    scope: PACKET_SCOPE,
    organization: {
      id: inputs.organization.id,
      name: inputs.organization.name,
    },
    catalogEntryId: entry.catalogEntryId,
    outcome: {
      value: evaluation.outcome,
      label: AIR_TRAVEL_OUTCOME_LABELS[evaluation.outcome],
      sentence: OUTCOME_SENTENCES[evaluation.outcome],
      citation: family.citation,
    },
    traveller,
    airline,
    battery: {
      maker: entry.manufacturerName,
      model: entry.modelName ?? NOT_ON_FILE,
      partNumber: entry.partNumber ?? NOT_ON_FILE,
      chemistry: chemistryLabel(entry.chemistry),
      family: family.label,
      voltage: measured(entry.nominalVoltageV, "V"),
      capacity: measured(entry.ratedCapacityAh, "Ah"),
      energy: measured(entry.ratedEnergyWh, "Wh"),
      weight: measured(entry.massKg, "kg"),
    },
    answers: answerLines(inputs, evaluation),
    device: (
      Object.keys(DEVICE_FACT_NAMES) as (keyof AirTravelDeviceFacts)[]
    ).map((key) => ({
      fact: DEVICE_FACT_NAMES[key],
      value: given(inputs.device[key]),
    })),
    energy: packetEnergyLines(evaluation),
    testOrMark: family.requiresNonSpillableMark
      ? {
          heading: "Non-spillable mark",
          text: `Marked non-spillable. ${family.nonSpillableDefinition ?? ""}`.trim(),
          citation: family.nonSpillableCitation ?? family.citation,
        }
      : {
          heading: "UN 38.3 test summary",
          text: entry.testSummaryRef ?? TEST_SUMMARY_NOT_ON_FILE,
          citation: family.testSummaryCitation ?? family.citation,
        },
    packageMark:
      removed && family.removed.packageMark !== null
        ? {
            text: family.removed.packageMark,
            citation: family.removed.packageMarkCitation ?? family.citation,
          }
        : null,
    deviceCard: {
      batteryType: `${family.label} — ${chemistryLabel(entry.chemistry)}`,
      energy: usedText,
      disconnectPower: given(inputs.device.disconnectPower),
      freewheel: given(inputs.device.freewheel),
    },
    airlineNotes: {
      heading: AIRLINE_NOTES_HEADING,
      caption: notes.length === 0 ? null : AIRLINE_NOTE_CAPTION,
      notes: notes.map((note) => ({
        text: note.text,
        source: note.source,
        from: basisCivilDate(note.from),
      })),
    },
    rule: {
      versionLabel: version.versionLabel,
      citation: version.citation,
      citationUrl: version.citationUrl,
    },
    madeAt: inputs.madeAt,
    madeAtText: printedInstant(inputs.madeAt, zone),
    madeOn: civilDateInZone(inputs.madeAt, zone),
    madeBy: inputs.madeBy,
  };

  return {
    ok: true,
    evaluation,
    outcome: ruleOutcome({
      result: content,
      reasoning: `Air travel packet for ${content.title.replace("Air travel packet — ", "")}: ${content.outcome.label}.`,
      ruleVersionsApplied: [
        appliedVersion(
          inputs.rule,
          {
            catalogEntryId: entry.catalogEntryId,
            chemistry: entry.chemistry,
            usedWh: energy.usedWh,
            deviceProtectsBattery: inputs.answers.deviceProtectsBattery,
            spareCount: inputs.answers.spareCount,
          },
          evaluation.outcome,
        ),
      ],
      inputsSnapshot: {
        catalogEntryId: entry.catalogEntryId,
        outcome: evaluation.outcome,
        damageFindings: [...inputs.answers.damageFindings],
        recalledOrReturning: inputs.answers.recalledOrReturning,
        deviceProtectsBattery: inputs.answers.deviceProtectsBattery,
        installedCount: inputs.answers.installedCount,
        spareCount: inputs.answers.spareCount,
        markedNonSpillable: inputs.answers.markedNonSpillable,
        possibleRecall: inputs.answers.possibleRecall,
        recallCheck: inputs.recallCheck.kind,
      },
      context: "air_travel_packet.content",
    }),
  };
}

// --- the render payload ---------------------------------------------------------------------

export type AirTravelPacketPayload = AirTravelPacketContent & {
  readonly document: DocumentIdentity;
};

const ISSUABLE: readonly AirTravelOutcome[] = [
  "travels_installed",
  "remove_carry_on",
  "remove_pack",
];

/**
 * Stamp the render's identity and **refuse, by name, anything an issued
 * packet must carry**: an issuable outcome, its citation, the scope line,
 * the airline-notes heading and a citation on every printed condition
 * (Rules 11.16–11.19, 12.15).
 */
export function buildAirTravelPacketPayload(input: {
  readonly content: RuleOutcome<AirTravelPacketContent>;
  readonly document: DocumentIdentity;
}): DocumentPayloadBuild<AirTravelPacketPayload> {
  const { content, document } = input;
  const packet = content.result;
  const missing: string[] = [];
  if (!ISSUABLE.includes(packet.outcome.value)) missing.push("outcome");
  if (packet.outcome.citation.trim() === "") missing.push("outcome_citation");
  if (packet.scope !== PACKET_SCOPE) missing.push("scope");
  if (packet.airlineNotes.heading !== AIRLINE_NOTES_HEADING) {
    missing.push("airline_notes_heading");
  }
  if (
    [...packet.traveller, ...packet.airline].some(
      (line) => line.citation.trim() === "",
    )
  ) {
    missing.push("condition_citation");
  }
  if (
    document.status !== "issued" ||
    document.documentType !== "air_travel_packet"
  ) {
    missing.push("document.issued_air_travel_packet");
  }
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    outcome: ruleOutcome({
      result: { ...packet, document },
      reasoning: content.reasoning,
      ruleVersionsApplied: content.ruleVersionsApplied,
      inputsSnapshot: content.inputsSnapshot,
      context: "air_travel_packet.render_payload",
    }),
  };
}

/** Every string a packet prints — for the Rule 11.19 / 1.25 test. */
export function airTravelPacketText(
  packet: AirTravelPacketContent,
): readonly string[] {
  const texts: string[] = [
    packet.title,
    packet.scope,
    packet.outcome.label,
    packet.outcome.sentence,
    packet.outcome.citation,
    ...Object.values(packet.battery),
    ...Object.values(packet.energy),
    packet.testOrMark.heading,
    packet.testOrMark.text,
    packet.testOrMark.citation,
    ...Object.values(packet.deviceCard).filter((value) => value !== null),
    packet.airlineNotes.heading,
    packet.rule.citation,
  ];
  if (packet.airlineNotes.caption !== null) {
    texts.push(packet.airlineNotes.caption);
  }
  for (const line of [...packet.traveller, ...packet.airline]) {
    texts.push(line.text, line.citation);
  }
  for (const line of packet.answers) texts.push(line.question, line.answer);
  for (const line of packet.device) {
    texts.push(line.fact);
    if (line.value !== null) texts.push(line.value);
  }
  for (const note of packet.airlineNotes.notes) {
    texts.push(note.text, note.source, note.from);
  }
  if (packet.packageMark !== null) {
    texts.push(packet.packageMark.text, packet.packageMark.citation);
  }
  return texts;
}
