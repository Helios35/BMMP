import { formatAddressLine } from "@/domain/storage/sites";
import type { PostalAddress, TimeZone } from "@/types/common";

import type { AirTravelEntryFacts } from "./air-travel";
import type {
  SwapRecordDecisionInput,
  SwapRecordRecordInput,
} from "./build-swap-record-payload";
import type { AppliedRuleVersion } from "@/domain/rules/outcome";

/**
 * The rows the two builders read, mapped once — so the seeded documents and
 * the ones a person issues are built from the same reading of the same
 * columns. The shapes are declared here, structurally, as `grant.ts` and
 * `sites.ts` declare theirs: a `BatteryRecord`, a `CatalogEntry` and a
 * `ClassificationDecision` satisfy them without `src/domain` importing a type
 * barrel.
 */

export interface SwapRecordRow {
  readonly id: string;
  readonly recordNumber: string;
  readonly status: string;
  readonly chemistry: string | null;
  readonly chemistryConfirmedBy: string | null;
  readonly manufacturerName: string | null;
  readonly modelName: string | null;
  readonly partNumber: string | null;
  readonly nominalVoltageV: string | null;
  readonly ratedCapacityAh: string | null;
  readonly ratedEnergyWh: string | null;
  readonly batteryMassKg: string | null;
  readonly assessedCondition: string | null;
  readonly ddrFlags: readonly string[];
  readonly provenanceSourceType: string;
  readonly sourceDeviceIdentifier: string | null;
  readonly sourceDeviceMake: string | null;
  readonly sourceDeviceModel: string | null;
}

export function swapRecordRecord(row: SwapRecordRow): SwapRecordRecordInput {
  return {
    id: row.id,
    recordNumber: row.recordNumber,
    status: row.status,
    chemistry: row.chemistry,
    // Rules 2.15, 2.34 — a person confirmed it, and the record says who.
    chemistryConfirmed:
      row.chemistryConfirmedBy !== null &&
      row.chemistry !== null &&
      row.chemistry !== "unknown",
    manufacturerName: row.manufacturerName,
    modelName: row.modelName,
    partNumber: row.partNumber,
    nominalVoltageV: row.nominalVoltageV,
    ratedCapacityAh: row.ratedCapacityAh,
    ratedEnergyWh: row.ratedEnergyWh,
    massKg: row.batteryMassKg,
    assessedCondition: row.assessedCondition,
    ddrFlags: row.ddrFlags,
    provenanceSourceType: row.provenanceSourceType,
    sourceDeviceIdentifier: row.sourceDeviceIdentifier,
    sourceDeviceMake: row.sourceDeviceMake,
    sourceDeviceModel: row.sourceDeviceModel,
  };
}

export interface SwapRecordDecisionRow {
  readonly status: string;
  readonly wasteClassification: string;
  readonly reasoning: string;
  readonly evaluationTrace: readonly AppliedRuleVersion[];
}

export function swapRecordDecision(
  row: SwapRecordDecisionRow | null,
): SwapRecordDecisionInput | null {
  if (row === null) return null;
  return {
    status: row.status,
    wasteClassification: row.wasteClassification,
    reasoning: row.reasoning,
    ruleVersionsApplied: row.evaluationTrace,
  };
}

/**
 * The site a pack goes back to — the container's, or the organization's own
 * where the container names none (Rules 3.5, 11.9). Its zone dates the record.
 */
export function swapRecordSite(
  organization: {
    readonly primaryAddress: PostalAddress;
    readonly timeZone: TimeZone;
  },
  container: {
    readonly siteAddress: PostalAddress | null;
    readonly siteTimeZone: TimeZone;
  } | null,
): { readonly label: string; readonly timeZone: TimeZone } {
  const address = container?.siteAddress ?? organization.primaryAddress;
  return {
    label: formatAddressLine(address),
    timeZone: container?.siteTimeZone ?? organization.timeZone,
  };
}

export interface AirTravelEntryRow {
  readonly id: string;
  readonly manufacturerName: string;
  readonly modelName: string | null;
  readonly partNumber: string | null;
  readonly chemistry: string;
  readonly nominalVoltageV: string | null;
  readonly ratedCapacityAh: string | null;
  readonly ratedEnergyWh: string | null;
  readonly massKg: string | null;
  readonly un383SummaryUrl: string | null;
}

/** The entry's facts, read-only (Rule 11.14). */
export function airTravelEntry(row: AirTravelEntryRow): AirTravelEntryFacts {
  return {
    catalogEntryId: row.id,
    manufacturerName: row.manufacturerName,
    modelName: row.modelName,
    partNumber: row.partNumber,
    chemistry: row.chemistry,
    nominalVoltageV: row.nominalVoltageV,
    ratedCapacityAh: row.ratedCapacityAh,
    ratedEnergyWh: row.ratedEnergyWh,
    massKg: row.massKg,
    testSummaryRef: row.un383SummaryUrl,
  };
}
