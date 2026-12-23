import { describe, expect, it } from "vitest";

import {
  acceptReading,
  isTesterReading,
  listedMeasurements,
  measurementLine,
  measurementRows,
  readStoredReading,
  storedReading,
  withoutTesterReadings,
  type HealthTesterReading,
} from "@/domain/health-tester";
import {
  HEALTH_MEASUREMENT_LABELS,
  HEALTH_MEASUREMENTS,
} from "@/domain/taxonomy/health-measurement";

/**
 * What of a tester's reading is recorded and shown — Rules 10.3, 11.21, 11.25;
 * T-77; `TECHNICAL_SPEC.md` §12.4.
 */

const NOW = "2026-12-23T18:00:00.000Z";

function sent(
  overrides: Partial<HealthTesterReading> = {},
): HealthTesterReading {
  return {
    vendorCode: "test_maker",
    instrumentModel: "T-1",
    instrumentSerial: "T1-0001",
    deviceIdentifier: "SERIAL-1",
    readAt: "2026-12-23T17:00:00.000Z",
    measurements: { state_of_health_percent: 82 },
    vendorRaw: { anything: "at all" },
    ...overrides,
  };
}

describe("listedMeasurements (Rule 11.25)", () => {
  it("keeps the five T-77 measurements, in T-77's order", () => {
    const listed = listedMeasurements({
      cycle_count: 311,
      open_circuit_voltage_v: 25.1,
      internal_resistance_mohm: 20,
      remaining_capacity_ah: 40.5,
      state_of_health_percent: 82,
    });
    expect(Object.keys(listed)).toEqual([...HEALTH_MEASUREMENTS]);
  });

  it("drops a fire-risk percentage, a grade and anything else not in T-77", () => {
    expect(
      listedMeasurements({
        state_of_health_percent: 82,
        fire_risk_percent: 3,
        ignition_probability: 0.03,
        grade: "B",
        assessed_condition: "good",
      }),
    ).toEqual({ state_of_health_percent: 82 });
  });

  it("takes numbers only: no text, null, negative, NaN or infinity", () => {
    expect(
      listedMeasurements({
        state_of_health_percent: "82",
        remaining_capacity_ah: null,
        internal_resistance_mohm: -1,
        open_circuit_voltage_v: Number.NaN,
        cycle_count: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({});
    expect(listedMeasurements({ cycle_count: 0 })).toEqual({ cycle_count: 0 });
  });

  it("reads own keys only, so an inherited one is never a measurement", () => {
    const inherited = Object.create({ cycle_count: 5 }) as Record<
      string,
      unknown
    >;
    expect(listedMeasurements(inherited)).toEqual({});
  });
});

describe("measurementRows and measurementLine", () => {
  it("uses T-77's labels, unit included, and leaves out what was not measured", () => {
    const measurements = { cycle_count: 311, state_of_health_percent: 82 };
    expect(measurementRows(measurements)).toEqual([
      {
        key: "state_of_health_percent",
        label: HEALTH_MEASUREMENT_LABELS.state_of_health_percent,
        text: "82",
      },
      {
        key: "cycle_count",
        label: HEALTH_MEASUREMENT_LABELS.cycle_count,
        text: "311",
      },
    ]);
    expect(measurementLine(measurements)).toBe(
      "State of health (%): 82; Charge cycles: 311",
    );
  });
});

describe("acceptReading", () => {
  it("normalizes the read time to UTC, so one instant is one key", () => {
    const accepted = acceptReading(
      sent({ readAt: "2026-12-23T09:00:00-08:00" }),
      NOW,
    );
    expect(accepted.ok && accepted.reading.readAt).toBe(
      "2026-12-23T17:00:00.000Z",
    );
  });

  it("refuses a reading that does not say which tester, which battery or when", () => {
    const unreadable: readonly Partial<HealthTesterReading>[] = [
      { vendorCode: " " },
      { instrumentModel: "" },
      { instrumentSerial: "" },
      { deviceIdentifier: "  " },
      { deviceIdentifier: "x".repeat(101) },
      { instrumentModel: "x".repeat(101) },
      { readAt: "" },
      { readAt: "yesterday" },
      { readAt: "2026-13-40T00:00:00Z" },
      // No offset: nobody knows which instant was meant.
      { readAt: "2026-12-23T17:00:00" },
      { readAt: "2026-12-23" },
    ];
    for (const overrides of unreadable) {
      expect(
        acceptReading(sent(overrides), NOW),
        JSON.stringify(overrides),
      ).toEqual({ ok: false, reason: "unreadable" });
    }
  });

  it("refuses a reading with nothing in T-77, a fire-risk percentage included", () => {
    expect(
      acceptReading(sent({ measurements: { fire_risk_percent: 3 } }), NOW),
    ).toEqual({ ok: false, reason: "unreadable" });
  });

  it("allows a clock five minutes fast and no more", () => {
    expect(
      acceptReading(sent({ readAt: "2026-12-23T18:05:00.000Z" }), NOW).ok,
    ).toBe(true);
    expect(
      acceptReading(sent({ readAt: "2026-12-23T18:05:00.001Z" }), NOW),
    ).toEqual({ ok: false, reason: "read_in_future" });
  });
});

describe("storedReading and readStoredReading", () => {
  const accepted = acceptReading(
    sent({
      measurements: { state_of_health_percent: 82, fire_risk_percent: 3 },
      vendorRaw: { fire_risk_percent: 3 },
    }),
    NOW,
  );
  if (!accepted.ok) throw new Error("the reading is readable");

  it("stores the payload as received and never reads it back", () => {
    const stored = storedReading(accepted.reading, "Test Maker");
    expect(stored.received).toEqual({ fire_risk_percent: 3 });
    const read = readStoredReading(stored);
    expect(read).toEqual({
      makerName: "Test Maker",
      deviceIdentifier: "SERIAL-1",
      measurements: { state_of_health_percent: 82 },
    });
    expect(JSON.stringify(read)).not.toContain("fire_risk");
  });

  it("filters again on the way out, and refuses a shape it does not know", () => {
    expect(
      readStoredReading({
        makerName: "Test Maker",
        deviceIdentifier: "SERIAL-1",
        measurements: { cycle_count: 5, fire_risk_percent: 3 },
      })?.measurements,
    ).toEqual({ cycle_count: 5 });
    expect(readStoredReading(null)).toBeNull();
    expect(readStoredReading({ fire_risk_percent: 3 })).toBeNull();
  });
});

describe("withoutTesterReadings (Rule 11.21)", () => {
  it("leaves out readings and nothing else", () => {
    const rows = [
      { assessmentMethod: "visual_inspection" },
      { assessmentMethod: "instrument_reading" },
      { assessmentMethod: "model_assisted_visual" },
    ];
    expect(rows.map(isTesterReading)).toEqual([false, true, false]);
    expect(withoutTesterReadings(rows)).toEqual([rows[0], rows[2]]);
  });
});
