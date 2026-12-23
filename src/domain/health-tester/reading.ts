import {
  HEALTH_MEASUREMENTS,
  HEALTH_MEASUREMENT_LABELS,
  type HealthMeasurement,
} from "@/domain/taxonomy/health-measurement";
import type { DamageAssessmentMethod } from "@/domain/taxonomy/damage-assessment-method";
import type { IsoTimestamp, JsonValue } from "@/types/common";

/**
 * What a health tester reported, before anything is decided about it —
 * `TECHNICAL_SPEC.md` §12.4; Rules 11.21, 11.25.
 *
 * Every adapter returns this one shape, whether the tester sent the reading or
 * a person fetched it.
 */
export interface HealthTesterReading {
  readonly vendorCode: string;
  readonly instrumentModel: string;
  readonly instrumentSerial: string;
  /** What the tester says it was clipped to. */
  readonly deviceIdentifier: string;
  /** ISO 8601, with an offset. */
  readonly readAt: string;
  readonly measurements: Readonly<Record<string, number | string | null>>;
  /** The payload as received. Stored, and never shown (Rule 11.25). */
  readonly vendorRaw: JsonValue;
}

/** The T-77 measurements a reading carries, and nothing else it sent. */
export type TesterMeasurements = Readonly<
  Partial<Record<HealthMeasurement, number>>
>;

/** A reading that is complete enough to look for its battery. */
export interface AcceptedReading {
  readonly vendorCode: string;
  readonly instrumentModel: string;
  readonly instrumentSerial: string;
  readonly deviceIdentifier: string;
  /** Normalized to UTC, so one instant is one key however it was written. */
  readonly readAt: IsoTimestamp;
  readonly measurements: TesterMeasurements;
  readonly received: JsonValue;
}

export type ReadingAcceptance =
  | { readonly ok: true; readonly reading: AcceptedReading }
  | { readonly ok: false; readonly reason: "unreadable" | "read_in_future" };

/** T-59 — the method every tester reading's row carries. */
export const TESTER_READING_METHOD: DamageAssessmentMethod =
  "instrument_reading";

/** How far a tester's clock may run ahead of ours (`TECHNICAL_SPEC.md` §12.4). */
export const TESTER_CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * Rule 11.21 — whether a `damage_assessment` row is a tester's reading rather
 * than a person's assessment. **Every read of assessments leaves these out.**
 */
export function isTesterReading(row: {
  readonly assessmentMethod: string;
}): boolean {
  return row.assessmentMethod === TESTER_READING_METHOD;
}

/** Rule 11.22 — the rows a decision may read. */
export function withoutTesterReadings<
  T extends { readonly assessmentMethod: string },
>(rows: readonly T[]): readonly T[] {
  return rows.filter((row) => !isTesterReading(row));
}

/**
 * Rule 11.25 — the T-77 measurements in what a tester sent, in T-77's order.
 *
 * Numbers only, finite and zero or more. A text value is dropped rather than
 * parsed: "82" might be a percentage or a grade, and a wrong number is worse
 * than none.
 */
export function listedMeasurements(
  sent: Readonly<Record<string, unknown>>,
): TesterMeasurements {
  const listed: Partial<Record<HealthMeasurement, number>> = {};
  for (const key of HEALTH_MEASUREMENTS) {
    if (!Object.hasOwn(sent, key)) continue;
    const value = sent[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      listed[key] = value;
    }
  }
  return listed;
}

/** `State of health (%)`, `82` — in T-77's order. */
export function measurementRows(measurements: TesterMeasurements): readonly {
  readonly key: HealthMeasurement;
  readonly label: string;
  readonly text: string;
}[] {
  return HEALTH_MEASUREMENTS.flatMap((key) => {
    const value = measurements[key];
    return value === undefined
      ? []
      : [{ key, label: HEALTH_MEASUREMENT_LABELS[key], text: String(value) }];
  });
}

/** `State of health (%): 82; Charge cycles: 311` — `UX_SPEC.md` §3.5. */
export function measurementLine(measurements: TesterMeasurements): string {
  return measurementRows(measurements)
    .map((row) => `${row.label}: ${row.text}`)
    .join("; ");
}

/**
 * A name, a serial number or an identifier is short. The model and serial
 * number are shown on the battery's record, so a tester can't put a page of its
 * own text there.
 */
export const MAX_TESTER_TEXT_LENGTH = 100;

function isUsableText(value: string): boolean {
  return value !== "" && value.length <= MAX_TESTER_TEXT_LENGTH;
}

/** A date and a time with an offset. Without the offset, nobody knows which instant was meant. */
const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function instantOf(text: string): IsoTimestamp | null {
  if (!INSTANT.test(text.trim())) return null;
  const time = Date.parse(text.trim());
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/**
 * Whether a reading says enough to be recorded: which tester, which battery,
 * when, and at least one measurement this product shows. A reading with none
 * would put an empty row on a battery's permanent record.
 */
export function acceptReading(
  reading: HealthTesterReading,
  now: IsoTimestamp,
): ReadingAcceptance {
  const vendorCode = reading.vendorCode.trim();
  const instrumentModel = reading.instrumentModel.trim();
  const instrumentSerial = reading.instrumentSerial.trim();
  const deviceIdentifier = reading.deviceIdentifier.trim();
  const readAt = instantOf(reading.readAt);
  const measurements = listedMeasurements(reading.measurements);
  if (
    ![vendorCode, instrumentModel, instrumentSerial, deviceIdentifier].every(
      isUsableText,
    ) ||
    readAt === null ||
    Object.keys(measurements).length === 0
  ) {
    return { ok: false, reason: "unreadable" };
  }
  if (Date.parse(readAt) > Date.parse(now) + TESTER_CLOCK_TOLERANCE_MS) {
    return { ok: false, reason: "read_in_future" };
  }
  return {
    ok: true,
    reading: {
      vendorCode,
      instrumentModel,
      instrumentSerial,
      deviceIdentifier,
      readAt,
      measurements,
      received: reading.vendorRaw,
    },
  };
}
