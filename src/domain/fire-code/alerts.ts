import type { AlertSeverity } from "@/domain/taxonomy/alert-severity";
import type { JsonObject, Uuid } from "@/types/common";

import type {
  FireCodeLimitLine,
  FireCodeLimitState,
  FireCodeReading,
} from "./reading";
import {
  LIMIT_STATE_LABELS,
  NOTHING_IS_BLOCKED,
  SITE_SUBJECT,
  missingEnergyWords,
  missingVolumeWords,
  noPermitWords,
  quantityText,
  shareStatement,
  statedText,
  unconfirmedChemistryWords,
} from "./words";

/**
 * Fire-code quantity alerts — Rule 9.10; T-44 `storage_volume`, T-48.
 *
 * **Alerts come before a limit is crossed, not after.** Approaching raises a
 * `storage_volume` alert at `attention`; Over raises one at `critical`; Can't
 * tell raises one at `attention`. **One alert per site, limit and state**, by
 * its dedupe key, so re-checking never duplicates one: a container limit with
 * three containers approaching it is one alert naming the three. When the
 * state moves, the old alert resolves and a new one is raised — an alert's
 * severity is frozen at insert (T-48).
 *
 * **Nothing is blocked** (Rules 4.26, 9.10). No word here states or implies a
 * chance of anything (Rules 1.25, 10.3).
 */

export const STORAGE_VOLUME_KEY_PREFIX = "storage_volume:";

/** Which line of the reading an alert is about: a rule limit by its key, or the permit threshold. */
export type FireCodeAlertSubject =
  | { readonly kind: "limit"; readonly key: string }
  | { readonly kind: "permit" };

/** The open alerts for a site start with this — a re-check resolves the ones it no longer wants. */
export function fireCodeSiteKeyPrefix(siteKey: string): string {
  return `${STORAGE_VOLUME_KEY_PREFIX}${siteKey}:`;
}

export function fireCodeAlertKey(
  siteKey: string,
  subject: FireCodeAlertSubject,
  state: FireCodeLimitState,
): string {
  const line = subject.kind === "permit" ? "permit" : `limit:${subject.key}`;
  return `${fireCodeSiteKeyPrefix(siteKey)}${line}:${state}`;
}

export interface FireCodeAlertDraft {
  readonly siteKey: string;
  readonly dedupeKey: string;
  readonly state: Exclude<FireCodeLimitState, "within">;
  readonly severity: AlertSeverity;
  readonly title: string;
  readonly body: string;
  /** The one container the alert is about, where a container limit names exactly one. */
  readonly containerId: Uuid | null;
  /** The version whose limit fired it (`ERD.md` §6.5). */
  readonly governingRuleVersionId: Uuid;
  readonly triggerSnapshot: JsonObject;
}

function severityOf(
  state: Exclude<FireCodeLimitState, "within">,
): AlertSeverity {
  return state === "over" ? "critical" : "attention";
}

function stateHeadline(state: Exclude<FireCodeLimitState, "within">): string {
  switch (state) {
    case "over":
      return "over a fire-code limit";
    case "approaching":
      return "approaching a fire-code limit";
    case "cant_tell":
      return "can't tell against a fire-code limit";
  }
}

function gapWords(reading: FireCodeReading, measure: string): string {
  const parts: string[] = [];
  if (measure === "volume" && reading.gaps.containersWithoutVolume > 0) {
    parts.push(missingVolumeWords(reading.gaps.containersWithoutVolume));
  }
  if (measure === "energy" && reading.gaps.batteriesWithoutEnergy > 0) {
    parts.push(missingEnergyWords(reading.gaps.batteriesWithoutEnergy));
  }
  if (reading.gaps.containersUnconfirmed > 0) {
    parts.push(unconfirmedChemistryWords(reading.gaps.containersUnconfirmed));
  }
  return parts.join("; ");
}

function containerList(codes: readonly string[]): string {
  if (codes.length <= 1) return codes[0] ?? "";
  return `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1] ?? ""}`;
}

function lineWords(
  reading: FireCodeReading,
  lines: readonly FireCodeLimitLine[],
  state: Exclude<FireCodeLimitState, "within">,
): string {
  const [first] = lines;
  if (first === undefined) return "";
  const limit = `${statedText(first.limit)} ${first.unit}`;
  const codes = lines.flatMap((line) =>
    line.subject.kind === "container" ? [line.subject.containerCode] : [],
  );
  // "All counted containers at the site: 152.07 cu ft, over …", "Container
  // C-0007: 42.38 cu ft, over …", "Containers C-0007 and C-0008: each over …".
  const lead =
    first.scope === "site"
      ? `${SITE_SUBJECT}: ${quantityText(first.reading)} ${first.unit},`
      : codes.length === 1
        ? `Container ${codes[0] ?? ""}: ${quantityText(first.reading)} ${first.unit},`
        : `Containers ${containerList(codes)}: each`;
  switch (state) {
    case "over":
      return `${lead} over the ${limit} limit (${first.citation}).`;
    case "approaching":
      return `${lead} approaching the ${limit} limit (${first.citation}). ${shareStatement(reading.share.words)}`;
    case "cant_tell": {
      const subject =
        first.scope === "site"
          ? SITE_SUBJECT
          : `${codes.length === 1 ? "Container" : "Containers"} ${containerList(codes)}`;
      return `${subject}: can't tell against the ${limit} limit (${first.citation}) — ${gapWords(reading, first.measure)}.`;
    }
  }
}

/**
 * The alerts a reading wants open. A site with no reading wants none — its
 * page says which input is missing instead (Rule 9.6).
 */
export function wantedFireCodeAlerts(
  reading: FireCodeReading,
): readonly FireCodeAlertDraft[] {
  const drafts: FireCodeAlertDraft[] = [];
  const groups = new Map<string, FireCodeLimitLine[]>();
  for (const line of reading.limits) {
    if (line.state === "within") continue;
    const key = `${line.key}\u0000${line.state}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  for (const lines of groups.values()) {
    const [first] = lines;
    if (first === undefined || first.state === "within") continue;
    const state = first.state;
    const containerIds = lines.flatMap((line) =>
      line.subject.kind === "container" ? [line.subject.containerId] : [],
    );
    drafts.push({
      siteKey: reading.siteKey,
      dedupeKey: fireCodeAlertKey(
        reading.siteKey,
        { kind: "limit", key: first.key },
        state,
      ),
      state,
      severity: severityOf(state),
      title: `${reading.siteLabel}: ${stateHeadline(state)}`,
      body: `${lineWords(reading, lines, state)} ${NOTHING_IS_BLOCKED} Read the site's fire-code reading on Containers.`,
      containerId: containerIds.length === 1 ? (containerIds[0] ?? null) : null,
      governingRuleVersionId: reading.version.ruleVersionId,
      triggerSnapshot: {
        siteKey: reading.siteKey,
        line: "limit",
        limitKey: first.key,
        scope: first.scope,
        measure: first.measure,
        state,
        stateLabel: LIMIT_STATE_LABELS[state],
        unit: first.unit,
        limit: first.limit,
        readings: lines.map((line) => ({
          subject:
            line.subject.kind === "container"
              ? line.subject.containerCode
              : "site",
          reading: line.reading,
          missing: line.missing,
        })),
        citation: first.citation,
        ruleVersionId: reading.version.ruleVersionId,
        versionLabel: reading.version.versionLabel,
        takenAt: reading.takenAt,
        configurationVersion: reading.share.configurationVersion,
      },
    });
  }

  const permit = reading.permit;
  if (
    permit !== null &&
    permit.state !== "within" &&
    permit.state !== "permit_on_file"
  ) {
    const state = permit.state;
    const threshold = `${statedText(permit.threshold)} ${permit.unit}`;
    const words =
      state === "over"
        ? `${SITE_SUBJECT}: ${quantityText(permit.reading)} ${permit.unit}, over the ${threshold} permit threshold (${permit.citation}), with ${noPermitWords(permit.permitNotInForce)}.`
        : state === "approaching"
          ? `${SITE_SUBJECT}: ${quantityText(permit.reading)} ${permit.unit}, approaching the ${threshold} permit threshold (${permit.citation}), with ${noPermitWords(permit.permitNotInForce)}. ${shareStatement(reading.share.words)}`
          : `${SITE_SUBJECT}: can't tell against the ${threshold} permit threshold (${permit.citation}) — ${gapWords(reading, permit.measure)}.`;
    drafts.push({
      siteKey: reading.siteKey,
      dedupeKey: fireCodeAlertKey(reading.siteKey, { kind: "permit" }, state),
      state,
      severity: severityOf(state),
      title: `${reading.siteLabel}: ${
        state === "over"
          ? `over the fire-code permit threshold with ${noPermitWords(permit.permitNotInForce)}`
          : state === "approaching"
            ? "approaching the fire-code permit threshold"
            : "can't tell against the fire-code permit threshold"
      }`,
      body: `${words} ${NOTHING_IS_BLOCKED} Record the permit in Settings if one is held.`,
      containerId: null,
      governingRuleVersionId: reading.version.ruleVersionId,
      triggerSnapshot: {
        siteKey: reading.siteKey,
        line: "permit",
        measure: permit.measure,
        state,
        stateLabel: LIMIT_STATE_LABELS[state],
        unit: permit.unit,
        threshold: permit.threshold,
        reading: permit.reading,
        missing: permit.missing,
        citation: permit.citation,
        ruleVersionId: reading.version.ruleVersionId,
        versionLabel: reading.version.versionLabel,
        takenAt: reading.takenAt,
        configurationVersion: reading.share.configurationVersion,
      },
    });
  }
  return drafts;
}
