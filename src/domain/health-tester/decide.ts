import { HELD_BATTERY_STATUSES } from "@/domain/hazard/run";
import { HEALTH_MEASUREMENTS } from "@/domain/taxonomy/health-measurement";
import type { IsoTimestamp, Uuid } from "@/types/common";

import type { AcceptedReading, TesterMeasurements } from "./reading";

/**
 * Whose reading it is, which battery it belongs to, and whether it is already
 * on file — Rules 11.23, 11.24; `TECHNICAL_SPEC.md` §12.4.
 *
 * The adapter gathers the rows and writes what this module says. **It never
 * guesses**: no registration, no battery or several batteries is a refusal,
 * and a wrong guess would put one battery's numbers on another's permanent
 * record.
 */

/** One tester, registered to one organization by P6 (Rule 11.23). */
export interface TesterRegistrationFacts {
  readonly id: Uuid;
  readonly organizationId: Uuid;
  readonly vendorCode: string;
  readonly instrumentSerial: string;
}

export interface MatchableBattery {
  readonly id: Uuid;
  readonly organizationId: Uuid;
  readonly recordNumber: string;
  readonly serialNumber: string | null;
  readonly status: string;
}

/** A reading already on file, as its key and content compare. */
export interface ReadingOnFile {
  readonly id: Uuid;
  readonly organizationId: Uuid;
  readonly batteryRecordId: Uuid;
  readonly vendorCode: string;
  readonly instrumentModel: string;
  readonly instrumentSerial: string;
  readonly deviceIdentifier: string;
  readonly readAt: IsoTimestamp;
  readonly measurements: TesterMeasurements;
}

/** Why a registered tester's reading was refused. */
export type ReadingRefusalReason =
  | "no_battery"
  | "several_batteries"
  | "different_reading"
  | "different_battery";

export type ReadingDecision<
  R extends TesterRegistrationFacts,
  B extends MatchableBattery,
  E extends ReadingOnFile,
> =
  | { readonly kind: "record"; readonly registration: R; readonly battery: B }
  | {
      readonly kind: "already_recorded";
      readonly registration: R;
      readonly onFile: E;
    }
  | {
      readonly kind: "refused";
      readonly registration: R;
      readonly reason: ReadingRefusalReason;
    }
  /** No organization is known, so there is nobody's log to write it in. */
  | { readonly kind: "not_registered" };

/** Case and surrounding spaces are ignored; nothing else is (Rule 11.24). */
export function normalizeIdentifier(value: string): string {
  return value.trim().toUpperCase();
}

export function registrationFor<R extends TesterRegistrationFacts>(
  reading: AcceptedReading,
  registrations: readonly R[],
): R | null {
  const serial = normalizeIdentifier(reading.instrumentSerial);
  const found = registrations.filter(
    (row) =>
      row.vendorCode === reading.vendorCode &&
      normalizeIdentifier(row.instrumentSerial) === serial,
  );
  // Two registrations of one tester would mean choosing an organization.
  return found.length === 1 ? (found[0] ?? null) : null;
}

/** Still held — the statuses in Rule 10.19. */
export function isHeldBattery(battery: { readonly status: string }): boolean {
  return (HELD_BATTERY_STATUSES as readonly string[]).includes(battery.status);
}

/**
 * Every held battery in one organization the identifier names, by serial
 * number or record number. **The source device's identifier is never
 * compared**: one wheelchair can hold two batteries (Rule 11.24).
 */
export function batteriesNamed<B extends MatchableBattery>(
  identifier: string,
  organizationId: Uuid,
  batteries: readonly B[],
): readonly B[] {
  const wanted = normalizeIdentifier(identifier);
  return batteries.filter(
    (battery) =>
      battery.organizationId === organizationId &&
      isHeldBattery(battery) &&
      (normalizeIdentifier(battery.recordNumber) === wanted ||
        (battery.serialNumber !== null &&
          normalizeIdentifier(battery.serialNumber) === wanted)),
  );
}

/** Maker, serial number and read time (`ERD.md` §8.1). */
function sameKey(reading: AcceptedReading, onFile: ReadingOnFile): boolean {
  return (
    onFile.vendorCode === reading.vendorCode &&
    normalizeIdentifier(onFile.instrumentSerial) ===
      normalizeIdentifier(reading.instrumentSerial) &&
    Date.parse(onFile.readAt) === Date.parse(reading.readAt)
  );
}

/**
 * The parts a person would call the reading. The payload as received is not
 * compared: the same reading sent once and fetched once may be wrapped
 * differently.
 */
function sameContent(reading: AcceptedReading, onFile: ReadingOnFile): boolean {
  return (
    onFile.instrumentModel === reading.instrumentModel &&
    normalizeIdentifier(onFile.deviceIdentifier) ===
      normalizeIdentifier(reading.deviceIdentifier) &&
    HEALTH_MEASUREMENTS.every(
      (key) => onFile.measurements[key] === reading.measurements[key],
    )
  );
}

/**
 * One reading, decided.
 *
 * **Already on file is asked before which battery.** A tester that sends its
 * reading again after the battery has shipped is repeating itself, not naming
 * a battery nobody holds.
 *
 * `askedFor` is set when a person fetched it. The reading must then come from
 * their own organization's tester, and be for the battery they are looking at.
 */
export function decideReading<
  R extends TesterRegistrationFacts,
  B extends MatchableBattery,
  E extends ReadingOnFile,
>(input: {
  readonly reading: AcceptedReading;
  readonly registrations: readonly R[];
  readonly batteries: readonly B[];
  readonly onFile: readonly E[];
  readonly askedFor?: {
    readonly organizationId: Uuid;
    readonly batteryRecordId: Uuid;
  };
}): ReadingDecision<R, B, E> {
  const { reading, askedFor } = input;
  const registration = registrationFor(reading, input.registrations);
  if (
    registration === null ||
    (askedFor !== undefined &&
      askedFor.organizationId !== registration.organizationId)
  ) {
    return { kind: "not_registered" };
  }
  const refused = (reason: ReadingRefusalReason) =>
    ({ kind: "refused", registration, reason }) as const;

  const onFile = input.onFile.find((row) => sameKey(reading, row));
  if (onFile !== undefined) {
    // A tester moved to another organization keeps its old readings there.
    if (
      onFile.organizationId !== registration.organizationId ||
      !sameContent(reading, onFile)
    ) {
      return refused("different_reading");
    }
    return askedFor !== undefined &&
      askedFor.batteryRecordId !== onFile.batteryRecordId
      ? refused("different_battery")
      : { kind: "already_recorded", registration, onFile };
  }

  const named = batteriesNamed(
    reading.deviceIdentifier,
    registration.organizationId,
    input.batteries,
  );
  const [battery] = named;
  if (battery === undefined) return refused("no_battery");
  if (named.length > 1) return refused("several_batteries");
  if (askedFor !== undefined && askedFor.batteryRecordId !== battery.id) {
    return refused("different_battery");
  }
  return { kind: "record", registration, battery };
}

/** The reason as the audit log words it. Never says anything about another battery. */
export const READING_REFUSAL_REASONS: Readonly<
  Record<ReadingRefusalReason, string>
> = {
  no_battery:
    "No battery this organization holds has that serial number or record number.",
  several_batteries:
    "More than one battery this organization holds has that serial number or record number.",
  different_reading:
    "A different reading from this tester at the same time is already on file. The first one stays.",
  different_battery: "The reading is for a different battery.",
};
