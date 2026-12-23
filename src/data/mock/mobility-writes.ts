import type { RequestContext } from "@/data/contracts/context";
import type {
  AirTravelPacketRefusal,
  AirTravelPacketIssue,
  AirTravelPacketRepository,
  IssuedAirTravelPacket,
  IssuedSwapRecord,
  SwapRecordIssue,
  SwapRecordRepository,
} from "@/data/contracts/mobility";
import {
  mayTakeMobilityAction,
  rolesForMobilityAction,
  type MobilityAction,
} from "@/domain/access/mobility-actions";
import { ROLE_LABELS } from "@/domain/taxonomy/role";
import type { DocumentRender } from "@/types/documents";
import {
  ConflictError,
  NotFoundError,
  PermissionError,
  ValidationError,
} from "@/lib/errors";

import { writeTriggerAudit as audit } from "./audit-row";
import { renderingAtomically, writeRender } from "./document-writes";
import { assertPolicy } from "./policy";
import { mockStore } from "./store";

/**
 * The mobility documents' writes — `TECHNICAL_SPEC.md` §8.2, §8.7; Rules
 * 11.10, 11.13–11.20.
 *
 * Each issue is **one operation** through {@link writeRender}, the one door:
 * mint, compose, re-hash, store, append, audit — and on a failure, nothing is
 * left behind but the `document.render_failed` row. The adapter holds the
 * finer line the action map holds (P1, P4, P6 — Rule 11.20) because the
 * `document_render` writer sets are wider than this act.
 */

const store = () => mockStore();

function refuseRole(
  ctx: RequestContext,
  action: MobilityAction,
  what: string,
): void {
  if (ctx.isPlatformAdmin || mayTakeMobilityAction(ctx.role, action)) return;
  const names = rolesForMobilityAction(action).map((role) => ROLE_LABELS[role]);
  throw new PermissionError({
    userMessage: `Your role can't ${what} (Rule 11.20). ${names.join(", ")} can.`,
    correlationId: ctx.correlationId,
    context: { rule: "11.20", role: ctx.role },
  });
}

// --- swap records ------------------------------------------------------------------------------

async function issueSwapRecord(
  ctx: RequestContext,
  input: SwapRecordIssue,
): Promise<IssuedSwapRecord> {
  refuseRole(ctx, "issue_swap_record", "issue a swap record");
  assertPolicy(ctx, "document_render", "insert");
  const s = store();
  const record = await s.batteryRecords.get(ctx, input.batteryRecordId);
  if (record === null) {
    throw new NotFoundError({
      userMessage: "This record could not be found.",
      correlationId: ctx.correlationId,
      context: { entity: "battery_record", id: input.batteryRecordId },
    });
  }
  if (record.status === "voided") {
    throw new ConflictError({
      userMessage:
        "This record is voided. It is kept for the trail, and no swap record is issued for it.",
      correlationId: ctx.correlationId,
      context: { rule: "11.10" },
    });
  }
  const content = input.record.result;
  if (content.record.id !== record.id) {
    throw new ConflictError({
      userMessage:
        "The swap record was prepared for another record. Nothing was issued — try again.",
      correlationId: ctx.correlationId,
      context: { rule: "11.10" },
    });
  }

  const previous = s.documentRenders
    .all()
    .filter(
      (render) =>
        render.organizationId === ctx.organizationId &&
        render.documentType === "swap_record" &&
        render.batteryRecordId === record.id &&
        render.status === "issued",
    )
    .sort((a, b) => b.renderedAt.localeCompare(a.renderedAt))[0];

  return renderingAtomically(
    ctx,
    input.at,
    input.attribution,
    {
      documentType: "swap_record",
      subject: { entityTable: "battery_record", entityId: record.id },
      inputs: {
        batteryRecordId: record.id,
        workVehicleAnswer: content.workVehicle.answer,
      },
    },
    async () => {
      const render = await writeRender(ctx, {
        compose: input.compose,
        status: "issued",
        at: input.at,
        documentType: "swap_record",
        subject: { batteryRecordId: record.id },
        supersedesDocumentRenderId: previous?.id ?? null,
      });

      let supersededDocumentRenderId: string | null = null;
      if (previous !== undefined) {
        // Rule 5.15 — the old render is kept, readable and marked; the new
        // one points at it. A later change to the record never alters it.
        await s.documentRenders.updateAsDefiner(ctx, previous.id, {
          status: "superseded",
          supersededAt: input.at,
        });
        supersededDocumentRenderId = previous.id;
        await audit(ctx, input.at, input.attribution, {
          eventType: "document_render.superseded",
          entityTable: "document_render",
          entityId: previous.id,
          beforeState: { status: previous.status },
          afterState: {
            status: "superseded",
            supersededByDocumentRenderId: render.id,
            batteryRecordId: record.id,
          },
          changedFields: ["status", "supersededAt"],
        });
      }

      await audit(ctx, input.at, input.attribution, {
        eventType: "document_render.issued",
        entityTable: "document_render",
        entityId: render.id,
        beforeState: null,
        afterState: {
          documentType: "swap_record",
          batteryRecordId: record.id,
          recordNumber: record.recordNumber,
          workVehicleAnswer: content.workVehicle.answer,
          contentHash: render.contentHash,
          verificationCode: render.verificationCode,
          supersedesDocumentRenderId: render.supersedesDocumentRenderId,
        },
        governingRuleVersionId:
          render.ruleVersionsApplied[0]?.ruleVersionId ?? null,
        ruleVersionsApplied: render.ruleVersionsApplied,
      });

      return { documentRender: render, supersededDocumentRenderId };
    },
  );
}

export const mockSwapRecords: SwapRecordRepository = {
  issue: issueSwapRecord,
};

// --- air travel packets ------------------------------------------------------------------------

const ISSUABLE_OUTCOMES: readonly string[] = [
  "travels_installed",
  "remove_carry_on",
  "remove_pack",
];

async function packetEntry(ctx: RequestContext, catalogEntryId: string) {
  const entry = store()
    .catalogEntries.all()
    .find(
      (row) =>
        row.id === catalogEntryId &&
        (row.organizationId === null ||
          row.organizationId === ctx.organizationId),
    );
  if (entry === undefined) {
    throw new NotFoundError({
      userMessage: "No catalog entry was found.",
      correlationId: ctx.correlationId,
      context: { entity: "catalog_entry", id: catalogEntryId },
    });
  }
  return entry;
}

async function issueAirTravelPacket(
  ctx: RequestContext,
  input: AirTravelPacketIssue,
): Promise<IssuedAirTravelPacket> {
  refuseRole(ctx, "make_air_travel_packet", "make an air travel packet");
  assertPolicy(ctx, "document_render", "insert");
  const entry = await packetEntry(ctx, input.catalogEntryId);
  if (
    entry.status !== "published" ||
    entry.applicationClass !== "small_mobility"
  ) {
    throw new ValidationError({
      userMessage:
        "An air travel packet is made only from a published mobility catalog entry (Rule 11.13).",
      correlationId: ctx.correlationId,
      context: { rule: "11.13" },
    });
  }
  const content = input.packet.result;
  if (content.catalogEntryId !== entry.id) {
    throw new ConflictError({
      userMessage:
        "The packet was prepared for another catalog entry. Nothing was issued — try again.",
      correlationId: ctx.correlationId,
      context: { rule: "11.13" },
    });
  }
  if (!ISSUABLE_OUTCOMES.includes(content.outcome.value)) {
    throw new ValidationError({
      userMessage:
        "This packet's outcome issues no packet (Rule 11.17). Nothing was issued.",
      correlationId: ctx.correlationId,
      context: { rule: "11.17", outcome: content.outcome.value },
    });
  }

  return renderingAtomically(
    ctx,
    input.at,
    input.attribution,
    {
      documentType: "air_travel_packet",
      subject: { entityTable: "catalog_entry", entityId: entry.id },
      inputs: { catalogEntryId: entry.id, outcome: content.outcome.value },
    },
    async () => {
      const render: DocumentRender = await writeRender(ctx, {
        compose: input.compose,
        status: "issued",
        at: input.at,
        documentType: "air_travel_packet",
        subject: { catalogEntryId: entry.id },
        supersedesDocumentRenderId: null,
      });
      // Rule 11.19 — the row names the entry and the outcome, never a
      // traveller: no input ever carried one.
      await audit(ctx, input.at, input.attribution, {
        eventType: "document_render.issued",
        entityTable: "document_render",
        entityId: render.id,
        beforeState: null,
        afterState: {
          documentType: "air_travel_packet",
          catalogEntryId: entry.id,
          outcome: content.outcome.value,
          contentHash: render.contentHash,
          verificationCode: render.verificationCode,
        },
        governingRuleVersionId:
          render.ruleVersionsApplied[0]?.ruleVersionId ?? null,
        ruleVersionsApplied: render.ruleVersionsApplied,
      });
      return { documentRender: render };
    },
  );
}

async function recordPacketRefusal(
  ctx: RequestContext,
  input: AirTravelPacketRefusal,
): Promise<void> {
  const entry = await packetEntry(ctx, input.catalogEntryId);
  await audit(ctx, input.at, input.attribution, {
    eventType: "denial.recorded",
    entityTable: "catalog_entry",
    entityId: entry.id,
    beforeState: null,
    afterState: {
      attempted: "makeAirTravelPacket",
      outcome: "stopped",
      stops: input.stops.map((stop) => stop.code),
    },
    reason: `air_travel_packet_stopped:${input.stops.map((stop) => stop.code).join(",")}`,
  });
}

export const mockAirTravelPackets: AirTravelPacketRepository = {
  issue: issueAirTravelPacket,
  recordRefusal: recordPacketRefusal,
};
