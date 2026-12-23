import { z } from "zod";

import { CHEMISTRIES, type Chemistry } from "@/domain/taxonomy/chemistry";
import { compareDecimal, isDecimalString } from "@/domain/units";
import type { Decimal, IsoDate } from "@/types/common";

/**
 * The two rules a mobility pack's documents read — Rules 11.4, 11.11, 11.15,
 * 11.16; spec §6, Appendix D.1–D.3; D-85.
 *
 * - `transport.air_travel_mobility` (T-41 `transport`, federal): what a
 *   person flying with their own wheelchair or scooter may do with its
 *   battery, by chemistry family
 * - `transport.work_vehicle` (T-41 `transport`, federal): whether one pack
 *   fits the exception for materials carried in a work vehicle
 *
 * Each payload is validated by its Zod schema, keyed by the version's
 * `payload_schema_key` (`ERD.md` §4.3). **Every limit, mark, condition and
 * citation is the payload's** — nothing in `src/domain/mobility` names a
 * chemistry, a watt-hour figure, a mass or a regulation (Rule 1.23). A family
 * lists the chemistries it covers; code never branches on one. A payload that
 * does not parse supplies nothing, named: a limit read wrongly and printed as
 * if it were right is the failure this product exists to prevent.
 */

export const AIR_TRAVEL_RULE_KEY = "transport.air_travel_mobility";
export const AIR_TRAVEL_SCHEMA_KEY = "transport.air_travel_mobility.v1";
export const WORK_VEHICLE_RULE_KEY = "transport.work_vehicle";
export const WORK_VEHICLE_SCHEMA_KEY = "transport.work_vehicle.v1";

const TEXT = z.string().trim().min(1);

const POSITIVE_DECIMAL = z
  .string()
  .refine(isDecimalString, "a value is a decimal string")
  .refine(
    (value) => isDecimalString(value) && compareDecimal(value, "0") > 0,
    "a value is above zero",
  );

const ISO_DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, "a date is YYYY-MM-DD");

const KEY = z.string().regex(/^[a-z][a-z0-9_]*$/u, "a key is snake_case");

const CHEMISTRY_LIST = z
  .array(z.enum(CHEMISTRIES))
  .min(1)
  .refine(
    (values) => new Set(values).size === values.length,
    "a chemistry is listed twice",
  );

/** One requirement in the law's words, with its own citation (Rule 12.15). */
const condition = z.strictObject({ text: TEXT, citation: TEXT });

/**
 * Who acts on an air travel condition — the traveller, or the airline
 * (Rule 11.18 item 2). The schema's own vocabulary; which is the payload's.
 */
export const CONDITION_PARTIES = ["traveller", "airline"] as const;
export type ConditionParty = (typeof CONDITION_PARTIES)[number];

const airCondition = z.strictObject({
  text: TEXT,
  citation: TEXT,
  by: z.enum(CONDITION_PARTIES),
});

function noChemistryInTwoFamilies(
  families: readonly { readonly chemistries: readonly string[] }[],
): boolean {
  const all = families.flatMap((family) => family.chemistries);
  return new Set(all).size === all.length;
}

const TWO_FAMILIES = "a chemistry is in two families";

// --- transport.air_travel_mobility.v1 ------------------------------------------------------

/**
 * Where a removed battery goes — the cabin, or checked baggage in packaging.
 * The schema's own vocabulary; which a family uses is the payload's, and it
 * decides T-75's `remove_carry_on` against `remove_pack` (Rule 11.16).
 */
export const REMOVED_BATTERY_PLACES = ["cabin", "checked"] as const;
export type RemovedBatteryPlace = (typeof REMOVED_BATTERY_PLACES)[number];

const airFamily = z.strictObject({
  key: KEY,
  /** The family as the law names it. */
  label: TEXT,
  chemistries: CHEMISTRY_LIST,
  /** Rule 11.17 — no packet for a model with no test summary on file, where required. */
  requiresTestSummary: z.boolean(),
  testSummaryCitation: TEXT.nullable(),
  /** Rule 11.17 — no packet for one not marked non-spillable, where required. */
  requiresNonSpillableMark: z.boolean(),
  /** What "non-spillable" means, in the law's words. */
  nonSpillableDefinition: TEXT.nullable(),
  nonSpillableCitation: TEXT.nullable(),
  installed: z.strictObject({
    /** `null` — the rule states no energy limit for a battery left in the device. */
    energyLimitWh: POSITIVE_DECIMAL.nullable(),
    energyLimitCitation: TEXT,
    /** What is checked, each with its citation and who acts on it. */
    conditions: z.array(airCondition).min(1),
  }),
  removed: z.strictObject({
    /** When the battery comes out, in the law's words. */
    when: TEXT,
    whenCitation: TEXT,
    where: z.enum(REMOVED_BATTERY_PLACES),
    energyLimitWh: POSITIVE_DECIMAL.nullable(),
    energyLimitCitation: TEXT,
    /** Printed at full size on the packet where one is required (Rule 11.18). */
    packageMark: TEXT.nullable(),
    packageMarkCitation: TEXT.nullable(),
    conditions: z.array(airCondition).min(1),
  }),
  /** Each line is one permitted way to carry spares; `maxEnergyWh` null is none stated. */
  spares: z
    .array(
      z.strictObject({
        maxCount: z.number().int().min(1),
        maxEnergyWh: POSITIVE_DECIMAL.nullable(),
      }),
    )
    .min(1),
  sparesCitation: TEXT,
  citation: TEXT,
});

const airPayload = z
  .strictObject({
    families: z
      .array(airFamily)
      .min(1)
      .refine(noChemistryInTwoFamilies, TWO_FAMILIES),
    /** What the airline may ask, for every family — law, each with its citation. */
    airlineExpectations: z.array(airCondition),
    /** **Never law, and never decide the outcome** (Rule 11.19; D-85 #6). */
    airlineNotes: z.array(
      z.strictObject({
        text: TEXT,
        source: TEXT,
        from: ISO_DATE,
        /** The families it is for, by key — it prints on no other's packet (D-86 #17). */
        families: z.array(KEY).min(1),
      }),
    ),
    citation: TEXT,
    citationUrl: z.url().nullable(),
  })
  .refine(
    (payload) => {
      const keys = new Set(payload.families.map((family) => family.key));
      return payload.airlineNotes.every((note) =>
        note.families.every((key) => keys.has(key)),
      );
    },
    {
      path: ["airlineNotes"],
      message: "an airline note names a family this payload doesn't have",
    },
  );

export interface RuleCondition {
  readonly text: string;
  readonly citation: string;
}

export interface AirTravelCondition extends RuleCondition {
  readonly by: ConditionParty;
}

export interface AirTravelSpareLine {
  readonly maxCount: number;
  readonly maxEnergyWh: Decimal | null;
}

export interface AirTravelFamily {
  readonly key: string;
  readonly label: string;
  readonly chemistries: readonly Chemistry[];
  readonly requiresTestSummary: boolean;
  readonly testSummaryCitation: string | null;
  readonly requiresNonSpillableMark: boolean;
  readonly nonSpillableDefinition: string | null;
  readonly nonSpillableCitation: string | null;
  readonly installed: {
    readonly energyLimitWh: Decimal | null;
    readonly energyLimitCitation: string;
    readonly conditions: readonly AirTravelCondition[];
  };
  readonly removed: {
    readonly when: string;
    readonly whenCitation: string;
    readonly where: RemovedBatteryPlace;
    readonly energyLimitWh: Decimal | null;
    readonly energyLimitCitation: string;
    readonly packageMark: string | null;
    readonly packageMarkCitation: string | null;
    readonly conditions: readonly AirTravelCondition[];
  };
  readonly spares: readonly AirTravelSpareLine[];
  readonly sparesCitation: string;
  readonly citation: string;
}

export interface AirlineNote {
  readonly text: string;
  readonly source: string;
  readonly from: IsoDate;
  /** The families it is for, by key (Rule 11.19). */
  readonly families: readonly string[];
}

export interface AirTravelPayload {
  readonly families: readonly AirTravelFamily[];
  readonly airlineExpectations: readonly AirTravelCondition[];
  readonly airlineNotes: readonly AirlineNote[];
  readonly citation: string;
  readonly citationUrl: string | null;
}

// --- transport.work_vehicle.v1 --------------------------------------------------------------

const workFamily = z.strictObject({
  key: KEY,
  label: TEXT,
  chemistries: CHEMISTRY_LIST,
  /** One battery, or its package, by the rule's own measure. */
  maxMassKg: POSITIVE_DECIMAL,
  maxMassCitation: TEXT,
  requiresTestSummary: z.boolean(),
  testSummaryCitation: TEXT.nullable(),
  /** Printed with "You check" — the platform can't see the vehicle (Rule 11.11). */
  conditions: z.array(condition),
  /**
   * `null` — **the rule doesn't address a damaged, defective or recalled
   * pack of this family**, which reads "Can't tell" and is never "Fits"
   * (Rule 11.11). Otherwise the conditions that apply instead.
   */
  whenDamaged: z
    .strictObject({ conditions: z.array(condition).min(1), citation: TEXT })
    .nullable(),
});

const workPayload = z.strictObject({
  families: z
    .array(workFamily)
    .min(1)
    .refine(noChemistryInTwoFamilies, TWO_FAMILIES),
  /** Never fits: a waste that needs a manifest — a full-hazardous pack. */
  excludesFullHazardous: z.boolean(),
  excludesFullHazardousCitation: TEXT.nullable(),
  /** The conditions every pack carries, each with its citation. */
  conditions: z.array(condition).min(1),
  citation: TEXT,
  citationUrl: z.url().nullable(),
});

export interface WorkVehicleFamily {
  readonly key: string;
  readonly label: string;
  readonly chemistries: readonly Chemistry[];
  readonly maxMassKg: Decimal;
  readonly maxMassCitation: string;
  readonly requiresTestSummary: boolean;
  readonly testSummaryCitation: string | null;
  readonly conditions: readonly RuleCondition[];
  readonly whenDamaged: {
    readonly conditions: readonly RuleCondition[];
    readonly citation: string;
  } | null;
}

export interface WorkVehiclePayload {
  readonly families: readonly WorkVehicleFamily[];
  readonly excludesFullHazardous: boolean;
  readonly excludesFullHazardousCitation: string | null;
  readonly conditions: readonly RuleCondition[];
  readonly citation: string;
  readonly citationUrl: string | null;
}

// --- parsing --------------------------------------------------------------------------------

export type PayloadParse<T> =
  | { readonly ok: true; readonly payload: T }
  | { readonly ok: false; readonly issues: readonly string[] };

function issuesOf(error: z.ZodError): readonly string[] {
  return error.issues.map(
    (issue) => `${issue.path.join(".") || "payload"}: ${issue.message}`,
  );
}

export function parseAirTravelPayload(
  value: unknown,
): PayloadParse<AirTravelPayload> {
  const parsed = airPayload.safeParse(value);
  return parsed.success
    ? { ok: true, payload: parsed.data }
    : { ok: false, issues: issuesOf(parsed.error) };
}

export function parseWorkVehiclePayload(
  value: unknown,
): PayloadParse<WorkVehiclePayload> {
  const parsed = workPayload.safeParse(value);
  return parsed.success
    ? { ok: true, payload: parsed.data }
    : { ok: false, issues: issuesOf(parsed.error) };
}

/** A version's payload, read by its schema key — anything else is unreadable, named. */
export function airTravelPayloadOf(version: {
  readonly payload: unknown;
  readonly payloadSchemaKey: string;
}): PayloadParse<AirTravelPayload> {
  if (version.payloadSchemaKey !== AIR_TRAVEL_SCHEMA_KEY) {
    return {
      ok: false,
      issues: [
        `schema ${version.payloadSchemaKey} is not ${AIR_TRAVEL_SCHEMA_KEY}`,
      ],
    };
  }
  return parseAirTravelPayload(version.payload);
}

export function workVehiclePayloadOf(version: {
  readonly payload: unknown;
  readonly payloadSchemaKey: string;
}): PayloadParse<WorkVehiclePayload> {
  if (version.payloadSchemaKey !== WORK_VEHICLE_SCHEMA_KEY) {
    return {
      ok: false,
      issues: [
        `schema ${version.payloadSchemaKey} is not ${WORK_VEHICLE_SCHEMA_KEY}`,
      ],
    };
  }
  return parseWorkVehiclePayload(version.payload);
}

/** The family that lists a chemistry, or none — never a guess (Rule 11.17). */
export function familyFor<
  T extends { readonly chemistries: readonly string[] },
>(families: readonly T[], chemistry: string): T | null {
  return (
    families.find((family) => family.chemistries.includes(chemistry)) ?? null
  );
}
