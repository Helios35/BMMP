import * as FIXTURES from "@/data/mock/fixtures";
import { ruleVersionCandidate } from "@/data/mock/rule-candidate";
import {
  airTravelPayloadOf,
  workVehiclePayloadOf,
  type AirTravelAnswers,
  type AirTravelEntryFacts,
  type AirTravelPayload,
  type WorkVehiclePayload,
} from "@/domain/mobility";
import { resolveRules, type ResolvedRule } from "@/domain/rules/resolve";

/**
 * The federal rule versions, resolved from the fixtures the way the adapter
 * resolves them — so every mobility test reads Appendix D's own data, never
 * a copy of a limit (Rule 1.23).
 */
export function federalRule(
  ruleKey: string,
  asOf: string,
): ResolvedRule | null {
  const federal = FIXTURES.jurisdictions.filter(
    (row) => row.level === "federal",
  );
  const ids = new Set(federal.map((row) => row.id));
  const candidates = FIXTURES.jurisdictionRules
    .filter((rule) => rule.ruleKey === ruleKey && ids.has(rule.jurisdictionId))
    .flatMap((rule) =>
      FIXTURES.ruleVersions
        .filter((version) => version.jurisdictionRuleId === rule.id)
        .map((version) => ruleVersionCandidate(rule, version)),
    );
  const resolution = resolveRules(
    {
      ruleKeys: [ruleKey],
      jurisdictionChain: federal.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        level: row.level,
      })),
      asOf,
    },
    candidates,
  );
  return resolution.ok ? (resolution.resolved.rules[ruleKey] ?? null) : null;
}

export const TODAY = "2026-12-23";

export function airTravelPayload(): AirTravelPayload {
  const resolved = federalRule("transport.air_travel_mobility", TODAY);
  if (resolved === null) throw new Error("no air travel rule in force");
  const parsed = airTravelPayloadOf(resolved.version);
  if (!parsed.ok) throw new Error(parsed.issues.join("; "));
  return parsed.payload;
}

export function workVehiclePayload(): WorkVehiclePayload {
  const resolved = federalRule("transport.work_vehicle", TODAY);
  if (resolved === null) throw new Error("no work-vehicle rule in force");
  const parsed = workVehiclePayloadOf(resolved.version);
  if (!parsed.ok) throw new Error(parsed.issues.join("; "));
  return parsed.payload;
}

/** A catalog entry's facts, from the fixtures (Appendix D.5). */
export function entryFacts(catalogEntryId: string): AirTravelEntryFacts {
  const entry = FIXTURES.catalogEntries.find(
    (row) => row.id === catalogEntryId,
  );
  if (entry === undefined) throw new Error(`no entry ${catalogEntryId}`);
  return {
    catalogEntryId: entry.id,
    manufacturerName: entry.manufacturerName,
    modelName: entry.modelName,
    partNumber: entry.partNumber,
    chemistry: entry.chemistry,
    nominalVoltageV: entry.nominalVoltageV,
    ratedCapacityAh: entry.ratedCapacityAh,
    ratedEnergyWh: entry.ratedEnergyWh,
    massKg: entry.massKg,
    testSummaryRef: entry.un383SummaryUrl,
  };
}

/** Every question answered: no damage, no recall, protected, one installed, no spares. */
export const SOUND: AirTravelAnswers = {
  damageFindings: ["none_observed"],
  recalledOrReturning: "no",
  deviceProtectsBattery: "yes",
  installedCount: 1,
  spareCount: 0,
  markedNonSpillable: null,
  possibleRecall: null,
};
