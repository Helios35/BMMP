import type { FireCodeSource } from "@/data/contracts/fire-code";
import { FIRE_CODE_RULE_KEY } from "@/domain/fire-code/schema";
import type { JurisdictionRef } from "@/domain/rules/resolve";
import type { Uuid } from "@/types/common";
import type { BatteryRecord } from "@/types/battery-record";
import type { SiteFireProfile } from "@/types/evidence";
import type {
  Jurisdiction,
  JurisdictionRule,
  RuleVersion,
} from "@/types/rules-as-data";
import type { Container } from "@/types/storage";
import type { Organization } from "@/types/tenancy";

import { ruleVersionCandidate } from "./rule-candidate";

/**
 * What a fire-code check reads, gathered from the mock's tables — Rule 9.8;
 * spec §6. **The adapter fetches; `src/domain/fire-code` decides.**
 *
 * One gathering, read by `fireCodeReadings.source`, the evidence pack's
 * source, the nightly job's plan and the seeded pack, so every one of them
 * reads a site from the same rows. Takes plain arrays, so the seed can call
 * it on the fixtures before the store exists.
 */

export interface FireCodeTables {
  readonly organizations: readonly Organization[];
  readonly containers: readonly Container[];
  readonly batteryRecords: readonly BatteryRecord[];
  readonly siteFireProfiles: readonly SiteFireProfile[];
  readonly jurisdictions: readonly Jurisdiction[];
  readonly jurisdictionRules: readonly JurisdictionRule[];
  readonly ruleVersions: readonly RuleVersion[];
}

/**
 * Voided and draft records sit outside every operational count (Rule 12.12;
 * T-22) — the same line `contentsOf` draws. A voided record keeps its
 * `container_id`, so without this it would still count a container.
 */
const OUTSIDE_EVERY_COUNT: readonly string[] = ["draft", "voided"];

export function operationalRecords(
  records: readonly BatteryRecord[],
  organizationId: Uuid,
): readonly BatteryRecord[] {
  return records.filter(
    (row) =>
      row.organizationId === organizationId &&
      !OUTSIDE_EVERY_COUNT.includes(row.status),
  );
}

/** Most specific first, as `jurisdictions.chainFrom` walks it — bounded, so a cycle is not a hang. */
export function jurisdictionChainOf(
  jurisdictions: readonly Jurisdiction[],
  startId: Uuid | null,
): readonly JurisdictionRef[] {
  const byId = new Map(jurisdictions.map((row) => [row.id, row]));
  const chain: JurisdictionRef[] = [];
  let current = startId === null ? undefined : byId.get(startId);
  for (let depth = 0; current !== undefined && depth < 16; depth += 1) {
    chain.push({
      id: current.id,
      code: current.code,
      name: current.name,
      level: current.level,
    });
    current =
      current.parentJurisdictionId === null
        ? undefined
        : byId.get(current.parentJurisdictionId);
  }
  return chain;
}

export function gatherFireCodeSource(
  tables: FireCodeTables,
  organizationId: Uuid,
): FireCodeSource {
  const organization = tables.organizations.find(
    (row) => row.id === organizationId,
  );
  if (organization === undefined) {
    throw new Error(
      `No organization ${organizationId} to read a fire code for.`,
    );
  }
  const containers = tables.containers.filter(
    (row) => row.organizationId === organizationId,
  );
  const held = new Set(containers.map((row) => row.id));
  const chain = jurisdictionChainOf(
    tables.jurisdictions,
    organization.primaryJurisdictionId,
  );
  const inChain = new Set(chain.map((link) => link.id));
  const rules = new Map(
    tables.jurisdictionRules
      .filter(
        (rule) =>
          rule.ruleKey === FIRE_CODE_RULE_KEY &&
          inChain.has(rule.jurisdictionId),
      )
      .map((rule) => [rule.id, rule]),
  );
  return {
    organization,
    containers,
    records: operationalRecords(tables.batteryRecords, organizationId).filter(
      (row) => row.containerId !== null && held.has(row.containerId),
    ),
    profiles: tables.siteFireProfiles.filter(
      (row) =>
        row.organizationId === organizationId && row.supersededById === null,
    ),
    candidates: tables.ruleVersions.flatMap((version) => {
      const rule = rules.get(version.jurisdictionRuleId);
      return rule === undefined ? [] : [ruleVersionCandidate(rule, version)];
    }),
    jurisdictionChain: chain,
  };
}
