import type { DocumentPayloadBuild } from "@/domain/documents/build-shipping-paper-payload";
import {
  printedInstant,
  type DocumentIdentity,
} from "@/domain/documents/document-identity";
import type { FireCodePermit } from "@/domain/fire-code/profile";
import type {
  FireCodeLimitState,
  FireCodePermitState,
  FireCodeReadingBuild,
} from "@/domain/fire-code/reading";
import {
  LIMIT_STATE_LABELS,
  NO_LIMITS_FOR_METHOD,
  NOT_CHECKED_BY_THE_PLATFORM,
  PERMIT_ON_FILE,
  SITE_SUBJECT,
  noPermitWords,
  quantityText,
  shareStatement,
  statedText,
} from "@/domain/fire-code/words";
import { basisCivilDate } from "@/domain/hazard/words";
import {
  ruleOutcome,
  type AppliedRuleVersion,
  type RuleOutcome,
} from "@/domain/rules/outcome";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  EVIDENCE_PACK_SECTIONS,
  EVIDENCE_PACK_SECTION_LABELS,
  NOT_HELD_EVIDENCE_PACK_SECTIONS,
  type EvidencePackSection,
} from "@/domain/taxonomy/evidence-pack-section";
import {
  FIRE_CODE_STORAGE_METHOD_LABELS,
  type FireCodeStorageMethod,
} from "@/domain/taxonomy/fire-code-storage-method";
import type { IsoDate, IsoTimestamp, TimeZone } from "@/types/common";

import {
  EMERGENCY_FIXER,
  EVIDENCE_PACK_OPENING,
  NO_SITE_IN_SCOPE,
  NONE_IN_THIS_PERIOD,
  NOT_HELD_HERE,
  NOT_IN_A_CONTAINER,
  NOT_ON_FILE,
  PAPER_FIXER,
  RANKING_FIXER,
  READING_TAKEN_AT_ISSUE,
  VOLUME_FIXER,
  gapCountWords,
} from "./words";

/**
 * The insurer evidence pack — `TECHNICAL_SPEC.md` §8.6; Rules 9.3, 9.12–9.15;
 * T-74; D-82.
 *
 * **One pure builder.** From the scope, the period, the site profiles, each
 * site's reading **taken when the pack is issued**, and the records each T-74
 * section reads, it returns what the pack says, as a `RuleOutcome`. It holds
 * **every T-74 section, in order**: each lists the records that exist and
 * names each gap. A section with nothing in it says "None in this period"; a
 * section the platform doesn't keep says "Not held here", by name; **neither
 * is ever left out** (T-74).
 *
 * **Gaps are values, not errors** (Rule 9.3): a gap is never filled, never
 * zero and never shown as met. The builder fails only when the scope holds no
 * site. It never says the facility is compliant, insurable or safe, never that
 * it lowers a premium, and never a probability, likelihood or chance of fire
 * (Rule 9.13); it opens with Rule 9.13's sentence.
 *
 * The **manifest** lists every `document_render` the pack includes by id and
 * content hash; the pack's own hash is taken over it, outside this module
 * (`src/domain` holds no hash function). Every date printed is in the
 * content, so the pack is byte-deterministic from its snapshot (§8.1).
 */

// --- inputs ---------------------------------------------------------------------------------

/** A document the pack includes — the manifest's entry (Rule 9.12). */
export type EvidenceDocumentRef = {
  readonly documentRenderId: string;
  readonly documentType: string;
  readonly contentHash: string;
  /** T-39 — a superseded or void render is listed as what it is. */
  readonly status: string;
};

export interface EvidencePackSiteInput {
  readonly key: string;
  /** One line, for a heading. */
  readonly label: string;
  /** The site's current profile entry (Rule 9.6), or `null` where none is recorded. */
  readonly profile: {
    readonly method: FireCodeStorageMethod;
    readonly permit: FireCodePermit | null;
    readonly recordedAt: IsoTimestamp;
    readonly recordedByName: string | null;
  } | null;
  /** The reading taken at issue (Rule 9.12). */
  readonly reading: FireCodeReadingBuild;
}

export interface EvidenceAlertInput {
  readonly id: string;
  readonly siteKey: string | null;
  readonly raisedAt: IsoTimestamp;
  readonly title: string;
  /** T-48's label. */
  readonly severityLabel: string;
  readonly resolvedAt: IsoTimestamp | null;
  readonly resolutionReason: string | null;
}

export interface EvidenceContainerInput {
  readonly id: string;
  readonly code: string;
  readonly siteKey: string;
  /** T-23's label. */
  readonly typeLabel: string;
  /** T-24, and its label. */
  readonly status: string;
  readonly statusLabel: string;
  readonly capacityVolumeM3: string | null;
  /** T-26's label, or `null` where the container has no clock. */
  readonly clockStatusLabel: string | null;
  /** A held container holding a held battery — what a ranking run compares (Rule 10.19). */
  readonly isRankable: boolean;
}

export interface EvidenceClockInput {
  readonly containerCode: string;
  readonly siteKey: string;
  /** When the clock passed its limit. */
  readonly dueAt: IsoTimestamp;
  readonly stoppedAt: IsoTimestamp | null;
  readonly stopReason: string | null;
}

export interface EvidenceRecordInput {
  readonly id: string;
  readonly recordNumber: string;
  /** `false` where the record is in no container, so no site is on file for it. */
  readonly isInContainer: boolean;
  /** T-30's labels. */
  readonly ddrFlagLabels: readonly string[];
  /** When the flag was recorded — the record's latest damage assessment, where it has one. */
  readonly flaggedAt: IsoTimestamp | null;
  readonly recall: {
    readonly recallNumber: string | null;
    readonly recallTitle: string | null;
    readonly confirmedAt: IsoTimestamp;
  } | null;
  readonly ddrPackets: readonly EvidenceDocumentRef[];
}

export interface EvidenceRankingInput {
  readonly containerCode: string;
  readonly siteKey: string;
  /** T-33's label. */
  readonly bandLabel: string;
  readonly basisStatement: string;
  readonly computedAt: IsoTimestamp;
}

export interface EvidenceShipmentInput {
  readonly shipmentNumber: string;
  readonly shippedAt: IsoTimestamp;
  readonly destinationFacilityName: string;
  readonly papers: readonly EvidenceDocumentRef[];
}

export interface EvidencePackInputs {
  readonly organization: {
    readonly id: string;
    readonly name: string;
    readonly legalName: string | null;
    readonly timeZone: TimeZone;
  };
  readonly scope:
    | { readonly kind: "site"; readonly siteKey: string }
    | { readonly kind: "all_sites" };
  /** The sites in scope. */
  readonly sites: readonly EvidencePackSiteInput[];
  readonly period: { readonly startOn: IsoDate; readonly endOn: IsoDate };
  /** The instant the pack is issued — the reading's too. */
  readonly issuedAt: IsoTimestamp;
  readonly madeBy: {
    readonly userId: string;
    readonly name: string | null;
    readonly email: string;
  };
  readonly preparedFor: {
    readonly membershipId: string;
    readonly name: string | null;
    readonly email: string;
    readonly grantScope: string | null;
    readonly grantExpiresAt: IsoTimestamp | null;
  } | null;
  readonly emergencyContact: {
    readonly phone: string | null;
    readonly contractRef: string | null;
    /** Rule 5.6 — the verification in force, or why it isn't. */
    readonly verificationCurrent: boolean;
    readonly verificationWords: string;
  };
  /** Every `storage_volume` alert of the organization; the builder keeps the period's. */
  readonly alerts: readonly EvidenceAlertInput[];
  /** Every container at the sites in scope. */
  readonly containers: readonly EvidenceContainerInput[];
  /** Every container clock that has passed its limit, at the sites in scope. */
  readonly overdueClocks: readonly EvidenceClockInput[];
  /** Records at the sites in scope, or in no container, with a DDR flag or a confirmed recall. */
  readonly damagedAndRecalled: readonly EvidenceRecordInput[];
  /** Each container's current ranking row, at the sites in scope. */
  readonly rankings: readonly EvidenceRankingInput[];
  /** Every shipment that departed, with its papers; the builder keeps the period's. */
  readonly shipments: readonly EvidenceShipmentInput[];
}

// --- the content: the render's input snapshot --------------------------------------------------

export type EvidenceLine =
  | { readonly kind: "value"; readonly text: string }
  /** A record that should exist and doesn't — printed as a gap (Rule 9.3). */
  | {
      readonly kind: "gap";
      readonly what: string;
      readonly why: string;
      readonly fixer: string;
    }
  /** A limit, read (Rules 9.8, 9.9). */
  | {
      readonly kind: "reading";
      readonly text: string;
      readonly state: FireCodeLimitState | FireCodePermitState;
      readonly stateLabel: string;
      readonly citation: string;
    }
  /** Rule 9.11 — the law's words, "Not checked by the platform". Never shown as met. */
  | {
      readonly kind: "not_checked";
      readonly text: string;
      readonly citation: string;
    }
  /** T-74 — an empty section. */
  | { readonly kind: "none"; readonly text: string }
  /** T-74, Rule 9.15 — a section the platform doesn't keep. */
  | { readonly kind: "not_held"; readonly text: string };

export type EvidenceSectionStatus = "filled" | "gap" | "none" | "not_held";

export type EvidencePackSectionContent = {
  readonly section: EvidencePackSection;
  /** T-74's label. */
  readonly label: string;
  readonly lines: readonly EvidenceLine[];
  /** Gap lines in this section. */
  readonly gaps: number;
  /** As the dialog shows it before issuing (Rule 9.12). */
  readonly status: EvidenceSectionStatus;
};

export type EvidenceManifest = {
  readonly documents: readonly EvidenceDocumentRef[];
};

export type EvidencePackContent = {
  readonly documentType: "evidence_pack";
  readonly title: string;
  /** Rule 9.13's opening sentence. */
  readonly opening: string;
  readonly organization: {
    readonly id: string;
    readonly name: string;
  };
  readonly scope: {
    readonly kind: "site" | "all_sites";
    /** The sites in scope, as they read — the site keys are inputs, never printed. */
    readonly siteLabels: readonly string[];
    readonly words: string;
  };
  readonly period: {
    readonly startOn: IsoDate;
    readonly endOn: IsoDate;
    readonly words: string;
  };
  readonly issuedAt: IsoTimestamp;
  readonly issuedAtText: string;
  readonly madeBy: {
    readonly userId: string;
    readonly name: string | null;
  };
  readonly preparedFor: {
    readonly membershipId: string;
    readonly name: string | null;
  } | null;
  /** Every T-74 section, in order. */
  readonly sections: readonly EvidencePackSectionContent[];
  readonly gaps: {
    readonly records: number;
    readonly notHeld: number;
    readonly words: string;
  };
  readonly manifest: EvidenceManifest;
};

export type EvidencePackBuild =
  | { readonly ok: true; readonly outcome: RuleOutcome<EvidencePackContent> }
  | {
      readonly ok: false;
      readonly reason: "no_site" | "no_rule_version";
      readonly words: string;
    };

// --- helpers --------------------------------------------------------------------------------

function value(text: string): EvidenceLine {
  return { kind: "value", text };
}

function gap(what: string, why: string, fixer: string): EvidenceLine {
  return { kind: "gap", what, why, fixer };
}

function day(date: IsoDate): string {
  return basisCivilDate(date);
}

function dayOf(instant: IsoTimestamp, timeZone: TimeZone): string {
  return basisCivilDate(civilDateInZone(instant, timeZone));
}

function inPeriod(
  instant: IsoTimestamp,
  timeZone: TimeZone,
  period: EvidencePackInputs["period"],
): boolean {
  const date = civilDateInZone(instant, timeZone);
  return date >= period.startOn && date <= period.endOn;
}

function shortId(id: string): string {
  return id.slice(0, 8);
}

function documentWords(document: EvidenceDocumentRef): string {
  return `${document.documentType.replace(/_/gu, " ")} ${shortId(document.documentRenderId)} (content hash ${document.contentHash.slice(0, 12)}${document.status === "issued" ? "" : `, ${document.status}`})`;
}

function sectionOf(
  section: EvidencePackSection,
  lines: readonly EvidenceLine[],
): EvidencePackSectionContent {
  const kept =
    lines.length === 0
      ? [{ kind: "none", text: NONE_IN_THIS_PERIOD } as const]
      : lines;
  const gaps = kept.filter((line) => line.kind === "gap").length;
  const status: EvidenceSectionStatus = kept.some(
    (line) => line.kind === "not_held",
  )
    ? "not_held"
    : gaps > 0
      ? "gap"
      : kept.every((line) => line.kind === "none")
        ? "none"
        : "filled";
  return {
    section,
    label: EVIDENCE_PACK_SECTION_LABELS[section],
    lines: kept,
    gaps,
    status,
  };
}

// --- one section each, in T-74's order --------------------------------------------------------

function scopeLines(
  inputs: EvidencePackInputs,
  scopeWords: string,
  periodWords: string,
): readonly EvidenceLine[] {
  const lines: EvidenceLine[] = [
    value(
      `Organization: ${inputs.organization.legalName ?? inputs.organization.name}`,
    ),
    value(`Sites: ${scopeWords}`),
    value(`Period: ${periodWords}`),
    value(
      `Made by: ${inputs.madeBy.name ?? inputs.madeBy.email} (${inputs.madeBy.email})`,
    ),
  ];
  const prepared = inputs.preparedFor;
  if (prepared === null) {
    lines.push(value("Prepared for: no auditor's grant named"));
  } else {
    const expiry =
      prepared.grantExpiresAt === null
        ? ""
        : `, grant expires ${dayOf(prepared.grantExpiresAt, inputs.organization.timeZone)}`;
    const scope =
      prepared.grantScope === null ? "" : ` — ${prepared.grantScope}`;
    lines.push(
      value(
        `Prepared for: ${prepared.name ?? prepared.email} (${prepared.email})${scope}${expiry}`,
      ),
    );
  }
  return lines;
}

function emergencyLines(inputs: EvidencePackInputs): readonly EvidenceLine[] {
  const contact = inputs.emergencyContact;
  const lines: EvidenceLine[] = [];
  lines.push(
    contact.phone === null
      ? gap("24-hour emergency number", NOT_ON_FILE, EMERGENCY_FIXER)
      : value(`Number: ${contact.phone}`),
  );
  if (contact.contractRef !== null) {
    lines.push(value(`Emergency response reference: ${contact.contractRef}`));
  }
  if (contact.phone !== null) {
    lines.push(
      contact.verificationCurrent
        ? value(`Verification: ${contact.verificationWords}`)
        : gap(
            "Verification of the number",
            contact.verificationWords,
            EMERGENCY_FIXER,
          ),
    );
  }
  return lines;
}

function permitWords(permit: FireCodePermit): string {
  return `${permit.number}, issued by ${permit.issuedBy} on ${day(permit.issuedOn)}${
    permit.expiresOn === null
      ? ", no expiry stated"
      : `, expires ${day(permit.expiresOn)}`
  }`;
}

function profileLines(inputs: EvidencePackInputs): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  return inputs.sites.flatMap((site): EvidenceLine[] => {
    const lines: EvidenceLine[] = [value(`Site: ${site.label}`)];
    const reading = site.reading;
    const version = reading.ok
      ? reading.outcome.result.version
      : reading.version;
    if (version === null) {
      lines.push(
        gap(
          `${site.label}: fire code in force`,
          reading.ok ? NOT_ON_FILE : reading.words,
          reading.ok ? "" : reading.fixer,
        ),
      );
    } else {
      lines.push(
        value(`Jurisdiction: ${version.jurisdiction.name}`),
        value(
          `Fire code in force: ${version.edition}, ${version.adoptedBy} — version ${version.versionLabel} (${version.citation})`,
        ),
      );
    }
    if (site.profile === null) {
      lines.push(
        gap(
          `${site.label}: storage method`,
          "No storage method recorded for this site",
          "A Facility Manager or an Admin records it in Settings.",
        ),
      );
      return lines;
    }
    lines.push(
      value(
        `Storage method: ${FIRE_CODE_STORAGE_METHOD_LABELS[site.profile.method]}, recorded ${dayOf(site.profile.recordedAt, zone)}${
          site.profile.recordedByName === null
            ? ""
            : ` by ${site.profile.recordedByName}`
        }`,
      ),
      value(
        site.profile.permit === null
          ? "Permit: none recorded"
          : `Permit: ${permitWords(site.profile.permit)}`,
      ),
    );
    return lines;
  });
}

function readingLines(inputs: EvidencePackInputs): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  return inputs.sites.flatMap((site): EvidenceLine[] => {
    const build = site.reading;
    if (!build.ok) {
      return [
        value(`Site: ${site.label}`),
        gap(`${site.label}: fire-code reading`, build.words, build.fixer),
      ];
    }
    const reading = build.outcome.result;
    const lines: EvidenceLine[] = [
      value(
        `Site: ${site.label} — read against ${reading.version.citation} (version ${reading.version.versionLabel}), taken ${printedInstant(reading.takenAt, zone)}. ${READING_TAKEN_AT_ISSUE}`,
      ),
      value(
        `Storage method: ${reading.methodLabel} (${reading.methodCitation})`,
      ),
      value(shareStatement(reading.share.words)),
    ];
    if (reading.noLimitsForMethod) {
      lines.push(value(`${NO_LIMITS_FOR_METHOD} (${reading.methodCitation})`));
    }
    for (const line of reading.limits) {
      const subject =
        line.subject.kind === "site"
          ? SITE_SUBJECT
          : `Container ${line.subject.containerCode}`;
      const figure = `${quantityText(line.reading)} ${line.unit}`;
      const missing =
        line.missing === 0 ? "" : ` (${String(line.missing)} not on file)`;
      const read =
        line.state === "cant_tell"
          ? `at least ${figure}${missing}`
          : `${figure}${missing}`;
      lines.push({
        kind: "reading",
        text: `${subject}: ${read} against the ${statedText(line.limit)} ${line.unit} limit`,
        state: line.state,
        stateLabel: LIMIT_STATE_LABELS[line.state],
        citation: line.citation,
      });
    }
    const permit = reading.permit;
    if (permit !== null) {
      const figure = `${quantityText(permit.reading)} ${permit.unit}`;
      const read =
        permit.missing === 0
          ? figure
          : `at least ${figure} (${String(permit.missing)} not on file)`;
      const label =
        permit.state === "permit_on_file" && permit.permit !== null
          ? `${PERMIT_ON_FILE} (${permit.permit.number})`
          : permit.state === "over"
            ? `${LIMIT_STATE_LABELS.over} — ${noPermitWords(permit.permitNotInForce)}`
            : LIMIT_STATE_LABELS[permit.state];
      lines.push({
        kind: "reading",
        text: `Permit threshold: ${read} against ${statedText(permit.threshold)} ${permit.unit}`,
        state: permit.state,
        stateLabel: label,
        citation: permit.citation,
      });
    }
    for (const requirement of reading.notChecked) {
      lines.push({
        kind: "not_checked",
        text: `${requirement.text} — ${NOT_CHECKED_BY_THE_PLATFORM}`,
        citation: requirement.citation,
      });
    }
    return lines;
  });
}

function alertLines(
  inputs: EvidencePackInputs,
  siteKeys: ReadonlySet<string>,
): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  return [...inputs.alerts]
    .filter(
      (alert) =>
        (alert.siteKey === null || siteKeys.has(alert.siteKey)) &&
        inPeriod(alert.raisedAt, zone, inputs.period),
    )
    .sort(
      (a, b) =>
        a.raisedAt.localeCompare(b.raisedAt) || a.id.localeCompare(b.id),
    )
    .map((alert) =>
      value(
        `Raised ${dayOf(alert.raisedAt, zone)} (${alert.severityLabel}): ${alert.title} — ${
          alert.resolvedAt === null
            ? "still open"
            : `resolved ${dayOf(alert.resolvedAt, zone)}${
                alert.resolutionReason === null
                  ? ""
                  : `: ${alert.resolutionReason}`
              }`
        }`,
      ),
    );
}

const OFF_SITE_STATUSES: readonly string[] = ["shipped", "retired"];

function containerLines(
  inputs: EvidencePackInputs,
  siteKeys: ReadonlySet<string>,
): readonly EvidenceLine[] {
  const lines: EvidenceLine[] = [];
  for (const container of [...inputs.containers]
    .filter(
      (row) =>
        siteKeys.has(row.siteKey) && !OFF_SITE_STATUSES.includes(row.status),
    )
    .sort((a, b) => a.code.localeCompare(b.code))) {
    const volume =
      container.capacityVolumeM3 === null
        ? "volume not on file"
        : `${statedText(container.capacityVolumeM3)} m³`;
    lines.push(
      value(
        `${container.code} · ${container.typeLabel} · ${container.statusLabel} · ${volume} · clock: ${
          container.clockStatusLabel ?? "none"
        }`,
      ),
    );
    if (container.capacityVolumeM3 === null) {
      lines.push(gap(`${container.code}: volume`, NOT_ON_FILE, VOLUME_FIXER));
    }
  }
  return lines;
}

/**
 * The instant a clock became overdue — just after its `dueAt`, the last
 * instant inside the period (the clock's own convention), so the day printed
 * is the day the dashboard says the period elapsed on.
 */
function overdueAt(dueAt: IsoTimestamp): IsoTimestamp {
  return new Date(Date.parse(dueAt) + 1).toISOString();
}

function clockLines(
  inputs: EvidencePackInputs,
  siteKeys: ReadonlySet<string>,
): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  return [...inputs.overdueClocks]
    .filter((clock) => {
      if (!siteKeys.has(clock.siteKey)) return false;
      const overdueFrom = civilDateInZone(overdueAt(clock.dueAt), zone);
      if (overdueFrom > inputs.period.endOn) return false;
      return (
        clock.stoppedAt === null ||
        civilDateInZone(clock.stoppedAt, zone) >= inputs.period.startOn
      );
    })
    .sort((a, b) => a.containerCode.localeCompare(b.containerCode))
    .map((clock) =>
      value(
        `${clock.containerCode}: overdue from ${dayOf(overdueAt(clock.dueAt), zone)}; ${
          clock.stoppedAt === null
            ? "still overdue"
            : `ended ${dayOf(clock.stoppedAt, zone)}${clock.stopReason === null ? "" : `: ${clock.stopReason}`}`
        }`,
      ),
    );
}

/** A render still standing — a voided one was withdrawn before departure and meets nothing. */
function stands(document: EvidenceDocumentRef): boolean {
  return document.status !== "voided";
}

/** What of a record's condition was on file by the end of the period. */
function conditionInPeriod(
  record: EvidenceRecordInput,
  inputs: EvidencePackInputs,
): { readonly flagged: boolean; readonly recalled: boolean } {
  const zone = inputs.organization.timeZone;
  const end = inputs.period.endOn;
  return {
    flagged:
      record.ddrFlagLabels.length > 0 &&
      (record.flaggedAt === null ||
        civilDateInZone(record.flaggedAt, zone) <= end),
    recalled:
      record.recall !== null &&
      civilDateInZone(record.recall.confirmedAt, zone) <= end,
  };
}

function damagedLines(inputs: EvidencePackInputs): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  const lines: EvidenceLine[] = [];
  for (const record of [...inputs.damagedAndRecalled].sort((a, b) =>
    a.recordNumber.localeCompare(b.recordNumber),
  )) {
    const { flagged, recalled } = conditionInPeriod(record, inputs);
    if (!flagged && !recalled) continue;
    const parts: string[] = [];
    if (flagged) parts.push(record.ddrFlagLabels.join(", "));
    if (recalled && record.recall !== null) {
      const name = [record.recall.recallNumber, record.recall.recallTitle]
        .filter((part): part is string => part !== null && part.trim() !== "")
        .join(" ");
      parts.push(
        `recall confirmed ${dayOf(record.recall.confirmedAt, zone)}${name === "" ? "" : ` (${name})`}`,
      );
    }
    if (!record.isInContainer) parts.push(NOT_IN_A_CONTAINER);
    const listed = record.ddrPackets.map(documentWords).join("; ");
    const packets = record.ddrPackets.some(stands)
      ? `DDR packet: ${listed}`
      : `no DDR packet issued for it yet${listed === "" ? "" : ` (${listed})`}`;
    lines.push(
      value(`${record.recordNumber}: ${parts.join("; ")} — ${packets}`),
    );
  }
  return lines;
}

function rankingLines(
  inputs: EvidencePackInputs,
  siteKeys: ReadonlySet<string>,
): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  const containers = inputs.containers.filter(
    (row) =>
      siteKeys.has(row.siteKey) && !OFF_SITE_STATUSES.includes(row.status),
  );
  const onSite = new Set(containers.map((row) => row.code));
  const rankings = inputs.rankings.filter((row) =>
    onSite.has(row.containerCode),
  );
  const ranked = new Set(rankings.map((row) => row.containerCode));
  const unranked = containers.filter(
    (row) => row.isRankable && !ranked.has(row.code),
  );
  if (rankings.length === 0 && unranked.length > 0) {
    return [
      gap("Container hazard ranking", "No ranking has been run", RANKING_FIXER),
    ];
  }
  // A container a run hasn't reached yet is named, never left out (Rule 9.3).
  return [
    ...rankings.map((row) => ({
      code: row.containerCode,
      line: value(
        `${row.containerCode}: ${row.bandLabel}, ranked ${dayOf(row.computedAt, zone)} — ${row.basisStatement}`,
      ),
    })),
    ...unranked.map((row) => ({
      code: row.code,
      line: gap(`${row.code}: hazard ranking`, "Not ranked yet", RANKING_FIXER),
    })),
  ]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((entry) => entry.line);
}

function shipmentLines(inputs: EvidencePackInputs): readonly EvidenceLine[] {
  const zone = inputs.organization.timeZone;
  const lines: EvidenceLine[] = [];
  for (const shipment of [...inputs.shipments]
    .filter((row) => inPeriod(row.shippedAt, zone, inputs.period))
    .sort((a, b) => a.shippedAt.localeCompare(b.shippedAt))) {
    const papers = shipment.papers.filter(
      (paper) => paper.documentType === "shipping_paper",
    );
    lines.push(
      value(
        `${shipment.shipmentNumber}: shipped ${dayOf(shipment.shippedAt, zone)} to ${shipment.destinationFacilityName}${
          papers.length === 0
            ? ""
            : ` — ${papers.map(documentWords).join("; ")}`
        }`,
      ),
    );
    if (!papers.some(stands)) {
      lines.push(
        gap(
          `${shipment.shipmentNumber}: shipping paper`,
          NOT_ON_FILE,
          PAPER_FIXER,
        ),
      );
    }
  }
  return lines;
}

/**
 * Every document the pack names, once, by id — the manifest (Rule 9.12). It
 * reads the same shipments, papers and records the sections print, so it
 * never lists a document no section names.
 */
function manifestOf(inputs: EvidencePackInputs): EvidenceManifest {
  const zone = inputs.organization.timeZone;
  const documents = new Map<string, EvidenceDocumentRef>();
  for (const shipment of inputs.shipments) {
    if (!inPeriod(shipment.shippedAt, zone, inputs.period)) continue;
    for (const paper of shipment.papers) {
      if (paper.documentType !== "shipping_paper") continue;
      documents.set(paper.documentRenderId, paper);
    }
  }
  for (const record of inputs.damagedAndRecalled) {
    const { flagged, recalled } = conditionInPeriod(record, inputs);
    if (!flagged && !recalled) continue;
    for (const packet of record.ddrPackets) {
      documents.set(packet.documentRenderId, packet);
    }
  }
  return {
    documents: [...documents.values()]
      .map((document) => ({
        documentRenderId: document.documentRenderId,
        documentType: document.documentType,
        contentHash: document.contentHash,
        status: document.status,
      }))
      .sort((a, b) => a.documentRenderId.localeCompare(b.documentRenderId)),
  };
}

// --- the builder -----------------------------------------------------------------------------

export function buildEvidencePackContent(
  inputs: EvidencePackInputs,
): EvidencePackBuild {
  if (inputs.sites.length === 0) {
    return { ok: false, reason: "no_site", words: NO_SITE_IN_SCOPE };
  }
  const applied: AppliedRuleVersion[] = [];
  for (const site of inputs.sites) {
    const reading = site.reading;
    if (reading.ok) {
      applied.push(...reading.outcome.ruleVersionsApplied);
      continue;
    }
    // No reading — no method recorded — but a version in force: the pack
    // still stands on it, and prints the missing input as a gap (Rule 9.6).
    if (reading.version !== null) {
      applied.push({
        jurisdictionRuleId: reading.version.jurisdictionRuleId,
        ruleVersionId: reading.version.ruleVersionId,
        ruleKey: reading.version.ruleKey,
        versionLabel: reading.version.versionLabel,
        citation: reading.version.citation,
        inputs: { siteKey: site.key },
        outcome: reading.reason,
      });
    }
  }
  if (applied.length === 0) {
    return {
      ok: false,
      reason: "no_rule_version",
      words:
        "No fire-code rule is on file for any site in scope, so the pack would record no rule version. An Admin adds the fire-code rule for the site's jurisdiction.",
    };
  }

  const siteKeys = new Set(inputs.sites.map((site) => site.key));
  const zone = inputs.organization.timeZone;
  const scopeWords =
    inputs.scope.kind === "all_sites"
      ? `all sites — ${inputs.sites.map((site) => site.label).join("; ")}`
      : inputs.sites.map((site) => site.label).join("; ");
  const periodWords = `${day(inputs.period.startOn)} to ${day(inputs.period.endOn)}`;

  const linesBySection: Readonly<
    Record<EvidencePackSection, readonly EvidenceLine[]>
  > = {
    scope: scopeLines(inputs, scopeWords, periodWords),
    emergency_contact: emergencyLines(inputs),
    site_profile: profileLines(inputs),
    fire_code_reading: readingLines(inputs),
    quantity_alerts: alertLines(inputs, siteKeys),
    containers: containerLines(inputs, siteKeys),
    storage_clocks: clockLines(inputs, siteKeys),
    damaged_and_recalled: damagedLines(inputs),
    hazard_ranking: rankingLines(inputs, siteKeys),
    shipments_out: shipmentLines(inputs),
    training: [],
    emergency_plan: [],
    inspections: [],
  };
  const notHeld: readonly string[] = NOT_HELD_EVIDENCE_PACK_SECTIONS;
  const sections = EVIDENCE_PACK_SECTIONS.map((section) =>
    notHeld.includes(section)
      ? sectionOf(section, [{ kind: "not_held", text: NOT_HELD_HERE }])
      : sectionOf(section, linesBySection[section]),
  );
  const records = sections.reduce((sum, section) => sum + section.gaps, 0);
  const notHeldCount = sections.filter(
    (section) => section.status === "not_held",
  ).length;
  const manifest = manifestOf(inputs);

  const content: EvidencePackContent = {
    documentType: "evidence_pack",
    title: `Evidence pack — ${inputs.organization.legalName ?? inputs.organization.name}`,
    opening: EVIDENCE_PACK_OPENING,
    organization: {
      id: inputs.organization.id,
      name: inputs.organization.name,
    },
    scope: {
      kind: inputs.scope.kind,
      siteLabels: inputs.sites.map((site) => site.label),
      words: scopeWords,
    },
    period: { ...inputs.period, words: periodWords },
    issuedAt: inputs.issuedAt,
    issuedAtText: printedInstant(inputs.issuedAt, zone),
    madeBy: { userId: inputs.madeBy.userId, name: inputs.madeBy.name },
    preparedFor:
      inputs.preparedFor === null
        ? null
        : {
            membershipId: inputs.preparedFor.membershipId,
            name: inputs.preparedFor.name,
          },
    sections,
    gaps: {
      records,
      notHeld: notHeldCount,
      words: gapCountWords(records, notHeldCount),
    },
    manifest,
  };

  return {
    ok: true,
    outcome: ruleOutcome({
      result: content,
      reasoning: `Evidence pack, ${periodWords}: ${content.gaps.words}`,
      ruleVersionsApplied: applied,
      inputsSnapshot: {
        scope: inputs.scope.kind,
        siteKey: inputs.scope.kind === "site" ? inputs.scope.siteKey : null,
        siteKeys: inputs.sites.map((site) => site.key),
        startOn: inputs.period.startOn,
        endOn: inputs.period.endOn,
        preparedForMembershipId: inputs.preparedFor?.membershipId ?? null,
        documentRenderIds: manifest.documents.map(
          (document) => document.documentRenderId,
        ),
      },
      context: "evidence_pack.content",
    }),
  };
}

// --- the render payload ----------------------------------------------------------------------

export type EvidencePackPayload = EvidencePackContent & {
  readonly document: DocumentIdentity;
};

/**
 * Stamp the render's identity into the content and **refuse, by name,
 * anything an issued pack must carry** before any renderer runs: the opening
 * sentence, every T-74 section in order, and a citation on every reading
 * (Rules 9.12, 9.13, 12.15). A gap is not a refusal — it is printed.
 */
export function buildEvidencePackPayload(input: {
  readonly content: RuleOutcome<EvidencePackContent>;
  readonly document: DocumentIdentity;
}): DocumentPayloadBuild<EvidencePackPayload> {
  const { content, document } = input;
  const pack = content.result;
  const missing: string[] = [];
  if (pack.opening !== EVIDENCE_PACK_OPENING) missing.push("opening");
  const order = pack.sections.map((section) => section.section);
  if (
    order.length !== EVIDENCE_PACK_SECTIONS.length ||
    order.some((section, index) => section !== EVIDENCE_PACK_SECTIONS[index])
  ) {
    missing.push("sections");
  }
  if (
    pack.sections.some((section) =>
      section.lines.some(
        (line) =>
          (line.kind === "reading" || line.kind === "not_checked") &&
          line.citation.trim() === "",
      ),
    )
  ) {
    missing.push("reading_citation");
  }
  if (
    document.status !== "issued" ||
    document.documentType !== "evidence_pack"
  ) {
    missing.push("document.issued_evidence_pack");
  }
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    outcome: ruleOutcome({
      result: { ...pack, document },
      reasoning: content.reasoning,
      ruleVersionsApplied: content.ruleVersionsApplied,
      inputsSnapshot: content.inputsSnapshot,
      context: "evidence_pack.render_payload",
    }),
  };
}

/** A gap line as the dialog, the pack and the page read it (Rule 9.3). */
export function evidenceGapText(line: {
  readonly what: string;
  readonly why: string;
  readonly fixer: string;
}): string {
  return `${line.what}: ${line.why}.${line.fixer === "" ? "" : ` ${line.fixer}`}`;
}

/** Every string a pack prints, for the Rule 9.13 test and the stored reader. */
export function evidencePackText(pack: EvidencePackContent): readonly string[] {
  const texts: string[] = [
    pack.title,
    pack.opening,
    pack.scope.words,
    pack.period.words,
    pack.gaps.words,
  ];
  for (const section of pack.sections) {
    texts.push(section.label);
    for (const line of section.lines) {
      switch (line.kind) {
        case "gap":
          texts.push(evidenceGapText(line));
          break;
        case "reading":
          texts.push(line.text, line.stateLabel, line.citation);
          break;
        case "not_checked":
          texts.push(line.text, line.citation);
          break;
        default:
          texts.push(line.text);
      }
    }
  }
  return texts;
}
