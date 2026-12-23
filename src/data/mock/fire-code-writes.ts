import type { RequestContext } from "@/data/contracts/context";
import type {
  EvidencePackGrant,
  EvidencePackIssue,
  EvidencePackQuery,
  EvidencePackRepository,
  EvidencePackSource,
  FireCodeAlertsRecorded,
  FireCodeJobPlan,
  FireCodeReadingRepository,
  FireCodeSource,
  IssuedEvidencePack,
  RecordSiteFireProfile,
  SiteFireProfileQuery,
  SiteFireProfileRecorded,
  SiteFireProfileRepository,
} from "@/data/contracts/fire-code";
import type { ScheduledJobContext } from "@/data/contracts/jobs";
import type { Page } from "@/data/contracts/repository";
import type { StorageWriteAttribution } from "@/data/contracts/storage";
import { withoutTesterReadings } from "@/domain/health-tester/reading";
import {
  mayTakeFireCodeAction,
  rolesForFireCodeAction,
  type FireCodeAction,
} from "@/domain/access/fire-code-actions";
import { mayOpenEvidencePack } from "@/domain/access/document-access";
import { canonicalJson } from "@/domain/documents/snapshot";
import type { FireCodeAlertDraft } from "@/domain/fire-code/alerts";
import { validateFireCodeProfileEntry } from "@/domain/fire-code/profile";
import { civilDateInZone } from "@/domain/storage/clock-display";
import { organizationSites, siteKeyOf } from "@/domain/storage/sites";
import { ROLE_LABELS } from "@/domain/taxonomy/role";
import { ConflictError, PermissionError, ValidationError } from "@/lib/errors";
import { sha256HexOfText } from "@/lib/hash/sha256";
import type { IsoTimestamp, JsonObject, Uuid } from "@/types/common";
import type { EvidencePack, SiteFireProfile } from "@/types/evidence";
import type { Alert } from "@/types/storage";

import {
  writeJobAudit,
  writeTriggerAudit,
  type TriggerAuditBody,
} from "./audit-row";
import { renderingAtomically, writeRender } from "./document-writes";
import { now } from "./factory";
import { gatherFireCodeSource, operationalRecords } from "./fire-code-inputs";
import { nextId } from "./ids";
import { mockPlatformConfiguration } from "./platform-configuration";
import { mockStore } from "./store";

/**
 * Fire-code profiles, readings' alerts and evidence packs, read and written
 * — `SiteFireProfileRepository`, `FireCodeReadingRepository`,
 * `EvidencePackRepository`; Rules 9.6–9.14; T-43; D-82.
 *
 * **Nothing here decides a reading or what a pack says.** The domain did;
 * this re-checks what it read is still true and writes it: a profile entry
 * superseding the site's last one, the `storage_volume` alerts a check wants
 * through the trigger's door, a pack issued through `writeRender` — the one
 * door — superseding the pack of the same scope and period in the same
 * operation (Rules 5.12, 5.15, 9.12). Every profile entry and every pack
 * writes an `audit_event`; a denial is the Server Action's, through the guard
 * (Rule 9.14).
 */

const store = () => mockStore();

/** T-44 — `storage_volume` routes to P2, and P6 reads it too (UX §3.4). Routing, not permission. */
const AUDIENCE: readonly string[] = ["facility_manager", "platform_admin"];

function refuse(ctx: RequestContext, action: FireCodeAction): never {
  const who = rolesForFireCodeAction(action)
    .map((role) => ROLE_LABELS[role])
    .join(" or ");
  throw new PermissionError({
    userMessage:
      action === "make_packs"
        ? `Your role cannot make evidence packs. ${who} can.`
        : `Your role cannot record a site's fire-code profile. ${who} can.`,
    correlationId: ctx.correlationId,
    context: { action, role: ctx.role, rule: "9.14" },
  });
}

function guard(ctx: RequestContext, action: FireCodeAction): void {
  if (!ctx.isPlatformAdmin && !mayTakeFireCodeAction(ctx.role, action)) {
    refuse(ctx, action);
  }
}

function invalid(ctx: RequestContext, message: string, field?: string): never {
  throw new ValidationError({
    userMessage: message,
    correlationId: ctx.correlationId,
    ...(field === undefined ? {} : { field }),
    context: { rule: "9.6" },
  });
}

function changed(
  ctx: RequestContext,
  message: string,
  context: JsonObject,
): never {
  throw new ConflictError({
    userMessage: message,
    correlationId: ctx.correlationId,
    context: { rule: "9.12", ...context },
  });
}

function organizationOf(ctx: RequestContext) {
  const organization = store()
    .organizations.all()
    .find((row) => row.id === ctx.organizationId);
  if (organization === undefined) {
    throw new ConflictError({
      userMessage: "This organization is not on file.",
      correlationId: ctx.correlationId,
      context: { organizationId: ctx.organizationId },
    });
  }
  return organization;
}

function tables() {
  const s = store();
  return {
    organizations: s.organizations.all(),
    containers: s.containers.all(),
    batteryRecords: s.batteryRecords.all(),
    siteFireProfiles: s.siteFireProfiles.all(),
    jurisdictions: s.jurisdictions.all(),
    jurisdictionRules: s.jurisdictionRules.all(),
    ruleVersions: s.ruleVersions.all(),
  };
}

function sourceFor(organizationId: Uuid): FireCodeSource {
  return gatherFireCodeSource(tables(), organizationId);
}

// --- site_fire_profile ------------------------------------------------------------------------

function profileSnapshot(row: SiteFireProfile): JsonObject {
  return {
    entryId: row.id,
    siteKey: row.siteKey,
    storageMethod: row.storageMethod,
    permitNumber: row.permitNumber,
    permitIssuedBy: row.permitIssuedBy,
    permitIssuedOn: row.permitIssuedOn,
    permitExpiresOn: row.permitExpiresOn,
    note: row.note,
  };
}

export const mockSiteFireProfiles: SiteFireProfileRepository = {
  async list(ctx, query: SiteFireProfileQuery): Promise<Page<SiteFireProfile>> {
    return store().siteFireProfiles.list(
      ctx,
      query,
      (row) =>
        (query.includeReplaced === true || row.supersededById === null) &&
        (query.siteKey === undefined || row.siteKey === query.siteKey),
      (a, b) =>
        b.recordedAt.localeCompare(a.recordedAt) || a.id.localeCompare(b.id),
    );
  },

  async record(
    ctx,
    input: RecordSiteFireProfile,
  ): Promise<SiteFireProfileRecorded> {
    guard(ctx, "record_profile");
    const validation = validateFireCodeProfileEntry({
      method: input.storageMethod,
      permit: input.permit,
      note: input.note,
    });
    if (!validation.ok) invalid(ctx, validation.message, validation.field);
    const entry = validation.entry;
    // The key is the site derivation's for the address, and the site is one
    // of this organization's — two screens never disagree about a site.
    if (siteKeyOf(input.siteAddress) !== input.siteKey) {
      invalid(
        ctx,
        "That site's address and key don't match. Reload and try again.",
      );
    }
    const organization = organizationOf(ctx);
    const sites = organizationSites(
      organization,
      store()
        .containers.all()
        .filter((row) => row.organizationId === ctx.organizationId),
    );
    if (!sites.some((site) => site.key === input.siteKey)) {
      invalid(ctx, "That isn't one of this organization's sites.");
    }
    const s = store();
    const replaced =
      s.siteFireProfiles
        .all()
        .find(
          (row) =>
            row.organizationId === ctx.organizationId &&
            row.siteKey === input.siteKey &&
            row.supersededById === null,
        ) ?? null;
    const saved = {
      profiles: [...s.siteFireProfiles.all()],
      audit: [...s.auditEvents.all()],
    };
    try {
      const row: SiteFireProfile = {
        id: nextId(),
        organizationId: ctx.organizationId,
        siteAddress: input.siteAddress,
        siteKey: input.siteKey,
        storageMethod: entry.method,
        permitNumber: entry.permit?.number ?? null,
        permitIssuedBy: entry.permit?.issuedBy ?? null,
        permitIssuedOn: entry.permit?.issuedOn ?? null,
        permitExpiresOn: entry.permit?.expiresOn ?? null,
        note: entry.note,
        recordedBy: ctx.userId,
        recordedAt: input.at,
        supersededById: null,
        supersededAt: null,
        createdAt: now(),
        updatedAt: now(),
      };
      const profile = await s.siteFireProfiles.insert(ctx, row);
      let old: SiteFireProfile | null = null;
      if (replaced !== null) {
        // The supersede trigger's one update on the old entry: kept, marked
        // replaced, pointing at the new one (Rule 9.6; TECH §9.5).
        old = await s.siteFireProfiles.updateAsDefiner(ctx, replaced.id, {
          supersededById: profile.id,
          supersededAt: input.at,
          updatedAt: now(),
        });
      }
      await writeTriggerAudit(ctx, input.at, input.attribution, {
        eventType: "site_fire_profile.changed",
        entityTable: "site_fire_profile",
        entityId: profile.id,
        beforeState: replaced === null ? null : profileSnapshot(replaced),
        afterState: {
          ...profileSnapshot(profile),
          replacedEntryId: replaced?.id ?? null,
        },
        changedFields: [
          "storageMethod",
          "permitNumber",
          "permitIssuedBy",
          "permitIssuedOn",
          "permitExpiresOn",
        ],
        reason: entry.note,
      });
      return { profile, replaced: old };
    } catch (cause) {
      s.siteFireProfiles.replaceAll(saved.profiles);
      s.auditEvents.replaceAll(saved.audit);
      throw cause;
    }
  },
};

// --- the readings' alerts ---------------------------------------------------------------------

type Actor =
  | { readonly kind: "person"; readonly attribution: StorageWriteAttribution }
  | { readonly kind: "job"; readonly label: string };

async function audit(
  ctx: RequestContext,
  at: IsoTimestamp,
  actor: Actor,
  body: TriggerAuditBody,
): Promise<void> {
  if (actor.kind === "person") {
    await writeTriggerAudit(ctx, at, actor.attribution, body);
  } else {
    await writeJobAudit(ctx, at, actor.label, body);
  }
}

function openAlertsOn(
  ctx: RequestContext,
  siteKeys: ReadonlySet<string>,
): readonly Alert[] {
  return store()
    .alerts.all()
    .filter(
      (alert) =>
        alert.organizationId === ctx.organizationId &&
        alert.alertType === "storage_volume" &&
        alert.resolvedAt === null &&
        alert.siteIdRef !== null &&
        siteKeys.has(alert.siteIdRef),
    );
}

/** Raise what is wanted and not open; resolve what is open and not wanted (Rule 9.10). */
async function recordAlerts(
  ctx: RequestContext,
  input: {
    readonly siteKeys: readonly string[];
    readonly wanted: readonly FireCodeAlertDraft[];
    readonly at: IsoTimestamp;
  },
  actor: Actor,
): Promise<FireCodeAlertsRecorded> {
  const s = store();
  const saved = {
    alerts: [...s.alerts.all()],
    audit: [...s.auditEvents.all()],
  };
  try {
    const siteKeys = new Set(input.siteKeys);
    const open = openAlertsOn(ctx, siteKeys);
    const openKeys = new Set(open.map((alert) => alert.dedupeKey));
    const wanted = input.wanted.filter((draft) => siteKeys.has(draft.siteKey));
    const wantedKeys = new Set(wanted.map((draft) => draft.dedupeKey));
    let resolved = 0;
    for (const alert of open) {
      if (wantedKeys.has(alert.dedupeKey)) continue;
      const reason =
        "The site's fire-code reading changed, so this alert no longer applies.";
      await s.alerts.updateAsDefiner(ctx, alert.id, {
        resolvedAt: input.at,
        resolutionReason: reason,
        updatedAt: now(),
      });
      await audit(ctx, input.at, actor, {
        eventType: "alert.resolved",
        entityTable: "alert",
        entityId: alert.id,
        beforeState: { resolvedAt: null },
        afterState: { resolvedAt: input.at, alertType: alert.alertType },
        changedFields: ["resolvedAt", "resolutionReason"],
        reason,
      });
      resolved += 1;
    }
    let raised = 0;
    for (const draft of wanted) {
      if (openKeys.has(draft.dedupeKey)) continue;
      await s.alerts.insertAsDefiner(ctx, {
        id: nextId(),
        organizationId: ctx.organizationId,
        alertType: "storage_volume",
        severity: draft.severity,
        title: draft.title,
        body: draft.body,
        storageClockId: null,
        containerId: draft.containerId,
        batteryRecordId: null,
        shipmentId: null,
        intakeSessionId: null,
        recallMatchId: null,
        obligationDeadlineId: null,
        // No site entity exists (`ERD.md` §6.1): the site derivation's key.
        siteIdRef: draft.siteKey,
        audienceRoles: [...AUDIENCE],
        governingRuleVersionId: draft.governingRuleVersionId,
        triggerSnapshot: draft.triggerSnapshot,
        raisedAt: input.at,
        dedupeKey: draft.dedupeKey,
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null,
        resolutionReason: null,
        deliveredChannels: null,
        createdAt: now(),
        updatedAt: now(),
      });
      raised += 1;
    }
    return { raised, resolved };
  } catch (cause) {
    s.alerts.replaceAll(saved.alerts);
    s.auditEvents.replaceAll(saved.audit);
    throw cause;
  }
}

export const mockFireCodeReadings: FireCodeReadingRepository = {
  async source(ctx) {
    // A read like any other: latency, seeded failure and tenant scope apply
    // through the table it is anchored on.
    await store().siteFireProfiles.list(ctx, { limit: 1 }, () => false);
    return sourceFor(ctx.organizationId);
  },

  async recordAlerts(ctx, input) {
    return recordAlerts(ctx, input, {
      kind: "person",
      attribution: input.attribution,
    });
  },
};

// --- evidence_pack ----------------------------------------------------------------------------

/** The reader's own membership here — a P5 reads only a pack naming it (Rule 9.14). */
function readerMembershipId(ctx: RequestContext): Uuid | null {
  return (
    store()
      .memberships.all()
      .find(
        (row) =>
          row.organizationId === ctx.organizationId &&
          row.userId === ctx.userId &&
          row.revokedAt === null,
      )?.id ?? null
  );
}

function mayRead(ctx: RequestContext, pack: EvidencePack): boolean {
  if (ctx.isPlatformAdmin) return true;
  return mayOpenEvidencePack({
    role: ctx.role,
    readerMembershipId: readerMembershipId(ctx),
    preparedForMembershipId: pack.preparedForMembershipId,
  });
}

function grantsAt(
  ctx: RequestContext,
  at: IsoTimestamp,
): readonly EvidencePackGrant[] {
  const users = new Map(
    store()
      .users.all()
      .map((user) => [user.id, user]),
  );
  return store()
    .memberships.all()
    .filter(
      (row) =>
        row.organizationId === ctx.organizationId &&
        row.role === "auditor" &&
        row.revokedAt === null &&
        row.acceptedAt !== null &&
        row.userId !== null &&
        row.grantExpiresAt !== null &&
        row.grantExpiresAt > at,
    )
    .flatMap((row) => {
      const user = row.userId === null ? undefined : users.get(row.userId);
      return user === undefined
        ? []
        : [
            {
              membershipId: row.id,
              userId: user.id,
              name: user.fullName,
              email: user.email,
              grantScope: row.grantScope,
              grantExpiresAt: row.grantExpiresAt,
            },
          ];
    });
}

async function readPackSource(
  ctx: RequestContext,
  at: IsoTimestamp,
): Promise<EvidencePackSource> {
  const s = store();
  const fireCode = sourceFor(ctx.organizationId);
  const mine = <T extends { readonly organizationId: string | null }>(
    rows: readonly T[],
  ): T[] => rows.filter((row) => row.organizationId === ctx.organizationId);
  const shipments = mine(s.shipments.all()).filter(
    (row) => row.shippedAt !== null,
  );
  const shipped = new Set(shipments.map((row) => row.id));
  return {
    fireCode,
    configuration:
      await mockPlatformConfiguration.readFireCodeAlertConfiguration(ctx),
    emergencyConfiguration:
      await mockPlatformConfiguration.readEmergencyContactConfiguration(ctx),
    records: operationalRecords(s.batteryRecords.all(), ctx.organizationId),
    clocks: mine(s.storageClocks.all()),
    alerts: mine(s.alerts.all()).filter(
      (row) => row.alertType === "storage_volume",
    ),
    // Rule 11.22 — no pack reads a tester's reading.
    damageAssessments: withoutTesterReadings(mine(s.damageAssessments.all())),
    recallMatches: mine(s.recallMatches.all()),
    rankings: mine(s.hazardRankings.all()).filter(
      (row) => row.isCurrent && row.scopeType === "container",
    ),
    shipments,
    documents: mine(s.documentRenders.all()).filter(
      (row) =>
        // A draft is never a document (Rule 5.28).
        row.status !== "draft" &&
        (row.documentType === "ddr_packet" ||
          (row.documentType === "shipping_paper" &&
            row.shipmentId !== null &&
            shipped.has(row.shipmentId))),
    ),
    users: s.users.all().map((user) => ({
      id: user.id,
      fullName: user.fullName,
      email: user.email,
    })),
    grants: grantsAt(ctx, at),
    packs: mine(s.evidencePacks.all()).sort((a, b) =>
      b.requestedAt.localeCompare(a.requestedAt),
    ),
  };
}

export const mockEvidencePacks: EvidencePackRepository = {
  async list(ctx, query: EvidencePackQuery): Promise<Page<EvidencePack>> {
    // P5 sees only the packs naming their own grant — a row test, as the
    // policy's "the pack names the reader's grant" (TECH §9.5).
    return store().evidencePacks.list(
      ctx,
      query,
      (row) =>
        (query.status === undefined || row.status === query.status) &&
        mayRead(ctx, row),
      (a, b) =>
        b.requestedAt.localeCompare(a.requestedAt) || a.id.localeCompare(b.id),
    );
  },

  async get(ctx, id) {
    const row = await store().evidencePacks.get(ctx, id);
    return row === null || !mayRead(ctx, row) ? null : row;
  },

  async forDocument(ctx, documentRenderId) {
    await store().evidencePacks.list(ctx, { limit: 1 }, () => false);
    const row = store()
      .evidencePacks.all()
      .find(
        (pack) =>
          pack.organizationId === ctx.organizationId &&
          pack.documentRenderId === documentRenderId,
      );
    return row === undefined || !mayRead(ctx, row) ? null : row;
  },

  async source(ctx, at) {
    guard(ctx, "make_packs");
    await store().evidencePacks.list(ctx, { limit: 1 }, () => false);
    return readPackSource(ctx, at);
  },

  async issue(ctx, input: EvidencePackIssue): Promise<IssuedEvidencePack> {
    guard(ctx, "make_packs");
    const organization = organizationOf(ctx);
    const today = civilDateInZone(input.at, organization.timeZone);
    if (input.periodStartOn > input.periodEndOn) {
      invalid(ctx, "The period starts after it ends.", "periodStartOn");
    }
    if (input.periodEndOn > today) {
      invalid(
        ctx,
        "The period can't end after today — a pack lists records that exist.",
        "periodEndOn",
      );
    }
    if (
      (input.siteKey === null) !== (input.siteAddress === null) ||
      (input.siteAddress !== null &&
        siteKeyOf(input.siteAddress) !== input.siteKey)
    ) {
      invalid(
        ctx,
        "That site's address and key don't match. Reload and try again.",
      );
    }
    if (
      input.preparedForMembershipId !== null &&
      !grantsAt(ctx, input.at).some(
        (grant) => grant.membershipId === input.preparedForMembershipId,
      )
    ) {
      invalid(
        ctx,
        "That auditor's grant isn't in force here. Choose a grant from the list, or none.",
        "preparedForMembershipId",
      );
    }
    const pack = input.pack.result;
    if (
      // The site key is an input, never printed (the font refuses its
      // separator): the outcome's inputs carry it.
      (input.pack.inputsSnapshot.siteKey ?? null) !== input.siteKey ||
      pack.period.startOn !== input.periodStartOn ||
      pack.period.endOn !== input.periodEndOn ||
      (pack.preparedFor?.membershipId ?? null) !==
        input.preparedForMembershipId ||
      pack.issuedAt !== input.at ||
      pack.organization.id !== ctx.organizationId
    ) {
      changed(
        ctx,
        "The pack's scope changed while it was being prepared. Nothing was issued — make it again.",
        { siteKey: input.siteKey },
      );
    }
    // Every document it lists is still the one it read (Rule 9.12).
    const renders = new Map(
      store()
        .documentRenders.all()
        .filter((row) => row.organizationId === ctx.organizationId)
        .map((row) => [row.id, row]),
    );
    for (const document of pack.manifest.documents) {
      if (
        renders.get(document.documentRenderId)?.contentHash !==
        document.contentHash
      ) {
        changed(
          ctx,
          "A document the pack lists changed while it was being prepared. Nothing was issued — make it again.",
          { documentRenderId: document.documentRenderId },
        );
      }
    }
    const s = store();
    const previous = s.evidencePacks
      .all()
      .find(
        (row) =>
          row.organizationId === ctx.organizationId &&
          row.status === "issued" &&
          row.siteKey === input.siteKey &&
          row.periodStartOn === input.periodStartOn &&
          row.periodEndOn === input.periodEndOn,
      );
    const packId = nextId();
    const contentHash = await sha256HexOfText(
      canonicalJson({
        documents: pack.manifest.documents.map((document) => ({ ...document })),
      }),
    );
    const savedPacks = [...s.evidencePacks.all()];
    try {
      return await renderingAtomically(
        ctx,
        input.at,
        input.attribution,
        {
          documentType: "evidence_pack",
          subject: { entityTable: "evidence_pack", entityId: packId },
          inputs: {
            siteKey: input.siteKey,
            periodStartOn: input.periodStartOn,
            periodEndOn: input.periodEndOn,
            preparedForMembershipId: input.preparedForMembershipId,
          },
        },
        async () => {
          const render = await writeRender(ctx, {
            compose: input.compose,
            status: "issued",
            at: input.at,
            documentType: "evidence_pack",
            subject: { evidencePackId: packId },
            supersedesDocumentRenderId: previous?.documentRenderId ?? null,
          });
          const row: EvidencePack = {
            id: packId,
            organizationId: ctx.organizationId,
            siteAddress: input.siteAddress,
            siteKey: input.siteKey,
            periodStartOn: input.periodStartOn,
            periodEndOn: input.periodEndOn,
            preparedForMembershipId: input.preparedForMembershipId,
            manifest: {
              documents: pack.manifest.documents.map((document) => ({
                ...document,
              })),
            },
            contentHash,
            documentRenderId: render.id,
            status: "issued",
            supersedesEvidencePackId: previous?.id ?? null,
            supersededAt: null,
            requestedBy: ctx.userId,
            requestedAt: input.at,
            generatedAt: input.at,
            createdAt: now(),
            updatedAt: now(),
          };
          const evidencePack = await s.evidencePacks.insert(ctx, row);
          if (previous !== undefined) {
            // Rule 9.12 — the trigger's one update on the old pack and its
            // render: kept in full, readable, marked superseded.
            await s.evidencePacks.updateAsDefiner(ctx, previous.id, {
              status: "superseded",
              supersededAt: input.at,
              updatedAt: now(),
            });
            await s.documentRenders.updateAsDefiner(
              ctx,
              previous.documentRenderId,
              {
                status: "superseded",
                supersededAt: input.at,
              },
            );
          }
          await writeTriggerAudit(ctx, input.at, input.attribution, {
            eventType: "evidence_pack.issued",
            entityTable: "evidence_pack",
            entityId: evidencePack.id,
            beforeState: null,
            afterState: {
              scope: pack.scope.kind,
              siteKey: input.siteKey,
              periodStartOn: input.periodStartOn,
              periodEndOn: input.periodEndOn,
              preparedForMembershipId: input.preparedForMembershipId,
              documentRenderId: render.id,
              contentHash,
              verificationCode: render.verificationCode,
              gapsRecords: pack.gaps.records,
              supersedesEvidencePackId: previous?.id ?? null,
            },
            governingRuleVersionId:
              render.ruleVersionsApplied[0]?.ruleVersionId ?? null,
            ruleVersionsApplied: render.ruleVersionsApplied,
          });
          return {
            evidencePack,
            documentRender: render,
            supersededEvidencePackId: previous?.id ?? null,
          };
        },
      );
    } catch (cause) {
      s.evidencePacks.replaceAll(savedPacks);
      throw cause;
    }
  },
};

// --- the job --------------------------------------------------------------------------------

const NO_ONE = "00000000-0000-0000-0000-000000000000";

function jobScope(organizationId: Uuid, correlationId: string): RequestContext {
  return {
    userId: NO_ONE,
    organizationId,
    role: "auditor",
    isPlatformAdmin: false,
    correlationId,
  };
}

/** Every organization with a profile entry, and the share in force. Read-only. */
export async function fireCodePlanForJob(
  job: ScheduledJobContext,
): Promise<FireCodeJobPlan> {
  const configuration =
    await mockPlatformConfiguration.readFireCodeAlertConfiguration(
      jobScope(NO_ONE, job.correlationId),
    );
  const organizations = [
    ...new Set(
      store()
        .siteFireProfiles.all()
        .filter((row) => row.supersededById === null)
        .map((row) => row.organizationId),
    ),
  ].sort();
  return {
    configuration,
    organizations: organizations.map((organizationId) => ({
      organizationId,
      source: sourceFor(organizationId),
    })),
  };
}

export async function recordFireCodeAlertsForJob(
  job: ScheduledJobContext,
  organizationId: Uuid,
  input: {
    readonly siteKeys: readonly string[];
    readonly wanted: readonly FireCodeAlertDraft[];
    readonly at: IsoTimestamp;
  },
): Promise<FireCodeAlertsRecorded> {
  return recordAlerts(jobScope(organizationId, job.correlationId), input, {
    kind: "job",
    label: job.job,
  });
}
