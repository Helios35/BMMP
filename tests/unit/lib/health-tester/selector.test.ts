import { describe, expect, it } from "vitest";

import * as FIXTURES from "@/data/mock/fixtures";
import * as ID from "@/data/mock/fixtures/ids";
import { acceptReading } from "@/domain/health-tester";
import {
  healthTester,
  isHealthTesterError,
  resolveHealthTester,
} from "@/lib/health-tester";
import {
  FIXTURE_NO_READING_IDENTIFIERS,
  FIXTURE_TESTER_CODE,
  FIXTURE_TESTER_SERIAL,
  FIXTURE_TESTER_SERIAL_RAINIER,
  FIXTURE_UNAVAILABLE_IDENTIFIER,
  fixtureHealthTester,
  fixtureTesterPayload,
} from "@/lib/health-tester/providers/fixture";

/**
 * The health tester selector — `TECHNICAL_SPEC.md` §12.4.
 *
 * Unlike every other provider, **unset is not a failure**: no tester is chosen
 * until Gate 3 and production has to start without one. A misspelled value
 * always fails, and the fixture is refused in production.
 */
describe("resolveHealthTester", () => {
  it("defaults to the fixture under DATA_ADAPTER=mock", () => {
    expect(resolveHealthTester({ DATA_ADAPTER: "mock" })?.code).toBe("fixture");
  });

  it("is no tester when unset anywhere else, production included", () => {
    expect(resolveHealthTester({})).toBeNull();
    expect(resolveHealthTester({ DATA_ADAPTER: "supabase" })).toBeNull();
    expect(
      resolveHealthTester({
        DATA_ADAPTER: "supabase",
        HEALTH_TESTER_PROVIDER: "  ",
        VERCEL_ENV: "production",
      }),
    ).toBeNull();
  });

  it("throws on an unrecognized value, even on the mock, and names it", () => {
    for (const value of ["fixtrue", "toString"]) {
      expect(() =>
        resolveHealthTester({
          HEALTH_TESTER_PROVIDER: value,
          DATA_ADAPTER: "mock",
        }),
      ).toThrow(
        `HEALTH_TESTER_PROVIDER must be 'fixture' or unset; got "${value}"`,
      );
    }
  });

  it("refuses the fixture in production", () => {
    expect(() =>
      resolveHealthTester({
        HEALTH_TESTER_PROVIDER: "fixture",
        VERCEL_ENV: "production",
      }),
    ).toThrow(/refused in production/);
    expect(() =>
      resolveHealthTester({ DATA_ADAPTER: "mock", VERCEL_ENV: "production" }),
    ).toThrow(/refused in production/);
  });

  it("selected the fixture for this test process", () => {
    expect(healthTester()?.code).toBe("fixture");
  });
});

describe("the fixture tester", () => {
  it("is the tester the mock registers to each organization", () => {
    expect(
      FIXTURES.healthTesters.map((row) => [
        row.organizationId,
        row.vendorCode,
        row.instrumentSerial,
      ]),
    ).toEqual([
      [ID.ORG.cascade, FIXTURE_TESTER_CODE, FIXTURE_TESTER_SERIAL],
      [ID.ORG.rainier, FIXTURE_TESTER_CODE, FIXTURE_TESTER_SERIAL_RAINIER],
    ]);
  });

  it("answers one identifier the same way every time, read before today", async () => {
    const first = await fixtureHealthTester.fetchReading("NVTP4000000091447");
    const second = await fixtureHealthTester.fetchReading("NVTP4000000091447");
    expect(second).toEqual(first);
    expect(acceptReading(first, "2026-12-22T00:00:00.000Z").ok).toBe(true);
  });

  it("says when it has no reading, and when it does not answer", async () => {
    const codeOf = async (identifier: string) => {
      const error: unknown = await fixtureHealthTester
        .fetchReading(identifier)
        .then(
          () => null,
          (cause: unknown) => cause,
        );
      return isHealthTesterError(error) ? error.code : null;
    };
    for (const identifier of FIXTURE_NO_READING_IDENTIFIERS) {
      expect(await codeOf(identifier)).toBe("no_reading");
    }
    expect(await codeOf(FIXTURE_UNAVAILABLE_IDENTIFIER)).toBe(
      "source_unavailable",
    );
  });

  it("refuses a body that is not its own", () => {
    for (const body of [null, "text", [], {}, { battery: "x" }]) {
      let caught: unknown = null;
      try {
        fixtureHealthTester.parseWebhook(body, new Headers());
      } catch (error) {
        caught = error;
      }
      expect(isHealthTesterError(caught) && caught.code).toBe("malformed");
    }
  });

  it("always sends a fire-risk percentage, so every other test proves it never shows", () => {
    expect(JSON.stringify(fixtureTesterPayload("X"))).toContain(
      "fire_risk_percent",
    );
  });
});
