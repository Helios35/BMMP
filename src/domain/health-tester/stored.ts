import type { JsonObject, JsonValue } from "@/types/common";

import {
  listedMeasurements,
  type AcceptedReading,
  type TesterMeasurements,
} from "./reading";

/**
 * What `damage_assessment.instrument_reading` holds — `TECHNICAL_SPEC.md`
 * §12.4. Written and read here, so both adapters store and show one shape.
 *
 * `received` is the payload as the tester sent it. **It is written and never
 * read back**: {@link readStoredReading} does not return it (Rule 11.25).
 */
export function storedReading(
  reading: AcceptedReading,
  makerName: string,
): JsonObject {
  return {
    makerName,
    deviceIdentifier: reading.deviceIdentifier,
    measurements: { ...reading.measurements },
    received: reading.received,
  };
}

export interface StoredReading {
  readonly makerName: string;
  readonly deviceIdentifier: string;
  readonly measurements: TesterMeasurements;
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readStoredReading(
  stored: JsonObject | null,
): StoredReading | null {
  if (stored === null) return null;
  const { makerName, deviceIdentifier, measurements } = stored;
  if (
    typeof makerName !== "string" ||
    typeof deviceIdentifier !== "string" ||
    !isObject(measurements)
  ) {
    return null;
  }
  return {
    makerName,
    deviceIdentifier,
    // Filtered again on the way out: a row written by hand shows no more than
    // one written by the route.
    measurements: listedMeasurements(measurements),
  };
}
