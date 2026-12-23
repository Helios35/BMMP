/**
 * Fire-code quantities — Rules 9.6–9.11; `TECHNICAL_SPEC.md` §11 (§9 row);
 * D-82.
 *
 * Pure. The rule's schema (`fire_code.lithium_storage.v1`), the site's
 * profile, the reading and its limit states, and the alerts a reading wants.
 * **No limit, unit, edition, citation or jurisdiction code is written in
 * this module** — every one is read from the rule data (Rule 1.23), and the
 * Approaching share from platform configuration.
 */

export * from "./alerts";
export * from "./configuration";
export * from "./profile";
export * from "./reading";
export * from "./schema";
export * from "./site-inputs";
export * from "./words";
