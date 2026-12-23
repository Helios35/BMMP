import { beforeEach, describe, expect, it } from "vitest";

import { mockAdapter, mockStore, resetMockStore } from "@/data/mock";
import * as FIXTURES from "@/data/mock/fixtures";
import * as ID from "@/data/mock/fixtures/ids";
import { canonicalJson } from "@/domain/documents/snapshot";
import { readStoredEvidencePack } from "@/domain/evidence";
import { siteKeyOf } from "@/domain/storage/sites";
import { documentRefusal } from "@/features/documents/server/document-access";
import { decodeListQuery } from "@/components/record-table/list-url";
import { AUDIT_LIST_SPEC } from "@/features/audit/audit-query";
import { readPacksTab } from "@/features/evidence/server/read-packs";
import { EVIDENCE_PACK_TEMPLATE } from "@/features/documents/templates/evidence-pack-template";
import {
  issuePackFor,
  readPackPreview,
} from "@/features/evidence/server/packs";
import {
  checkFireCodeFor,
  readFireCodeReadings,
  recheckFireCodeAfterWrite,
  runFireCodeJob,
} from "@/features/fire-code/server/check";
import { sha256HexOfText } from "@/lib/hash/sha256";
import { PermissionError, ValidationError } from "@/lib/errors";

import { ctx, NO_ATTRIBUTION, pdfText, storedBytes } from "./document-support";

/**
 * Fire-code quantities and the evidence pack through the mock adapter —
 * Rules 9.6–9.14; spec §6. Cascade's Tumwater site starts as an indoor
 * storage area with its permit, so nothing alerts until a test switches it.
 */

const NOW = "2026-12-17T18:00:00.000Z";
const LATER = "2026-12-17T19:00:00.000Z";

const MANAGER = ctx({ userId: ID.USER.martaManager, role: "facility_manager" });
const HANDLER = ctx({
  userId: ID.USER.danaHandler,
  role: "compliance_handler",
});
const PRODUCER = ctx({
  userId: ID.USER.priyaProducer,
  role: "producer_compliance_officer",
});
const AUDITOR = ctx({ userId: ID.USER.samAuditor, role: "auditor" });
const TECHNICIAN = ctx({
  userId: ID.USER.omarTechnician,
  role: "mobility_supplier_technician",
});
const OTHER_AUDITOR = ctx({
  userId: ID.USER.leeAuditorExpired,
  role: "auditor",
});

const cascade = FIXTURES.organizations.find((row) => row.id === ID.ORG.cascade);
if (cascade === undefined) throw new Error("no Cascade");
const TUMWATER = cascade.primaryAddress;
const TUMWATER_KEY = siteKeyOf(TUMWATER);

beforeEach(() => {
  resetMockStore();
});

function storageVolumeAlerts(open = true) {
  return mockStore()
    .alerts.all()
    .filter(
      (row) =>
        row.organizationId === ID.ORG.cascade &&
        row.alertType === "storage_volume" &&
        (!open || row.resolvedAt === null),
    );
}

function auditOf(eventType: string) {
  return mockStore()
    .auditEvents.all()
    .filter(
      (row) =>
        row.eventType === eventType && row.organizationId === ID.ORG.cascade,
    );
}

async function switchTumwater(method: string, permit = false) {
  return mockAdapter.siteFireProfiles.record(MANAGER, {
    siteKey: TUMWATER_KEY,
    siteAddress: TUMWATER,
    storageMethod: method,
    permit: permit
      ? {
          number: "TUM-FP-2026-0193",
          issuedBy: "City of Tumwater Fire Department",
          issuedOn: "2026-02-02",
          expiresOn: null,
        }
      : null,
    note: "Test switch.",
    at: NOW,
    attribution: NO_ATTRIBUTION,
  });
}

describe("the site profile (Rule 9.6)", () => {
  it("is seeded for Tumwater: indoor storage area, permit on file, recorded by Marta", async () => {
    const page = await mockAdapter.siteFireProfiles.list(MANAGER, {
      limit: 10,
    });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      siteKey: TUMWATER_KEY,
      storageMethod: "indoor_storage_area",
      permitNumber: "TUM-FP-2026-0193",
      permitExpiresOn: null,
      recordedBy: ID.USER.martaManager,
    });
  });

  it("records a change as a new entry and keeps the old one, marked replaced, with its audit row", async () => {
    const recorded = await switchTumwater("limited_indoor_containers");
    expect(recorded.replaced?.id).toBe(ID.SITE_FIRE_PROFILE.cascadeTumwater);
    expect(recorded.replaced?.supersededById).toBe(recorded.profile.id);
    const history = await mockAdapter.siteFireProfiles.list(MANAGER, {
      limit: 10,
      includeReplaced: true,
    });
    expect(history.total).toBe(2);
    const event = auditOf("site_fire_profile.changed").find(
      (row) => row.entityId === recorded.profile.id,
    );
    expect(event?.beforeState).toMatchObject({
      storageMethod: "indoor_storage_area",
    });
    expect(event?.afterState).toMatchObject({
      storageMethod: "limited_indoor_containers",
    });
  });

  it("is P2's and P6's: P1, P3 and P5 are refused", async () => {
    for (const who of [HANDLER, PRODUCER, AUDITOR]) {
      await expect(
        mockAdapter.siteFireProfiles.record(who, {
          siteKey: TUMWATER_KEY,
          siteAddress: TUMWATER,
          storageMethod: "outdoor_storage",
          permit: null,
          note: "No.",
          at: NOW,
          attribution: NO_ATTRIBUTION,
        }),
      ).rejects.toThrow(PermissionError);
    }
  });

  it("refuses an address that isn't one of the organization's sites, and a note left blank", async () => {
    await expect(
      mockAdapter.siteFireProfiles.record(MANAGER, {
        siteKey: siteKeyOf({ ...TUMWATER, line1: "9 Elsewhere Rd" }),
        siteAddress: { ...TUMWATER, line1: "9 Elsewhere Rd" },
        storageMethod: "outdoor_storage",
        permit: null,
        note: "x",
        at: NOW,
        attribution: NO_ATTRIBUTION,
      }),
    ).rejects.toThrow(ValidationError);
    await expect(
      mockAdapter.siteFireProfiles.record(MANAGER, {
        siteKey: TUMWATER_KEY,
        siteAddress: TUMWATER,
        storageMethod: "outdoor_storage",
        permit: null,
        note: "  ",
        at: NOW,
        attribution: NO_ATTRIBUTION,
      }),
    ).rejects.toThrow(ValidationError);
  });
});

describe("checks and alerts (Rules 9.8–9.10)", () => {
  it("reads Tumwater as Permit on file with nothing to alert, by default", async () => {
    const [site] = await readFireCodeReadings(MANAGER, NOW);
    expect(site?.build.ok && site.build.outcome.result.permit?.state).toBe(
      "permit_on_file",
    );
    const checked = await checkFireCodeFor(MANAGER, NOW, NO_ATTRIBUTION);
    expect(checked.raised).toBe(0);
    expect(storageVolumeAlerts()).toHaveLength(0);
  });

  it("raises Over at critical on limited containers, and a re-check never duplicates one", async () => {
    await switchTumwater("limited_indoor_containers", true);
    const first = await checkFireCodeFor(MANAGER, NOW, NO_ATTRIBUTION);
    expect(first.raised).toBeGreaterThan(0);
    const open = storageVolumeAlerts();
    expect(open.some((alert) => alert.severity === "critical")).toBe(true);
    for (const alert of open) {
      expect(alert.siteIdRef).toBe(TUMWATER_KEY);
      expect(alert.governingRuleVersionId).toBe(ID.RULE_VERSION.waFireCode2024);
      expect(alert.audienceRoles).toContain("facility_manager");
    }
    const again = await checkFireCodeFor(MANAGER, LATER, NO_ATTRIBUTION);
    expect(again.raised).toBe(0);
    expect(storageVolumeAlerts()).toHaveLength(open.length);
    const keys = storageVolumeAlerts().map((alert) => alert.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("resolves the alerts when the site goes back to an indoor storage area", async () => {
    await switchTumwater("limited_indoor_containers", true);
    await checkFireCodeFor(MANAGER, NOW, NO_ATTRIBUTION);
    const raised = storageVolumeAlerts().length;
    await switchTumwater("indoor_storage_area", true);
    const back = await checkFireCodeFor(MANAGER, LATER, NO_ATTRIBUTION);
    expect(back.resolved).toBe(raised);
    expect(storageVolumeAlerts()).toHaveLength(0);
    expect(auditOf("alert.resolved").length).toBeGreaterThanOrEqual(raised);
  });

  it("never counts a voided or draft record, though it keeps its container", async () => {
    await switchTumwater("limited_indoor_containers", true);
    const counted = async () => {
      const [site] = await readFireCodeReadings(MANAGER, NOW);
      if (site?.build.ok !== true) throw new Error("no reading");
      return site.build.outcome.result.counted.containerIds;
    };
    const before = await counted();
    const [containerId] = before;
    if (containerId === undefined) throw new Error("nothing counted");
    const held = mockStore()
      .batteryRecords.all()
      .filter((row) => row.containerId === containerId);
    expect(held.length).toBeGreaterThan(0);
    for (const row of held) {
      await mockAdapter.batteryRecords.update(HANDLER, row.id, {
        status: "voided",
      });
    }
    const after = await counted();
    expect(after).not.toContain(containerId);
    expect(after).toHaveLength(before.length - 1);
  });

  it("the re-check a write triggers raises what the write left over the limit", async () => {
    await switchTumwater("limited_indoor_containers", true);
    expect(storageVolumeAlerts()).toHaveLength(0);
    await recheckFireCodeAfterWrite(HANDLER, NOW, NO_ATTRIBUTION);
    expect(storageVolumeAlerts().length).toBeGreaterThan(0);
  });

  it("the job checks every organization with a profile, as the scheduled job, and never Olympic", async () => {
    await switchTumwater("limited_indoor_containers", true);
    const run = await runFireCodeJob(
      { job: "fire-code-quantities", correlationId: "c" },
      NOW,
    );
    expect(run.checked).toBe(1);
    expect(run.raised).toBeGreaterThan(0);
    const again = await runFireCodeJob(
      { job: "fire-code-quantities", correlationId: "c" },
      LATER,
    );
    expect(again.raised).toBe(0);
    expect(
      mockStore()
        .alerts.all()
        .some(
          (row) =>
            row.organizationId === ID.ORG.olympic &&
            row.alertType === "storage_volume",
        ),
    ).toBe(false);
  });
});

describe("the evidence pack (Rules 9.12–9.14)", () => {
  const ALL = {
    siteKey: null,
    startOn: "2026-01-01",
    endOn: "2026-09-30",
    preparedForMembershipId: ID.MEMBERSHIP.samCascade,
  } as const;

  it("previews each T-74 section as filled or a gap before issuing", async () => {
    const preview = await readPackPreview(MANAGER, ALL, NOW);
    expect(preview.kind).toBe("ready");
    if (preview.kind !== "ready") return;
    expect(preview.content.sections).toHaveLength(13);
    expect(
      preview.content.sections
        .filter((section) => section.status === "not_held")
        .map((section) => section.section),
    ).toEqual(["training", "emergency_plan", "inspections"]);
  });

  it("refuses a period that ends after today or starts after it ends", async () => {
    const late = await readPackPreview(
      MANAGER,
      { ...ALL, endOn: "2027-01-31" },
      NOW,
    );
    expect(late.kind).toBe("refused");
    const backwards = await readPackPreview(
      MANAGER,
      { ...ALL, startOn: "2026-10-01" },
      NOW,
    );
    expect(backwards.kind).toBe("refused");
  });

  it("issues a stored pack whose own hash is over its manifest, and supersedes the seeded one", async () => {
    const issued = await issuePackFor(MANAGER, ALL, NOW, NO_ATTRIBUTION);
    expect(issued.supersededEvidencePackId).toBe(
      ID.EVIDENCE_PACK.cascadeSeeded,
    );
    expect(issued.documentRender).toMatchObject({
      documentType: "evidence_pack",
      evidencePackId: issued.evidencePack.id,
      status: "issued",
      templateKey: EVIDENCE_PACK_TEMPLATE.templateKey,
      supersedesDocumentRenderId: ID.DOCUMENT_RENDER.cascadeEvidencePack,
    });
    expect(issued.evidencePack.contentHash).toBe(
      await sha256HexOfText(canonicalJson(issued.evidencePack.manifest)),
    );
    const old = mockStore()
      .evidencePacks.all()
      .find((row) => row.id === ID.EVIDENCE_PACK.cascadeSeeded);
    expect(old?.status).toBe("superseded");
    const oldRender = mockStore()
      .documentRenders.all()
      .find((row) => row.id === ID.DOCUMENT_RENDER.cascadeEvidencePack);
    expect(oldRender?.status).toBe("superseded");
    const event = auditOf("evidence_pack.issued").find(
      (row) => row.entityId === issued.evidencePack.id,
    );
    expect(event?.afterState).toMatchObject({
      supersedesEvidencePackId: ID.EVIDENCE_PACK.cascadeSeeded,
      preparedForMembershipId: ID.MEMBERSHIP.samCascade,
    });

    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    expect(text).toContain("It is not a certificate of compliance");
    expect(text).toContain("Not held here");
    expect(text).toContain("Not checked by the platform");
    const stored = readStoredEvidencePack(issued.documentRender.inputSnapshot);
    expect(stored?.sections).toHaveLength(13);
  });

  it("is P2's and P6's to make; P1, P3 and P5 are refused", async () => {
    for (const who of [HANDLER, PRODUCER, AUDITOR]) {
      await expect(issuePackFor(who, ALL, NOW, NO_ATTRIBUTION)).rejects.toThrow(
        PermissionError,
      );
    }
  });

  it("shows P5 only the packs prepared for their grant", async () => {
    await issuePackFor(
      MANAGER,
      { ...ALL, preparedForMembershipId: null, startOn: "2026-02-01" },
      NOW,
      NO_ATTRIBUTION,
    );
    const mine = await mockAdapter.evidencePacks.list(AUDITOR, { limit: 10 });
    expect(mine.items.map((pack) => pack.id)).toEqual([
      ID.EVIDENCE_PACK.cascadeSeeded,
    ]);
    const all = await mockAdapter.evidencePacks.list(MANAGER, { limit: 10 });
    expect(all.total).toBe(2);
    await expect(
      mockAdapter.evidencePacks.list(HANDLER, { limit: 10 }),
    ).rejects.toThrow(PermissionError);
    expect(
      await mockAdapter.evidencePacks.forDocument(
        AUDITOR,
        ID.DOCUMENT_RENDER.cascadeEvidencePack,
      ),
    ).not.toBeNull();
  });

  it("searches what a row shows, and finds nothing where nothing matches", async () => {
    const found = async (q: string | null) => {
      const query = {
        ...decodeListQuery({ tab: "packs" }, AUDIT_LIST_SPEC),
        q,
      };
      const tab = await readPacksTab(MANAGER, query, "America/Los_Angeles");
      expect(tab.rows).toHaveLength(tab.total);
      return tab.total;
    };
    expect(await found(null)).toBe(1);
    expect(await found("  sam reyes ")).toBe(1);
    expect(await found("30 Sept 2026")).toBe(1);
    expect(await found("no such pack")).toBe(0);
  });

  it("refuses a grant that isn't in force here", async () => {
    await expect(
      issuePackFor(
        MANAGER,
        { ...ALL, preparedForMembershipId: ID.MEMBERSHIP.leeCascadeExpired },
        NOW,
        NO_ATTRIBUTION,
      ),
    ).rejects.toThrow(ValidationError);
  });
});

describe("who opens a pack (Rule 9.14)", () => {
  function seededRender() {
    const render = mockStore()
      .documentRenders.all()
      .find((row) => row.id === ID.DOCUMENT_RENDER.cascadeEvidencePack);
    if (render === undefined) throw new Error("no seeded pack render");
    return render;
  }

  it("opens for P2 and for the auditor whose grant it names", async () => {
    expect(await documentRefusal(MANAGER, seededRender())).toBeNull();
    expect(await documentRefusal(AUDITOR, seededRender())).toBeNull();
  });

  it("refuses P1, P3 and P4, and an auditor whose grant it doesn't name, citing Rule 9.14", async () => {
    for (const who of [HANDLER, PRODUCER, TECHNICIAN, OTHER_AUDITOR]) {
      expect((await documentRefusal(who, seededRender()))?.rule).toBe("9.14");
    }
  });
});
