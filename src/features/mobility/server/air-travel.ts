import "server-only";

import { data } from "@/data";
import type {
  IssuedAirTravelPacket,
  RequestContext,
  StorageWriteAttribution,
} from "@/data/contracts";
import {
  AIR_TRAVEL_RULE_KEY,
  airTravelEntry,
  buildAirTravelPacketContent,
  evaluateAirTravelPacket,
  packetEnergyLines,
  packetMayIssue,
  type AirTravelAnswers,
  type AirTravelDeviceFacts,
  type AirTravelPacketContent,
  type AirTravelPacketInputs,
  type AirTravelQuestion,
  type AirTravelRecallCheck,
  type AirTravelStop,
} from "@/domain/mobility";
import { recallIdentities } from "@/domain/recalls";
import type { ResolvedRule } from "@/domain/rules/resolve";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  AIR_TRAVEL_OUTCOME_LABELS,
  type AirTravelOutcome,
} from "@/domain/taxonomy/air-travel-outcome";
import {
  DDR_PACKAGING_RULE_KEY,
  readDdrPackagingRule,
} from "@/domain/transport/rule-data";
import { composeAirTravelPacket } from "@/features/documents/server/compose";
import { resolveUserNames } from "@/features/battery-record/user-names";
import { askSources } from "@/features/recalls/server/check";
import {
  DataIntegrityError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import type { CatalogEntry } from "@/types/catalog";
import type { IsoTimestamp, Uuid } from "@/types/common";
import type { Organization } from "@/types/tenancy";

/**
 * The air travel packet — Rules 11.13–11.19; `UX_SPEC.md` §3.16.
 *
 * **Made from a catalog entry, never a battery record** (Rule 11.13): nothing
 * here creates a record, a classification or a clock. The entry's maker and
 * model are checked for recalls each time (Rules 10.11, 10.12, 11.17) through
 * the same source and the same candidate rule a record's check uses — and
 * **no `recall_match` is written**, because there is no record to match.
 *
 * The sheet's preview and **Issue packet** run the same read: what the
 * screen showed is exactly what issues, and the server re-evaluates every
 * answer at commit. A packet that stops is a denial, audited (Rule 12.6).
 */

export interface PacketChoices {
  readonly answers: AirTravelAnswers;
  readonly device: AirTravelDeviceFacts;
}

export interface PacketSheetRead {
  readonly recallCheck: AirTravelRecallCheck;
  /** The questions this entry asks, in order (Rule 11.14). */
  readonly asked: readonly AirTravelQuestion[];
  readonly ruleInForce: boolean;
}

export interface PacketPreview {
  readonly outcome: AirTravelOutcome;
  readonly outcomeLabel: string;
  readonly energy: AirTravelPacketContent["energy"];
  readonly stops: readonly AirTravelStop[];
  readonly unanswered: readonly AirTravelQuestion[];
  readonly mayIssue: boolean;
}

async function readEntry(
  ctx: RequestContext,
  catalogEntryId: Uuid,
): Promise<CatalogEntry> {
  const entry = await data.catalogEntries.get(ctx, catalogEntryId);
  if (
    entry === null ||
    entry.status !== "published" ||
    entry.applicationClass !== "small_mobility"
  ) {
    throw new NotFoundError({
      userMessage:
        "An air travel packet is made only from a published mobility catalog entry (Rule 11.13).",
      correlationId: ctx.correlationId,
      context: { entity: "catalog_entry", id: catalogEntryId },
    });
  }
  return entry;
}

async function readOrganization(ctx: RequestContext): Promise<Organization> {
  const organization = await data.organizations.get(ctx, ctx.organizationId);
  if (organization === null) {
    throw new DataIntegrityError({
      userMessage: "Your organization could not be read. Nothing was made.",
      correlationId: ctx.correlationId,
    });
  }
  return organization;
}

/**
 * The federal versions in force on the day — the packet covers United States
 * federal rules only (Rule 11.13), so the national jurisdiction is read, not
 * the site's.
 */
async function federalRules(
  ctx: RequestContext,
  asOf: string,
): Promise<{
  readonly airTravel: ResolvedRule | null;
  readonly ddrPackaging: ResolvedRule | null;
}> {
  const federal = await data.jurisdictions.list(ctx, {
    level: "federal",
    limit: 5,
  });
  for (const jurisdiction of federal.items) {
    const resolution = await data.ruleVersions.resolve(ctx, {
      ruleKeys: [AIR_TRAVEL_RULE_KEY, DDR_PACKAGING_RULE_KEY],
      jurisdictionId: jurisdiction.id,
      asOf,
    });
    const rules = resolution.ok
      ? resolution.resolved.rules
      : resolution.partial.rules;
    const airTravel = rules[AIR_TRAVEL_RULE_KEY] ?? null;
    if (airTravel !== null) {
      return {
        airTravel,
        ddrPackaging: rules[DDR_PACKAGING_RULE_KEY] ?? null,
      };
    }
  }
  return { airTravel: null, ddrPackaging: null };
}

/**
 * The recall check on the entry's maker and model (Rules 10.11, 10.12,
 * 11.17). A source that doesn't answer is `failed`, never "no match"
 * (Rule 10.17).
 */
async function checkEntryRecalls(
  ctx: RequestContext,
  entry: CatalogEntry,
): Promise<AirTravelRecallCheck> {
  const identities = recallIdentities({
    hasConfirmedCatalogEntry: true,
    manufacturerName: entry.manufacturerName,
    brandName: entry.brandName,
    modelName: entry.modelName,
    partNumber: entry.partNumber,
    provenanceSourceType: "unknown_provenance",
    sourceDeviceMake: null,
    sourceDeviceModel: null,
    sourceDeviceModelYear: null,
  });
  if (identities.length === 0) return { kind: "nothing_to_match" };
  const configuration =
    await data.platformConfiguration.readRecallMatchConfiguration(ctx);
  const runs = await askSources(identities, configuration, ctx.correlationId);
  const failed = runs.find((run) => run.outcome === "failed");
  if (failed !== undefined) {
    return { kind: "failed", reason: failed.checkErrorCode ?? "failed" };
  }
  const seen = new Set<string>();
  const recalls = runs
    .flatMap((run) => run.candidates)
    .filter((candidate) => {
      if (seen.has(candidate.hit.recallNumber)) return false;
      seen.add(candidate.hit.recallNumber);
      return true;
    })
    .map((candidate) => ({
      recallNumber: candidate.hit.recallNumber,
      title: candidate.hit.title ?? candidate.hit.recallNumber,
      url: candidate.hit.url,
    }));
  return recalls.length === 0
    ? { kind: "no_match" }
    : { kind: "possible_match", recalls };
}

async function packetInputs(
  ctx: RequestContext,
  catalogEntryId: Uuid,
  choices: PacketChoices,
  at: IsoTimestamp,
  recallCheck?: AirTravelRecallCheck,
): Promise<AirTravelPacketInputs> {
  const [entry, organization] = await Promise.all([
    readEntry(ctx, catalogEntryId),
    readOrganization(ctx),
  ]);
  const asOf = civilDateInZone(at, organization.timeZone);
  const [rules, check, names] = await Promise.all([
    federalRules(ctx, asOf),
    recallCheck === undefined
      ? checkEntryRecalls(ctx, entry)
      : Promise.resolve(recallCheck),
    resolveUserNames(ctx, [ctx.userId]),
  ]);
  const ddr =
    rules.ddrPackaging === null
      ? null
      : readDdrPackagingRule(rules.ddrPackaging);
  return {
    entry: airTravelEntry(entry),
    answers: choices.answers,
    device: choices.device,
    recallCheck: check,
    rule: rules.airTravel,
    airProhibitionCitation: ddr?.air.citation ?? null,
    organization: {
      id: organization.id,
      name: organization.name,
      timeZone: organization.timeZone,
    },
    madeAt: at,
    madeBy: { userId: ctx.userId, name: names.get(ctx.userId) ?? ctx.userId },
  };
}

const NO_ANSWERS: PacketChoices = {
  answers: {
    damageFindings: [],
    recalledOrReturning: null,
    deviceProtectsBattery: null,
    installedCount: null,
    spareCount: null,
    markedNonSpillable: null,
    possibleRecall: null,
  },
  device: {
    makerAndModel: null,
    totalWeight: null,
    size: null,
    partsComeOff: null,
    disconnectPower: null,
    freewheel: null,
  },
};

/** What the sheet opens on: the recall check and the questions this entry asks. */
export async function readPacketSheet(
  ctx: RequestContext,
  catalogEntryId: Uuid,
  at: IsoTimestamp,
): Promise<PacketSheetRead> {
  const inputs = await packetInputs(ctx, catalogEntryId, NO_ANSWERS, at);
  const evaluation = evaluateAirTravelPacket(inputs);
  return {
    recallCheck: inputs.recallCheck,
    asked: evaluation.asked,
    ruleInForce: inputs.rule !== null,
  };
}

/**
 * The outcome, the energy calculation and what stops it — before **Issue
 * packet** (UX §3.16). A stop is a refused attempt, recorded once per
 * preview as `denial.recorded` (Rules 11.17, 12.6).
 */
export async function previewPacketFor(
  ctx: RequestContext,
  catalogEntryId: Uuid,
  choices: PacketChoices,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<PacketPreview> {
  const inputs = await packetInputs(ctx, catalogEntryId, choices, at);
  const evaluation = evaluateAirTravelPacket(inputs);
  const mayIssue = packetMayIssue(evaluation);
  if (evaluation.unanswered.length === 0 && evaluation.stops.length > 0) {
    await data.airTravelPackets.recordRefusal(ctx, {
      catalogEntryId,
      stops: evaluation.stops.map((stop) => ({
        code: stop.code,
        words: stop.words,
      })),
      at,
      attribution,
    });
  }
  return {
    outcome: evaluation.outcome,
    outcomeLabel: AIR_TRAVEL_OUTCOME_LABELS[evaluation.outcome],
    energy: packetEnergyLines(evaluation),
    stops: evaluation.stops,
    unanswered: evaluation.unanswered,
    mayIssue,
  };
}

/** **Issue packet** — one deliberate act, no draft (Rule 11.18). */
export async function issuePacketFor(
  ctx: RequestContext,
  catalogEntryId: Uuid,
  choices: PacketChoices,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
): Promise<IssuedAirTravelPacket> {
  const inputs = await packetInputs(ctx, catalogEntryId, choices, at);
  const build = buildAirTravelPacketContent(inputs);
  if (!build.ok) {
    if (build.stops.length > 0) {
      await data.airTravelPackets.recordRefusal(ctx, {
        catalogEntryId,
        stops: build.stops.map((stop) => ({
          code: stop.code,
          words: stop.words,
        })),
        at,
        attribution,
      });
    }
    throw new ValidationError({
      userMessage:
        build.stops.length > 0
          ? `No packet was made. ${build.stops.map((stop) => stop.words).join(" ")}`
          : "Answer every question before the packet is made (Rule 11.14).",
      correlationId: ctx.correlationId,
      context: { rule: "11.17" },
    });
  }
  return data.airTravelPackets.issue(ctx, {
    catalogEntryId,
    packet: build.outcome,
    compose: composeAirTravelPacket({
      content: build.outcome,
      timeZone: inputs.organization.timeZone,
    }),
    at,
    attribution,
  });
}

export interface EntryPacketRow {
  readonly documentRenderId: Uuid;
  readonly madeAt: IsoTimestamp;
  readonly outcomeLabel: string;
  readonly madeBy: string;
  /** T-39 as stored. */
  readonly status: string;
}

/** This organization's packets for the entry (UX §3.16) — never another's. */
export async function readEntryPackets(
  ctx: RequestContext,
  catalogEntryId: Uuid,
): Promise<readonly EntryPacketRow[]> {
  const renders = await data.documentRenders.list(ctx, {
    documentType: "air_travel_packet",
    catalogEntryId,
    limit: 100,
  });
  const names = await resolveUserNames(
    ctx,
    renders.items.map((render) => render.renderedBy),
  );
  return renders.items.map((render) => {
    const outcome = render.inputSnapshot.outcome;
    const label =
      typeof outcome === "object" && outcome !== null && !Array.isArray(outcome)
        ? (outcome as { readonly [key: string]: unknown }).label
        : undefined;
    const value = typeof label === "string" ? label : "Air travel packet";
    return {
      documentRenderId: render.id,
      madeAt: render.renderedAt,
      outcomeLabel: value,
      madeBy: names.get(render.renderedBy) ?? render.renderedBy,
      status: render.status,
    };
  });
}
