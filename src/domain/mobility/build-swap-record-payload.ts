import type { DocumentPayloadBuild } from "@/domain/documents/build-shipping-paper-payload";
import {
  printedInstant,
  type DocumentIdentity,
} from "@/domain/documents/document-identity";
import {
  ruleOutcome,
  type AppliedRuleVersion,
  type RuleOutcome,
} from "@/domain/rules/outcome";
import type { ResolvedRule } from "@/domain/rules/resolve";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  ASSESSED_CONDITION_LABELS,
  ASSESSED_CONDITIONS,
} from "@/domain/taxonomy/assessed-condition";
import { CHEMISTRIES, CHEMISTRY_LABELS } from "@/domain/taxonomy/chemistry";
import { DDR_FLAG_LABELS, DDR_FLAGS } from "@/domain/taxonomy/ddr-flag";
import { readTaxonomyValue } from "@/domain/taxonomy/lookup";
import {
  PROVENANCE_SOURCE_TYPE_LABELS,
  PROVENANCE_SOURCE_TYPES,
} from "@/domain/taxonomy/provenance-source-type";
import {
  WASTE_CLASSIFICATION_LABELS,
  WASTE_CLASSIFICATIONS,
} from "@/domain/taxonomy/waste-classification";
import {
  WORK_VEHICLE_ANSWER_LABELS,
  type WorkVehicleAnswer,
} from "@/domain/taxonomy/work-vehicle-answer";
import {
  appliedVersion,
  readDdrPackagingRule,
} from "@/domain/transport/rule-data";
import type { IsoTimestamp, TimeZone } from "@/types/common";

import { printedDecimal } from "./energy";
import { workVehiclePayloadOf } from "./schema";
import {
  DO_NOT_RELY,
  NEEDS_SHIPMENT,
  NO_SOURCE_REFERENCE,
  RULE_NAME_NOT_ON_FILE,
  NOT_A_SHIPPING_PAPER,
  NOT_IN_A_CONTAINER,
  SWAP_HAND_LINES,
  YOU_CHECK,
} from "./words";
import { evaluateWorkVehicle, type DamagedPackaging } from "./work-vehicle";

/**
 * The swap record — Rules 11.10, 11.11; `TECHNICAL_SPEC.md` §8.7; T-38
 * `swap_record`; D-85 #2.
 *
 * **One pure builder.** From the record, its active classification decision,
 * its current assessment, its container and the `transport.work_vehicle`
 * version in force, it returns what the record says, as a `RuleOutcome`. A
 * reason not to issue — no confirmed identification, no active decision — is
 * a refusal naming the rule, **never a payload** (§8.7).
 *
 * It holds no customer's name or address, and no field asks for one (Rule
 * 11.9): the lines a person fills in by hand are blank. Every date it prints
 * is in the snapshot (§8.1). A later change to the record doesn't alter it;
 * issuing again supersedes it (Rule 5.15).
 */

const NOT_ON_FILE = "Not on file";

// --- inputs ----------------------------------------------------------------------------------

export interface SwapRecordRecordInput {
  readonly id: string;
  readonly recordNumber: string;
  /** T-22 as stored. */
  readonly status: string;
  /** T-01 as stored; confirmed only where `chemistryConfirmed`. */
  readonly chemistry: string | null;
  readonly chemistryConfirmed: boolean;
  readonly manufacturerName: string | null;
  readonly modelName: string | null;
  readonly partNumber: string | null;
  readonly nominalVoltageV: string | null;
  readonly ratedCapacityAh: string | null;
  readonly ratedEnergyWh: string | null;
  readonly massKg: string | null;
  /** T-49 as stored. */
  readonly assessedCondition: string | null;
  readonly ddrFlags: readonly string[];
  /** T-11 as stored, and the source reference where one was recorded (Rule 2.30). */
  readonly provenanceSourceType: string;
  readonly sourceDeviceIdentifier: string | null;
  readonly sourceDeviceMake: string | null;
  readonly sourceDeviceModel: string | null;
}

export interface SwapRecordDecisionInput {
  /** T-45 as stored. */
  readonly status: string;
  /** T-13 as stored. */
  readonly wasteClassification: string;
  readonly reasoning: string;
  /** The decision's evaluation trace, citations frozen (Rules 3.7, 12.15). */
  readonly ruleVersionsApplied: readonly AppliedRuleVersion[];
}

export interface SwapRecordInputs {
  readonly record: SwapRecordRecordInput;
  /** The matched entry's UN 38.3 test summary reference, or `null`. */
  readonly testSummaryRef: string | null;
  /** The active decision, or `null` — none. */
  readonly decision: SwapRecordDecisionInput | null;
  /**
   * The plain names of the rules behind the decision, by `jurisdiction_rule`
   * id. A stored trace holds only the rule's key, which is never printed.
   */
  readonly ruleNames: Readonly<Record<string, string>>;
  readonly container: {
    readonly containerCode: string;
    readonly accumulationStartedAt: IsoTimestamp | null;
  } | null;
  readonly organization: { readonly id: string; readonly name: string };
  /** The site the pack goes back to — its address line, never a site key (Rule 3.5). */
  readonly site: { readonly label: string; readonly timeZone: TimeZone };
  readonly rules: {
    readonly workVehicle: ResolvedRule | null;
    readonly ddrPackaging: ResolvedRule | null;
  };
  readonly issuedAt: IsoTimestamp;
  readonly issuedBy: { readonly userId: string; readonly name: string };
}

// --- content: plain data, because it is stored ------------------------------------------------

export type SwapRecordLine = {
  readonly text: string;
  readonly citation: string;
};

export type SwapRecordContent = {
  readonly documentType: "swap_record";
  readonly title: string;
  readonly notAShippingPaper: string;
  readonly record: { readonly id: string; readonly recordNumber: string };
  readonly organization: { readonly id: string; readonly name: string };
  readonly site: string;
  readonly issuedAt: IsoTimestamp;
  readonly issuedAtText: string;
  readonly issuedOn: string;
  readonly issuedBy: { readonly userId: string; readonly name: string };
  readonly battery: {
    readonly maker: string;
    readonly model: string;
    readonly partNumber: string;
    readonly chemistry: string;
    readonly voltage: string;
    readonly capacity: string;
    readonly energy: string;
    readonly weight: string;
  };
  readonly sourceReference: string;
  readonly classification: {
    readonly label: string;
    readonly reasoning: string;
    readonly versions: readonly SwapRecordLine[];
  };
  readonly condition: {
    readonly label: string;
    readonly flags: readonly string[];
  };
  readonly container: {
    readonly code: string;
    readonly clockStart: string;
  } | null;
  readonly containerWords: string | null;
  readonly workVehicle: {
    readonly answer: WorkVehicleAnswer;
    readonly answerLabel: string;
    readonly rule: string | null;
    readonly reasons: readonly SwapRecordLine[];
    readonly conditions: readonly (SwapRecordLine & {
      readonly check: string;
    })[];
    readonly needsShipment: string | null;
    readonly doNotRely: string | null;
    readonly damagedPackaging:
      | {
          readonly kind: "on_file";
          readonly items: readonly {
            readonly item: string;
            readonly requirement: string;
            readonly citation: string;
          }[];
          readonly markingText: string;
          readonly markingCitation: string;
        }
      | { readonly kind: "not_on_file"; readonly words: string }
      | null;
  };
  readonly handLines: readonly string[];
};

export type SwapRecordBuild =
  | { readonly ok: true; readonly outcome: RuleOutcome<SwapRecordContent> }
  | {
      readonly ok: false;
      /** What is unfinished, by name — the button says which (UX §3.7). */
      readonly missing: readonly ("identification" | "classification")[];
      readonly words: string;
    };

// --- the pieces -------------------------------------------------------------------------------

const UNCONFIRMED_STATUSES: readonly string[] = ["draft", "pending_review"];
const NOT_ISSUABLE_STATUSES: readonly string[] = ["voided"];

/** What stops a swap record — identification and classification, by name (Rule 11.10). */
export function swapRecordBlockers(input: {
  readonly status: string;
  readonly chemistryConfirmed: boolean;
  readonly decision: Pick<
    SwapRecordDecisionInput,
    "status" | "wasteClassification"
  > | null;
}): readonly ("identification" | "classification")[] {
  const missing: ("identification" | "classification")[] = [];
  if (
    UNCONFIRMED_STATUSES.includes(input.status) ||
    NOT_ISSUABLE_STATUSES.includes(input.status) ||
    !input.chemistryConfirmed
  ) {
    missing.push("identification");
  }
  if (
    input.decision === null ||
    input.decision.status !== "active" ||
    input.decision.wasteClassification === "undetermined" ||
    input.status === "reclassifying"
  ) {
    missing.push("classification");
  }
  return missing;
}

export const SWAP_RECORD_BLOCKER_WORDS = {
  identification:
    "Its identification isn't confirmed yet. Confirm it on the review queue first (Rules 2.15, 11.10).",
  classification:
    "It has no active classification decision yet (Rules 3.3, 11.10).",
} as const;

function labelOf<T extends string>(
  values: readonly T[],
  labels: Readonly<Record<T, string>>,
  stored: string | null,
): string {
  if (stored === null) return NOT_ON_FILE;
  const read = readTaxonomyValue(values, labels, stored);
  return read.recognised ? read.label : read.storedValue;
}

function measured(value: string | null, unit: string): string {
  return value === null ? NOT_ON_FILE : `${printedDecimal(value)} ${unit}`;
}

function sourceReferenceOf(record: SwapRecordRecordInput): string {
  const parts = [
    record.sourceDeviceMake,
    record.sourceDeviceModel,
    record.sourceDeviceIdentifier,
  ].filter((part): part is string => part !== null && part.trim() !== "");
  if (parts.length === 0) return NO_SOURCE_REFERENCE;
  const kind = labelOf(
    PROVENANCE_SOURCE_TYPES,
    PROVENANCE_SOURCE_TYPE_LABELS,
    record.provenanceSourceType,
  );
  return `${kind}: ${parts.join(" · ")}`;
}

function packagingContent(
  packaging: DamagedPackaging | null,
): SwapRecordContent["workVehicle"]["damagedPackaging"] {
  if (packaging === null) return null;
  if (packaging.kind === "not_on_file") {
    return {
      kind: "not_on_file",
      words:
        "No packaging rule for a damaged battery of this chemistry is on file (D-71). Don't carry it under this exception.",
    };
  }
  return {
    kind: "on_file",
    items: packaging.items.map((item) => ({ ...item })),
    markingText: packaging.markingText,
    markingCitation: packaging.markingCitation,
  };
}

// --- the builder ------------------------------------------------------------------------------

export function buildSwapRecordContent(
  inputs: SwapRecordInputs,
): SwapRecordBuild {
  const { record, decision } = inputs;
  const missing = swapRecordBlockers({
    status: record.status,
    chemistryConfirmed: record.chemistryConfirmed,
    decision,
  });
  if (missing.length > 0 || decision === null || record.chemistry === null) {
    const named =
      missing.length > 0
        ? missing
        : (["identification"] as ("identification" | "classification")[]);
    return {
      ok: false,
      missing: named,
      words: named.map((name) => SWAP_RECORD_BLOCKER_WORDS[name]).join(" "),
    };
  }

  const workRule =
    inputs.rules.workVehicle === null
      ? null
      : workVehiclePayloadOf(inputs.rules.workVehicle.version);
  const ddrRule =
    inputs.rules.ddrPackaging === null
      ? null
      : readDdrPackagingRule(inputs.rules.ddrPackaging);
  const evaluation = evaluateWorkVehicle({
    rule: workRule?.ok === true ? workRule.payload : null,
    chemistry: record.chemistry,
    massKg: record.massKg,
    wasteClassification: decision.wasteClassification,
    ddrFlags: record.ddrFlags,
    testSummaryRef: inputs.testSummaryRef,
    ddrPackaging: ddrRule,
  });

  const zone = inputs.site.timeZone;
  const flags = record.ddrFlags.map((flag) =>
    labelOf(DDR_FLAGS, DDR_FLAG_LABELS, flag),
  );
  const container =
    inputs.container === null
      ? null
      : {
          code: inputs.container.containerCode,
          clockStart:
            inputs.container.accumulationStartedAt === null
              ? "No clock started"
              : civilDateInZone(inputs.container.accumulationStartedAt, zone),
        };
  const workVehicleVersion =
    inputs.rules.workVehicle !== null && workRule?.ok === true
      ? inputs.rules.workVehicle.version
      : null;

  const content: SwapRecordContent = {
    documentType: "swap_record",
    title: `Swap record — ${record.recordNumber}`,
    notAShippingPaper: NOT_A_SHIPPING_PAPER,
    record: { id: record.id, recordNumber: record.recordNumber },
    organization: inputs.organization,
    site: inputs.site.label,
    issuedAt: inputs.issuedAt,
    issuedAtText: printedInstant(inputs.issuedAt, zone),
    issuedOn: civilDateInZone(inputs.issuedAt, zone),
    issuedBy: inputs.issuedBy,
    battery: {
      maker: record.manufacturerName ?? NOT_ON_FILE,
      model: record.modelName ?? NOT_ON_FILE,
      partNumber: record.partNumber ?? NOT_ON_FILE,
      chemistry: labelOf(CHEMISTRIES, CHEMISTRY_LABELS, record.chemistry),
      voltage: measured(record.nominalVoltageV, "V"),
      capacity: measured(record.ratedCapacityAh, "Ah"),
      energy: measured(record.ratedEnergyWh, "Wh"),
      weight: measured(record.massKg, "kg"),
    },
    sourceReference: sourceReferenceOf(record),
    classification: {
      label: labelOf(
        WASTE_CLASSIFICATIONS,
        WASTE_CLASSIFICATION_LABELS,
        decision.wasteClassification,
      ),
      reasoning: decision.reasoning,
      versions: decision.ruleVersionsApplied.map((version) => ({
        text: `${inputs.ruleNames[version.jurisdictionRuleId] ?? RULE_NAME_NOT_ON_FILE}, version ${version.versionLabel}`,
        citation: version.citation,
      })),
    },
    condition: {
      label: labelOf(
        ASSESSED_CONDITIONS,
        ASSESSED_CONDITION_LABELS,
        record.assessedCondition,
      ),
      flags,
    },
    container,
    containerWords: container === null ? NOT_IN_A_CONTAINER : null,
    workVehicle: {
      answer: evaluation.answer,
      answerLabel: WORK_VEHICLE_ANSWER_LABELS[evaluation.answer],
      rule:
        workVehicleVersion === null
          ? null
          : `${workVehicleVersion.citation} (version ${workVehicleVersion.versionLabel})`,
      reasons: evaluation.reasons.map((line) => ({ ...line })),
      conditions: evaluation.conditions.map((line) => ({
        ...line,
        check: YOU_CHECK,
      })),
      needsShipment:
        evaluation.answer === "does_not_fit" ? NEEDS_SHIPMENT : null,
      doNotRely: evaluation.damagedPackaging === null ? null : DO_NOT_RELY,
      damagedPackaging: packagingContent(evaluation.damagedPackaging),
    },
    handLines: [...SWAP_HAND_LINES],
  };

  const applied: AppliedRuleVersion[] = [...decision.ruleVersionsApplied];
  if (inputs.rules.workVehicle !== null && workRule?.ok === true) {
    applied.push(
      appliedVersion(
        inputs.rules.workVehicle,
        {
          chemistry: record.chemistry,
          massKg: record.massKg,
          ddrFlags: [...record.ddrFlags],
          wasteClassification: decision.wasteClassification,
        },
        evaluation.answer,
      ),
    );
  }
  if (
    inputs.rules.ddrPackaging !== null &&
    evaluation.damagedPackaging?.kind === "on_file"
  ) {
    applied.push(
      appliedVersion(
        inputs.rules.ddrPackaging,
        { chemistry: record.chemistry },
        "damaged_packaging",
      ),
    );
  }

  return {
    ok: true,
    outcome: ruleOutcome({
      result: content,
      reasoning: `Swap record for ${record.recordNumber}: ${content.workVehicle.answerLabel}.`,
      ruleVersionsApplied: applied,
      inputsSnapshot: {
        batteryRecordId: record.id,
        decisionClassification: decision.wasteClassification,
        ddrFlags: [...record.ddrFlags],
        massKg: record.massKg,
        workVehicleAnswer: evaluation.answer,
      },
      context: "swap_record.content",
    }),
  };
}

// --- the render payload ---------------------------------------------------------------------

export type SwapRecordPayload = SwapRecordContent & {
  readonly document: DocumentIdentity;
};

/**
 * Stamp the render's identity and **refuse, by name, anything an issued swap
 * record must carry**: "This is not a shipping paper.", the hand lines, a
 * citation on every printed condition, and never "Fits" for a damaged pack
 * the rule doesn't address (Rules 11.10, 11.11, 12.15).
 */
export function buildSwapRecordPayload(input: {
  readonly content: RuleOutcome<SwapRecordContent>;
  readonly document: DocumentIdentity;
}): DocumentPayloadBuild<SwapRecordPayload> {
  const { content, document } = input;
  const record = content.result;
  const missing: string[] = [];
  if (record.notAShippingPaper !== NOT_A_SHIPPING_PAPER) {
    missing.push("not_a_shipping_paper");
  }
  if (record.handLines.length !== SWAP_HAND_LINES.length) {
    missing.push("hand_lines");
  }
  if (
    record.workVehicle.conditions.some(
      (line) => line.citation.trim() === "" || line.check !== YOU_CHECK,
    )
  ) {
    missing.push("condition_citation");
  }
  if (
    record.workVehicle.damagedPackaging !== null &&
    record.workVehicle.answer === "fits_with_conditions"
  ) {
    missing.push("damaged_pack_reads_fits");
  }
  if (document.status !== "issued" || document.documentType !== "swap_record") {
    missing.push("document.issued_swap_record");
  }
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    outcome: ruleOutcome({
      result: { ...record, document },
      reasoning: content.reasoning,
      ruleVersionsApplied: content.ruleVersionsApplied,
      inputsSnapshot: content.inputsSnapshot,
      context: "swap_record.render_payload",
    }),
  };
}

/** Every string a swap record prints — for the Rule 11.19 / 1.25 test. */
export function swapRecordText(record: SwapRecordContent): readonly string[] {
  const texts: string[] = [
    record.title,
    record.notAShippingPaper,
    record.site,
    record.sourceReference,
    record.classification.label,
    record.classification.reasoning,
    record.condition.label,
    ...record.condition.flags,
    record.workVehicle.answerLabel,
    ...Object.values(record.battery),
    ...record.handLines,
  ];
  for (const line of [
    ...record.workVehicle.reasons,
    ...record.workVehicle.conditions,
    ...record.classification.versions,
  ]) {
    texts.push(line.text, line.citation);
  }
  for (const words of [
    record.workVehicle.needsShipment,
    record.workVehicle.doNotRely,
    record.containerWords,
  ]) {
    if (words !== null) texts.push(words);
  }
  const packaging = record.workVehicle.damagedPackaging;
  if (packaging?.kind === "on_file") {
    texts.push(packaging.markingText, packaging.markingCitation);
    for (const item of packaging.items) {
      texts.push(item.item, item.requirement, item.citation);
    }
  } else if (packaging?.kind === "not_on_file") {
    texts.push(packaging.words);
  }
  return texts;
}
