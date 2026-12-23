import { withoutTesterReadings } from "@/domain/health-tester/reading";
import { documentIdentity } from "@/domain/documents/document-identity";
import { verificationCodeOf } from "@/domain/documents/snapshot";
import {
  buildEvidencePackContent,
  buildEvidencePackPayload,
} from "@/domain/evidence/build-evidence-pack-payload";
import { evidencePackInputs } from "@/domain/evidence/inputs";
import { validateFireCodeAlertConfiguration } from "@/domain/fire-code/configuration";
import { validateEmergencyContactConfiguration } from "@/domain/transport/emergency-verification";
import type { AuditEvent } from "@/types/audit";
import type { DocumentRender } from "@/types/documents";
import type { EvidencePack } from "@/types/evidence";

import * as FIXTURES from "./fixtures";
import {
  AUDIT,
  DOCUMENT_RENDER,
  EVIDENCE_PACK,
  ORG,
  USER,
} from "./fixtures/ids";
import {
  PLATFORM_EMERGENCY_CONTACT_CONFIGURATION,
  PLATFORM_FIRE_CODE_ALERT_CONFIGURATION,
} from "./fixtures/platform-configuration";
import { gatherFireCodeSource, operationalRecords } from "./fire-code-inputs";
import { HAZARD_RANKING_SEED } from "./hazard-ranking-seed";
import { PRODUCER_SEED } from "./producer-seed";

/**
 * Cascade's seeded evidence pack — spec §6; Rules 9.6, 9.12.
 *
 * **Built by the real domain from the fixtures** — the same gathering,
 * mapping and builder the Make evidence pack dialog uses — so the seeded pack
 * can never say something the records don't. It reads the fixtures **as they
 * stood on the day it was issued**: a row created, ranked, rendered or
 * confirmed after 2026-10-05 is not in it (build-notes §4).
 *
 * It has **no stored file**: the mock store is built synchronously and a PDF
 * render is not, so `/documents/[id]` shows the pack composed from its stored
 * input and says so. Its hashes are fixture values, as every seeded render's
 * are. Two audit rows: Marta records Tumwater's profile, then issues the pack.
 */

export interface EvidenceSeed {
  readonly pack: EvidencePack;
  readonly documentRender: DocumentRender;
  readonly auditEvents: readonly AuditEvent[];
}

/**
 * The template the seeded pack names — the same key and version as
 * `EVIDENCE_PACK_TEMPLATE` (a test holds the two together; the mock does not
 * import a feature's template).
 */
const SEEDED_TEMPLATE = { templateKey: "evidence_pack", templateVersion: "1" };
const SEEDED_RENDERER = { name: "react-pdf", version: "4.x" };

function buildSeed(): EvidenceSeed {
  const spec = FIXTURES.SEEDED_EVIDENCE_PACK;
  const at = spec.issuedAt;
  const configuration = validateFireCodeAlertConfiguration(
    PLATFORM_FIRE_CODE_ALERT_CONFIGURATION,
  );
  const emergency = validateEmergencyContactConfiguration(
    PLATFORM_EMERGENCY_CONTACT_CONFIGURATION,
  );
  if (!configuration.ok || !emergency.ok) {
    throw new Error("The seeded pack's configuration doesn't validate.");
  }
  const by = (instant: string | null): boolean =>
    instant !== null && instant <= at;

  const fireCode = gatherFireCodeSource(
    {
      organizations: FIXTURES.organizations,
      containers: FIXTURES.containers.filter((row) => by(row.createdAt)),
      batteryRecords: FIXTURES.batteryRecords.filter((row) =>
        by(row.createdAt),
      ),
      siteFireProfiles: FIXTURES.siteFireProfiles.filter((row) =>
        by(row.recordedAt),
      ),
      jurisdictions: FIXTURES.jurisdictions,
      jurisdictionRules: FIXTURES.jurisdictionRules,
      ruleVersions: FIXTURES.ruleVersions,
    },
    ORG.cascade,
  );
  const cascade = (row: { readonly organizationId: string | null }): boolean =>
    row.organizationId === ORG.cascade;
  const shipments = FIXTURES.shipments.filter(
    (row) => cascade(row) && by(row.shippedAt),
  );
  const shipped = new Set(shipments.map((row) => row.id));
  const users = FIXTURES.users.map((user) => ({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
  }));
  const grants = FIXTURES.memberships
    .filter(
      (row) =>
        cascade(row) &&
        row.role === "auditor" &&
        row.revokedAt === null &&
        by(row.acceptedAt) &&
        row.grantExpiresAt !== null &&
        row.grantExpiresAt > at,
    )
    .map((row) => ({
      membershipId: row.id,
      userId: row.userId ?? "",
      grantScope: row.grantScope,
      grantExpiresAt: row.grantExpiresAt,
    }));

  const built = evidencePackInputs(
    {
      ...fireCode,
      organization: fireCode.organization,
      containers: fireCode.containers,
      records: operationalRecords(FIXTURES.batteryRecords, ORG.cascade).filter(
        (row) => by(row.createdAt),
      ),
      clocks: FIXTURES.storageClocks.filter(
        (row) => cascade(row) && by(row.createdAt),
      ),
      alerts: [],
      damageAssessments: withoutTesterReadings(
        FIXTURES.damageAssessments,
      ).filter((row) => cascade(row) && by(row.assessedAt)),
      recallMatches: FIXTURES.recallMatches.filter(
        (row) => cascade(row) && by(row.confirmedAt),
      ),
      rankings: HAZARD_RANKING_SEED.rankings.filter(
        (row) =>
          cascade(row) &&
          row.isCurrent &&
          row.scopeType === "container" &&
          by(row.computedAt),
      ),
      shipments,
      documents: FIXTURES.documentRenders.filter(
        (row) =>
          cascade(row) &&
          row.status !== "draft" &&
          by(row.renderedAt) &&
          (row.documentType === "ddr_packet" ||
            (row.documentType === "shipping_paper" &&
              row.shipmentId !== null &&
              shipped.has(row.shipmentId))),
      ),
      users,
      grants,
      emergencyIntervalMonths:
        emergency.configuration.reverificationIntervalMonths,
    },
    {
      siteKey: spec.siteKey,
      startOn: spec.periodStartOn,
      endOn: spec.periodEndOn,
      preparedForMembershipId: spec.preparedForMembershipId,
      madeByUserId: spec.issuedBy,
      issuedAt: at,
      configuration: configuration.configuration,
    },
  );
  if (!built.ok) throw new Error(`The seeded pack: ${built.words}`);
  const content = buildEvidencePackContent(built.inputs);
  if (!content.ok) throw new Error(`The seeded pack: ${content.words}`);
  const renderId = DOCUMENT_RENDER.cascadeEvidencePack;
  const payload = buildEvidencePackPayload({
    content: content.outcome,
    document: documentIdentity({
      documentRenderId: renderId,
      documentType: "evidence_pack",
      status: "issued",
      templateKey: SEEDED_TEMPLATE.templateKey,
      templateVersion: SEEDED_TEMPLATE.templateVersion,
      renderedAt: at,
      timeZone: fireCode.organization.timeZone,
      producer: `BMMP document engine (${SEEDED_RENDERER.name} ${SEEDED_RENDERER.version})`,
      draftNotice: "",
    }),
  });
  if (!payload.ok) {
    throw new Error(
      `The seeded pack is missing ${payload.missing.join(", ")}.`,
    );
  }
  const result = payload.outcome.result;

  // Fixture hashes, as every seeded render carries — there are no bytes.
  const inputSnapshotHash =
    "e7a1b2c3d4e5f60718293a4b5c6d7e8fa0b1c2d3e4f50617283940a1b2c3d4e5";
  const packHash =
    "9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9c8b";

  const pack: EvidencePack = {
    id: EVIDENCE_PACK.cascadeSeeded,
    organizationId: ORG.cascade,
    siteAddress: null,
    siteKey: null,
    periodStartOn: spec.periodStartOn,
    periodEndOn: spec.periodEndOn,
    preparedForMembershipId: spec.preparedForMembershipId,
    manifest: {
      documents: result.manifest.documents.map((document) => ({ ...document })),
    },
    contentHash: packHash,
    documentRenderId: renderId,
    status: "issued",
    supersedesEvidencePackId: null,
    supersededAt: null,
    requestedBy: spec.issuedBy,
    requestedAt: at,
    generatedAt: at,
    createdAt: at,
    updatedAt: at,
  };

  const documentRender: DocumentRender = {
    id: renderId,
    organizationId: ORG.cascade,
    documentType: "evidence_pack",
    shipmentId: null,
    containerId: null,
    batteryRecordId: null,
    evidencePackId: pack.id,
    obligationDeadlineId: null,
    catalogEntryId: null,
    templateKey: SEEDED_TEMPLATE.templateKey,
    templateVersion: SEEDED_TEMPLATE.templateVersion,
    rendererName: SEEDED_RENDERER.name,
    rendererVersion: SEEDED_RENDERER.version,
    inputSnapshot: result,
    inputSnapshotHash,
    verificationCode: verificationCodeOf(inputSnapshotHash),
    ruleVersionsApplied: payload.outcome.ruleVersionsApplied,
    storageObjectPath: `org/${ORG.cascade}/evidence_pack/${renderId}.pdf`,
    contentHash:
      "4d3c2b1a0f9e8d7c6b5a49382716051f4e3d2c1b0a9f8e7d6c5b4a3928170605",
    byteSize: 61_440,
    pageCount: 3,
    renderedAt: at,
    renderedBy: spec.issuedBy,
    renderDurationMs: 1_204,
    status: "issued",
    supersedesDocumentRenderId: null,
    supersededAt: null,
    createdAt: at,
  };

  const profile = FIXTURES.siteFireProfiles[0];
  if (profile === undefined) throw new Error("The seeded pack has no profile.");
  const first =
    FIXTURES.auditEvents.length + 2 + PRODUCER_SEED.auditEvents.length;
  const base = {
    organizationId: ORG.cascade,
    changedFields: null,
    requestId: null,
    ipAddress: null,
    userAgent: null,
    actorUserId: USER.martaManager,
    actorType: "user",
    actorLabel: null,
    reason: null,
  } as const;
  const auditEvents: AuditEvent[] = [
    {
      ...base,
      id: AUDIT.tumwaterFireProfileRecorded,
      sequenceNo: first,
      eventType: "site_fire_profile.changed",
      entityTable: "site_fire_profile",
      entityId: profile.id,
      occurredAt: profile.recordedAt,
      recordedAt: profile.recordedAt,
      beforeState: null,
      afterState: {
        siteKey: profile.siteKey,
        storageMethod: profile.storageMethod,
        permitNumber: profile.permitNumber,
        permitIssuedBy: profile.permitIssuedBy,
        permitIssuedOn: profile.permitIssuedOn,
        permitExpiresOn: profile.permitExpiresOn,
        note: profile.note,
      },
      changedFields: ["storageMethod", "permitNumber"],
      governingRuleVersionId: null,
      ruleVersionsApplied: null,
      correlationId: "corr-fire-profile-seed",
      createdAt: profile.recordedAt,
    },
    {
      ...base,
      id: AUDIT.cascadeEvidencePackIssued,
      sequenceNo: first + 1,
      eventType: "evidence_pack.issued",
      entityTable: "evidence_pack",
      entityId: pack.id,
      occurredAt: at,
      recordedAt: at,
      beforeState: null,
      afterState: {
        scope: "all_sites",
        siteKey: null,
        periodStartOn: pack.periodStartOn,
        periodEndOn: pack.periodEndOn,
        preparedForMembershipId: pack.preparedForMembershipId,
        documentRenderId: renderId,
        contentHash: pack.contentHash,
        verificationCode: documentRender.verificationCode,
        gapsRecords: result.gaps.records,
        supersedesEvidencePackId: null,
      },
      governingRuleVersionId:
        documentRender.ruleVersionsApplied[0]?.ruleVersionId ?? null,
      ruleVersionsApplied: documentRender.ruleVersionsApplied,
      correlationId: "corr-evidence-pack-seed",
      createdAt: at,
    },
  ];
  return { pack, documentRender, auditEvents };
}

export const EVIDENCE_SEED: EvidenceSeed = buildSeed();
