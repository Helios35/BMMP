import { ceilDecimal } from "@/domain/units";

/**
 * The words the fire-code reading, its alerts and the evidence pack print —
 * Rules 9.6–9.11. **One place**, so the panel, the alert and the pack never
 * say the same thing two ways. No limit, unit, edition or citation is here:
 * those are the rule's (Rule 1.23). The share is configuration and is stated
 * from it (`./configuration.ts`).
 */

/** Rule 9.8 — a gap in the inputs. Never "Within", never zero. */
export const CANT_TELL = "Can't tell";

/** Rule 9.11 — printed beside every requirement the platform doesn't measure. Never shown as met. */
export const NOT_CHECKED_BY_THE_PLATFORM = "Not checked by the platform";

/** Rule 9.9 — over the permit threshold with a permit on file is not a breach. */
export const PERMIT_ON_FILE = "Permit on file";

/** UX §3.17 — the settings card, where no rule is on file. */
export const NO_FIRE_CODE_RULE =
  "No fire-code rule on file for this site's jurisdiction";

export const NO_STORAGE_METHOD = "No storage method recorded for this site";

export const NO_SITE_JURISDICTION = "This site has no jurisdiction recorded";

export const FIRE_CODE_RULE_UNREADABLE =
  "The fire-code rule on file for this site can't be read";

/** Rule 9.6 — who supplies each missing input. */
export const METHOD_FIXER =
  "A Facility Manager or an Admin records it in Settings.";
export const RULE_FIXER =
  "An Admin adds the fire-code rule for this jurisdiction.";
export const JURISDICTION_FIXER =
  "A Facility Manager or an Admin records the site's jurisdiction.";

/** T-72 — a version that sets no quantity limit for a method lists none, and the reading says so. */
export const NO_LIMITS_FOR_METHOD =
  "The fire code sets no quantity limit the platform can measure for this storage method.";

/** Rule 9.10 — nothing is ever blocked by a reading. */
export const NOTHING_IS_BLOCKED =
  "Nothing is blocked: the batteries are already on site.";

/** Rule 9.9's states, as a person reads them. */
export const LIMIT_STATE_LABELS = {
  within: "Within",
  approaching: "Approaching",
  over: "Over",
  cant_tell: CANT_TELL,
  permit_on_file: PERMIT_ON_FILE,
} as const;

/** "All counted containers at the site" — a site-scope limit's subject. */
export const SITE_SUBJECT = "All counted containers at the site";

/**
 * A reading as a person reads it: two places, **rounded up** (`units.ts`),
 * grouped, trailing zeros dropped — "112.4501" → "112.46". A shown reading is
 * never lower than the reading compared (Rule 9.9).
 */
export function quantityText(value: string): string {
  const [whole = "0", fraction = ""] = ceilDecimal(value, 2).split(".");
  const negative = whole.startsWith("-");
  const digits = negative ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
  const kept = fraction.replace(/0+$/u, "");
  return `${negative ? "-" : ""}${grouped}${kept === "" ? "" : `.${kept}`}`;
}

/**
 * A figure **exactly as it was recorded** — a rule's limit, a container's
 * volume — grouped, trailing zeros dropped, **never rounded**. A limit
 * printed as a neighbouring number would be a wrong limit (Rule 1.23).
 */
export function statedText(value: string): string {
  const [whole = "0", fraction = ""] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
  const kept = fraction.replace(/0+$/u, "");
  return kept === "" ? grouped : `${grouped}.${kept}`;
}

/** Over the threshold without a permit in force — says which: none on file, or one that isn't in force. */
export function noPermitWords(
  permitNotInForce: { readonly number: string } | null,
): string {
  return permitNotInForce === null
    ? "no permit on file"
    : `permit ${permitNotInForce.number} on file but not in force`;
}

/** "2 counted containers have no volume on file". */
export function missingVolumeWords(count: number): string {
  return count === 1
    ? "1 counted container has no volume on file"
    : `${String(count)} counted containers have no volume on file`;
}

/** "3 batteries have no rated energy on file". */
export function missingEnergyWords(count: number): string {
  return count === 1
    ? "1 battery has no rated energy on file"
    : `${String(count)} batteries have no rated energy on file`;
}

/** "1 container holds batteries whose chemistry isn't confirmed". */
export function unconfirmedChemistryWords(count: number): string {
  return count === 1
    ? "1 container holds batteries whose chemistry isn't confirmed, so it can't be told whether it counts"
    : `${String(count)} containers hold batteries whose chemistry isn't confirmed, so it can't be told whether they count`;
}

/** Rule 9.9 — the share, stated where it is used, as configuration. */
export function shareStatement(share: string): string {
  return `Approaching starts at ${share} of a limit. That share is a platform setting, not law.`;
}
