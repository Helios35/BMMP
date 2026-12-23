import { describe, expect, it } from "vitest";

import {
  evaluateWorkVehicle,
  type WorkVehicleInput,
  type WorkVehiclePayload,
} from "@/domain/mobility";
import { readDdrPackagingRule } from "@/domain/transport/rule-data";

import { TODAY, federalRule, workVehiclePayload } from "./support";

/**
 * Carrying a pack back — Rule 11.11; T-76; spec §6's unit tests. Every mass,
 * condition and citation is Appendix D.3's, read from the fixture version.
 */

const RULE: WorkVehiclePayload = workVehiclePayload();
const DDR = (() => {
  const resolved = federalRule("transport.ddr_packaging", TODAY);
  return resolved === null ? null : readDdrPackagingRule(resolved);
})();

const SOUND_LEAD: WorkVehicleInput = {
  rule: RULE,
  chemistry: "lead_acid_sealed",
  massKg: "24.500",
  wasteClassification: "light_category",
  ddrFlags: [],
  testSummaryRef: null,
  ddrPackaging: DDR,
};

const SOUND_LITHIUM: WorkVehicleInput = {
  ...SOUND_LEAD,
  chemistry: "li_nmc",
  massKg: "3.000",
  testSummaryRef: "https://larkfell-mobility.example/un38-3/LM-25V17-LI.pdf",
};

describe("Rule 11.11 — every work-vehicle answer", () => {
  it("Fits, if the conditions are met: every condition printed with its citation", () => {
    const result = evaluateWorkVehicle(SOUND_LEAD);
    expect(result.answer).toBe("fits_with_conditions");
    expect(result.conditions.length).toBeGreaterThan(0);
    for (const condition of result.conditions) {
      expect(condition.citation.trim()).not.toBe("");
    }
    expect(result.conditions.map((line) => line.citation)).toContain(
      "49 CFR 173.6(b)(6)",
    );
    expect(evaluateWorkVehicle(SOUND_LITHIUM).answer).toBe(
      "fits_with_conditions",
    );
  });

  it("Doesn't fit: a pack classified full hazardous", () => {
    const result = evaluateWorkVehicle({
      ...SOUND_LEAD,
      wasteClassification: "fully_regulated",
    });
    expect(result.answer).toBe("does_not_fit");
    expect(result.reasons[0]?.citation).toBe(
      "49 CFR 171.8; 49 CFR 173.6(a)(5)",
    );
    expect(result.conditions).toEqual([]);
  });

  it("Doesn't fit: a pack heavier than the rule allows", () => {
    const result = evaluateWorkVehicle({ ...SOUND_LEAD, massKg: "30.001" });
    expect(result.answer).toBe("does_not_fit");
    expect(
      evaluateWorkVehicle({ ...SOUND_LEAD, massKg: "30.000" }).answer,
    ).toBe("fits_with_conditions");
  });

  it("Can't tell: a missing weight", () => {
    const result = evaluateWorkVehicle({ ...SOUND_LEAD, massKg: null });
    expect(result.answer).toBe("undetermined");
    expect(result.reasons[0]?.text).toContain("weight");
  });

  it("Can't tell: a lithium model with no test summary on file", () => {
    const result = evaluateWorkVehicle({
      ...SOUND_LITHIUM,
      testSummaryRef: null,
    });
    expect(result.answer).toBe("undetermined");
  });

  it("Can't tell: a chemistry the rule doesn't address, or no rule in force", () => {
    expect(
      evaluateWorkVehicle({ ...SOUND_LEAD, chemistry: "nimh" }).answer,
    ).toBe("undetermined");
    expect(evaluateWorkVehicle({ ...SOUND_LEAD, rule: null }).answer).toBe(
      "undetermined",
    );
  });
});

describe("Rule 11.11 — a damaged lithium pack never reads Fits", () => {
  for (const flags of [["damaged"], ["defective"], ["recalled"]]) {
    it(`reads Can't tell with ${flags.join(", ")}, and prints the damaged-battery packaging`, () => {
      for (const wasteClassification of ["light_category", "fully_regulated"]) {
        const result = evaluateWorkVehicle({
          ...SOUND_LITHIUM,
          ddrFlags: flags,
          wasteClassification,
        });
        expect(result.answer).toBe("undetermined");
        expect(result.answer).not.toBe("fits_with_conditions");
        expect(result.conditions).toEqual([]);
        expect(result.damagedPackaging?.kind).toBe("on_file");
      }
    });
  }

  it("says no packaging rule is on file where none is", () => {
    const result = evaluateWorkVehicle({
      ...SOUND_LITHIUM,
      ddrFlags: ["damaged"],
      ddrPackaging: null,
    });
    expect(result.answer).toBe("undetermined");
    expect(result.damagedPackaging).toEqual({ kind: "not_on_file" });
  });

  it("a damaged sealed lead-acid pack uses the rule's own damaged conditions (D.3)", () => {
    const result = evaluateWorkVehicle({
      ...SOUND_LEAD,
      ddrFlags: ["damaged"],
    });
    expect(result.answer).toBe("fits_with_conditions");
    expect(result.conditions.map((line) => line.citation)).toContain(
      "49 CFR 173.159(k)(1)",
    );
    expect(result.damagedPackaging).toBeNull();
  });
});
