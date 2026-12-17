/**
 * When a reading starts to read Approaching — Rule 9.9; spec §6.
 *
 * **The share is platform configuration, not law**, and it is stated where it
 * is used (Rule 9.9). It is versioned configuration (the D-40 pattern), read
 * by `readFireCodeAlertConfiguration` and nowhere else; this module holds the
 * shape and its validation, never the number. Its version is stamped on every
 * reading and every alert (Rule 12.15).
 */

export interface FireCodeAlertConfiguration {
  readonly configurationVersion: string;
  /**
   * The share of a limit at or above which a reading is Approaching — a
   * number above zero and at most one.
   */
  readonly approachingShare: number;
}

export type FireCodeAlertConfigurationValidation =
  | { readonly ok: true; readonly configuration: FireCodeAlertConfiguration }
  | { readonly ok: false; readonly issues: readonly string[] };

/**
 * A missing or malformed row is a loud failure, never a permissive default —
 * a share that defaulted to one would stop every warning until a limit was
 * already crossed, which is the after-not-before this rule forbids (9.10).
 */
export function validateFireCodeAlertConfiguration(
  value: unknown,
): FireCodeAlertConfigurationValidation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, issues: ["configuration is not an object"] };
  }
  const row = value as Record<string, unknown>;
  const issues: string[] = [];
  const version = row.configurationVersion;
  if (typeof version !== "string" || version.trim() === "") {
    issues.push("configurationVersion must be a non-empty string");
  }
  const share = row.approachingShare;
  if (
    typeof share !== "number" ||
    !Number.isFinite(share) ||
    share <= 0 ||
    share > 1
  ) {
    issues.push("approachingShare must be above zero and at most one");
  }
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    configuration: {
      configurationVersion: version as string,
      approachingShare: share as number,
    },
  };
}

/** The share as whole parts per million — how every comparison reads it. */
export function sharePartsPerMillion(
  configuration: FireCodeAlertConfiguration,
): number {
  return Math.round(configuration.approachingShare * 1_000_000);
}

/** "80%" — the share as the page and the pack state it (Rule 9.9). */
export function shareWords(configuration: FireCodeAlertConfiguration): string {
  const tenths = Math.round(configuration.approachingShare * 1000) / 10;
  return `${String(tenths)}%`;
}
