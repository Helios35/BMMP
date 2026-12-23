import { describe, expect, it } from "vitest";

import { CATALOG } from "@/data/mock/fixtures/ids";
import {
  energyCalculation,
  evaluateAirTravel,
  packetMayIssue,
  type AirTravelAnswers,
  type AirTravelEntryFacts,
  type AirTravelEvaluationInput,
  type AirTravelPayload,
} from "@/domain/mobility";

import { SOUND, airTravelPayload, entryFacts } from "./support";

/**
 * The air travel outcome — Rules 11.13–11.17; T-75; spec §6's unit tests.
 * Every limit is Appendix D.1's own, read from the fixture version (Rule
 * 11.4); nothing here writes a watt-hour figure into the rule.
 */

const RULE: AirTravelPayload = airTravelPayload();
const DDR_AIR = "49 CFR 173.185(f)";

function evaluate(
  entry: AirTravelEntryFacts,
  answers: Partial<AirTravelAnswers> = {},
  extra: Partial<AirTravelEvaluationInput> = {},
) {
  return evaluateAirTravel({
    rule: RULE,
    entry,
    answers: { ...SOUND, ...answers },
    recallCheck: { kind: "no_match" },
    airProhibitionCitation: DDR_AIR,
    ...extra,
  });
}

const LITHIUM_1280 = entryFacts(CATALOG.lm26v50Lfp);
const LITHIUM_292 = entryFacts(CATALOG.lm25v11Li);
const LITHIUM_438 = entryFacts(CATALOG.lm25v17Li);
const LITHIUM_151 = entryFacts(CATALOG.lm25v6Li);
const LITHIUM_NO_SUMMARY = entryFacts(CATALOG.lm25v10Li);
const SEALED_LEAD = entryFacts(CATALOG.rm12v35Agm);

/** A lithium entry with a chosen energy — the calculation and the rated figure agree. */
function lithiumAt(wattHours: string): AirTravelEntryFacts {
  return {
    ...LITHIUM_292,
    nominalVoltageV: null,
    ratedCapacityAh: null,
    ratedEnergyWh: wattHours,
  };
}

const stopCodes = (evaluation: ReturnType<typeof evaluate>) =>
  evaluation.stops.map((stop) => stop.code);

describe("Rule 11.16 — every row of the outcome table", () => {
  it("lithium ion, protected by the device: Travels installed, with no energy limit", () => {
    const result = evaluate(LITHIUM_1280);
    expect(result.outcome).toBe("travels_installed");
    expect(result.limit?.wh).toBeNull();
    expect(result.stops).toEqual([]);
    expect(packetMayIssue(result)).toBe(true);
  });

  it("lithium ion within the limit, not protected: Remove and carry on", () => {
    const result = evaluate(LITHIUM_292, { deviceProtectsBattery: "no" });
    expect(result.outcome).toBe("remove_carry_on");
    expect(packetMayIssue(result)).toBe(true);
  });

  it("lithium ion over the limit, not protected: Not allowed under this rule", () => {
    const result = evaluate(LITHIUM_438, { deviceProtectsBattery: "no" });
    expect(result.outcome).toBe("not_allowed");
    expect(stopCodes(result)).toEqual(["not_allowed"]);
    expect(result.stops[0]?.citation).toBe("49 CFR 175.10(a)(17)(v)(D)");
    expect(packetMayIssue(result)).toBe(false);
  });

  it("sealed lead-acid, marked non-spillable, protected: Travels installed", () => {
    const result = evaluate(SEALED_LEAD, { markedNonSpillable: "yes" });
    expect(result.outcome).toBe("travels_installed");
    expect(result.asked).toContain("non_spillable");
  });

  it("sealed lead-acid, marked non-spillable, not protected: Remove and pack", () => {
    const result = evaluate(SEALED_LEAD, {
      markedNonSpillable: "yes",
      deviceProtectsBattery: "no",
    });
    expect(result.outcome).toBe("remove_pack");
    expect(result.family?.removed.packageMark).toBe("NONSPILLABLE BATTERY");
  });

  it("any battery, Not sure: Can't tell", () => {
    for (const entry of [LITHIUM_1280, SEALED_LEAD]) {
      const result = evaluate(entry, {
        deviceProtectsBattery: "not_sure",
        markedNonSpillable: "yes",
      });
      expect(result.outcome).toBe("undetermined");
      expect(stopCodes(result)).toContain("undetermined");
    }
  });

  it("any battery, a fact missing: Can't tell", () => {
    const noEnergy: AirTravelEntryFacts = {
      ...LITHIUM_292,
      nominalVoltageV: null,
      ratedCapacityAh: null,
      ratedEnergyWh: null,
    };
    const result = evaluate(noEnergy, { deviceProtectsBattery: "no" });
    expect(result.outcome).toBe("undetermined");
    expect(packetMayIssue(result)).toBe(false);
  });
});

describe("Rule 11.17 — every stop, each on its own", () => {
  it("damage: a damaged-or-defective finding stops it, even inside the device", () => {
    const result = evaluate(LITHIUM_1280, { damageFindings: ["swelling"] });
    expect(stopCodes(result)).toEqual(["damage"]);
    expect(result.stops[0]?.words).toBe(
      "A damaged battery can't fly, even inside the device.",
    );
    expect(result.stops[0]?.citation).toBe(DDR_AIR);
    expect(result.outcome).toBe("not_allowed");
    expect(packetMayIssue(result)).toBe(false);
  });

  it("a cosmetic finding alone stops nothing (T-29)", () => {
    const result = evaluate(LITHIUM_1280, { damageFindings: ["corrosion"] });
    expect(result.stops).toEqual([]);
    expect(packetMayIssue(result)).toBe(true);
  });

  it("recall: a recalled battery stops it", () => {
    const result = evaluate(LITHIUM_1280, { recalledOrReturning: "yes" });
    expect(stopCodes(result)).toEqual(["recall"]);
    expect(result.outcome).toBe("not_allowed");
  });

  it("a possible recall answered 'part of it' stops it as a recall", () => {
    const result = evaluate(
      LITHIUM_1280,
      { possibleRecall: "part_of_it" },
      {
        recallCheck: {
          kind: "possible_match",
          recalls: [{ recallNumber: "26-087", title: "A recall", url: null }],
        },
      },
    );
    expect(stopCodes(result)).toEqual(["recall"]);
  });

  it("a possible recall answered 'Not sure' stops it", () => {
    const result = evaluate(
      LITHIUM_1280,
      { possibleRecall: "not_sure" },
      {
        recallCheck: {
          kind: "possible_match",
          recalls: [{ recallNumber: "26-087", title: "A recall", url: null }],
        },
      },
    );
    expect(stopCodes(result)).toEqual(["possible_recall"]);
    expect(result.stops[0]?.words).toContain("26-087");
    expect(result.outcome).toBe("undetermined");
  });

  it("a possible recall answered 'isn't part of it' lets it through", () => {
    const result = evaluate(
      LITHIUM_1280,
      { possibleRecall: "not_part_of_it" },
      {
        recallCheck: {
          kind: "possible_match",
          recalls: [{ recallNumber: "26-087", title: "A recall", url: null }],
        },
      },
    );
    expect(result.asked).toContain("possible_recall");
    expect(packetMayIssue(result)).toBe(true);
  });

  it("a recall check that fails stops it, and offers Try again", () => {
    const result = evaluate(
      LITHIUM_1280,
      {},
      { recallCheck: { kind: "failed", reason: "source_unavailable" } },
    );
    expect(stopCodes(result)).toEqual(["recall_check_failed"]);
    expect(result.stops[0]?.canTryAgain).toBe(true);
    expect(result.outcome).toBe("undetermined");
  });

  it("an entry with no model or part number stops it: no check ran (D-86 #21)", () => {
    const result = evaluate(
      LITHIUM_1280,
      {},
      { recallCheck: { kind: "nothing_to_match" } },
    );
    expect(stopCodes(result)).toEqual(["recall_not_searchable"]);
    expect(result.stops[0]?.words).toContain("can't be checked for recalls");
    // Asking again can't help: the entry has nothing to search on.
    expect(result.stops[0]?.canTryAgain).toBe(false);
    expect(result.outcome).toBe("undetermined");
    expect(packetMayIssue(result)).toBe(false);
  });

  it("no UN 38.3 test summary on file for a lithium model stops it: Can't tell (D-86 #2)", () => {
    const result = evaluate(LITHIUM_NO_SUMMARY);
    expect(stopCodes(result)).toEqual(["no_test_summary"]);
    expect(result.outcome).toBe("undetermined");
    expect(packetMayIssue(result)).toBe(false);
    expect(result.stops[0]?.citation).toContain("175.10(a)(17)(i)");
  });

  it("a sealed lead-acid battery not marked non-spillable stops it", () => {
    const result = evaluate(SEALED_LEAD, { markedNonSpillable: "no" });
    expect(stopCodes(result)).toEqual(["not_non_spillable"]);
    expect(result.outcome).toBe("not_allowed");
  });

  it("a chemistry the rule version doesn't cover stops it: Can't tell (D-86 #2)", () => {
    for (const chemistry of ["lithium_metal", "lead_acid_flooded", "nimh"]) {
      const result = evaluate({ ...LITHIUM_1280, chemistry });
      expect(stopCodes(result)).toEqual(["chemistry_not_covered"]);
      expect(result.outcome).toBe("undetermined");
      expect(packetMayIssue(result)).toBe(false);
    }
  });

  it("damage or a recall still reads Not allowed where something else can't be told", () => {
    for (const answers of [
      { damageFindings: ["swelling"] },
      { recalledOrReturning: "yes" as const },
    ]) {
      expect(evaluate(LITHIUM_NO_SUMMARY, answers).outcome).toBe("not_allowed");
      expect(
        evaluate({ ...LITHIUM_1280, chemistry: "nimh" }, answers).outcome,
      ).toBe("not_allowed");
      expect(
        evaluate(LITHIUM_1280, answers, {
          recallCheck: { kind: "nothing_to_match" },
        }).outcome,
      ).toBe("not_allowed");
    }
  });

  it("more spares than the rule allows stops it", () => {
    const result = evaluate(LITHIUM_292, { spareCount: 3 });
    expect(stopCodes(result)).toEqual(["too_many_spares"]);
    expect(result.stops[0]?.citation).toBe("49 CFR 175.10(a)(17)(v)(E)");
  });

  it("no rule version in force stops it", () => {
    const result = evaluate(LITHIUM_1280, {}, { rule: null });
    expect(stopCodes(result)).toEqual(["no_rule_version"]);
    expect(result.outcome).toBe("undetermined");
  });

  it("an outcome of Not allowed or Can't tell never issues", () => {
    expect(
      packetMayIssue(evaluate(LITHIUM_438, { deviceProtectsBattery: "no" })),
    ).toBe(false);
    expect(
      packetMayIssue(
        evaluate(LITHIUM_1280, { deviceProtectsBattery: "not_sure" }),
      ),
    ).toBe(false);
  });
});

describe("Rule 11.15 — the limits at their edges", () => {
  it("300 Wh exactly is within the removed-battery limit; a thousandth over is not", () => {
    expect(
      evaluate(lithiumAt("300.000"), { deviceProtectsBattery: "no" }).outcome,
    ).toBe("remove_carry_on");
    expect(
      evaluate(lithiumAt("300.001"), { deviceProtectsBattery: "no" }).outcome,
    ).toBe("not_allowed");
  });

  it("160 Wh exactly with two spares fits; a thousandth over does not", () => {
    expect(evaluate(lithiumAt("160.000"), { spareCount: 2 }).stops).toEqual([]);
    expect(
      stopCodes(evaluate(lithiumAt("160.001"), { spareCount: 2 })),
    ).toEqual(["too_many_spares"]);
    // One spare up to 300 Wh is the other permitted line.
    expect(evaluate(lithiumAt("160.001"), { spareCount: 1 }).stops).toEqual([]);
  });

  it("LM-25V6 can travel as one of two spares (Appendix D.5)", () => {
    expect(evaluate(LITHIUM_151, { spareCount: 2 }).stops).toEqual([]);
  });
});

describe("Rule 11.15 — the larger energy is used", () => {
  it("uses the rated energy where it is above volts × amp-hours", () => {
    const energy = energyCalculation({
      nominalVoltageV: "25.200",
      ratedCapacityAh: "10.000",
      ratedEnergyWh: "260.000",
    });
    expect(energy.calculatedWh).toBe("252.000");
    expect(energy.usedWh).toBe("260.000");
    expect(energy.basis).toBe("rated");
  });

  it("reads 'equal' where the two agree", () => {
    const energy = energyCalculation({
      nominalVoltageV: "25.200",
      ratedCapacityAh: "10.000",
      ratedEnergyWh: "252.000",
    });
    expect(energy.usedWh).toBe("252.000");
    expect(energy.basis).toBe("equal");
  });

  it("uses the calculation where it is above the rated energy", () => {
    const energy = energyCalculation({
      nominalVoltageV: "25.200",
      ratedCapacityAh: "12.000",
      ratedEnergyWh: "290.000",
    });
    expect(energy.usedWh).toBe("302.400");
    expect(energy.basis).toBe("calculated");
    // …and the larger figure is the one the limit meets.
    const result = evaluate(
      { ...LITHIUM_292, ratedCapacityAh: "12.000", ratedEnergyWh: "290.000" },
      { deviceProtectsBattery: "no" },
    );
    expect(result.outcome).toBe("not_allowed");
  });

  it("has no energy with neither figure on file", () => {
    expect(
      energyCalculation({
        nominalVoltageV: null,
        ratedCapacityAh: null,
        ratedEnergyWh: null,
      }).basis,
    ).toBe("none");
  });
});

describe("Rules 11.14, 11.19 — what the person answers, and what never decides", () => {
  it("nothing is preselected: with no answers, every question reads unanswered", () => {
    const result = evaluateAirTravel({
      rule: RULE,
      entry: SEALED_LEAD,
      answers: {
        damageFindings: [],
        recalledOrReturning: null,
        deviceProtectsBattery: null,
        installedCount: null,
        spareCount: null,
        markedNonSpillable: null,
        possibleRecall: null,
      },
      recallCheck: { kind: "no_match" },
      airProhibitionCitation: DDR_AIR,
    });
    expect(result.unanswered).toEqual([
      "damage",
      "recalled",
      "protects",
      "counts",
      "non_spillable",
    ]);
    expect(packetMayIssue(result)).toBe(false);
  });

  it("asks the non-spillable question only where the rule requires the mark", () => {
    expect(evaluate(LITHIUM_1280).asked).not.toContain("non_spillable");
  });

  it("an airline note never changes the outcome", () => {
    const withoutNotes: AirTravelPayload = { ...RULE, airlineNotes: [] };
    for (const [entry, answers] of [
      [LITHIUM_1280, {}],
      [LITHIUM_438, { deviceProtectsBattery: "no" as const }],
      [LITHIUM_292, { deviceProtectsBattery: "no" as const }],
    ] as const) {
      expect(
        evaluateAirTravel({
          rule: withoutNotes,
          entry,
          answers: { ...SOUND, ...answers },
          recallCheck: { kind: "no_match" },
          airProhibitionCitation: DDR_AIR,
        }).outcome,
      ).toBe(evaluate(entry, answers).outcome);
    }
  });
});
