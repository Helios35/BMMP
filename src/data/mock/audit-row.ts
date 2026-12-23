import type { RequestContext } from "@/data/contracts/context";
import type { CreateAuditEvent } from "@/data/contracts/audit";
import type { StorageWriteAttribution } from "@/data/contracts/storage";
import type { AppliedRuleVersion } from "@/domain/rules/outcome";
import type { AuditEventType } from "@/domain/taxonomy/audit-event-type";
import type { IsoTimestamp, JsonObject, Uuid } from "@/types/common";

import { now } from "./factory";
import { nextId } from "./ids";
import { mockStore, type TenantAuditEvent } from "./store";

/**
 * The audit row, built once, so every door that writes one — the
 * policy-checked `append`, the `security definer` `write`, and the storage
 * writes that stand in for Postgres's triggers — allocates a sequence number
 * and a tenant the same way.
 */
export function buildAuditEvent(
  ctx: RequestContext,
  input: CreateAuditEvent,
  id: Uuid,
): TenantAuditEvent {
  return {
    ...input,
    id,
    sequenceNo: mockStore().auditEvents.all().length + 1,
    organizationId: ctx.organizationId,
    createdAt: now(),
  };
}

export interface TriggerAuditBody {
  readonly eventType: AuditEventType;
  readonly entityTable: string;
  readonly entityId: Uuid;
  readonly beforeState: JsonObject | null;
  readonly afterState: JsonObject | null;
  readonly changedFields?: readonly string[] | null;
  readonly governingRuleVersionId?: Uuid | null;
  readonly ruleVersionsApplied?: readonly AppliedRuleVersion[] | null;
  readonly reason?: string | null;
}

/**
 * A person's act, as the Postgres trigger would record it — actor from `ctx`,
 * attribution from the request — written through the `security definer`
 * door, because in Postgres no tenant statement writes `audit_event`. The
 * storage writes and the shipment writes both stand in for triggers, and
 * both write their rows here.
 */
export async function writeTriggerAudit(
  ctx: RequestContext,
  at: IsoTimestamp,
  attribution: StorageWriteAttribution,
  body: TriggerAuditBody,
): Promise<void> {
  const row: CreateAuditEvent = {
    actorUserId: ctx.userId,
    actorType: ctx.isPlatformAdmin ? "platform_admin" : "user",
    actorLabel: null,
    eventType: body.eventType,
    entityTable: body.entityTable,
    entityId: body.entityId,
    occurredAt: at,
    recordedAt: at,
    beforeState: body.beforeState,
    afterState: body.afterState,
    changedFields: body.changedFields ?? null,
    governingRuleVersionId: body.governingRuleVersionId ?? null,
    ruleVersionsApplied: body.ruleVersionsApplied ?? null,
    correlationId: ctx.correlationId,
    requestId: attribution.requestId,
    ipAddress: attribution.ipAddress,
    userAgent: attribution.userAgent,
    reason: body.reason ?? null,
  };
  await mockStore().auditEvents.insertAsDefiner(
    ctx,
    buildAuditEvent(ctx, row, nextId()),
  );
}

/**
 * An automated step's row — T-60 `system`, **no actor user**, the step named
 * in `actorLabel` — for a step a person's act set running, such as the recall
 * check on commit (Rule 12.5: automated steps are recorded as the step that
 * ran, never attributed to a person). The request's attribution is kept, so
 * the step stays tied to the act that ran it.
 */
export async function writeSystemAudit(
  ctx: RequestContext,
  at: IsoTimestamp,
  stepLabel: string,
  attribution: StorageWriteAttribution,
  body: TriggerAuditBody,
): Promise<void> {
  const row: CreateAuditEvent = {
    actorUserId: null,
    actorType: "system",
    actorLabel: stepLabel,
    eventType: body.eventType,
    entityTable: body.entityTable,
    entityId: body.entityId,
    occurredAt: at,
    recordedAt: at,
    beforeState: body.beforeState,
    afterState: body.afterState,
    changedFields: body.changedFields ?? null,
    governingRuleVersionId: body.governingRuleVersionId ?? null,
    ruleVersionsApplied: body.ruleVersionsApplied ?? null,
    correlationId: ctx.correlationId,
    requestId: attribution.requestId,
    ipAddress: attribution.ipAddress,
    userAgent: attribution.userAgent,
    reason: body.reason ?? null,
  };
  await mockStore().auditEvents.insertAsDefiner(
    ctx,
    buildAuditEvent(ctx, row, nextId()),
  );
}

/** A row no person's request made: no user, and no request attribution. */
async function writeUnattendedAudit(
  ctx: RequestContext,
  at: IsoTimestamp,
  actorType: "scheduled_job" | "integration",
  actorLabel: string,
  body: TriggerAuditBody,
): Promise<void> {
  const row: CreateAuditEvent = {
    actorUserId: null,
    actorType,
    actorLabel,
    eventType: body.eventType,
    entityTable: body.entityTable,
    entityId: body.entityId,
    occurredAt: at,
    recordedAt: at,
    beforeState: body.beforeState,
    afterState: body.afterState,
    changedFields: body.changedFields ?? null,
    governingRuleVersionId: body.governingRuleVersionId ?? null,
    ruleVersionsApplied: body.ruleVersionsApplied ?? null,
    correlationId: ctx.correlationId,
    requestId: null,
    ipAddress: null,
    userAgent: null,
    reason: body.reason ?? null,
  };
  await mockStore().auditEvents.insertAsDefiner(
    ctx,
    buildAuditEvent(ctx, row, nextId()),
  );
}

/**
 * A scheduled job's row — T-60 `scheduled_job`, **no actor user**, the job
 * named in `actorLabel` (Rule 12.5: automated steps are recorded as the step
 * that ran, never attributed to a person). Same `security definer` door,
 * same tenant scope from `ctx`.
 */
export async function writeJobAudit(
  ctx: RequestContext,
  at: IsoTimestamp,
  jobLabel: string,
  body: TriggerAuditBody,
): Promise<void> {
  await writeUnattendedAudit(ctx, at, "scheduled_job", jobLabel, body);
}

/**
 * A connected service's row — T-60 `integration`, **no actor user**, the
 * service named in `actorLabel` (Rules 11.21, 12.5). A health tester that
 * sent a reading is the only one. Same `security definer` door, same tenant
 * scope from `ctx`.
 */
export async function writeIntegrationAudit(
  ctx: RequestContext,
  at: IsoTimestamp,
  integrationLabel: string,
  body: TriggerAuditBody,
): Promise<void> {
  await writeUnattendedAudit(ctx, at, "integration", integrationLabel, body);
}
