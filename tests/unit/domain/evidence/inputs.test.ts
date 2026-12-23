import { describe, expect, it } from "vitest";

import {
  evidencePackInputs,
  type EvidencePackRows,
} from "@/domain/evidence/inputs";
import type { PostalAddress } from "@/types/common";

/**
 * From rows to the builder's inputs — Rules 9.12, 9.14; T-74. The mapping
 * decides which clock is a container's, which clock was overdue, and which
 * records a pack is about; a mistake here prints a wrong record.
 */

const ZONE = "America/Los_Angeles";
const ISSUED_AT = "2026-10-05T16:30:00.000Z";
const ADDRESS: PostalAddress = {
  line1: "1 Test Way",
  line2: null,
  city: "Testville",
  region: "WA",
  postalCode: "98501",
  country: "US",
};

function rows(overrides: Partial<EvidencePackRows> = {}): EvidencePackRows {
  return {
    organization: {
      id: "org",
      name: "Org",
      legalName: null,
      primaryAddress: ADDRESS,
      timeZone: ZONE,
      primaryJurisdictionId: null,
      emergencyResponsePhone: null,
      emergencyResponseContractRef: null,
      emergencyVerifiedAt: null,
      emergencyVerifiedBy: null,
      emergencyReverificationIntervalMonths: null,
    },
    containers: [
      {
        id: "c1",
        containerCode: "C-1",
        containerType: "light_category_sound",
        status: "open",
        capacityVolumeM3: "0.5",
        siteAddress: null,
        siteTimeZone: ZONE,
      },
    ],
    records: [],
    profiles: [],
    candidates: [],
    jurisdictionChain: [],
    clocks: [],
    alerts: [],
    damageAssessments: [],
    recallMatches: [],
    rankings: [],
    shipments: [],
    documents: [],
    users: [{ id: "u", fullName: "Marta", email: "marta@example.test" }],
    grants: [],
    emergencyIntervalMonths: 12,
    ...overrides,
  };
}

function inputsOf(overrides: Partial<EvidencePackRows>) {
  const built = evidencePackInputs(rows(overrides), {
    siteKey: null,
    startOn: "2026-01-01",
    endOn: "2026-09-30",
    preparedForMembershipId: null,
    madeByUserId: "u",
    issuedAt: ISSUED_AT,
    configuration: { configurationVersion: "test", approachingShare: 0.8 },
  });
  if (!built.ok) throw new Error(built.words);
  return built.inputs;
}

const ENDED = {
  containerId: "c1",
  status: "stopped",
  dueAt: "2026-06-01T06:59:59.999Z",
  stoppedAt: "2026-05-01T17:00:00.000Z",
  stopReason: "emptied",
};
const RUNNING = {
  containerId: "c1",
  status: "running",
  dueAt: "2027-05-02T06:59:59.999Z",
  stoppedAt: null,
  stopReason: null,
};

describe("a container's clock", () => {
  it("is its running one, whichever order the rows come in", () => {
    for (const clocks of [
      [RUNNING, ENDED],
      [ENDED, RUNNING],
    ]) {
      expect(inputsOf({ clocks }).containers[0]?.clockStatusLabel).toBe(
        "Running",
      );
    }
  });

  it("was overdue only if it ended after the last instant inside its period", () => {
    const at = (stoppedAt: string) =>
      inputsOf({ clocks: [{ ...ENDED, stoppedAt }] }).overdueClocks.length;
    expect(at("2026-06-01T06:59:59.999Z")).toBe(0);
    expect(at("2026-06-01T07:00:00.000Z")).toBe(1);
  });
});

describe("the records a pack is about", () => {
  const record = {
    id: "r1",
    recordNumber: "BR-1",
    status: "pending_review",
    containerId: null,
    chemistry: null,
    ratedEnergyWh: null,
    ddrFlags: ["damaged"],
  };

  it("keeps a damaged record that is in no container, and says so", () => {
    const [damaged] = inputsOf({ records: [record] }).damagedAndRecalled;
    expect(damaged?.recordNumber).toBe("BR-1");
    expect(damaged?.isInContainer).toBe(false);
  });

  it("marks a container rankable only while it holds a held battery (Rule 10.19)", () => {
    const rankable = (status: string) =>
      inputsOf({ records: [{ ...record, containerId: "c1", status }] })
        .containers[0]?.isRankable;
    expect(rankable("stored")).toBe(true);
    expect(rankable("shipped")).toBe(false);
    expect(inputsOf({}).containers[0]?.isRankable).toBe(false);
  });

  it("finds a record's DDR packet before its shipment departs", () => {
    const inputs = inputsOf({
      records: [{ ...record, containerId: "c1", status: "quarantined" }],
      documents: [
        {
          id: "d1",
          documentType: "ddr_packet",
          shipmentId: "not-departed",
          contentHash: "a".repeat(64),
          status: "issued",
          inputSnapshot: { recordIds: ["r1"] },
        },
      ],
    });
    expect(inputs.shipments).toEqual([]);
    expect(
      inputs.damagedAndRecalled[0]?.ddrPackets.map((d) => d.documentRenderId),
    ).toEqual(["d1"]);
  });
});
