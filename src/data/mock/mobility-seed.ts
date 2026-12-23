import { documentIdentity } from "@/domain/documents/document-identity";
import { verificationCodeOf } from "@/domain/documents/snapshot";
import {
  airTravelEntry,
  buildAirTravelPacketContent,
  buildAirTravelPacketPayload,
  buildSwapRecordContent,
  buildSwapRecordPayload,
  swapRecordDecision,
  swapRecordRecord,
  swapRecordSite,
  AIR_TRAVEL_RULE_KEY,
  WORK_VEHICLE_RULE_KEY,
} from "@/domain/mobility";
import { resolveRules, type ResolvedRule } from "@/domain/rules/resolve";
import { civilDateInZone } from "@/domain/storage/clock-display";
import {
  DDR_PACKAGING_RULE_KEY,
  readDdrPackagingRule,
} from "@/domain/transport/rule-data";
import type { AuditEvent } from "@/types/audit";
import type { DocumentRender } from "@/types/documents";

import { EVIDENCE_SEED } from "./evidence-seed";
import * as FIXTURES from "./fixtures";
import { AUDIT, DOCUMENT_RENDER, ORG } from "./fixtures/ids";
import { ruleVersionCandidate } from "./rule-candidate";

/**
 * Omar's seeded swap record and air travel packet — spec §6; Rules 11.10,
 * 11.18.
 *
 * **Built by the real domain from the fixtures** — the same mapping and the
 * same builders the screens use — so neither can say something the records
 * and the rule data don't. Both are dated after the seeded evidence pack
 * (5 Oct 2026), which lists neither (T-74 is unchanged), and after the
 * work-vehicle rule came into force (3 Sep 2026).
 *
 * Like every seeded render they have **no stored file** — the store is built
 * synchronously and a PDF render is not — so `/documents/[id]` shows each
 * composed from its stored input and says so. Their hashes are fixture
 * values. One audit row each: Omar issues it.
 */

export interface MobilitySeed {
  readonly documentRenders: readonly DocumentRender[];
  readonly auditEvents: readonly AuditEvent[];
}

/** The same keys and versions as the templates; a test holds them together. */
const SWAP_TEMPLATE = { templateKey: "swap_record", templateVersion: "1" };
const PACKET_TEMPLATE = {
  templateKey: "air_travel_packet",
  templateVersion: "2",
};
const RENDERER = { name: "react-pdf", version: "4.x" };
const PRODUCER = `BMMP document engine (${RENDERER.name} ${RENDERER.version})`;

/** The federal version of a rule key in force on a day, from the fixture rows. */
function federal(ruleKey: string, asOf: string): ResolvedRule | null {
  const federalJurisdictions = FIXTURES.jurisdictions.filter(
    (row) => row.level === "federal",
  );
  const ids = new Set(federalJurisdictions.map((row) => row.id));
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
      jurisdictionChain: federalJurisdictions.map((row) => ({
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

function nameOf(userId: string): string {
  const user = FIXTURES.users.find((row) => row.id === userId);
  return user?.fullName ?? user?.email ?? userId;
}

function must<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) {
    throw new Error(`The mobility seed is missing ${what}.`);
  }
  return value;
}

function buildSeed(): MobilitySeed {
  const cascade = must(
    FIXTURES.organizations.find((row) => row.id === ORG.cascade),
    "Cascade",
  );

  // --- the swap record ---------------------------------------------------------------
  const swap = FIXTURES.SEEDED_SWAP_RECORD;
  const record = must(
    FIXTURES.batteryRecords.find((row) => row.id === swap.batteryRecordId),
    "BR-0002",
  );
  const container = must(
    FIXTURES.containers.find((row) => row.id === record.containerId),
    "BR-0002's container",
  );
  const decision = FIXTURES.classificationDecisions.find(
    (row) => row.batteryRecordId === record.id && row.status === "active",
  );
  const entry = FIXTURES.catalogEntries.find(
    (row) => row.id === record.catalogEntryId,
  );
  const site = swapRecordSite(cascade, container);
  const swapDay = civilDateInZone(swap.issuedAt, site.timeZone);
  const swapBuild = buildSwapRecordContent({
    record: swapRecordRecord(record),
    testSummaryRef: entry?.un383SummaryUrl ?? null,
    decision: swapRecordDecision(decision ?? null),
    ruleNames: Object.fromEntries(
      FIXTURES.jurisdictionRules.map((rule) => [rule.id, rule.title]),
    ),
    container: {
      containerCode: container.containerCode,
      accumulationStartedAt: container.accumulationStartedAt,
    },
    organization: { id: cascade.id, name: cascade.name },
    site,
    rules: {
      workVehicle: federal(WORK_VEHICLE_RULE_KEY, swapDay),
      ddrPackaging: federal(DDR_PACKAGING_RULE_KEY, swapDay),
    },
    issuedAt: swap.issuedAt,
    issuedBy: { userId: swap.issuedBy, name: nameOf(swap.issuedBy) },
  });
  if (!swapBuild.ok)
    throw new Error(`The seeded swap record: ${swapBuild.words}`);
  const swapId = DOCUMENT_RENDER.cascadeSwapRecord;
  const swapPayload = buildSwapRecordPayload({
    content: swapBuild.outcome,
    document: documentIdentity({
      documentRenderId: swapId,
      documentType: "swap_record",
      status: "issued",
      templateKey: SWAP_TEMPLATE.templateKey,
      templateVersion: SWAP_TEMPLATE.templateVersion,
      renderedAt: swap.issuedAt,
      timeZone: site.timeZone,
      producer: PRODUCER,
      draftNotice: "",
    }),
  });
  if (!swapPayload.ok) {
    throw new Error(
      `The seeded swap record is missing ${swapPayload.missing.join(", ")}.`,
    );
  }

  // --- the air travel packet ---------------------------------------------------------
  const packet = FIXTURES.SEEDED_AIR_TRAVEL_PACKET;
  const packetEntry = must(
    FIXTURES.catalogEntries.find((row) => row.id === packet.catalogEntryId),
    "LM-26V50-LFP",
  );
  const packetDay = civilDateInZone(packet.madeAt, cascade.timeZone);
  const ddr = federal(DDR_PACKAGING_RULE_KEY, packetDay);
  const ddrRule = ddr === null ? null : readDdrPackagingRule(ddr);
  const packetBuild = buildAirTravelPacketContent({
    entry: airTravelEntry(packetEntry),
    answers: {
      ...packet.answers,
      damageFindings: [...packet.answers.damageFindings],
    },
    device: packet.device,
    recallCheck: { kind: "no_match" },
    rule: federal(AIR_TRAVEL_RULE_KEY, packetDay),
    airProhibitionCitation: ddrRule?.air.citation ?? null,
    organization: {
      id: cascade.id,
      name: cascade.name,
      timeZone: cascade.timeZone,
    },
    madeAt: packet.madeAt,
    madeBy: { userId: packet.madeBy, name: nameOf(packet.madeBy) },
  });
  if (!packetBuild.ok) {
    throw new Error(
      `The seeded packet stopped: ${packetBuild.stops.map((stop) => stop.code).join(", ")}`,
    );
  }
  const packetId = DOCUMENT_RENDER.cascadeAirTravelPacket;
  const packetPayload = buildAirTravelPacketPayload({
    content: packetBuild.outcome,
    document: documentIdentity({
      documentRenderId: packetId,
      documentType: "air_travel_packet",
      status: "issued",
      templateKey: PACKET_TEMPLATE.templateKey,
      templateVersion: PACKET_TEMPLATE.templateVersion,
      renderedAt: packet.madeAt,
      timeZone: cascade.timeZone,
      producer: PRODUCER,
      draftNotice: "",
    }),
  });
  if (!packetPayload.ok) {
    throw new Error(
      `The seeded packet is missing ${packetPayload.missing.join(", ")}.`,
    );
  }

  // --- the rows ----------------------------------------------------------------------
  const swapSnapshotHash =
    "5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b";
  const packetSnapshotHash =
    "6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c";
  const render = (input: {
    readonly id: string;
    readonly documentType: "swap_record" | "air_travel_packet";
    readonly batteryRecordId: string | null;
    readonly catalogEntryId: string | null;
    readonly template: {
      readonly templateKey: string;
      readonly templateVersion: string;
    };
    readonly snapshot: DocumentRender["inputSnapshot"];
    readonly snapshotHash: string;
    readonly contentHash: string;
    readonly ruleVersionsApplied: DocumentRender["ruleVersionsApplied"];
    readonly at: string;
    readonly by: string;
  }): DocumentRender => ({
    id: input.id,
    organizationId: ORG.cascade,
    documentType: input.documentType,
    shipmentId: null,
    containerId: null,
    batteryRecordId: input.batteryRecordId,
    evidencePackId: null,
    obligationDeadlineId: null,
    catalogEntryId: input.catalogEntryId,
    templateKey: input.template.templateKey,
    templateVersion: input.template.templateVersion,
    rendererName: RENDERER.name,
    rendererVersion: RENDERER.version,
    inputSnapshot: input.snapshot,
    inputSnapshotHash: input.snapshotHash,
    verificationCode: verificationCodeOf(input.snapshotHash),
    ruleVersionsApplied: input.ruleVersionsApplied,
    storageObjectPath: `org/${ORG.cascade}/${input.documentType}/${input.id}.pdf`,
    contentHash: input.contentHash,
    byteSize: 24_576,
    pageCount: 2,
    renderedAt: input.at,
    renderedBy: input.by,
    renderDurationMs: 812,
    status: "issued",
    supersedesDocumentRenderId: null,
    supersededAt: null,
    createdAt: input.at,
  });

  const swapRender = render({
    id: swapId,
    documentType: "swap_record",
    batteryRecordId: record.id,
    catalogEntryId: null,
    template: SWAP_TEMPLATE,
    snapshot: swapPayload.outcome.result,
    snapshotHash: swapSnapshotHash,
    contentHash:
      "7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d",
    ruleVersionsApplied: swapPayload.outcome.ruleVersionsApplied,
    at: swap.issuedAt,
    by: swap.issuedBy,
  });
  const packetRender = render({
    id: packetId,
    documentType: "air_travel_packet",
    batteryRecordId: null,
    catalogEntryId: packetEntry.id,
    template: PACKET_TEMPLATE,
    snapshot: packetPayload.outcome.result,
    snapshotHash: packetSnapshotHash,
    contentHash:
      "8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e",
    ruleVersionsApplied: packetPayload.outcome.ruleVersionsApplied,
    at: packet.madeAt,
    by: packet.madeBy,
  });

  const last = Math.max(
    ...EVIDENCE_SEED.auditEvents.map((row) => row.sequenceNo),
  );
  const base = {
    organizationId: ORG.cascade,
    changedFields: null,
    requestId: null,
    ipAddress: null,
    userAgent: null,
    actorUserId: swap.issuedBy,
    actorType: "user",
    actorLabel: null,
    reason: null,
    beforeState: null,
    entityTable: "document_render",
    eventType: "document_render.issued",
  } as const;
  const auditEvents: AuditEvent[] = [
    {
      ...base,
      id: AUDIT.cascadeSwapRecordIssued,
      sequenceNo: last + 1,
      entityId: swapId,
      occurredAt: swap.issuedAt,
      recordedAt: swap.issuedAt,
      afterState: {
        documentType: "swap_record",
        batteryRecordId: record.id,
        recordNumber: record.recordNumber,
        workVehicleAnswer: swapPayload.outcome.result.workVehicle.answer,
        contentHash: swapRender.contentHash,
        verificationCode: swapRender.verificationCode,
        supersedesDocumentRenderId: null,
      },
      governingRuleVersionId:
        swapRender.ruleVersionsApplied[0]?.ruleVersionId ?? null,
      ruleVersionsApplied: swapRender.ruleVersionsApplied,
      correlationId: "corr-swap-record-seed",
      createdAt: swap.issuedAt,
    },
    {
      ...base,
      id: AUDIT.cascadeAirTravelPacketIssued,
      sequenceNo: last + 2,
      actorUserId: packet.madeBy,
      entityId: packetId,
      occurredAt: packet.madeAt,
      recordedAt: packet.madeAt,
      afterState: {
        documentType: "air_travel_packet",
        catalogEntryId: packetEntry.id,
        outcome: packetPayload.outcome.result.outcome.value,
        contentHash: packetRender.contentHash,
        verificationCode: packetRender.verificationCode,
      },
      governingRuleVersionId:
        packetRender.ruleVersionsApplied[0]?.ruleVersionId ?? null,
      ruleVersionsApplied: packetRender.ruleVersionsApplied,
      correlationId: "corr-air-travel-packet-seed",
      createdAt: packet.madeAt,
    },
  ];

  return { documentRenders: [swapRender, packetRender], auditEvents };
}

export const MOBILITY_SEED: MobilitySeed = buildSeed();
