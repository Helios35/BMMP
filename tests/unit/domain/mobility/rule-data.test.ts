import { describe, expect, it } from "vitest";

import * as FIXTURES from "@/data/mock/fixtures";
import { RULE_VERSION } from "@/data/mock/fixtures/ids";
import {
  AIR_TRAVEL_RULE_KEY,
  WORK_VEHICLE_RULE_KEY,
  airTravelPayloadOf,
  parseAirTravelPayload,
  workVehiclePayloadOf,
} from "@/domain/mobility";
import { UN_TRANSPORT_IDENTIFIERS } from "@/domain/taxonomy/un-transport-identifier";
import {
  TRANSPORT_IDENTIFIERS_RULE_KEY,
  isAcceptedShippingIdentifier,
  parseTransportIdentifiersPayload,
  readShippingIdentifier,
  shippingIdentifierOptions,
  transportIdentifiersOf,
} from "@/domain/transport/identifiers";
import { buildBasicDescription } from "@/domain/transport/basic-description";

import { TODAY, federalRule } from "./support";

/**
 * Appendix D's rule data — spec §6: "every Appendix D version parses, and a
 * draft never applies". UN2800 is rule data, never a T-17 value (D-20 RN-6;
 * D-85 #4).
 */

function version(id: string) {
  const found = FIXTURES.ruleVersions.find((row) => row.id === id);
  if (found === undefined) throw new Error(`no version ${id}`);
  return found;
}

describe("Appendix D — every version parses", () => {
  it("D.1 and D.2 parse as transport.air_travel_mobility.v1", () => {
    for (const id of [
      RULE_VERSION.airTravelMobility2024,
      RULE_VERSION.airTravelMobilityHm215sDraft,
    ]) {
      const parsed = airTravelPayloadOf(version(id));
      expect(parsed.ok, parsed.ok ? "" : parsed.issues.join("; ")).toBe(true);
    }
  });

  it("refuses an airline note that names no kind of battery, or one the rule doesn't have (D-86 #17)", () => {
    const { payload } = version(RULE_VERSION.airTravelMobility2024);
    const note = {
      text: "A test note.",
      source: "A test source",
      from: "2026-01-01",
    };
    const withNotes = (notes: readonly unknown[]) =>
      parseAirTravelPayload({
        ...(payload as Record<string, unknown>),
        airlineNotes: notes,
      }).ok;
    expect(withNotes([{ ...note, families: ["lithium_ion"] }])).toBe(true);
    expect(withNotes([note])).toBe(false);
    expect(withNotes([{ ...note, families: [] }])).toBe(false);
    expect(withNotes([{ ...note, families: ["not_a_family"] }])).toBe(false);
  });

  it("D.3 parses as transport.work_vehicle.v1", () => {
    const parsed = workVehiclePayloadOf(version(RULE_VERSION.workVehicle2026));
    expect(parsed.ok, parsed.ok ? "" : parsed.issues.join("; ")).toBe(true);
  });

  it("D.4 parses as transport.identifiers.v1, and lists UN2800", () => {
    const parsed = parseTransportIdentifiersPayload(
      version(RULE_VERSION.transportIdentifiers2026).payload,
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.identifiers.map((entry) => entry.value)).toEqual(["un2800"]);
    expect(parsed.identifiers[0]).toMatchObject({
      label: "UN2800",
      chemistries: ["lead_acid_sealed"],
      hazardClass: "8",
      packingGroup: "not_applicable",
      citation: "49 CFR 172.101",
    });
  });

  it("refuses a payload that repeats a T-17 value as rule data", () => {
    expect(
      parseTransportIdentifiersPayload({
        identifiers: [
          {
            value: "un3480",
            label: "UN3480",
            chemistries: ["li_nmc"],
            properShippingName: "Lithium ion batteries",
            hazardClass: "9",
            packingGroup: "not_applicable",
            citation: "x",
          },
        ],
      }).ok,
    ).toBe(false);
  });
});

describe("a draft never applies (T-42)", () => {
  it("resolves D.1, not the HM-215S draft, for air travel", () => {
    expect(federalRule(AIR_TRAVEL_RULE_KEY, TODAY)?.version.ruleVersionId).toBe(
      RULE_VERSION.airTravelMobility2024,
    );
    expect(
      federalRule(AIR_TRAVEL_RULE_KEY, "2030-01-01")?.version.ruleVersionId,
    ).toBe(RULE_VERSION.airTravelMobility2024);
  });

  it("resolves the published DDR packaging, never the lead-acid draft", () => {
    expect(
      federalRule("transport.ddr_packaging", "2030-01-01")?.version
        .ruleVersionId,
    ).toBe(RULE_VERSION.federalDdrPackaging2026v2);
  });

  it("has no work-vehicle rule before 3 September 2026", () => {
    expect(federalRule(WORK_VEHICLE_RULE_KEY, "2026-09-02")).toBeNull();
    expect(
      federalRule(WORK_VEHICLE_RULE_KEY, "2026-09-03")?.version.ruleVersionId,
    ).toBe(RULE_VERSION.workVehicle2026);
  });
});

describe("UN2800 is rule data, not a T-17 value", () => {
  const identifiers = transportIdentifiersOf(
    federalRule(TRANSPORT_IDENTIFIERS_RULE_KEY, TODAY),
  );

  it("is not on T-17's list", () => {
    expect(UN_TRANSPORT_IDENTIFIERS as readonly string[]).not.toContain(
      "un2800",
    );
  });

  it("reads from the version in force, and from nothing else", () => {
    expect(readShippingIdentifier("un2800", identifiers)).toEqual({
      value: "un2800",
      label: "UN2800",
      source: "rule",
    });
    expect(readShippingIdentifier("un2800", [])).toBeNull();
    expect(readShippingIdentifier("un3480", [])).toMatchObject({
      label: "UN3480",
      source: "taxonomy",
    });
    expect(readShippingIdentifier("not_assigned", identifiers)).toBeNull();
  });

  it("is a choice P6 may store, and an unknown value is not", () => {
    expect(isAcceptedShippingIdentifier("un2800", identifiers)).toBe(true);
    expect(isAcceptedShippingIdentifier("un2794", identifiers)).toBe(false);
    expect(
      shippingIdentifierOptions(identifiers).map((option) => option.value),
    ).toContain("un2800");
  });

  it("prints the rule's label on a shipping paper line", () => {
    expect(
      buildBasicDescription(
        {
          unIdentifier: "un2800",
          unIdentifierLabel: "UN2800",
          properShippingName: "Batteries, wet, non-spillable, electric storage",
          hazardClass: "8",
          packingGroup: "not_applicable",
        },
        ["un_identifier", "proper_shipping_name", "hazard_class"],
      ),
    ).toBe("UN2800, Batteries, wet, non-spillable, electric storage, 8");
  });
});

describe("Appendix D.5 — the nine catalog entries", () => {
  const mobility = FIXTURES.catalogEntries.filter(
    (entry) =>
      entry.manufacturerName === "Larkfell Mobility" ||
      entry.partNumber?.startsWith("RM-12V") === true,
  );

  it("adds nine published small_mobility entries with a full shipping identity", () => {
    expect(mobility).toHaveLength(9);
    for (const entry of mobility) {
      expect(entry.status).toBe("published");
      expect(entry.applicationClass).toBe("small_mobility");
      for (const field of [
        entry.nominalVoltageV,
        entry.ratedCapacityAh,
        entry.ratedEnergyWh,
        entry.massKg,
        entry.unIdentifier,
        entry.properShippingName,
        entry.hazardClass,
      ]) {
        expect(field).not.toBeNull();
      }
      expect(entry.removability).not.toBe("unknown");
    }
  });

  it("marks only LM-25V10's test summary as not on file among the lithium entries", () => {
    const missing = mobility
      .filter((entry) => entry.chemistry !== "lead_acid_sealed")
      .filter((entry) => entry.un383SummaryUrl === null)
      .map((entry) => entry.partNumber);
    expect(missing).toEqual(["LM-25V10-LI"]);
  });

  it("keeps RM-24V50's empty shipping identity (brief 15, landmines)", () => {
    const rm24 = FIXTURES.catalogEntries.find(
      (entry) => entry.partNumber === "RM-24V50-AGM",
    );
    expect(rm24?.unIdentifier).toBeNull();
  });
});
