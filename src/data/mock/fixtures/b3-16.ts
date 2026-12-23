import type { DamageAssessment } from "@/types/condition";
import type { AuditEvent } from "@/types/audit";
import type { HealthTesterRegistration } from "@/types/health-tester";

import * as ID from "./ids";

/**
 * The rows `b3-16-tester-socket` adds — **added, never edited** (STATE §7.1).
 *
 * - Two registered testers, one each at Cascade and Rainier (Rule 11.23).
 *   **"Fixture Instruments" is not a company.** No tester is chosen until
 *   Gate 3. The codes and serial numbers are the fixture adapter's
 *   (`src/lib/health-tester/providers/fixture.ts`); a test holds the two
 *   together.
 * - One reading the tester sent for BR-0002, the scooter pack in the sound
 *   drum, after the seeded ranking (12 Nov 2026) and the seeded pack (5 Oct
 *   2026), so neither could have read it. Neither would: Rule 11.22.
 */

const REGISTERED = "2026-11-16T17:00:00.000Z";

export const healthTesters: readonly HealthTesterRegistration[] = [
  {
    id: ID.HEALTH_TESTER.cascade,
    organizationId: ID.ORG.cascade,
    vendorCode: "fixture_instruments",
    makerName: "Fixture Instruments",
    instrumentSerial: "FI200-FIXTURE-0017",
    registeredAt: REGISTERED,
    registeredBy: ID.USER.platformAdmin,
  },
  {
    id: ID.HEALTH_TESTER.rainier,
    organizationId: ID.ORG.rainier,
    vendorCode: "fixture_instruments",
    makerName: "Fixture Instruments",
    instrumentSerial: "FI200-FIXTURE-0023",
    registeredAt: REGISTERED,
    registeredBy: ID.USER.platformAdmin,
  },
];

const READ_AT = "2026-12-02T18:20:00.000Z";
const RECEIVED_AT = "2026-12-02T18:20:07.000Z";

const MEASUREMENTS = {
  state_of_health_percent: 71,
  remaining_capacity_ah: 35.5,
  internal_resistance_mohm: 31,
  open_circuit_voltage_v: 25.4,
  cycle_count: 412,
};

export const damageAssessments: readonly DamageAssessment[] = [
  {
    id: ID.DAMAGE.scooterTesterReading,
    organizationId: ID.ORG.cascade,
    batteryRecordId: ID.BATTERY.mobilityScooter,
    intakePhotoId: null,
    assessmentMethod: "instrument_reading",
    status: "not_assessed",
    findingTypes: [],
    findingDetail: null,
    assessedCondition: "not_assessed",
    isAirTransportProhibited: false,
    governingRuleVersionId: null,
    evaluationTrace: null,
    modelProvider: null,
    modelIdentifier: null,
    modelConfidence: null,
    instrumentVendor: "fixture_instruments",
    instrumentModel: "FI-200",
    instrumentSerial: "FI200-FIXTURE-0017",
    instrumentReadAt: READ_AT,
    instrumentReading: {
      makerName: "Fixture Instruments",
      deviceIdentifier: "RM24V50-FIXTURE-0043",
      measurements: MEASUREMENTS,
      received: {
        tester: { model: "FI-200", serial: "FI200-FIXTURE-0017" },
        battery: "RM24V50-FIXTURE-0043",
        readAt: READ_AT,
        // What a tester may send and this product never shows (Rule 11.25).
        measurements: { ...MEASUREMENTS, fire_risk_percent: 3, grade: "B" },
      },
    },
    assessedAt: READ_AT,
    assessedBy: null,
    confirmedBy: null,
    confirmedAt: null,
    clearingPhotoIntakePhotoId: null,
    supersedesDamageAssessmentId: null,
    createdAt: RECEIVED_AT,
  },
];

/** The reading's audit row, without its number: the store numbers it after the rows before it. */
export const SEEDED_READING_AUDIT: Omit<AuditEvent, "sequenceNo"> = {
  id: ID.AUDIT.scooterReadingRecorded,
  organizationId: ID.ORG.cascade,
  actorUserId: null,
  actorType: "integration",
  actorLabel: "health-tester",
  eventType: "damage_assessment.reading_recorded",
  entityTable: "damage_assessment",
  entityId: ID.DAMAGE.scooterTesterReading,
  occurredAt: RECEIVED_AT,
  recordedAt: RECEIVED_AT,
  beforeState: null,
  afterState: {
    batteryRecordId: ID.BATTERY.mobilityScooter,
    recordNumber: "BR-0002",
    instrumentMaker: "Fixture Instruments",
    instrumentModel: "FI-200",
    instrumentSerial: "FI200-FIXTURE-0017",
    instrumentReadAt: READ_AT,
    deviceIdentifier: "RM24V50-FIXTURE-0043",
    measurements: MEASUREMENTS,
  },
  changedFields: null,
  governingRuleVersionId: null,
  ruleVersionsApplied: null,
  correlationId: "corr-tester-reading-seed",
  requestId: null,
  ipAddress: null,
  userAgent: null,
  reason: null,
  createdAt: RECEIVED_AT,
};
