import { beforeEach, describe, expect, it } from "vitest";

import { mockAdapter, mockStore, resetMockStore } from "@/data/mock";
import * as ID from "@/data/mock/fixtures/ids";
import type { ResolvedRule } from "@/domain/rules/resolve";
import { ACCUMULATION_RULE_KEY } from "@/domain/storage/placement";
import { generateContainerLabel } from "@/features/containers/server/label";
import { issuePackFor } from "@/features/evidence/server/packs";
import {
  issuePacketFor,
  previewPacketFor,
  readEntryPackets,
  type PacketChoices,
} from "@/features/mobility/server/air-travel";
import { issueSwapRecordFor } from "@/features/mobility/server/swap-records";
import {
  assembleShipment,
  departShipment,
  generateShippingPaper,
} from "@/features/shipments/server/writes";
import { PermissionError, ValidationError } from "@/lib/errors";
import type { BatteryRecord } from "@/types/battery-record";
import type { Uuid } from "@/types/common";
import type { Container } from "@/types/storage";

import {
  auditRows,
  ctx,
  HANDLER,
  MANAGER,
  NO_ATTRIBUTION,
  pdfText,
  storedBytes,
  transport,
  verifyCascadeNumber,
} from "./document-support";

/**
 * Mobility, end to end against the mock adapter, through the server
 * functions the Server Actions call — brief 15's integration tests; Rules
 * 11.7, 11.10, 11.13–11.20; D-71; D-84 #11; D-85.
 *
 * **No fixture is edited.** Test rows live in memory on a freshly reset
 * store, as `shipment-writes.test.ts`' do. Every "now" is fixed, after the
 * work-vehicle rule came into force.
 */

const NOW = "2026-12-23T18:00:00.000Z";
const LATER = "2026-12-24T16:00:00.000Z";

const OMAR = ctx({
  userId: ID.USER.omarTechnician,
  role: "mobility_supplier_technician",
});
const AUDITOR = ctx({ userId: ID.USER.samAuditor, role: "auditor" });
const JO = ctx({
  userId: ID.USER.joRainierHandler,
  organizationId: ID.ORG.rainier,
  role: "compliance_handler",
});

const PROTECTED: PacketChoices = {
  answers: {
    damageFindings: ["none_observed"],
    recalledOrReturning: "no",
    deviceProtectsBattery: "yes",
    installedCount: 1,
    spareCount: 0,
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

const REMOVED: PacketChoices = {
  ...PROTECTED,
  answers: { ...PROTECTED.answers, deviceProtectsBattery: "no" },
};

beforeEach(() => {
  resetMockStore();
});

describe("the swap record (Rules 11.10, 11.11, 11.20)", () => {
  it("P4 issues one for BR-0002: it fits with conditions, supersedes the seeded one, and is audited", async () => {
    const issued = await issueSwapRecordFor(
      OMAR,
      ID.BATTERY.mobilityScooter,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(issued.documentRender).toMatchObject({
      documentType: "swap_record",
      batteryRecordId: ID.BATTERY.mobilityScooter,
      status: "issued",
      supersedesDocumentRenderId: ID.DOCUMENT_RENDER.cascadeSwapRecord,
    });
    expect(issued.supersededDocumentRenderId).toBe(
      ID.DOCUMENT_RENDER.cascadeSwapRecord,
    );
    const seeded = mockStore()
      .documentRenders.all()
      .find((row) => row.id === ID.DOCUMENT_RENDER.cascadeSwapRecord);
    expect(seeded?.status).toBe("superseded");
    expect(
      auditRows("document_render.issued", issued.documentRender.id),
    ).toHaveLength(1);
    expect(
      auditRows(
        "document_render.superseded",
        ID.DOCUMENT_RENDER.cascadeSwapRecord,
      ),
    ).toHaveLength(1);

    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    for (const printed of [
      "This is not a shipping paper.",
      "BR-0002",
      "RM-24V50-AGM",
      "Light waste category",
      "Fits, if the conditions are met",
      "You check",
      "49 CFR 173.6(b)(6)",
      "Handed over by",
      "Waste stream by chemistry and condition, version 2026",
    ]) {
      expect(text).toContain(printed);
    }
    // D-86 #19 — the rule's plain name, never its key.
    expect(text).not.toContain("classification.waste_stream");
    expect(text).not.toMatch(/approved|cleared|safe to fly|probab|percent/i);
  });

  it("is P1's, P4's and P6's: P2 and P5 are refused by the adapter", async () => {
    for (const role of [MANAGER, AUDITOR]) {
      await expect(
        issueSwapRecordFor(
          role,
          ID.BATTERY.mobilityScooter,
          NOW,
          NO_ATTRIBUTION,
        ),
      ).rejects.toBeInstanceOf(PermissionError);
    }
    const byHandler = await issueSwapRecordFor(
      HANDLER,
      ID.BATTERY.mobilityScooter,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(byHandler.documentRender.documentType).toBe("swap_record");
  });

  it("refuses a record whose identification isn't confirmed, naming it", async () => {
    await expect(
      issueSwapRecordFor(OMAR, ID.BATTERY.scuffedNoMatch, NOW, NO_ATTRIBUTION),
    ).rejects.toThrow(/identification/);
  });

  it("never reads Fits for a damaged lithium pack (the swollen laptop pack)", async () => {
    const issued = await issueSwapRecordFor(
      OMAR,
      ID.BATTERY.swollenLaptop,
      NOW,
      NO_ATTRIBUTION,
    );
    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    expect(text).toContain("Can't tell");
    expect(text).not.toContain("Fits, if the conditions are met");
    expect(text).toContain("Do not rely on the work-vehicle exception");
  });
});

describe("the air travel packet (Rules 11.13–11.20)", () => {
  it("P4 makes one for LM-25V11 taken out of the device: Remove and carry on, with the limit and its citation", async () => {
    const issued = await issuePacketFor(
      OMAR,
      ID.CATALOG.lm25v11Li,
      REMOVED,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(issued.documentRender).toMatchObject({
      documentType: "air_travel_packet",
      catalogEntryId: ID.CATALOG.lm25v11Li,
      batteryRecordId: null,
      organizationId: ID.ORG.cascade,
    });
    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    for (const printed of [
      "Remove and carry on",
      "300 Wh per battery",
      "49 CFR 175.10(a)(17)(v)(D)",
      "25.2 V × 11.6 Ah = 292.32 Wh",
      "Your airline may have stricter rules. Call before you fly.",
      "United States federal rules only",
      "Removed batteries are limited to 300 Wh in total.",
      "How to put it in freewheel",
    ]) {
      expect(text).toContain(printed);
    }
    // D-86 #18 — a fact nobody gave is a line to write on, not a sentence.
    expect(text).not.toContain("Not given");
    expect(issued.documentRender.pageCount).toBe(2);
    expect(text).not.toMatch(/approved|cleared|safe to fly|probab|percent/i);
    // Rule 11.13 — a packet creates no battery record, classification or clock.
    const before = mockStore().batteryRecords.all().length;
    await issuePacketFor(
      OMAR,
      ID.CATALOG.lm26v50Lfp,
      PROTECTED,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(mockStore().batteryRecords.all().length).toBe(before);
  });

  it("prints NONSPILLABLE BATTERY at full size for a removed sealed lead-acid battery", async () => {
    const issued = await issuePacketFor(
      OMAR,
      ID.CATALOG.rm12v12Agm,
      {
        ...REMOVED,
        answers: { ...REMOVED.answers, markedNonSpillable: "yes" },
      },
      NOW,
      NO_ATTRIBUTION,
    );
    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    expect(text).toContain("Remove and pack");
    expect(text).toContain("NONSPILLABLE BATTERY");
    // D-86 #17 — the airline's lithium notes stay off a lead-acid packet; the
    // words to call the airline stay on it.
    expect(text).toContain("Your airline may have stricter rules.");
    expect(text).not.toContain("own guidance, not law");
    expect(text).not.toContain("300 Wh");
    expect(text).not.toContain("IATA");
    expect(issued.documentRender.pageCount).toBe(2);
  });

  it("stops an entry with nothing to search for recalls: Can't tell, and audited (D-86 #21)", async () => {
    const entries = mockStore().catalogEntries;
    entries.replaceAll(
      entries
        .all()
        .map((row) =>
          row.id === ID.CATALOG.lm26v50Lfp
            ? { ...row, modelName: null, partNumber: null }
            : row,
        ),
    );
    const preview = await previewPacketFor(
      OMAR,
      ID.CATALOG.lm26v50Lfp,
      PROTECTED,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(preview.stops.map((stop) => stop.code)).toEqual([
      "recall_not_searchable",
    ]);
    expect(preview.outcomeLabel).toBe("Can't tell");
    expect(auditRows("denial.recorded", ID.CATALOG.lm26v50Lfp)).toHaveLength(1);
    await expect(
      issuePacketFor(
        OMAR,
        ID.CATALOG.lm26v50Lfp,
        PROTECTED,
        NOW,
        NO_ATTRIBUTION,
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("is listed and opened by organization: Cascade and Rainier never see each other's", async () => {
    const cascade = await issuePacketFor(
      OMAR,
      ID.CATALOG.lm26v50Lfp,
      PROTECTED,
      NOW,
      NO_ATTRIBUTION,
    );
    const rainier = await issuePacketFor(
      JO,
      ID.CATALOG.lm26v50Lfp,
      PROTECTED,
      NOW,
      NO_ATTRIBUTION,
    );
    const cascadeIds = (
      await readEntryPackets(OMAR, ID.CATALOG.lm26v50Lfp)
    ).map((row) => row.documentRenderId);
    const rainierIds = (await readEntryPackets(JO, ID.CATALOG.lm26v50Lfp)).map(
      (row) => row.documentRenderId,
    );
    expect(cascadeIds).toContain(cascade.documentRender.id);
    expect(cascadeIds).toContain(ID.DOCUMENT_RENDER.cascadeAirTravelPacket);
    expect(cascadeIds).not.toContain(rainier.documentRender.id);
    expect(rainierIds).toEqual([rainier.documentRender.id]);
    expect(
      await mockAdapter.documentRenders.get(JO, cascade.documentRender.id),
    ).toBeNull();
    expect(
      await mockAdapter.documentRenders.get(OMAR, rainier.documentRender.id),
    ).toBeNull();
    // No packet supersedes another: each is one trip.
    expect(
      (
        await mockAdapter.documentRenders.get(
          OMAR,
          ID.DOCUMENT_RENDER.cascadeAirTravelPacket,
        )
      )?.status,
    ).toBe("issued");
  });

  it("stops a swollen battery, audits the refusal, and there is no way past it", async () => {
    const swollen: PacketChoices = {
      ...PROTECTED,
      answers: { ...PROTECTED.answers, damageFindings: ["swelling"] },
    };
    const preview = await previewPacketFor(
      OMAR,
      ID.CATALOG.lm26v50Lfp,
      swollen,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(preview.mayIssue).toBe(false);
    expect(preview.stops.map((stop) => stop.code)).toEqual(["damage"]);
    expect(auditRows("denial.recorded", ID.CATALOG.lm26v50Lfp)).toHaveLength(1);
    for (const who of [OMAR, HANDLER]) {
      await expect(
        issuePacketFor(
          who,
          ID.CATALOG.lm26v50Lfp,
          swollen,
          NOW,
          NO_ATTRIBUTION,
        ),
      ).rejects.toBeInstanceOf(ValidationError);
    }
    const denial = auditRows("denial.recorded", ID.CATALOG.lm26v50Lfp)[0];
    expect(JSON.stringify(denial?.afterState)).toContain("damage");
  });

  it("stops LM-25V10: no test summary on file", async () => {
    const preview = await previewPacketFor(
      OMAR,
      ID.CATALOG.lm25v10Li,
      PROTECTED,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(preview.stops.map((stop) => stop.code)).toEqual(["no_test_summary"]);
    expect(preview.outcomeLabel).toBe("Can't tell");
    expect(preview.mayIssue).toBe(false);
  });

  it("finds RM-12V35's possible recall, and stops on 'Not sure'", async () => {
    const asked = await previewPacketFor(
      OMAR,
      ID.CATALOG.rm12v35Agm,
      {
        ...PROTECTED,
        answers: {
          ...PROTECTED.answers,
          markedNonSpillable: "yes",
          possibleRecall: "not_sure",
        },
      },
      NOW,
      NO_ATTRIBUTION,
    );
    expect(asked.stops.map((stop) => stop.code)).toEqual(["possible_recall"]);
    expect(asked.stops[0]?.words).toContain("26-087");
    // No recall_match is written: there is no record to match (spec §6).
    expect(
      mockStore()
        .recallMatches.all()
        .some((row) => row.recallNumber === "26-087"),
    ).toBe(false);
  });

  it("is refused to P2, P3 and P5 by the adapter", async () => {
    const producer = ctx({
      userId: ID.USER.priyaProducer,
      role: "producer_compliance_officer",
    });
    for (const who of [MANAGER, producer, AUDITOR]) {
      await expect(
        issuePacketFor(
          who,
          ID.CATALOG.lm26v50Lfp,
          PROTECTED,
          NOW,
          NO_ATTRIBUTION,
        ),
      ).rejects.toBeInstanceOf(PermissionError);
    }
  });
});

// --- UN2800 on a shipping paper, and the D-71 hold --------------------------------------

let rowSeq = 0;
function testId(): Uuid {
  rowSeq += 1;
  return `0a0000fe-0000-4000-8000-${rowSeq.toString(16).padStart(12, "0")}`;
}

/**
 * A sealed lead-acid pack on RM-12V12-AGM — copied, in memory only, from
 * BR-0002 (sound) or BR-0007 (leaking), whose own rows stay untouched.
 */
function sealedLeadPack(recordNumber: string, damaged: boolean): BatteryRecord {
  const s = mockStore();
  const sourceId = damaged
    ? ID.BATTERY.ddrNoPackagingRule
    : ID.BATTERY.mobilityScooter;
  const source = s.batteryRecords.all().find((row) => row.id === sourceId);
  const decision = s.classificationDecisions
    .all()
    .find((row) => row.batteryRecordId === sourceId && row.status === "active");
  const assessment = s.damageAssessments
    .all()
    .find((row) => row.batteryRecordId === sourceId);
  if (
    source === undefined ||
    decision === undefined ||
    assessment === undefined
  ) {
    throw new Error(`${sourceId}'s rows are missing`);
  }
  const record: BatteryRecord = {
    ...source,
    id: testId(),
    recordNumber,
    catalogEntryId: ID.CATALOG.rm12v12Agm,
    partNumber: "RM-12V12-AGM",
    modelName: "RM-12V12",
    serialNumber: `TEST-${recordNumber}`,
    batteryMassKg: "3.800",
  };
  s.batteryRecords.replaceAll([...s.batteryRecords.all(), record]);
  s.classificationDecisions.replaceAll([
    ...s.classificationDecisions.all(),
    { ...decision, id: testId(), batteryRecordId: record.id },
  ]);
  s.damageAssessments.replaceAll([
    ...s.damageAssessments.all(),
    { ...assessment, id: testId(), batteryRecordId: record.id },
  ]);
  return record;
}

async function accumulationRule(): Promise<ResolvedRule> {
  const resolution = await mockAdapter.ruleVersions.resolve(HANDLER, {
    ruleKeys: [ACCUMULATION_RULE_KEY],
    jurisdictionId: ID.JURISDICTION.washington,
    asOf: "2026-07-28",
  });
  const rule = resolution.ok
    ? resolution.resolved.rules[ACCUMULATION_RULE_KEY]
    : undefined;
  if (rule === undefined) throw new Error("no accumulation rule");
  return rule;
}

/** A fresh, labelled container of the given type holding the records, moved from the sound drum. */
async function labelledContainer(
  records: readonly BatteryRecord[],
  containerType: Container["containerType"],
): Promise<Container> {
  const fresh = await mockAdapter.containers.create(OMAR, {
    containerType,
    lotId: null,
    shipmentId: null,
    capacityKg: "900.000",
    capacityVolumeM3: null,
    siteAddress: null,
    siteTimeZone: "America/Los_Angeles",
    storageLocation: `Test bay — ${records.map((r) => r.recordNumber).join(", ")}`,
    status: "open",
    sealedAt: null,
    closedAt: null,
  });
  // A move keeps a segregation class (Rule 4.28): sound packs come from the
  // sound drum, a damaged one from the quarantine drum.
  const sourceContainerId =
    containerType === "light_category_ddr"
      ? ID.CONTAINER.quarantineDrum
      : ID.CONTAINER.soundDrum;
  const s = mockStore();
  s.batteryRecords.replaceAll(
    s.batteryRecords
      .all()
      .map((row) =>
        records.some((record) => record.id === row.id)
          ? { ...row, containerId: sourceContainerId }
          : row,
      ),
  );
  await mockAdapter.containers.moveContents(OMAR, {
    operation: "move",
    sourceContainerId,
    targetContainerId: fresh.id,
    batteryRecordIds: records.map((record) => record.id),
    at: NOW,
    accumulationRule: await accumulationRule(),
    attribution: NO_ATTRIBUTION,
  });
  await generateContainerLabel(OMAR, fresh.id, NOW, NO_ATTRIBUTION);
  return mockStore().containers.getOrThrow(OMAR, fresh.id);
}

describe("sealed lead-acid ships under UN2800 (D-85 #4; D-71)", () => {
  it("a sound sealed lead-acid battery issues its paper with UN2800, and departs — all by P4", async () => {
    verifyCascadeNumber();
    const pack = sealedLeadPack("BR-0951", false);
    const container = await labelledContainer([pack], "light_category_sound");
    const shipment = await assembleShipment(
      OMAR,
      { containerIds: [container.id], transport: transport() },
      NOW,
      NO_ATTRIBUTION,
    );
    expect(shipment.status).toBe("ready");
    const issued = await generateShippingPaper(
      OMAR,
      shipment.id,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(issued.shippingPaper.unIdentifier).toBe("un2800");
    expect(issued.shippingPaper.basicDescription).toBe(
      "UN2800, Batteries, wet, non-spillable, electric storage, 8",
    );
    expect(
      issued.documentRender.ruleVersionsApplied.map((v) => v.ruleKey),
    ).toContain("transport.identifiers");
    const departed = await departShipment(
      OMAR,
      shipment.id,
      LATER,
      NO_ATTRIBUTION,
    );
    expect(departed.shipment.status).toBe("dispatched");
  });

  it("a damaged one reaches an issued paper and is still held at departure", async () => {
    verifyCascadeNumber();
    const pack = sealedLeadPack("BR-0952", true);
    const container = await labelledContainer([pack], "light_category_ddr");
    const shipment = await assembleShipment(
      OMAR,
      { containerIds: [container.id], transport: transport() },
      NOW,
      NO_ATTRIBUTION,
    );
    const issued = await generateShippingPaper(
      OMAR,
      shipment.id,
      NOW,
      NO_ATTRIBUTION,
    );
    expect(issued.shippingPaper.unIdentifier).toBe("un2800");
    await expect(
      departShipment(OMAR, shipment.id, LATER, NO_ATTRIBUTION),
    ).rejects.toThrow(/no damaged\/defective packaging rule is on file/);
  });
});

describe("an evidence pack issues where no fire-code rule is on file (D-84 #11)", () => {
  it("prints the missing rule as a gap, and records no rule version", async () => {
    // In memory only: Cascade's site moves to a state with no fire-code rule.
    const s = mockStore();
    s.organizations.replaceAll(
      s.organizations
        .all()
        .map((org) =>
          org.id === ID.ORG.cascade
            ? { ...org, primaryJurisdictionId: ID.JURISDICTION.illinois }
            : org,
        ),
    );
    const issued = await issuePackFor(
      MANAGER,
      {
        siteKey: null,
        startOn: "2026-01-01",
        endOn: "2026-12-20",
        preparedForMembershipId: null,
      },
      NOW,
      NO_ATTRIBUTION,
    );
    expect(issued.documentRender.documentType).toBe("evidence_pack");
    expect(issued.documentRender.ruleVersionsApplied).toEqual([]);
    const text = await pdfText(
      storedBytes(issued.documentRender.storageObjectPath),
    );
    expect(text).toContain("fire code in force");
    expect(text).toMatch(/No fire-code rule/i);
  });
});
