import { z } from "zod";

import { CHEMISTRIES, type Chemistry } from "@/domain/taxonomy/chemistry";
import type { FireCodeStorageMethod } from "@/domain/taxonomy/fire-code-storage-method";
import {
  compareDecimal,
  isDecimalString,
  isEnergyUnit,
  isVolumeUnit,
} from "@/domain/units";
import type { Decimal } from "@/types/common";

/**
 * What a fire code says about stored lithium batteries — Rules 9.2, 9.7;
 * spec §6; D-82.
 *
 * One rule, `fire_code.lithium_storage` (T-41 `fire_code`), one version per
 * adoption, its payload validated by this schema, keyed by the version's
 * `payload_schema_key` (`ERD.md` §4.3). **Every limit, threshold and
 * requirement carries its citation** (Rule 12.15), and the edition, the
 * adopting law and every requirement the platform does not measure are the
 * law's words, **from the rule data** — nothing here names a state, an
 * edition, a limit or a unit (Rule 1.23).
 *
 * A limit states its own **measure** (volume or energy) and its own **unit**
 * (Rule 9.2); the schema refuses a unit `src/domain/units.ts` can't convert
 * into, so a reading is never compared against a figure in a unit the
 * platform can't read. A payload that doesn't parse gives **no reading**,
 * named — a limit read wrongly and applied as if it were right is the
 * failure this product exists to prevent.
 */

export const FIRE_CODE_RULE_KEY = "fire_code.lithium_storage";
export const FIRE_CODE_SCHEMA_KEY = "fire_code.lithium_storage.v1";

/** Rule 9.2 — some codes measure stored batteries by volume, others by energy. */
export const FIRE_CODE_MEASURES = ["volume", "energy"] as const;
export type FireCodeMeasure = (typeof FIRE_CODE_MEASURES)[number];

/** Rule 9.7 — a limit applies to each container, or to the site as a whole. */
export const FIRE_CODE_LIMIT_SCOPES = ["container", "site"] as const;
export type FireCodeLimitScope = (typeof FIRE_CODE_LIMIT_SCOPES)[number];

const TEXT = z.string().trim().min(1);

const POSITIVE_DECIMAL = z
  .string()
  .refine(isDecimalString, "a value is a decimal string")
  .refine(
    (value) => isDecimalString(value) && compareDecimal(value, "0") > 0,
    "a value is above zero",
  );

function unitFitsMeasure(entry: {
  readonly measure: FireCodeMeasure;
  readonly unit: string;
}): boolean {
  return entry.measure === "volume"
    ? isVolumeUnit(entry.unit)
    : isEnergyUnit(entry.unit);
}

const UNIT_MESSAGE =
  "the unit is not one the platform converts for this measure (src/domain/units.ts)";

const threshold = z
  .strictObject({
    measure: z.enum(FIRE_CODE_MEASURES),
    value: POSITIVE_DECIMAL,
    unit: TEXT,
    citation: TEXT,
  })
  .refine(unitFitsMeasure, UNIT_MESSAGE);

const limit = z
  .strictObject({
    /** Stable within the version — an alert's dedupe key reads it (Rule 9.10). */
    key: z.string().regex(/^[a-z][a-z0-9_]*$/u, "a limit key is snake_case"),
    scope: z.enum(FIRE_CODE_LIMIT_SCOPES),
    measure: z.enum(FIRE_CODE_MEASURES),
    value: POSITIVE_DECIMAL,
    unit: TEXT,
    citation: TEXT,
    /** How the platform reads the limit, where it reads it more strictly than the law. */
    note: TEXT.optional(),
  })
  .refine(unitFitsMeasure, UNIT_MESSAGE);

const notChecked = z.strictObject({
  /** The law's words. */
  text: TEXT,
  citation: TEXT,
});

const method = z
  .strictObject({
    citation: TEXT,
    limits: z.array(limit),
    notChecked: z.array(notChecked),
  })
  .refine(
    (entry) =>
      new Set(entry.limits.map((item) => item.key)).size ===
      entry.limits.length,
    "two limits share a key",
  );

const payload = z.strictObject({
  /** The edition, in the law's words. */
  edition: TEXT,
  /** The adopting law, in the law's words. */
  adoptedBy: TEXT,
  coveredChemistries: z
    .array(z.enum(CHEMISTRIES))
    .min(1)
    .refine(
      (values) => new Set(values).size === values.length,
      "a chemistry is listed twice",
    ),
  permitThreshold: threshold.nullable(),
  /** One entry per T-72 value — a method the code sets no limit for lists none. */
  methods: z.strictObject({
    limited_indoor_containers: method,
    indoor_storage_area: method,
    outdoor_storage: method,
  }),
  /** What the platform doesn't measure under every method. */
  notCheckedAll: z.array(notChecked),
  citation: TEXT,
  citationUrl: z.url().nullable(),
});

export interface FireCodeThreshold {
  readonly measure: FireCodeMeasure;
  readonly value: Decimal;
  readonly unit: string;
  readonly citation: string;
}

export interface FireCodeLimit {
  readonly key: string;
  readonly scope: FireCodeLimitScope;
  readonly measure: FireCodeMeasure;
  readonly value: Decimal;
  readonly unit: string;
  readonly citation: string;
  readonly note?: string | undefined;
}

export interface FireCodeRequirement {
  readonly text: string;
  readonly citation: string;
}

export interface FireCodeMethodRule {
  readonly citation: string;
  readonly limits: readonly FireCodeLimit[];
  readonly notChecked: readonly FireCodeRequirement[];
}

export interface FireCodePayload {
  readonly edition: string;
  readonly adoptedBy: string;
  readonly coveredChemistries: readonly Chemistry[];
  readonly permitThreshold: FireCodeThreshold | null;
  readonly methods: Readonly<Record<FireCodeStorageMethod, FireCodeMethodRule>>;
  readonly notCheckedAll: readonly FireCodeRequirement[];
  readonly citation: string;
  readonly citationUrl: string | null;
}

export type FireCodePayloadParse =
  | { readonly ok: true; readonly payload: FireCodePayload }
  | { readonly ok: false; readonly issues: readonly string[] };

function issuesOf(error: z.ZodError): readonly string[] {
  return error.issues.map(
    (issue) => `${issue.path.join(".") || "payload"}: ${issue.message}`,
  );
}

export function parseFireCodePayload(value: unknown): FireCodePayloadParse {
  const parsed = payload.safeParse(value);
  return parsed.success
    ? { ok: true, payload: parsed.data }
    : { ok: false, issues: issuesOf(parsed.error) };
}

/** A version's payload, read by its schema key — anything else is unreadable, named. */
export function fireCodePayloadOf(version: {
  readonly payload: unknown;
  readonly payloadSchemaKey: string;
}): FireCodePayloadParse {
  if (version.payloadSchemaKey !== FIRE_CODE_SCHEMA_KEY) {
    return {
      ok: false,
      issues: [
        `schema ${version.payloadSchemaKey} is not ${FIRE_CODE_SCHEMA_KEY}`,
      ],
    };
  }
  return parseFireCodePayload(version.payload);
}
