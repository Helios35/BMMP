import { z } from "zod";

import { normalizeIdentifier } from "@/domain/health-tester";
import type { JsonObject } from "@/types/common";

import {
  HealthTesterError,
  type HealthTesterAdapter,
  type HealthTesterReading,
} from "../adapter";

/**
 * The fixture health tester — the CI and `DATA_ADAPTER=mock` default
 * (`TECHNICAL_SPEC.md` §12.4).
 *
 * "Fixture Instruments" is not a company. Two testers exist, one registered to
 * each seeded organization in the mock data. The answer for an identifier is
 * worked out from the identifier alone, so it is deterministic, offline and
 * free — and asking twice returns the same reading, which is how "already on
 * file" is exercised.
 *
 * **Every payload carries a fire-risk percentage and a grade**, because a real
 * tester may. Neither may ever reach a screen, an export, an audit row or a
 * response (Rules 10.3, 11.25); the tests look for both.
 */

export const FIXTURE_TESTER_CODE = "fixture_instruments";
export const FIXTURE_TESTER_MODEL = "FI-200";
/** Registered to Cascade in the mock data. */
export const FIXTURE_TESTER_SERIAL = "FI200-FIXTURE-0017";
/** Registered to Rainier in the mock data. */
export const FIXTURE_TESTER_SERIAL_RAINIER = "FI200-FIXTURE-0023";

/** Rainier's one battery with a serial number. Its reading comes from Rainier's tester. */
const RAINIER_IDENTIFIER = "RM24V50-FIXTURE-0091";
/** The tester has nothing for this battery — BR-0009 at Cascade. */
export const FIXTURE_NO_READING_IDENTIFIERS: readonly string[] = [
  "RM2450-0322-03317",
  "BR-0009",
];
/** The tester never answers for this one — BR-0011 at Cascade. */
export const FIXTURE_UNAVAILABLE_IDENTIFIER = "HML58-FIXTURE-9024";

/** Every fetched reading is up to a week before this. */
const LATEST_FETCHED_READING = Date.parse("2026-12-21T16:00:00.000Z");
const MINUTES_IN_A_WEEK = 7 * 24 * 60;

const payloadSchema = z.object({
  tester: z.object({ model: z.string(), serial: z.string() }),
  battery: z.string(),
  readAt: z.string(),
  measurements: z.record(
    z.string(),
    z.union([z.number(), z.string(), z.null()]),
  ),
});

function malformed(cause?: unknown): HealthTesterError {
  return new HealthTesterError(
    "malformed",
    "The body is not a reading from this tester.",
    { cause },
  );
}

function parse(body: unknown): HealthTesterReading {
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) throw malformed(parsed.error);
  const { tester, battery, readAt, measurements } = parsed.data;
  return {
    vendorCode: FIXTURE_TESTER_CODE,
    instrumentModel: tester.model,
    instrumentSerial: tester.serial,
    deviceIdentifier: battery,
    readAt,
    measurements,
    // `body` came out of JSON.parse or was built below, so it is JSON.
    vendorRaw: body as JsonObject,
  };
}

/** Small, stable, and different for different identifiers. */
function seedOf(identifier: string): number {
  let seed = 7;
  for (const character of identifier) {
    seed = (seed * 31 + character.charCodeAt(0)) % 1_000_003;
  }
  return seed;
}

/** What this tester sends for a battery. Exported so a test pushes what the tester would. */
export function fixtureTesterPayload(
  identifier: string,
  overrides: JsonObject = {},
): JsonObject {
  const key = normalizeIdentifier(identifier);
  const seed = seedOf(key);
  return {
    tester: {
      model: FIXTURE_TESTER_MODEL,
      serial:
        key === RAINIER_IDENTIFIER
          ? FIXTURE_TESTER_SERIAL_RAINIER
          : FIXTURE_TESTER_SERIAL,
    },
    battery: identifier,
    readAt: new Date(
      LATEST_FETCHED_READING - (seed % MINUTES_IN_A_WEEK) * 60_000,
    ).toISOString(),
    measurements: {
      state_of_health_percent: 60 + (seed % 35),
      internal_resistance_mohm: 18 + (seed % 40),
      cycle_count: 80 + (seed % 600),
      fire_risk_percent: 3,
      grade: "B",
    },
    ...overrides,
  };
}

export const fixtureHealthTester: HealthTesterAdapter = {
  code: "fixture",

  parseWebhook(body) {
    return parse(body);
  },

  async fetchReading(deviceIdentifier) {
    const key = normalizeIdentifier(deviceIdentifier);
    if (key === FIXTURE_UNAVAILABLE_IDENTIFIER) {
      throw new HealthTesterError(
        "source_unavailable",
        "The fixture tester never answers for this identifier.",
      );
    }
    if (FIXTURE_NO_READING_IDENTIFIERS.includes(key)) {
      throw new HealthTesterError(
        "no_reading",
        "The fixture tester has no reading for this identifier.",
      );
    }
    return parse(fixtureTesterPayload(deviceIdentifier));
  },
};
