import type {
  IntegrationContext,
  ReadingReceipt,
  RequestContext,
  TesterReading,
  TesterReadingRepository,
} from "@/data/contracts";
import type { StorageWriteAttribution } from "@/data/contracts/storage";
import { mayFetchTesterReading } from "@/domain/access/health-tester-actions";
import {
  decideReading,
  isTesterReading,
  READING_REFUSAL_REASONS,
  readStoredReading,
  storedReading,
  TESTER_READING_METHOD,
  type AcceptedReading,
  type ReadingOnFile,
} from "@/domain/health-tester";
import { PermissionError } from "@/lib/errors";
import type { IsoTimestamp, JsonObject, Uuid } from "@/types/common";
import type { DamageAssessment } from "@/types/condition";
import type { HealthTesterRegistration } from "@/types/health-tester";

import {
  writeIntegrationAudit,
  writeTriggerAudit,
  type TriggerAuditBody,
} from "./audit-row";
import { nextId } from "./ids";
import { mockStore } from "./store";
import { always, byNewest, eq } from "./table";

/**
 * Tester readings in the mock — `TECHNICAL_SPEC.md` §12.4; Rules 11.21–11.26.
 *
 * The adapter gathers the rows, `decideReading` decides, and this writes what
 * it said. A reading's row and its audit row land together or not at all.
 */

type Receiver =
  | { readonly kind: "integration"; readonly context: IntegrationContext }
  | {
      readonly kind: "person";
      readonly ctx: RequestContext;
      readonly batteryRecordId: Uuid;
      readonly attribution: StorageWriteAttribution;
    };

/** The organization a registration names, for a write no person makes. */
function integrationScope(
  organizationId: Uuid,
  correlationId: string,
): RequestContext {
  return {
    userId: "00000000-0000-0000-0000-000000000000",
    organizationId,
    role: "auditor",
    isPlatformAdmin: false,
    correlationId,
  };
}

/** A reading's row, or null for a person's assessment and for a row that can't be read. */
function readingOf(row: DamageAssessment): TesterReading | null {
  if (!isTesterReading(row)) return null;
  const stored = readStoredReading(row.instrumentReading);
  if (
    stored === null ||
    row.instrumentModel === null ||
    row.instrumentSerial === null ||
    row.instrumentReadAt === null
  ) {
    return null;
  }
  return {
    id: row.id,
    batteryRecordId: row.batteryRecordId,
    makerName: stored.makerName,
    instrumentModel: row.instrumentModel,
    instrumentSerial: row.instrumentSerial,
    readAt: row.instrumentReadAt,
    receivedAt: row.createdAt,
    measurements: stored.measurements,
  };
}

function onFileOf(row: DamageAssessment): readonly ReadingOnFile[] {
  const reading = readingOf(row);
  const stored = readStoredReading(row.instrumentReading);
  if (reading === null || stored === null || row.instrumentVendor === null) {
    return [];
  }
  return [
    {
      id: row.id,
      organizationId: row.organizationId,
      batteryRecordId: row.batteryRecordId,
      vendorCode: row.instrumentVendor,
      instrumentModel: reading.instrumentModel,
      instrumentSerial: reading.instrumentSerial,
      deviceIdentifier: stored.deviceIdentifier,
      readAt: reading.readAt,
      measurements: reading.measurements,
    },
  ];
}

/** Rule 11.21 — a reading's row: measured, nobody's assessment, and no finding. */
function rowOf(
  reading: AcceptedReading,
  registration: HealthTesterRegistration,
  batteryRecordId: Uuid,
  receivedAt: IsoTimestamp,
): DamageAssessment {
  return {
    id: nextId(),
    organizationId: registration.organizationId,
    batteryRecordId,
    intakePhotoId: null,
    assessmentMethod: TESTER_READING_METHOD,
    status: "not_assessed",
    findingTypes: [],
    findingDetail: null,
    assessedCondition: "not_assessed",
    // This row prohibits nothing and permits nothing (Rule 11.22). The
    // battery's own prohibition is on the battery.
    isAirTransportProhibited: false,
    governingRuleVersionId: null,
    evaluationTrace: null,
    modelProvider: null,
    modelIdentifier: null,
    modelConfidence: null,
    instrumentVendor: reading.vendorCode,
    instrumentModel: reading.instrumentModel,
    // As registered, so the key is spelled one way however a tester sends it.
    instrumentSerial: registration.instrumentSerial,
    instrumentReadAt: reading.readAt,
    instrumentReading: storedReading(reading, registration.makerName),
    assessedAt: reading.readAt,
    assessedBy: null,
    confirmedBy: null,
    confirmedAt: null,
    clearingPhotoIntakePhotoId: null,
    supersedesDamageAssessmentId: null,
    createdAt: receivedAt,
  };
}

/** What the audit log says about a reading. **T-77 measurements only** (Rule 11.25). */
function readingSnapshot(
  reading: AcceptedReading,
  registration: HealthTesterRegistration,
): JsonObject {
  return {
    instrumentMaker: registration.makerName,
    instrumentModel: reading.instrumentModel,
    instrumentSerial: registration.instrumentSerial,
    instrumentReadAt: reading.readAt,
    deviceIdentifier: reading.deviceIdentifier,
    measurements: { ...reading.measurements },
  };
}

function writeAudit(
  receiver: Receiver,
  organizationId: Uuid,
  at: IsoTimestamp,
  body: TriggerAuditBody,
): Promise<void> {
  return receiver.kind === "person"
    ? writeTriggerAudit(receiver.ctx, at, receiver.attribution, body)
    : writeIntegrationAudit(
        integrationScope(organizationId, receiver.context.correlationId),
        at,
        receiver.context.integration,
        body,
      );
}

const newestFirst = (a: DamageAssessment, b: DamageAssessment): number =>
  byNewest(a.instrumentReadAt ?? "", b.instrumentReadAt ?? "") ||
  byNewest(a.createdAt, b.createdAt);

/** Each battery's newest reading, by row id. */
function newestReadingIds(): ReadonlySet<Uuid> {
  const newest = new Map<Uuid, Uuid>();
  const rows = [...mockStore().damageAssessments.all()].sort(newestFirst);
  for (const row of rows) {
    if (readingOf(row) !== null && !newest.has(row.batteryRecordId)) {
      newest.set(row.batteryRecordId, row.id);
    }
  }
  return new Set(newest.values());
}

async function atomically<T>(write: () => Promise<T>): Promise<T> {
  const s = mockStore();
  const savedAssessments = [...s.damageAssessments.all()];
  const savedAudit = [...s.auditEvents.all()];
  try {
    return await write();
  } catch (cause) {
    s.damageAssessments.replaceAll(savedAssessments);
    s.auditEvents.replaceAll(savedAudit);
    throw cause;
  }
}

/**
 * One receive at a time. In Postgres the unique index on maker, serial number
 * and read time is what stops two deliveries of one reading both landing
 * (`ERD.md` §8.1); here it is this queue.
 */
let previous: Promise<unknown> = Promise.resolve();

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = previous.then(work, work);
  previous = next.catch(() => undefined);
  return next;
}

async function receive(
  receiver: Receiver,
  reading: AcceptedReading,
  receivedAt: IsoTimestamp,
): Promise<ReadingReceipt> {
  const s = mockStore();
  const decision = decideReading({
    reading,
    registrations: s.healthTesters.all(),
    batteries: s.batteryRecords.all(),
    onFile: s.damageAssessments.all().flatMap(onFileOf),
    ...(receiver.kind === "person"
      ? {
          askedFor: {
            organizationId: receiver.ctx.organizationId,
            batteryRecordId: receiver.batteryRecordId,
          },
        }
      : {}),
  });

  if (decision.kind === "not_registered") {
    // A push names no organization, so there is no log to write it in. A fetch
    // has a person and a battery. Nothing about the tester goes in the row: it
    // may be another organization's (Rule 11.23).
    if (receiver.kind === "person") {
      await writeAudit(receiver, receiver.ctx.organizationId, receivedAt, {
        eventType: "damage_assessment.reading_refused",
        entityTable: "battery_record",
        entityId: receiver.batteryRecordId,
        beforeState: null,
        afterState: null,
        reason: "The tester isn't registered to this organization.",
      });
    }
    return { kind: "not_registered" };
  }

  const { registration } = decision;
  if (decision.kind === "already_recorded") {
    return {
      kind: "already_recorded",
      damageAssessmentId: decision.onFile.id,
    };
  }
  if (decision.kind === "refused") {
    await writeAudit(receiver, registration.organizationId, receivedAt, {
      eventType: "damage_assessment.reading_refused",
      ...(receiver.kind === "person"
        ? { entityTable: "battery_record", entityId: receiver.batteryRecordId }
        : { entityTable: "health_tester", entityId: registration.id }),
      beforeState: null,
      afterState: readingSnapshot(reading, registration),
      reason: READING_REFUSAL_REASONS[decision.reason],
    });
    return { kind: "refused", reason: decision.reason };
  }

  const { battery } = decision;
  return atomically(async () => {
    const row = await s.damageAssessments.insertAsDefiner(
      receiver.kind === "person"
        ? receiver.ctx
        : integrationScope(
            registration.organizationId,
            receiver.context.correlationId,
          ),
      rowOf(reading, registration, battery.id, receivedAt),
    );
    await writeAudit(receiver, registration.organizationId, receivedAt, {
      eventType: "damage_assessment.reading_recorded",
      entityTable: "damage_assessment",
      entityId: row.id,
      beforeState: null,
      afterState: {
        batteryRecordId: battery.id,
        recordNumber: battery.recordNumber,
        ...readingSnapshot(reading, registration),
      },
    });
    return { kind: "recorded", damageAssessmentId: row.id };
  });
}

export const mockTesterReadings: TesterReadingRepository = {
  async hasRegisteredTester(ctx) {
    const page = await mockStore().healthTesters.list(
      ctx,
      { limit: 1 },
      always,
    );
    return page.total > 0;
  },

  async list(ctx, query) {
    const newest =
      query.isNewestForBattery === true ? newestReadingIds() : null;
    const page = await mockStore().damageAssessments.list(
      ctx,
      query,
      (row) =>
        readingOf(row) !== null &&
        eq(query.batteryRecordId, row.batteryRecordId) &&
        (newest === null || newest.has(row.id)),
      newestFirst,
    );
    return {
      ...page,
      items: page.items.flatMap((row) => readingOf(row) ?? []),
    };
  },

  receivePush(context, reading, receivedAt) {
    return inTurn(() =>
      receive({ kind: "integration", context }, reading, receivedAt),
    );
  },

  async receiveFetch(ctx, input) {
    if (!mayFetchTesterReading(ctx.role)) {
      throw new PermissionError({
        userMessage: "Your role cannot get a tester reading.",
        correlationId: ctx.correlationId,
        context: { attempted: "receiveFetch", role: ctx.role },
      });
    }
    // Another organization's battery reads as not found (Rule 1.2).
    await mockStore().batteryRecords.getOrThrow(ctx, input.batteryRecordId);
    return inTurn(() =>
      receive(
        {
          kind: "person",
          ctx,
          batteryRecordId: input.batteryRecordId,
          attribution: input.attribution,
        },
        input.reading,
        input.receivedAt,
      ),
    );
  },
};
