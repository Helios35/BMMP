import {
  ruleOutcome,
  type AppliedRuleVersion,
  type RuleOutcome,
} from "@/domain/rules/outcome";
import {
  resolveRules,
  type JurisdictionRef,
  type RuleVersionCandidate,
} from "@/domain/rules/resolve";
import type { Chemistry } from "@/domain/taxonomy/chemistry";
import type { ContainerStatus } from "@/domain/taxonomy/container-status";
import {
  FIRE_CODE_STORAGE_METHOD_LABELS,
  type FireCodeStorageMethod,
} from "@/domain/taxonomy/fire-code-storage-method";
import type { JurisdictionLevel } from "@/domain/taxonomy/jurisdiction-level";
import {
  addDecimal,
  atOrAboveShare,
  compareDecimal,
  cubicMetresTo,
  isDecimalString,
  wattHoursTo,
} from "@/domain/units";
import type { Decimal, IsoDate, IsoTimestamp, Uuid } from "@/types/common";

import {
  sharePartsPerMillion,
  shareWords,
  type FireCodeAlertConfiguration,
} from "./configuration";
import { permitInForce, type FireCodePermit } from "./profile";
import {
  FIRE_CODE_RULE_KEY,
  fireCodePayloadOf,
  type FireCodeLimit,
  type FireCodeLimitScope,
  type FireCodeMeasure,
  type FireCodePayload,
  type FireCodeRequirement,
  type FireCodeThreshold,
} from "./schema";
import {
  FIRE_CODE_RULE_UNREADABLE,
  JURISDICTION_FIXER,
  METHOD_FIXER,
  NO_FIRE_CODE_RULE,
  NO_SITE_JURISDICTION,
  NO_STORAGE_METHOD,
  RULE_FIXER,
} from "./words";

/**
 * A site's fire-code reading — Rules 9.6–9.9, 9.11; spec §6; D-82.
 *
 * **The adapter fetches; this decides.** From the site's jurisdiction chain,
 * every `fire_code.lithium_storage` version on file, the site's profile, its
 * containers and their batteries, and the configured share, it returns the
 * reading **against the version in force at the site on the date**: a local
 * version over a state one, never a draft (Rule 9.7, T-42).
 *
 * - **Counted containers** are those at the site in an open, full, overdue,
 *   closed or staged state holding at least one battery whose chemistry the
 *   version covers (Rule 9.8).
 * - **Volume** is each counted container's recorded capacity volume, converted
 *   once into the limit's own unit (`units.ts`); **energy** is the rated
 *   energy of the covered batteries in them.
 * - **A gap is a value, never zero and never Within** (Rules 9.3, 9.8): a
 *   container with no volume, a battery with no rated energy, a container
 *   holding batteries whose chemistry isn't confirmed. A limit whose known
 *   part is already over it reads **Over** — a gap can only add to it — and
 *   otherwise a gap reads **Can't tell**.
 * - Each state is decided in whole parts per million against the configured
 *   share, which is stated where it is used (Rule 9.9).
 *
 * A site with no jurisdiction, no rule on file, a rule that can't be read or
 * no method recorded has **no reading**: it says which input is missing and
 * who can supply it. **Nothing is defaulted** (Rule 9.6).
 *
 * No limit, unit, edition, citation or jurisdiction code is written here;
 * every one is read from the rule (Rule 1.23).
 */

/** Rule 9.8 — the statuses a container is counted in. */
export const COUNTED_CONTAINER_STATUSES = [
  "open",
  "full",
  "overdue",
  "closed",
  "staged",
] as const satisfies readonly ContainerStatus[];

/** Rule 9.9 — the four states of a limit. */
export type FireCodeLimitState =
  "within" | "approaching" | "over" | "cant_tell";

/** The permit threshold adds one: over it with a permit on file is not a breach (Rule 9.9). */
export type FireCodePermitState = FireCodeLimitState | "permit_on_file";

export interface FireCodeRecordInput {
  readonly id: Uuid;
  /** T-01, or `null` where no person has confirmed it. */
  readonly chemistry: Chemistry | null;
  readonly ratedEnergyWh: Decimal | null;
}

export interface FireCodeContainerInput {
  readonly id: Uuid;
  /** `C-0001`. */
  readonly code: string;
  /** T-24. */
  readonly status: string;
  readonly capacityVolumeM3: Decimal | null;
  readonly records: readonly FireCodeRecordInput[];
}

/** The site's current profile entry (Rule 9.6), or `null` where none is recorded. */
export interface FireCodeProfileInput {
  readonly method: FireCodeStorageMethod;
  readonly permit: FireCodePermit | null;
}

export interface FireCodeSiteInput {
  readonly siteKey: string;
  /** One line, for a heading. */
  readonly siteLabel: string;
  /** Most specific first — local, then state (T-40). Empty where the site has no jurisdiction. */
  readonly jurisdictionChain: readonly JurisdictionRef[];
  /** Every `fire_code.lithium_storage` version on file for the chain, unfiltered by date. */
  readonly candidates: readonly RuleVersionCandidate[];
  readonly profile: FireCodeProfileInput | null;
  /** Every container at the site. */
  readonly containers: readonly FireCodeContainerInput[];
  /** The calendar day the reading is taken for, in the site's zone (Rule 4.29). */
  readonly asOf: IsoDate;
  /** The instant it was taken — every reading names it (Rule 9.8). */
  readonly takenAt: IsoTimestamp;
  readonly configuration: FireCodeAlertConfiguration;
}

/** The version in force, as the settings card, the panel and the pack name it. */
export interface FireCodeVersionView {
  readonly jurisdictionRuleId: Uuid;
  readonly ruleVersionId: Uuid;
  readonly ruleKey: string;
  readonly versionLabel: string;
  readonly effectiveOn: IsoDate;
  readonly citation: string;
  readonly citationUrl: string | null;
  readonly jurisdiction: {
    readonly id: Uuid;
    readonly code: string;
    readonly name: string;
    readonly level: JurisdictionLevel;
  };
  /** The law's words. */
  readonly edition: string;
  readonly adoptedBy: string;
}

export type FireCodeVersionResolution =
  | {
      readonly ok: true;
      readonly version: FireCodeVersionView;
      readonly payload: FireCodePayload;
    }
  | {
      readonly ok: false;
      readonly reason:
        | "no_jurisdiction"
        | "no_rule_on_file"
        | "no_version_in_force"
        | "rule_unreadable";
      readonly words: string;
      readonly fixer: string;
      /** For `rule_unreadable` — what didn't parse. */
      readonly issues: readonly string[];
    };

/**
 * The `fire_code.lithium_storage` version in force at a site on a date — the
 * settings card shows it even before a method is recorded (UX §3.17).
 */
export function fireCodeVersionFor(input: {
  readonly jurisdictionChain: readonly JurisdictionRef[];
  readonly candidates: readonly RuleVersionCandidate[];
  readonly asOf: IsoDate;
}): FireCodeVersionResolution {
  if (input.jurisdictionChain.length === 0) {
    return {
      ok: false,
      reason: "no_jurisdiction",
      words: NO_SITE_JURISDICTION,
      fixer: JURISDICTION_FIXER,
      issues: [],
    };
  }
  const resolution = resolveRules(
    {
      ruleKeys: [FIRE_CODE_RULE_KEY],
      jurisdictionChain: input.jurisdictionChain,
      asOf: input.asOf,
    },
    input.candidates,
  );
  if (!resolution.ok) {
    const [miss] = resolution.unresolved;
    return {
      ok: false,
      reason:
        miss?.reason === "no_version_in_force"
          ? "no_version_in_force"
          : "no_rule_on_file",
      words: NO_FIRE_CODE_RULE,
      fixer: RULE_FIXER,
      issues: [],
    };
  }
  const resolved = resolution.resolved.rules[FIRE_CODE_RULE_KEY];
  if (resolved === undefined) {
    return {
      ok: false,
      reason: "no_rule_on_file",
      words: NO_FIRE_CODE_RULE,
      fixer: RULE_FIXER,
      issues: [],
    };
  }
  const parsed = fireCodePayloadOf(resolved.version);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: "rule_unreadable",
      words: FIRE_CODE_RULE_UNREADABLE,
      fixer: RULE_FIXER,
      issues: parsed.issues,
    };
  }
  return {
    ok: true,
    payload: parsed.payload,
    version: {
      jurisdictionRuleId: resolved.version.jurisdictionRuleId,
      ruleVersionId: resolved.version.ruleVersionId,
      ruleKey: resolved.version.ruleKey,
      versionLabel: resolved.version.versionLabel,
      effectiveOn: resolved.version.effectiveOn,
      citation: resolved.version.citation,
      citationUrl: resolved.version.citationUrl,
      jurisdiction: {
        id: resolved.jurisdiction.id,
        code: resolved.jurisdiction.code,
        name: resolved.jurisdiction.name,
        level: resolved.level,
      },
      edition: parsed.payload.edition,
      adoptedBy: parsed.payload.adoptedBy,
    },
  };
}

// --- the reading ------------------------------------------------------------------------------

export type FireCodeLimitSubject =
  | { readonly kind: "site" }
  | {
      readonly kind: "container";
      readonly containerId: Uuid;
      readonly containerCode: string;
    };

/** One limit, read — for a `container` limit, one line per counted container. */
export interface FireCodeLimitLine {
  readonly key: string;
  readonly scope: FireCodeLimitScope;
  readonly measure: FireCodeMeasure;
  readonly unit: string;
  readonly limit: Decimal;
  readonly citation: string;
  readonly note: string | null;
  readonly subject: FireCodeLimitSubject;
  /** What is on file, in the limit's unit. With `missing` above zero it is a lower bound. */
  readonly reading: Decimal;
  /** Inputs not on file — containers with no volume, batteries with no energy, chemistry unconfirmed. */
  readonly missing: number;
  readonly state: FireCodeLimitState;
}

export interface FireCodePermitLine {
  readonly measure: FireCodeMeasure;
  readonly unit: string;
  readonly threshold: Decimal;
  readonly citation: string;
  readonly reading: Decimal;
  readonly missing: number;
  /** The reading against the threshold, before the permit is considered. */
  readonly measuredState: FireCodeLimitState;
  readonly state: FireCodePermitState;
  /** The permit in force on the date, if one is on file. */
  readonly permit: FireCodePermit | null;
  /** A permit on file that is not in force on the date (expired, or not yet issued). */
  readonly permitNotInForce: FireCodePermit | null;
}

export interface FireCodeGaps {
  /** Counted containers with no volume on file. */
  readonly containersWithoutVolume: number;
  /** Covered batteries in counted containers with no rated energy on file. */
  readonly batteriesWithoutEnergy: number;
  /** Containers holding only batteries whose chemistry isn't confirmed — can't tell whether they count. */
  readonly containersUnconfirmed: number;
}

export interface FireCodeReading {
  readonly siteKey: string;
  readonly siteLabel: string;
  readonly takenAt: IsoTimestamp;
  readonly takenOn: IsoDate;
  readonly version: FireCodeVersionView;
  readonly method: FireCodeStorageMethod;
  readonly methodLabel: string;
  readonly methodCitation: string;
  readonly share: {
    readonly configurationVersion: string;
    /** "80%". */
    readonly words: string;
  };
  readonly counted: {
    readonly containerIds: readonly Uuid[];
    readonly containerCodes: readonly string[];
  };
  readonly gaps: FireCodeGaps;
  /** Site limits first, then each container limit by container code. */
  readonly limits: readonly FireCodeLimitLine[];
  /** `null` where the code sets no permit threshold. */
  readonly permit: FireCodePermitLine | null;
  /** True where the rule data sets no limit for the site's method (T-72). */
  readonly noLimitsForMethod: boolean;
  /** True where the method sets a `container` limit — the container page's second meter (UX §3.10). */
  readonly hasContainerLimit: boolean;
  /** Rule 9.11 — the method's, then every method's. Never shown as met. */
  readonly notChecked: readonly FireCodeRequirement[];
  /** The most urgent state of any line — `over`, then `cant_tell` or `approaching`, then `within`. */
  readonly state: FireCodeLimitState;
}

export type FireCodeReadingBuild =
  | { readonly ok: true; readonly outcome: RuleOutcome<FireCodeReading> }
  | {
      readonly ok: false;
      readonly reason:
        | "no_jurisdiction"
        | "no_rule_on_file"
        | "no_version_in_force"
        | "rule_unreadable"
        | "no_method";
      /** Which input is missing (Rule 9.6). */
      readonly words: string;
      /** Who can supply it. */
      readonly fixer: string;
      /** The version in force, where one is — `no_method` still names it. */
      readonly version: FireCodeVersionView | null;
    };

function isCounted(status: string): boolean {
  return (COUNTED_CONTAINER_STATUSES as readonly string[]).includes(status);
}

function isUnconfirmed(chemistry: Chemistry | null): boolean {
  return chemistry === null || chemistry === "unknown";
}

interface ContainerView {
  readonly container: FireCodeContainerInput;
  readonly covered: readonly FireCodeRecordInput[];
}

/**
 * Rule 9.9 — Within below the share, Approaching from the share up to and
 * including the limit, Over above it. Exact, in whole parts per million.
 */
export function limitStateOf(
  reading: Decimal,
  limit: Decimal,
  configuration: FireCodeAlertConfiguration,
): Exclude<FireCodeLimitState, "cant_tell"> {
  if (compareDecimal(reading, limit) > 0) return "over";
  return atOrAboveShare(reading, limit, sharePartsPerMillion(configuration))
    ? "approaching"
    : "within";
}

/**
 * A known part and its gaps against a limit — **Over** where the known part
 * already exceeds it (a gap can only add), **Can't tell** where anything is
 * missing, the measured state otherwise (Rules 9.8, 9.9).
 */
export function stateWithGaps(
  known: Decimal,
  missing: number,
  limit: Decimal,
  configuration: FireCodeAlertConfiguration,
): FireCodeLimitState {
  if (compareDecimal(known, limit) > 0) return "over";
  if (missing > 0) return "cant_tell";
  return limitStateOf(known, limit, configuration);
}

function converted(
  measure: FireCodeMeasure,
  value: Decimal,
  unit: string,
): Decimal {
  const result =
    measure === "volume"
      ? cubicMetresTo(value, unit)
      : wattHoursTo(value, unit);
  // The schema refuses a unit the platform can't convert, so this is a
  // candidate set that skipped it — refuse rather than compare in the wrong unit.
  if (result === null) {
    throw new RangeError(
      `"${unit}" is not a ${measure} unit the platform reads`,
    );
  }
  return result;
}

/** A quantity over some containers, in the limit's unit, with how much is missing. */
function measured(
  measure: FireCodeMeasure,
  unit: string,
  views: readonly ContainerView[],
  unconfirmed: number,
): { readonly reading: Decimal; readonly missing: number } {
  let total = "0";
  let missing = unconfirmed;
  for (const view of views) {
    if (measure === "volume") {
      const volume = view.container.capacityVolumeM3;
      if (volume === null || !isDecimalString(volume)) missing += 1;
      else total = addDecimal(total, volume);
      continue;
    }
    for (const record of view.covered) {
      const energy = record.ratedEnergyWh;
      if (energy === null || !isDecimalString(energy)) missing += 1;
      else total = addDecimal(total, energy);
    }
  }
  // Summed in the record's own unit, then converted once (spec §6).
  return { reading: converted(measure, total, unit), missing };
}

function limitLines(
  limit: FireCodeLimit,
  views: readonly ContainerView[],
  unconfirmed: number,
  configuration: FireCodeAlertConfiguration,
): readonly FireCodeLimitLine[] {
  const base = {
    key: limit.key,
    scope: limit.scope,
    measure: limit.measure,
    unit: limit.unit,
    limit: limit.value,
    citation: limit.citation,
    note: limit.note ?? null,
  };
  if (limit.scope === "site") {
    const { reading, missing } = measured(
      limit.measure,
      limit.unit,
      views,
      unconfirmed,
    );
    return [
      {
        ...base,
        subject: { kind: "site" },
        reading,
        missing,
        state: stateWithGaps(reading, missing, limit.value, configuration),
      },
    ];
  }
  return views.map((view) => {
    const { reading, missing } = measured(limit.measure, limit.unit, [view], 0);
    return {
      ...base,
      subject: {
        kind: "container",
        containerId: view.container.id,
        containerCode: view.container.code,
      },
      reading,
      missing,
      state: stateWithGaps(reading, missing, limit.value, configuration),
    };
  });
}

function permitLine(
  threshold: FireCodeThreshold,
  views: readonly ContainerView[],
  unconfirmed: number,
  permit: FireCodePermit | null,
  asOf: IsoDate,
  configuration: FireCodeAlertConfiguration,
): FireCodePermitLine {
  const { reading, missing } = measured(
    threshold.measure,
    threshold.unit,
    views,
    unconfirmed,
  );
  const measuredState = stateWithGaps(
    reading,
    missing,
    threshold.value,
    configuration,
  );
  const inForce = permit !== null && permitInForce(permit, asOf);
  return {
    measure: threshold.measure,
    unit: threshold.unit,
    threshold: threshold.value,
    citation: threshold.citation,
    reading,
    missing,
    measuredState,
    // A permit held makes the threshold met by the permit — whatever the
    // reading, the site holds what the threshold asks for (Rule 9.9).
    state: inForce ? "permit_on_file" : measuredState,
    permit: inForce ? permit : null,
    permitNotInForce: permit !== null && !inForce ? permit : null,
  };
}

const URGENCY: Readonly<Record<FireCodeLimitState, number>> = {
  over: 3,
  cant_tell: 2,
  approaching: 1,
  within: 0,
};

/** The most urgent of several states (Rule 9.10's severities: Over is critical). */
export function mostUrgentState(
  states: readonly FireCodeLimitState[],
): FireCodeLimitState {
  return states.reduce<FireCodeLimitState>(
    (worst, state) => (URGENCY[state] > URGENCY[worst] ? state : worst),
    "within",
  );
}

export function readFireCodeSite(
  input: FireCodeSiteInput,
): FireCodeReadingBuild {
  const resolution = fireCodeVersionFor(input);
  if (!resolution.ok) {
    return {
      ok: false,
      reason: resolution.reason,
      words: resolution.words,
      fixer: resolution.fixer,
      version: null,
    };
  }
  const { version, payload } = resolution;
  if (input.profile === null) {
    return {
      ok: false,
      reason: "no_method",
      words: NO_STORAGE_METHOD,
      fixer: METHOD_FIXER,
      version,
    };
  }

  const covers = new Set<string>(payload.coveredChemistries);
  const views: ContainerView[] = [];
  let unconfirmed = 0;
  for (const container of [...input.containers].sort((a, b) =>
    a.code.localeCompare(b.code),
  )) {
    if (!isCounted(container.status)) continue;
    const covered = container.records.filter(
      (record) => record.chemistry !== null && covers.has(record.chemistry),
    );
    if (covered.length > 0) {
      views.push({ container, covered });
    } else if (
      container.records.some((record) => isUnconfirmed(record.chemistry))
    ) {
      // It may hold covered batteries: a gap, never "not counted".
      unconfirmed += 1;
    }
  }

  const method = input.profile.method;
  const rule = payload.methods[method];
  const lines = rule.limits.flatMap((limit) =>
    limitLines(limit, views, unconfirmed, input.configuration),
  );
  const ordered = [
    ...lines.filter((line) => line.subject.kind === "site"),
    ...lines.filter((line) => line.subject.kind === "container"),
  ];
  const permit =
    payload.permitThreshold === null
      ? null
      : permitLine(
          payload.permitThreshold,
          views,
          unconfirmed,
          input.profile.permit,
          input.asOf,
          input.configuration,
        );
  const state = mostUrgentState([
    ...ordered.map((line) => line.state),
    ...(permit === null || permit.state === "permit_on_file"
      ? []
      : [permit.state]),
  ]);
  const gaps: FireCodeGaps = {
    containersWithoutVolume: views.filter(
      (view) => view.container.capacityVolumeM3 === null,
    ).length,
    batteriesWithoutEnergy: views.reduce(
      (sum, view) =>
        sum +
        view.covered.filter((record) => record.ratedEnergyWh === null).length,
      0,
    ),
    containersUnconfirmed: unconfirmed,
  };

  const reading: FireCodeReading = {
    siteKey: input.siteKey,
    siteLabel: input.siteLabel,
    takenAt: input.takenAt,
    takenOn: input.asOf,
    version,
    method,
    methodLabel: FIRE_CODE_STORAGE_METHOD_LABELS[method],
    methodCitation: rule.citation,
    share: {
      configurationVersion: input.configuration.configurationVersion,
      words: shareWords(input.configuration),
    },
    counted: {
      containerIds: views.map((view) => view.container.id),
      containerCodes: views.map((view) => view.container.code),
    },
    gaps,
    limits: ordered,
    permit,
    noLimitsForMethod: rule.limits.length === 0,
    hasContainerLimit: rule.limits.some((limit) => limit.scope === "container"),
    notChecked: [...rule.notChecked, ...payload.notCheckedAll],
    state,
  };

  const applied: AppliedRuleVersion = {
    jurisdictionRuleId: version.jurisdictionRuleId,
    ruleVersionId: version.ruleVersionId,
    ruleKey: version.ruleKey,
    versionLabel: version.versionLabel,
    citation: version.citation,
    inputs: {
      siteKey: input.siteKey,
      method,
      countedContainerIds: [...reading.counted.containerIds],
      takenOn: input.asOf,
      configurationVersion: input.configuration.configurationVersion,
    },
    outcome: state,
  };

  return {
    ok: true,
    outcome: ruleOutcome({
      result: reading,
      reasoning: `${input.siteLabel}: ${state} against ${version.citation} (${version.versionLabel})`,
      ruleVersionsApplied: [applied],
      inputsSnapshot: {
        siteKey: input.siteKey,
        method,
        permitNumber: input.profile.permit?.number ?? null,
        countedContainerIds: [...reading.counted.containerIds],
        takenAt: input.takenAt,
        takenOn: input.asOf,
        configurationVersion: input.configuration.configurationVersion,
      },
      context: "fire_code.reading",
    }),
  };
}
