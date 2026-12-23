import { z } from "zod";

import type { ResolvedRule } from "@/domain/rules/resolve";
import { CHEMISTRIES, type Chemistry } from "@/domain/taxonomy/chemistry";
import { isTaxonomyValue } from "@/domain/taxonomy/lookup";
import {
  PACKING_GROUPS,
  type PackingGroup,
} from "@/domain/taxonomy/packing-group";
import {
  UN_TRANSPORT_IDENTIFIER_LABELS,
  UN_TRANSPORT_IDENTIFIERS,
} from "@/domain/taxonomy/un-transport-identifier";

/**
 * Shipping identifiers outside T-17's list — `transport.identifiers` (T-41
 * `transport`, federal); T-17; D-20 RN-6; D-85 #4.
 *
 * T-17 enumerates the five lithium identifiers the B1a build shipped with.
 * **Every other identifier is rule data**: a sealed lead-acid battery's
 * UN2800 is the first, and it is never added to T-17's list. A catalog entry
 * may hold a T-17 value **or** an identifier listed in the
 * `transport.identifiers` version in force; a shipping paper line prints the
 * label the rule version carries, and the line's applied rule versions name
 * the version that supplied it (Rule 12.15).
 *
 * Nothing here names an identifier, a chemistry, a shipping name or a class:
 * they are the payload's (Rule 1.23). A payload that does not parse supplies
 * nothing — an identifier read wrongly is a wrong shipping paper.
 */

export const TRANSPORT_IDENTIFIERS_RULE_KEY = "transport.identifiers";
export const TRANSPORT_IDENTIFIERS_SCHEMA_KEY = "transport.identifiers.v1";

const TEXT = z.string().trim().min(1);

const t17Values: readonly string[] = UN_TRANSPORT_IDENTIFIERS;

const identifier = z.strictObject({
  /** Stored lower-case, like a T-17 value (TAXONOMY.md §5.2). */
  value: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/u, "a stored identifier is lower snake_case")
    .refine(
      (value) => !t17Values.includes(value),
      "a T-17 value is never repeated as rule data",
    ),
  /** The display form, as the rule version prints it. */
  label: TEXT,
  chemistries: z.array(z.enum(CHEMISTRIES)).min(1),
  properShippingName: TEXT,
  hazardClass: TEXT,
  packingGroup: z.enum(PACKING_GROUPS),
  citation: TEXT,
});

const payload = z.strictObject({
  identifiers: z
    .array(identifier)
    .min(1)
    .refine(
      (entries) =>
        new Set(entries.map((entry) => entry.value)).size === entries.length,
      "an identifier is listed twice",
    ),
});

export interface RuleShippingIdentifier {
  readonly value: string;
  readonly label: string;
  readonly chemistries: readonly Chemistry[];
  readonly properShippingName: string;
  readonly hazardClass: string;
  readonly packingGroup: PackingGroup;
  readonly citation: string;
}

export type TransportIdentifiersParse =
  | {
      readonly ok: true;
      readonly identifiers: readonly RuleShippingIdentifier[];
    }
  | { readonly ok: false; readonly issues: readonly string[] };

export function parseTransportIdentifiersPayload(
  value: unknown,
): TransportIdentifiersParse {
  const parsed = payload.safeParse(value);
  return parsed.success
    ? { ok: true, identifiers: parsed.data.identifiers }
    : {
        ok: false,
        issues: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "payload"}: ${issue.message}`,
        ),
      };
}

/**
 * The identifiers a resolved version lists — none where no version is in
 * force, the schema is another's, or the payload doesn't parse.
 */
export function transportIdentifiersOf(
  resolved: ResolvedRule | null | undefined,
): readonly RuleShippingIdentifier[] {
  if (resolved === null || resolved === undefined) return [];
  if (resolved.ruleKey !== TRANSPORT_IDENTIFIERS_RULE_KEY) return [];
  if (resolved.version.payloadSchemaKey !== TRANSPORT_IDENTIFIERS_SCHEMA_KEY) {
    return [];
  }
  const parsed = parseTransportIdentifiersPayload(resolved.version.payload);
  return parsed.ok ? parsed.identifiers : [];
}

/** A shipping identifier a line can carry: its stored value and its printed form. */
export interface ShippingIdentifierRead {
  readonly value: string;
  readonly label: string;
  /** Where it came from — T-17, or the rule version in force (Rule 12.15). */
  readonly source: "taxonomy" | "rule";
}

/**
 * A catalog entry's stored identifier, read: a T-17 value other than
 * `not_assigned`, or one the version in force lists. Anything else — absent,
 * unassigned, or an identifier no version in force lists — is `null`, and
 * the paper names it as missing (Rule 5.9).
 */
export function readShippingIdentifier(
  value: string | null,
  ruleIdentifiers: readonly RuleShippingIdentifier[],
): ShippingIdentifierRead | null {
  if (value === null) return null;
  if (isTaxonomyValue(UN_TRANSPORT_IDENTIFIERS, value)) {
    return value === "not_assigned"
      ? null
      : {
          value,
          label: UN_TRANSPORT_IDENTIFIER_LABELS[value],
          source: "taxonomy",
        };
  }
  const listed = ruleIdentifiers.find((entry) => entry.value === value);
  return listed === undefined
    ? null
    : { value: listed.value, label: listed.label, source: "rule" };
}

/**
 * Whether P6 may store this value on a catalog entry: any T-17 value, or one
 * the version in force lists (D-85 #4). Read by the catalog admin action and
 * the adapter alike, so the two can't disagree.
 */
export function isAcceptedShippingIdentifier(
  value: string,
  ruleIdentifiers: readonly RuleShippingIdentifier[],
): boolean {
  return (
    isTaxonomyValue(UN_TRANSPORT_IDENTIFIERS, value) ||
    ruleIdentifiers.some((entry) => entry.value === value)
  );
}

/** The choices P6 picks from: T-17's values in its order, then the rule version's. */
export function shippingIdentifierOptions(
  ruleIdentifiers: readonly RuleShippingIdentifier[],
): readonly { readonly value: string; readonly label: string }[] {
  return [
    ...UN_TRANSPORT_IDENTIFIERS.map((value) => ({
      value: value as string,
      label: UN_TRANSPORT_IDENTIFIER_LABELS[value],
    })),
    ...ruleIdentifiers.map((entry) => ({
      value: entry.value,
      label: entry.label,
    })),
  ];
}

/** The printed form of a stored value, where the reader can name one. */
export function shippingIdentifierLabel(
  value: string | null,
  ruleIdentifiers: readonly RuleShippingIdentifier[],
): string | null {
  if (value === null) return null;
  if (isTaxonomyValue(UN_TRANSPORT_IDENTIFIERS, value)) {
    return UN_TRANSPORT_IDENTIFIER_LABELS[value];
  }
  return ruleIdentifiers.find((entry) => entry.value === value)?.label ?? null;
}
