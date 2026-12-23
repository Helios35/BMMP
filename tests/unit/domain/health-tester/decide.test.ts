import { describe, expect, it } from "vitest";

import {
  decideReading,
  READING_REFUSAL_REASONS,
  type AcceptedReading,
  type MatchableBattery,
  type ReadingOnFile,
  type TesterRegistrationFacts,
} from "@/domain/health-tester";
import { BATTERY_RECORD_STATUSES } from "@/domain/taxonomy/battery-record-status";

/**
 * Whose reading, which battery, and whether it is on file — Rules 11.23,
 * 11.24; `TECHNICAL_SPEC.md` §12.4. It never guesses.
 */

const TESTER: TesterRegistrationFacts = {
  id: "tester-a",
  organizationId: "org-a",
  vendorCode: "test_maker",
  instrumentSerial: "T1-0001",
};

function reading(overrides: Partial<AcceptedReading> = {}): AcceptedReading {
  return {
    vendorCode: "test_maker",
    instrumentModel: "T-1",
    instrumentSerial: "T1-0001",
    deviceIdentifier: "SERIAL-1",
    readAt: "2026-12-23T17:00:00.000Z",
    measurements: { state_of_health_percent: 82 },
    received: {},
    ...overrides,
  };
}

function battery(overrides: Partial<MatchableBattery> = {}): MatchableBattery {
  return {
    id: "battery-1",
    organizationId: "org-a",
    recordNumber: "BR-0001",
    serialNumber: "SERIAL-1",
    status: "stored",
    ...overrides,
  };
}

function onFile(overrides: Partial<ReadingOnFile> = {}): ReadingOnFile {
  return {
    id: "reading-1",
    organizationId: "org-a",
    batteryRecordId: "battery-1",
    vendorCode: "test_maker",
    instrumentModel: "T-1",
    instrumentSerial: "T1-0001",
    deviceIdentifier: "SERIAL-1",
    readAt: "2026-12-23T17:00:00.000Z",
    measurements: { state_of_health_percent: 82 },
    ...overrides,
  };
}

function decide(
  input: Partial<Parameters<typeof decideReading>[0]> = {},
): ReturnType<typeof decideReading> {
  return decideReading({
    reading: reading(),
    registrations: [TESTER],
    batteries: [battery()],
    onFile: [],
    ...input,
  });
}

describe("which battery (Rule 11.24)", () => {
  it("records against the one battery with that serial number", () => {
    expect(decide()).toMatchObject({
      kind: "record",
      battery: { id: "battery-1" },
      registration: { id: "tester-a" },
    });
  });

  it("matches the record number too, ignoring case and surrounding spaces", () => {
    for (const deviceIdentifier of ["br-0001", " BR-0001 ", "serial-1"]) {
      expect(
        decide({ reading: reading({ deviceIdentifier }) }).kind,
        deviceIdentifier,
      ).toBe("record");
    }
  });

  it("ignores nothing else: a dash, an inner space or a prefix is no match", () => {
    for (const deviceIdentifier of ["SERIAL1", "SERIAL 1", "SERIAL-", "1"]) {
      expect(decide({ reading: reading({ deviceIdentifier }) })).toMatchObject({
        kind: "refused",
        reason: "no_battery",
      });
    }
  });

  it("refuses when no battery matches", () => {
    expect(decide({ batteries: [] })).toMatchObject({
      kind: "refused",
      reason: "no_battery",
    });
    expect(
      decide({ batteries: [battery({ serialNumber: null })] }),
    ).toMatchObject({ kind: "refused", reason: "no_battery" });
  });

  it("refuses when several match, and when one's serial is another's record number", () => {
    expect(
      decide({
        batteries: [battery(), battery({ id: "b2", recordNumber: "BR-0002" })],
      }),
    ).toMatchObject({ kind: "refused", reason: "several_batteries" });
    expect(
      decide({
        reading: reading({ deviceIdentifier: "BR-0001" }),
        batteries: [
          battery(),
          battery({
            id: "b2",
            recordNumber: "BR-0002",
            serialNumber: "BR-0001",
          }),
        ],
      }),
    ).toMatchObject({ kind: "refused", reason: "several_batteries" });
  });

  it("matches only the statuses Rule 10.19 holds", () => {
    const held = BATTERY_RECORD_STATUSES.filter(
      (status) =>
        decide({ batteries: [battery({ status })] }).kind === "record",
    );
    expect(new Set(held)).toEqual(
      new Set([
        "confirmed",
        "classified",
        "reclassifying",
        "stored",
        "quarantined",
        "staged",
      ]),
    );
  });

  it("never looks at another organization's batteries", () => {
    const other = battery({ id: "b-other", organizationId: "org-b" });
    expect(decide({ batteries: [other] })).toMatchObject({
      kind: "refused",
      reason: "no_battery",
    });
    // Both have a BR-0001. Only the tester's own organization's counts.
    expect(
      decide({
        reading: reading({ deviceIdentifier: "BR-0001" }),
        batteries: [other, battery()],
      }),
    ).toMatchObject({ kind: "record", battery: { id: "battery-1" } });
  });
});

describe("whose reading (Rule 11.23)", () => {
  it("refuses a tester nobody registered, by maker or by serial number", () => {
    for (const overrides of [
      { instrumentSerial: "T1-9999" },
      { vendorCode: "another_maker" },
    ]) {
      expect(decide({ reading: reading(overrides) }).kind).toBe(
        "not_registered",
      );
    }
  });

  it("refuses rather than choosing between two registrations of one tester", () => {
    expect(
      decide({
        registrations: [
          TESTER,
          { ...TESTER, id: "t2", organizationId: "org-b" },
        ],
      }).kind,
    ).toBe("not_registered");
  });

  it("refuses a fetch answered by another organization's tester", () => {
    expect(
      decide({
        askedFor: { organizationId: "org-b", batteryRecordId: "battery-1" },
      }).kind,
    ).toBe("not_registered");
  });

  it("refuses a fetched reading that is for a different battery", () => {
    const askedFor = { organizationId: "org-a", batteryRecordId: "battery-2" };
    expect(decide({ askedFor })).toMatchObject({
      kind: "refused",
      reason: "different_battery",
    });
    expect(decide({ askedFor, onFile: [onFile()] })).toMatchObject({
      kind: "refused",
      reason: "different_battery",
    });
  });
});

describe("the same reading twice (ERD.md §8.1)", () => {
  it("finds it on file, however its serial number and time are written", () => {
    expect(
      decide({
        onFile: [
          onFile({
            instrumentSerial: "t1-0001",
            readAt: "2026-12-23T17:00:00Z",
          }),
        ],
      }),
    ).toMatchObject({ kind: "already_recorded", onFile: { id: "reading-1" } });
  });

  it("still finds it after the battery has left", () => {
    expect(
      decide({
        onFile: [onFile()],
        batteries: [battery({ status: "shipped" })],
      }).kind,
    ).toBe("already_recorded");
  });

  it("refuses different content at the same key, and the first reading stays", () => {
    const conflicts: readonly Partial<AcceptedReading>[] = [
      { measurements: { state_of_health_percent: 83 } },
      { measurements: { state_of_health_percent: 82, cycle_count: 1 } },
      { deviceIdentifier: "SERIAL-2" },
      { instrumentModel: "T-2" },
    ];
    for (const overrides of conflicts) {
      expect(
        decide({ reading: reading(overrides), onFile: [onFile()] }),
        JSON.stringify(overrides),
      ).toMatchObject({ kind: "refused", reason: "different_reading" });
    }
  });

  it("takes another time, or another tester at the same time, as a new reading", () => {
    expect(
      decide({ onFile: [onFile({ readAt: "2026-12-23T16:59:59.000Z" })] }).kind,
    ).toBe("record");
    expect(
      decide({ onFile: [onFile({ instrumentSerial: "T1-0002" })] }).kind,
    ).toBe("record");
  });

  it("does not hand over a reading filed under another organization", () => {
    expect(
      decide({ onFile: [onFile({ organizationId: "org-b" })] }),
    ).toMatchObject({ kind: "refused", reason: "different_reading" });
  });
});

describe("the refusal reasons", () => {
  it("name no battery, tester or organization", () => {
    for (const words of Object.values(READING_REFUSAL_REASONS)) {
      expect(words).not.toMatch(/BR-|\d/);
    }
  });
});
