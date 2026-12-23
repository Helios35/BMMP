import "server-only";

import { data } from "@/data";
import type {
  IssuedSwapRecord,
  RequestContext,
  StorageWriteAttribution,
} from "@/data/contracts";
import {
  buildSwapRecordContent,
  swapRecordBlockers,
  swapRecordDecision,
  swapRecordRecord,
  swapRecordSite,
  SWAP_RECORD_BLOCKER_WORDS,
  WORK_VEHICLE_RULE_KEY,
  type SwapRecordBuild,
} from "@/domain/mobility";
import type { ResolvedRule } from "@/domain/rules/resolve";
import { civilDateInZone } from "@/domain/storage/clock-display";
import { DDR_PACKAGING_RULE_KEY } from "@/domain/transport/rule-data";
import { composeSwapRecord } from "@/features/documents/server/compose";
import { resolveUserNames } from "@/features/battery-record/user-names";
import {
  DataIntegrityError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import type { ClassificationDecision, DocumentRender } from "@/types/documents";
import type { IsoTimestamp, TimeZone, Uuid } from "@/types/common";

/**
 * The swap record — Rules 11.10, 11.11; `UX_SPEC.md` §3.7.
 *
 * **The adapter fetches; the domain decides; the adapter writes.** One read
 * of the record, its active decision, its container and the rule versions in
 * force at its site on the day, and the one builder. The button asks the same
 * question the builder does — what is unfinished — so it says which before
 * anyone presses it, and Issue re-reads everything on the server.
 */

const RECORD_SWAP_LIMIT = 50;

export interface SwapRecordState {
  /** What stops one, by name — empty when one can issue (UX §3.7). */
  readonly blockers: readonly ("identification" | "classification")[];
  readonly blockerWords: string | null;
  /** This record's swap records, newest first — the one in force and those it superseded. */
  readonly issued: readonly DocumentRender[];
}

/** The button's state: which input is unfinished, and the swap records already issued. */
export async function readSwapRecordState(
  ctx: RequestContext,
  recordId: Uuid,
): Promise<SwapRecordState> {
  const record = await data.batteryRecords.get(ctx, recordId);
  if (record === null) {
    return { blockers: ["identification"], blockerWords: null, issued: [] };
  }
  const decisions = await data.classificationDecisions.list(ctx, {
    batteryRecordId: recordId,
    status: "active",
    limit: 5,
  });
  const blockers = swapRecordBlockers({
    status: record.status,
    chemistryConfirmed: swapRecordRecord(record).chemistryConfirmed,
    decision: decisions.items[0] ?? null,
  });
  const issued = await data.documentRenders.list(ctx, {
    documentType: "swap_record",
    batteryRecordId: recordId,
    limit: RECORD_SWAP_LIMIT,
  });
  return {
    blockers,
    blockerWords:
      blockers.length === 0
        ? null
        : blockers.map((name) => SWAP_RECORD_BLOCKER_WORDS[name]).join(" "),
    issued: issued.items,
  };
}

interface SwapRead {
  readonly build: SwapRecordBuild;
  readonly timeZone: TimeZone;
}

/** The plain names of the rules behind the decision — the record never prints a key (Rule 11.10). */
async function readRuleNames(
  ctx: RequestContext,
  decision: ClassificationDecision | null,
): Promise<Readonly<Record<string, string>>> {
  const ids = new Set(
    decision?.evaluationTrace.map((version) => version.jurisdictionRuleId),
  );
  const rules = await Promise.all(
    [...ids].map((id) => data.jurisdictionRules.get(ctx, id)),
  );
  return Object.fromEntries(
    rules.flatMap((rule) => (rule === null ? [] : [[rule.id, rule.title]])),
  );
}

async function readBuild(
  ctx: RequestContext,
  recordId: Uuid,
  at: IsoTimestamp,
): Promise<SwapRead> {
  const record = await data.batteryRecords.get(ctx, recordId);
  if (record === null) {
    throw new NotFoundError({
      userMessage: "This record could not be found.",
      correlationId: ctx.correlationId,
      context: { entity: "battery_record", id: recordId },
    });
  }
  const organization = await data.organizations.get(ctx, ctx.organizationId);
  if (organization === null) {
    throw new DataIntegrityError({
      userMessage: "Your organization could not be read. Nothing was issued.",
      correlationId: ctx.correlationId,
    });
  }
  const [entry, decisions, container, names] = await Promise.all([
    record.catalogEntryId === null
      ? Promise.resolve(null)
      : data.catalogEntries.get(ctx, record.catalogEntryId),
    data.classificationDecisions.list(ctx, {
      batteryRecordId: recordId,
      status: "active",
      limit: 5,
    }),
    record.containerId === null
      ? Promise.resolve(null)
      : data.containers.get(ctx, record.containerId),
    resolveUserNames(ctx, [ctx.userId]),
  ]);
  const decision = decisions.items[0] ?? null;
  const ruleNames = await readRuleNames(ctx, decision);
  const site = swapRecordSite(organization, container);
  // Rule 3.5 — the rules of the site the pack goes back to, on the day.
  const jurisdictionId = organization.primaryJurisdictionId;
  let workVehicle: ResolvedRule | null = null;
  let ddrPackaging: ResolvedRule | null = null;
  if (jurisdictionId !== null) {
    const resolution = await data.ruleVersions.resolve(ctx, {
      ruleKeys: [WORK_VEHICLE_RULE_KEY, DDR_PACKAGING_RULE_KEY],
      jurisdictionId,
      asOf: civilDateInZone(at, site.timeZone),
    });
    const rules = resolution.ok
      ? resolution.resolved.rules
      : resolution.partial.rules;
    workVehicle = rules[WORK_VEHICLE_RULE_KEY] ?? null;
    ddrPackaging = rules[DDR_PACKAGING_RULE_KEY] ?? null;
  }
  const build = buildSwapRecordContent({
    record: swapRecordRecord(record),
    testSummaryRef: entry?.un383SummaryUrl ?? null,
    decision: swapRecordDecision(decision),
    ruleNames,
    container:
      container === null
        ? null
        : {
            containerCode: container.containerCode,
            accumulationStartedAt: container.accumulationStartedAt,
          },
    organization: { id: organization.id, name: organization.name },
    site,
    rules: { workVehicle, ddrPackaging },
    issuedAt: at,
    issuedBy: {
      userId: ctx.userId,
      name: names.get(ctx.userId) ?? ctx.userId,
    },
  });
  return { build, timeZone: site.timeZone };
}

/** **Swap record** — one deliberate act, no draft (Rule 11.10). */
export async function issueSwapRecordFor(
  ctx: RequestContext,
  recordId: Uuid,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<IssuedSwapRecord> {
  const { build, timeZone } = await readBuild(ctx, recordId, at);
  if (!build.ok) {
    throw new ValidationError({
      userMessage: `No swap record can be issued yet. ${build.words}`,
      correlationId: ctx.correlationId,
      context: { rule: "11.10", missing: build.missing.join(",") },
    });
  }
  return data.swapRecords.issue(ctx, {
    batteryRecordId: recordId,
    record: build.outcome,
    compose: composeSwapRecord({ content: build.outcome, timeZone }),
    at,
    attribution,
  });
}
