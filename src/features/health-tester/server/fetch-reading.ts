import "server-only";

import { data } from "@/data";
import type { RequestContext } from "@/data/contracts";
import type { StorageWriteAttribution } from "@/data/contracts/storage";
import {
  acceptReading,
  isHeldBattery,
  type HealthTesterReading,
} from "@/domain/health-tester";
import {
  userEvent,
  writeAuditEvent,
} from "@/features/battery-record/server/audit";
import { ConflictError, IntegrationError, NotFoundError } from "@/lib/errors";
import {
  healthTester,
  isHealthTesterError,
  type HealthTesterAdapter,
} from "@/lib/health-tester";
import type { BatteryRecord } from "@/types/battery-record";
import type { IsoTimestamp, Uuid } from "@/types/common";

import {
  NO_TESTER,
  NOT_HELD,
  REFUSAL_WORDS,
  TESTER_NOT_REGISTERED,
  TESTER_UNAVAILABLE,
  TESTER_UNREADABLE,
} from "../copy";

/**
 * **Get reading** — `TECHNICAL_SPEC.md` §12.4; Rules 11.23–11.26.
 *
 * Asks the connected tester for this battery's reading, by its serial number
 * and then by its record number, and hands the answer to the same checks a push
 * goes through. A tester with nothing to give stores nothing.
 */

export type FetchOutcome = "recorded" | "already_recorded" | "no_reading";

/**
 * The tester's reading for the first identifier it knows, or null.
 *
 * `HealthTesterReading.deviceIdentifier` is the tester's word for what it read,
 * so the match is still the domain's to make.
 */
async function ask(
  tester: HealthTesterAdapter,
  record: BatteryRecord,
  ctx: RequestContext,
): Promise<HealthTesterReading | null> {
  const identifiers = [record.serialNumber, record.recordNumber].filter(
    (value): value is string => value !== null && value.trim() !== "",
  );
  for (const identifier of identifiers) {
    try {
      return await tester.fetchReading(identifier);
    } catch (cause) {
      if (isHealthTesterError(cause) && cause.code === "no_reading") continue;
      const unreadable =
        isHealthTesterError(cause) && cause.code === "malformed";
      if (unreadable) await auditUnreadable(ctx, record.id);
      throw new IntegrationError({
        userMessage: unreadable ? TESTER_UNREADABLE : TESTER_UNAVAILABLE,
        correlationId: ctx.correlationId,
        context: {
          reason: isHealthTesterError(cause) ? cause.code : "unexpected_error",
        },
        cause,
      });
    }
  }
  return null;
}

/** A refusal with a known organization is always in its audit log. */
async function auditUnreadable(
  ctx: RequestContext,
  batteryRecordId: Uuid,
): Promise<void> {
  await writeAuditEvent(
    ctx,
    userEvent(ctx, {
      eventType: "damage_assessment.reading_refused",
      entityTable: "battery_record",
      entityId: batteryRecordId,
      occurredAt: new Date().toISOString(),
      reason: "The tester's answer couldn't be read as a reading.",
    }),
  );
}

export async function fetchTesterReadingFor(
  ctx: RequestContext,
  batteryRecordId: Uuid,
  attribution: StorageWriteAttribution,
): Promise<{ readonly outcome: FetchOutcome }> {
  const record = await data.batteryRecords.get(ctx, batteryRecordId);
  if (record === null) {
    throw new NotFoundError({
      userMessage: "This battery record could not be found.",
      correlationId: ctx.correlationId,
      context: { entity: "battery_record", id: batteryRecordId },
    });
  }
  const refuse = (userMessage: string, reason: string): never => {
    throw new ConflictError({
      userMessage,
      correlationId: ctx.correlationId,
      context: { reason },
    });
  };
  const tester = healthTester();
  if (
    tester === null ||
    !(await data.testerReadings.hasRegisteredTester(ctx))
  ) {
    return refuse(NO_TESTER, "no_tester");
  }
  if (!isHeldBattery(record)) return refuse(NOT_HELD, "not_held");

  const answer = await ask(tester, record, ctx);
  if (answer === null) return { outcome: "no_reading" };

  const receivedAt: IsoTimestamp = new Date().toISOString();
  const accepted = acceptReading(answer, receivedAt);
  if (!accepted.ok) {
    await auditUnreadable(ctx, record.id);
    throw new IntegrationError({
      userMessage: TESTER_UNREADABLE,
      correlationId: ctx.correlationId,
      context: { reason: accepted.reason },
    });
  }

  const receipt = await data.testerReadings.receiveFetch(ctx, {
    batteryRecordId: record.id,
    reading: accepted.reading,
    receivedAt,
    attribution,
  });
  switch (receipt.kind) {
    case "recorded":
    case "already_recorded":
      return { outcome: receipt.kind };
    case "not_registered":
      return refuse(TESTER_NOT_REGISTERED, "tester_not_registered");
    case "refused":
      return refuse(REFUSAL_WORDS[receipt.reason], receipt.reason);
  }
}
