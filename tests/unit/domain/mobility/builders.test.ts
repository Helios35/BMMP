import { describe, expect, it } from "vitest";

import { MOBILITY_SEED } from "@/data/mock/mobility-seed";
import { CATALOG, DOCUMENT_RENDER } from "@/data/mock/fixtures/ids";
import { documentIdentity } from "@/domain/documents/document-identity";
import {
  AIR_TRAVEL_RULE_KEY,
  NOT_A_SHIPPING_PAPER,
  PROHIBITED_MOBILITY_PATTERNS,
  WORK_VEHICLE_RULE_KEY,
  airTravelPacketText,
  buildAirTravelPacketContent,
  buildAirTravelPacketPayload,
  buildSwapRecordContent,
  buildSwapRecordPayload,
  readStoredAirTravelPacket,
  readStoredSwapRecord,
  swapRecordText,
  type AirTravelPacketInputs,
  type SwapRecordInputs,
} from "@/domain/mobility";
import { DDR_PACKAGING_RULE_KEY } from "@/domain/transport/rule-data";
import { AIR_TRAVEL_PACKET_TEMPLATE } from "@/features/documents/templates/air-travel-packet-template";
import { SWAP_RECORD_TEMPLATE } from "@/features/documents/templates/swap-record-template";

import { SOUND, TODAY, entryFacts, federalRule } from "./support";

/**
 * The two builders — `TECHNICAL_SPEC.md` §8.7; Rules 11.10, 11.18, 11.19;
 * spec §6: "neither document contains 'approved', 'cleared', 'safe to fly',
 * a probability or a percentage chance".
 */

const AT = "2026-12-23T18:00:00.000Z";
const ZONE = "America/Los_Angeles";

const SWAP: SwapRecordInputs = {
  record: {
    id: "rec-1",
    recordNumber: "BR-0099",
    status: "stored",
    chemistry: "li_nmc",
    chemistryConfirmed: true,
    manufacturerName: "Larkfell Mobility",
    modelName: "LM-25V17",
    partNumber: "LM-25V17-LI",
    nominalVoltageV: "25.200",
    ratedCapacityAh: "17.400",
    ratedEnergyWh: "438.480",
    massKg: "3.000",
    assessedCondition: "sound",
    ddrFlags: [],
    provenanceSourceType: "device_serial",
    sourceDeviceIdentifier: "SCOOTER-SERIAL-1",
    sourceDeviceMake: "Larkfell",
    sourceDeviceModel: "Strider 6",
  },
  testSummaryRef: "https://larkfell-mobility.example/un38-3/LM-25V17-LI.pdf",
  decision: {
    status: "active",
    wasteClassification: "light_category",
    reasoning: "A test decision.",
    ruleVersionsApplied: [
      {
        jurisdictionRuleId: "jr-1",
        ruleVersionId: "rv-1",
        ruleKey: "classification.waste_stream",
        versionLabel: "2026",
        citation: "A test citation",
        inputs: {},
        outcome: "light_category",
      },
    ],
  },
  ruleNames: { "jr-1": "Waste stream by chemistry and condition" },
  container: {
    containerCode: "C-0099",
    accumulationStartedAt: "2026-12-23T17:00:00.000Z",
  },
  organization: { id: "org-1", name: "Test Org" },
  site: { label: "1 Test Way, Tumwater, WA 98512, US", timeZone: ZONE },
  rules: {
    workVehicle: federalRule(WORK_VEHICLE_RULE_KEY, TODAY),
    ddrPackaging: federalRule(DDR_PACKAGING_RULE_KEY, TODAY),
  },
  issuedAt: AT,
  issuedBy: { userId: "user-1", name: "Omar Haddad" },
};

function swapIdentity(status: "issued" | "draft" = "issued") {
  return documentIdentity({
    documentRenderId: "render-1",
    documentType: "swap_record",
    status,
    templateKey: SWAP_RECORD_TEMPLATE.templateKey,
    templateVersion: SWAP_RECORD_TEMPLATE.templateVersion,
    renderedAt: AT,
    timeZone: ZONE,
    producer: "test",
    draftNotice: "",
  });
}

function prohibited(texts: readonly string[]): readonly string[] {
  return texts.filter((text) =>
    PROHIBITED_MOBILITY_PATTERNS.some((pattern) => pattern.test(text)),
  );
}

describe("the swap record (Rules 11.10, 11.11)", () => {
  it("names the battery, its waste class and what the van needs", () => {
    const build = buildSwapRecordContent(SWAP);
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    const record = build.outcome.result;
    expect(record.notAShippingPaper).toBe(NOT_A_SHIPPING_PAPER);
    expect(record.battery.partNumber).toBe("LM-25V17-LI");
    expect(record.classification.label).toBe("Light waste category");
    expect(record.workVehicle.answer).toBe("fits_with_conditions");
    expect(
      record.workVehicle.conditions.every((line) => line.check === "You check"),
    ).toBe(true);
    expect(record.container).toEqual({
      code: "C-0099",
      clockStart: "2026-12-23",
    });
    expect(record.handLines).toEqual([
      "Taken from",
      "Handed over by",
      "Signature",
      "Date",
    ]);
    expect(record.sourceReference).toContain("SCOOTER-SERIAL-1");
    // The work-vehicle version and the classification's both stand behind it.
    expect(build.outcome.ruleVersionsApplied.map((v) => v.ruleKey)).toEqual([
      "classification.waste_stream",
      WORK_VEHICLE_RULE_KEY,
    ]);
  });

  it("prints the classification rule's plain name, never its key (D-86 #19)", () => {
    const named = buildSwapRecordContent(SWAP);
    const unnamed = buildSwapRecordContent({ ...SWAP, ruleNames: {} });
    if (!named.ok || !unnamed.ok) throw new Error("swap record did not build");
    expect(named.outcome.result.classification.versions).toEqual([
      {
        text: "Waste stream by chemistry and condition, version 2026",
        citation: "A test citation",
      },
    ]);
    expect(unnamed.outcome.result.classification.versions[0]?.text).toBe(
      "Rule name not on file, version 2026",
    );
    for (const build of [named, unnamed]) {
      expect(swapRecordText(build.outcome.result).join("\n")).not.toContain(
        "classification.waste_stream",
      );
    }
  });

  it("a damaged lithium pack that is also full hazardous needs a shipment (D-86 #20)", () => {
    const build = buildSwapRecordContent({
      ...SWAP,
      record: { ...SWAP.record, ddrFlags: ["damaged"] },
      decision:
        SWAP.decision === null
          ? null
          : { ...SWAP.decision, wasteClassification: "fully_regulated" },
    });
    if (!build.ok) throw new Error("swap record did not build");
    const work = build.outcome.result.workVehicle;
    expect(work.answerLabel).toBe("Doesn't fit");
    expect(work.needsShipment).toContain("needs a shipment");
    expect(work.doNotRely).not.toBeNull();
    expect(work.damagedPackaging?.kind).toBe("on_file");
    expect(
      buildSwapRecordPayload({
        content: build.outcome,
        document: swapIdentity(),
      }).ok,
    ).toBe(true);
  });

  it("refuses, naming each, while identification or classification is unfinished", () => {
    const unconfirmed = buildSwapRecordContent({
      ...SWAP,
      record: {
        ...SWAP.record,
        status: "pending_review",
        chemistryConfirmed: false,
      },
    });
    expect(unconfirmed.ok).toBe(false);
    if (!unconfirmed.ok)
      expect(unconfirmed.missing).toContain("identification");
    const unclassified = buildSwapRecordContent({ ...SWAP, decision: null });
    expect(unclassified.ok).toBe(false);
    if (!unclassified.ok)
      expect(unclassified.missing).toEqual(["classification"]);
  });

  it("never reads Fits for a damaged lithium pack, and prints its packaging", () => {
    const build = buildSwapRecordContent({
      ...SWAP,
      record: { ...SWAP.record, ddrFlags: ["damaged"] },
    });
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    const work = build.outcome.result.workVehicle;
    expect(work.answer).toBe("undetermined");
    expect(work.answerLabel).toBe("Can't tell");
    expect(work.doNotRely).not.toBeNull();
    expect(work.damagedPackaging?.kind).toBe("on_file");
  });

  it("stamps an issued identity, and refuses a draft (no draft, Rule 11.10)", () => {
    const build = buildSwapRecordContent(SWAP);
    if (!build.ok) throw new Error("swap record did not build");
    expect(
      buildSwapRecordPayload({
        content: build.outcome,
        document: swapIdentity(),
      }).ok,
    ).toBe(true);
    const draft = buildSwapRecordPayload({
      content: build.outcome,
      document: swapIdentity("draft"),
    });
    expect(draft.ok).toBe(false);
  });

  it("says nothing Rule 11.19 or Rule 1.25 forbids", () => {
    for (const flags of [[], ["damaged"]]) {
      const build = buildSwapRecordContent({
        ...SWAP,
        record: { ...SWAP.record, ddrFlags: flags },
      });
      if (!build.ok) throw new Error("swap record did not build");
      expect(prohibited(swapRecordText(build.outcome.result))).toEqual([]);
    }
  });
});

function packetInputs(
  entryId: string,
  answers: Partial<AirTravelPacketInputs["answers"]> = {},
): AirTravelPacketInputs {
  return {
    entry: entryFacts(entryId),
    answers: { ...SOUND, ...answers },
    device: {
      makerAndModel: null,
      totalWeight: null,
      size: null,
      partsComeOff: null,
      disconnectPower: "Key switch off",
      freewheel: null,
    },
    recallCheck: { kind: "no_match" },
    rule: federalRule(AIR_TRAVEL_RULE_KEY, TODAY),
    airProhibitionCitation: "49 CFR 173.185(f)",
    organization: { id: "org-1", name: "Test Org", timeZone: ZONE },
    madeAt: AT,
    madeBy: { userId: "user-1", name: "Omar Haddad" },
  };
}

describe("the air travel packet (Rules 11.13–11.19)", () => {
  it("1,280 Wh, protected: travels installed, with no energy limit", () => {
    const build = buildAirTravelPacketContent(packetInputs(CATALOG.lm26v50Lfp));
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    const packet = build.outcome.result;
    expect(packet.outcome.label).toBe("Travels installed");
    expect(packet.energy.limit).toBe("The rule states no energy limit");
    expect(packet.energy.calculation).toBe("25.6 V × 50 Ah = 1280 Wh");
    expect(packet.packageMark).toBeNull();
    expect(packet.scope).toContain("United States federal rules only");
    expect(packet.airlineNotes.heading).toBe(
      "Your airline may have stricter rules. Call before you fly.",
    );
  });

  it("leaves a device fact nobody gave as a blank line, on the card too (D-86 #18)", () => {
    const build = buildAirTravelPacketContent(packetInputs(CATALOG.lm26v50Lfp));
    if (!build.ok) throw new Error("packet did not build");
    const packet = build.outcome.result;
    expect(
      packet.device.find((fact) => fact.fact === "Size")?.value,
    ).toBeNull();
    expect(packet.deviceCard.freewheel).toBeNull();
    expect(packet.deviceCard.disconnectPower).toBe("Key switch off");
    expect(airTravelPacketText(packet).join("\n")).not.toContain("Not given");
  });

  it("prints an airline note only for its kind of battery (D-86 #17)", () => {
    const lithium = buildAirTravelPacketContent(
      packetInputs(CATALOG.lm26v50Lfp),
    );
    const lead = buildAirTravelPacketContent(
      packetInputs(CATALOG.rm12v12Agm, { markedNonSpillable: "yes" }),
    );
    if (!lithium.ok || !lead.ok) throw new Error("packet did not build");
    expect(lithium.outcome.result.airlineNotes.notes).toHaveLength(3);
    const leadNotes = lead.outcome.result.airlineNotes;
    expect(leadNotes.notes).toEqual([]);
    expect(leadNotes.heading).toBe(
      "Your airline may have stricter rules. Call before you fly.",
    );
    expect(leadNotes.caption).toBe(
      "No airline note is on file for this kind of battery.",
    );
    expect(airTravelPacketText(lead.outcome.result).join("\n")).not.toContain(
      "300 Wh",
    );
  });

  it("a removed sealed lead-acid battery prints the package mark", () => {
    const build = buildAirTravelPacketContent(
      packetInputs(CATALOG.rm12v12Agm, {
        deviceProtectsBattery: "no",
        markedNonSpillable: "yes",
      }),
    );
    expect(build.ok).toBe(true);
    if (!build.ok) return;
    expect(build.outcome.result.packageMark?.text).toBe("NONSPILLABLE BATTERY");
    expect(build.outcome.result.outcome.value).toBe("remove_pack");
  });

  it("is a refusal naming each stop, never a payload, when something stops it", () => {
    const build = buildAirTravelPacketContent(
      packetInputs(CATALOG.lm26v50Lfp, { damageFindings: ["swelling"] }),
    );
    expect(build.ok).toBe(false);
    if (build.ok) return;
    expect(build.stops.map((stop) => stop.code)).toEqual(["damage"]);
    const unsure = buildAirTravelPacketContent(
      packetInputs(CATALOG.lm25v17Li, { deviceProtectsBattery: "no" }),
    );
    expect(unsure.ok).toBe(false);
  });

  it("keeps no traveller: no field of it names a person, a contact, a flight or health", () => {
    const build = buildAirTravelPacketContent(packetInputs(CATALOG.lm25v11Li));
    if (!build.ok) throw new Error("packet did not build");
    const keys = JSON.stringify(build.outcome).toLowerCase();
    for (const word of [
      "traveller_name",
      "travellername",
      "flight",
      "phone",
      "email",
      "health",
      "passenger",
    ]) {
      expect(keys).not.toContain(word);
    }
  });

  it("says nothing Rule 11.19 or Rule 1.25 forbids", () => {
    for (const [entry, answers] of [
      [CATALOG.lm26v50Lfp, {}],
      [CATALOG.lm25v11Li, { deviceProtectsBattery: "no" as const }],
      [
        CATALOG.rm12v12Agm,
        {
          deviceProtectsBattery: "no" as const,
          markedNonSpillable: "yes" as const,
        },
      ],
    ] as const) {
      const build = buildAirTravelPacketContent(packetInputs(entry, answers));
      if (!build.ok) throw new Error(`packet did not build for ${entry}`);
      expect(prohibited(airTravelPacketText(build.outcome.result))).toEqual([]);
    }
  });

  it("refuses a render payload with an outcome that issues no packet", () => {
    const build = buildAirTravelPacketContent(packetInputs(CATALOG.lm26v50Lfp));
    if (!build.ok) throw new Error("packet did not build");
    const tampered = {
      ...build.outcome,
      result: {
        ...build.outcome.result,
        outcome: {
          ...build.outcome.result.outcome,
          value: "not_allowed" as const,
        },
      },
    };
    const payload = buildAirTravelPacketPayload({
      content: tampered,
      document: documentIdentity({
        documentRenderId: "render-2",
        documentType: "air_travel_packet",
        status: "issued",
        templateKey: AIR_TRAVEL_PACKET_TEMPLATE.templateKey,
        templateVersion: AIR_TRAVEL_PACKET_TEMPLATE.templateVersion,
        renderedAt: AT,
        timeZone: ZONE,
        producer: "test",
        draftNotice: "",
      }),
    });
    expect(payload.ok).toBe(false);
    if (!payload.ok) expect(payload.missing).toContain("outcome");
  });
});

describe("the seeded documents (spec §6)", () => {
  it("are Omar's, dated after the seeded pack, and read back from their snapshots", () => {
    const [swap, packet] = MOBILITY_SEED.documentRenders;
    expect(swap?.id).toBe(DOCUMENT_RENDER.cascadeSwapRecord);
    expect(packet?.id).toBe(DOCUMENT_RENDER.cascadeAirTravelPacket);
    for (const render of MOBILITY_SEED.documentRenders) {
      expect(render.renderedAt > "2026-10-05T16:30:00.000Z").toBe(true);
    }
    expect(swap?.templateKey).toBe(SWAP_RECORD_TEMPLATE.templateKey);
    expect(packet?.templateKey).toBe(AIR_TRAVEL_PACKET_TEMPLATE.templateKey);
    expect(swap?.templateVersion).toBe(SWAP_RECORD_TEMPLATE.templateVersion);
    expect(packet?.templateVersion).toBe(
      AIR_TRAVEL_PACKET_TEMPLATE.templateVersion,
    );
    const storedSwap =
      swap === undefined ? null : readStoredSwapRecord(swap.inputSnapshot);
    expect(storedSwap?.workVehicle.answer).toBe("fits_with_conditions");
    const storedPacket =
      packet === undefined
        ? null
        : readStoredAirTravelPacket(packet.inputSnapshot);
    expect(storedPacket?.outcome.value).toBe("travels_installed");
    expect(packet?.catalogEntryId).toBe(CATALOG.lm26v50Lfp);
  });
});
