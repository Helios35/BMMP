import type { RoleCode } from "@/domain/taxonomy/role";

/**
 * Who may act on fire-code quantities and evidence packs — Rules 9.10, 9.14;
 * `SITE_ARCHITECTURE.md` §5.2's note; `TECHNICAL_SPEC.md` §9.3, §9.5
 * (`W_ORG` ∨ `PA`).
 *
 * P2 and P6 record a site's storage method and permit, press **Check now**
 * and make evidence packs. P1 reads the reading on `/containers`; P3, P4 and
 * P5 see it with no live controls. **P2 reads `/audit` but makes packs
 * there**, so the pack actions are a write on a read route
 * (`requireActionOn`), not a new route capability.
 *
 * One map, read by the screen, the Server Action and the adapter, so a button
 * and the refusal behind it can never disagree.
 */

export const FIRE_CODE_ACTIONS = [
  /** Rule 9.6 — the storage method and the permit. */
  "record_profile",
  /** Rule 9.10 — re-check a site's reading now. */
  "check_now",
  /** Rule 9.12 — make and issue an evidence pack. */
  "make_packs",
] as const;

export type FireCodeAction = (typeof FIRE_CODE_ACTIONS)[number];

const BY_ROLE: Readonly<Partial<Record<RoleCode, readonly FireCodeAction[]>>> =
  {
    facility_manager: ["record_profile", "check_now", "make_packs"],
    platform_admin: ["record_profile", "check_now", "make_packs"],
  };

export function mayTakeFireCodeAction(
  role: RoleCode,
  action: FireCodeAction,
): boolean {
  return BY_ROLE[role]?.includes(action) ?? false;
}

/** The roles that may take an action — for "ask a … to do this" copy. */
export function rolesForFireCodeAction(
  action: FireCodeAction,
): readonly RoleCode[] {
  return (Object.keys(BY_ROLE) as RoleCode[]).filter((role) =>
    mayTakeFireCodeAction(role, action),
  );
}

/** The rule a refusal names (Rule 1.26). */
export const FIRE_CODE_RULE = "9.14";
